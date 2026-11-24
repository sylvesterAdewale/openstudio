import { parseExpression } from '@babel/parser';
import {
  AnimationSchema,
  KEYFRAME_KEY_ORDER,
  reject,
  TRIGGER_GROUP,
  type Animation,
  type Keyframe,
  type Rejection,
  type Splice,
  type Transition,
  type Trigger,
} from '@openstudio/core';
import type { AnyNode } from './ast.js';
import { readScroll } from './scroll.js';
import {
  allNodes,
  findParent,
  type NextAttribute,
  type NextNode,
  type NextSourceTree,
} from './parse.js';

/**
 * Motion codegen for React: the animation IR to `motion` props and back.
 *
 * Output is deterministic so diffs stay small: props, keyframe keys and transition keys are
 * always written in the same order, and numbers are rounded to 3 decimals.
 */

/** The props this module owns, in the order they are written. */
const OWNED = [
  'initial',
  'animate',
  'whileInView',
  'viewport',
  'variants',
  'whileHover',
  'whileTap',
  'transition',
];
/** Props that mean the element is animated in ways the IR cannot describe. */
const FOREIGN = new Set([
  'exit',
  'layout',
  'layoutId',
  'drag',
  'dragConstraints',
  'whileFocus',
  'whileDrag',
  'custom',
  'style',
]);

export type ReadResult = {
  effects: Animation[];
  custom: boolean;
  /** Animated by its parent's stagger: its entrance lives on the parent (task 2.21). */
  inStagger?: boolean;
};

/**
 * How props are written for one element. `client` picks the stagger API (ADR-007 option B):
 * `delayChildren: stagger()` in "use client" files, `staggerChildren` in Server Component
 * files, where a function cannot be passed. `staggerChild` is the parent's staggered
 * entrance when this element is one of the children it animates.
 */
export type EmitContext = { client: boolean; staggerChild?: Animation };

/**
 * The elements a stagger animates: the parent's own children, including the element a
 * `.map()` returns (written once, it applies to every item), but not JSX passed in props.
 */
export function staggerTargets(node: NextNode): NextNode[] {
  const depth = node.jsxPath.length;
  return node.children.filter((c) => c.jsxPath[depth]! < node.slots.length);
}

// ---------------------------------------------------------------- printing

const num = (n: number) => (n === Infinity ? 'Infinity' : String(Number(n.toFixed(3))));
const str = (s: string) => JSON.stringify(s);
const obj = (entries: [string, string][]) =>
  entries.length === 0 ? '{}' : `{ ${entries.map(([k, v]) => `${k}: ${v}`).join(', ')} }`;

/** `blur(0px)`: no blur to see, but the browser keeps a filter layer for it. */
const ZERO_BLUR = /^blur\(\s*0(px)?\s*\)$/;

/**
 * An end state, plus Motion's `transitionEnd` clean-up when `ends` and it ends at a zero
 * blur: the filter is then removed once the animation finishes, so the element looks exactly
 * as it does with no effect (found by the screenshot tests; decided 2026-11-24).
 */
function endEntries(keyframe: Keyframe, ends: boolean): [string, string][] {
  const entries = keyframeEntries(keyframe);
  if (!ends || !ZERO_BLUR.test(String(keyframe.filter ?? ''))) return entries;
  return [...entries, ['transitionEnd', obj([['filter', str('none')]])]];
}

/**
 * The reverse, reading an end state back: the one `transitionEnd` the codegen writes is part
 * of the effect. Any other `transitionEnd` is not ours to interpret.
 */
function withoutCleanUp(value: unknown): unknown {
  if (!isRecord(value) || value.transitionEnd === undefined) return value;
  const { transitionEnd, ...rest } = value;
  const ours =
    isRecord(transitionEnd) &&
    Object.keys(transitionEnd).length === 1 &&
    transitionEnd.filter === 'none' &&
    ZERO_BLUR.test(String(rest.filter ?? ''));
  if (!ours) throw new NotLiteral();
  return rest;
}

function keyframeEntries(keyframe: Keyframe): [string, string][] {
  return KEYFRAME_KEY_ORDER.flatMap((key): [string, string][] => {
    const value = keyframe[key];
    return value === undefined ? [] : [[key, typeof value === 'number' ? num(value) : str(value)]];
  });
}

function transitionEntries(t: Transition): [string, string][] {
  const delay: [string, string][] = t.delay ? [['delay', num(t.delay)]] : [];
  if (t.type === 'spring') {
    return [
      ['type', str('spring')],
      ['duration', num(t.duration)],
      ['bounce', num(t.bounce)],
      ...delay,
    ];
  }
  const ease = typeof t.ease === 'string' ? str(t.ease) : `[${t.ease.map(num).join(', ')}]`;
  return [['type', str('tween')], ['duration', num(t.duration)], ...delay, ['ease', ease]];
}

/** The parent's stagger timing: `{ delayChildren: stagger(0.1) }` or `{ staggerChildren: 0.1 }`. */
function staggerTiming(s: NonNullable<Animation['stagger']>, client: boolean): string {
  if (client) {
    const from = s.from && s.from !== 'first' ? `, { from: ${str(s.from)} }` : '';
    return obj([['delayChildren', `stagger(${num(s.each)}${from})`]]);
  }
  return obj([
    ['staggerChildren', num(s.each)],
    ...(s.from === 'last' ? ([['staggerDirection', '-1']] as [string, string][]) : []),
  ]);
}

/** The Motion props for a set of effects, as `[name, expression]` in writing order. */
export function motionProps(
  effects: readonly Animation[],
  context: EmitContext = { client: true },
): [string, string][] {
  const find = (...triggers: Trigger[]) => effects.find((e) => triggers.includes(e.trigger));
  const entrance = find('appear', 'inView');
  const loop = find('loop');
  const hover = find('hover');
  const press = find('press');
  const base = entrance ?? loop;
  const out: [string, string][] = [];
  // A staggered entrance names its states; the children carry what the states are.
  const staggered = entrance?.stagger !== undefined;
  const state = (name: string, keyframe: Keyframe, ends: boolean) =>
    staggered ? str(name) : obj(endEntries(keyframe, ends));

  if (staggered) out.push(['initial', str('hidden')]);
  else if (base?.from) out.push(['initial', obj(keyframeEntries(base.from))]);
  // An entrance ends, so it cleans up after itself; a loop never ends.
  if (entrance?.trigger === 'appear' || loop) {
    out.push(['animate', state('visible', base!.to, entrance !== undefined)]);
  }
  if (entrance?.trigger === 'inView') {
    out.push(['whileInView', state('visible', entrance.to, true)]);
    if (entrance.viewport) {
      const { once, amount, margin } = entrance.viewport;
      out.push([
        'viewport',
        obj([
          ['once', String(once)],
          ['amount', typeof amount === 'number' ? num(amount) : str(amount)],
          ...(margin ? ([['margin', str(margin)]] as [string, string][]) : []),
        ]),
      ]);
    }
  }
  if (staggered) {
    out.push([
      'variants',
      obj([['visible', obj([['transition', staggerTiming(entrance.stagger!, context.client)]])]]),
    ]);
  }
  const parent = context.staggerChild;
  if (parent) {
    out.push([
      'variants',
      obj([
        ['hidden', obj(keyframeEntries(parent.from ?? {}))],
        [
          'visible',
          obj([
            ...endEntries(parent.to, true),
            ['transition', obj(transitionEntries(parent.transition!))],
          ]),
        ],
      ]),
    ]);
  }
  // A gesture carries its own transition, so its timing never changes the entrance's.
  for (const [name, effect] of [
    ['whileHover', hover],
    ['whileTap', press],
  ] as const) {
    if (effect) {
      out.push([
        name,
        obj([
          ...keyframeEntries(effect.to),
          // No transition written means none wanted: Motion's default timing applies.
          ...(effect.transition
            ? ([['transition', obj(transitionEntries(effect.transition))]] as [string, string][])
            : []),
        ]),
      ]);
    }
  }
  if (entrance && !staggered) {
    out.push(['transition', obj(transitionEntries(entrance.transition!))]);
  } else if (loop) {
    out.push([
      'transition',
      obj([
        ...transitionEntries(loop.transition!),
        ['repeat', 'Infinity'],
        ['repeatType', str(loop.loop?.repeatType ?? 'loop')],
        ...(loop.loop?.repeatDelay
          ? ([['repeatDelay', num(loop.loop.repeatDelay)]] as [string, string][])
          : []),
      ]),
    ]);
  }
  return out;
}

// ---------------------------------------------------------------- reading

export class NotLiteral extends Error {}

/**
 * Evaluates an expression made only of literals. Anything else is not ours to interpret.
 * Nothing is ever executed: an identifier, call or spread throws `NotLiteral`.
 */
export function literal(node: AnyNode, call?: (node: AnyNode) => unknown): unknown {
  const literal_ = (n: AnyNode): unknown => literal(n, call);
  switch (node.type) {
    case 'CallExpression':
      if (call) return call(node);
      throw new NotLiteral();
    case 'NumericLiteral':
    case 'StringLiteral':
    case 'BooleanLiteral':
      return node.value;
    case 'NullLiteral':
      return null;
    case 'Identifier':
      if (node.name === 'Infinity') return Infinity;
      throw new NotLiteral();
    case 'UnaryExpression': {
      const value = literal_(node.argument);
      if (node.operator === '-' && typeof value === 'number') return -value;
      throw new NotLiteral();
    }
    case 'TemplateLiteral':
      if (node.expressions.length === 0) return node.quasis[0]!.value.cooked;
      throw new NotLiteral();
    case 'ArrayExpression':
      return node.elements.map((el) => {
        if (!el || el.type === 'SpreadElement') throw new NotLiteral();
        return literal_(el);
      });
    case 'ObjectExpression': {
      const out: Record<string, unknown> = {};
      for (const prop of node.properties) {
        if (prop.type !== 'ObjectProperty' || prop.computed) throw new NotLiteral();
        const key =
          prop.key.type === 'Identifier'
            ? prop.key.name
            : prop.key.type === 'StringLiteral'
              ? prop.key.value
              : undefined;
        if (key === undefined) throw new NotLiteral();
        out[key] = literal_(prop.value);
      }
      return out;
    }
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'ParenthesizedExpression':
      return literal_(node.expression);
    default:
      throw new NotLiteral();
  }
}

/** A `stagger(...)` call found while reading variants. A class, so no literal can pass for one. */
class StaggerCall {
  constructor(
    readonly each: number,
    readonly from?: 'first' | 'last' | 'center',
  ) {}
}
const STAGGER_FROM = new Set(['first', 'last', 'center']);

/**
 * Accepts exactly `stagger(<number>)` and `stagger(<number>, { from })`, where `stagger` is
 * imported from Motion. Any other call is not ours to interpret (ADR-007).
 */
function staggerCall(tree: NextSourceTree) {
  return (node: AnyNode): StaggerCall => {
    if (node.type !== 'CallExpression' || node.callee.type !== 'Identifier') {
      throw new NotLiteral();
    }
    const bound = tree.importMap.get(node.callee.name);
    if (bound?.imported !== 'stagger' || !/^(motion|framer-motion)(\/|$)/.test(bound.source)) {
      throw new NotLiteral();
    }
    const [each, options, ...rest] = node.arguments;
    if (!each || rest.length > 0 || each.type === 'SpreadElement') throw new NotLiteral();
    const value = literal(each);
    if (typeof value !== 'number') throw new NotLiteral();
    if (!options) return new StaggerCall(value);
    if (options.type === 'SpreadElement') throw new NotLiteral();
    const opts = literal(options);
    if (!isRecord(opts) || Object.keys(opts).some((k) => k !== 'from')) throw new NotLiteral();
    if (opts.from === undefined) return new StaggerCall(value);
    if (typeof opts.from !== 'string' || !STAGGER_FROM.has(opts.from)) throw new NotLiteral();
    return new StaggerCall(value, opts.from as StaggerCall['from']);
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const TRANSITION_KEYS = new Set([
  'type',
  'duration',
  'bounce',
  'delay',
  'ease',
  'repeat',
  'repeatType',
  'repeatDelay',
]);

/** A transition object as the IR's transition, plus any repeat settings found on it. */
function toTransition(value: unknown) {
  if (!isRecord(value) || Object.keys(value).some((k) => !TRANSITION_KEYS.has(k)))
    throw new NotLiteral();
  const { repeat, repeatType, repeatDelay, type, ...rest } = value;
  const transition = type === 'spring' ? { type: 'spring', ...rest } : { type: 'tween', ...rest };
  if (type !== undefined && type !== 'spring' && type !== 'tween') throw new NotLiteral();
  return { transition, repeat, repeatType, repeatDelay };
}

/**
 * Reads an element's Motion props back into the IR. `custom` means it is animated in a
 * way the IR cannot fully describe; the studio then shows it read-only and never rewrites it.
 */
export function readAnimations(tree: NextSourceTree, node: NextNode): ReadResult {
  // A scroll effect lives on the ScrollEffect wrapper around the element (task 2.22).
  const scroll = readScroll(tree, node);
  if (scroll === 'custom') return { effects: [], custom: true };
  const own = readOwnAnimations(tree, node);
  if (!scroll || own.custom) return own;
  return { ...own, effects: [...own.effects, scroll] };
}

function readOwnAnimations(tree: NextSourceTree, node: NextNode): ReadResult {
  if (!node.name.startsWith('motion.')) return { effects: [], custom: false };
  const custom: ReadResult = { effects: [], custom: true };
  const props = readOwned(tree, node);
  if (!props) return custom;

  try {
    const { initial, animate, whileInView, viewport, variants, transition } = props;
    const entranceProps = [initial, animate, whileInView, viewport, transition];

    if (variants !== undefined) {
      // A stagger parent: named states here, the states themselves on its children.
      const stagger = asStaggerParent(variants);
      if (stagger) return readStaggerParent(tree, node, props, stagger);
      // One of the children a stagger parent animates.
      const parent = findParent(tree, node);
      if (!parent || !staggerTargets(parent).includes(node)) return custom;
      if (entranceProps.some((p) => p !== undefined)) return custom;
      if (!readAnimations(tree, parent).effects.some((e) => e.stagger)) return custom;
      return checked(readGestures(props), true);
    }

    const effects: Animation[] = [];
    const from = initial === undefined ? {} : { from: initial };

    if (whileInView !== undefined) {
      if (animate !== undefined) throw new NotLiteral();
      const t = toTransition(transition);
      if (t.repeat !== undefined) throw new NotLiteral();
      const view =
        viewport === undefined
          ? {}
          : { viewport: { once: false, amount: 'some', ...(viewport as object) } };
      effects.push({
        trigger: 'inView',
        ...from,
        to: withoutCleanUp(whileInView),
        transition: t.transition,
        ...view,
      } as Animation);
    } else if (animate !== undefined) {
      if (viewport !== undefined) throw new NotLiteral();
      const t = toTransition(transition);
      if (t.repeat === undefined) {
        effects.push({
          trigger: 'appear',
          ...from,
          to: withoutCleanUp(animate),
          transition: t.transition,
        } as Animation);
      } else {
        if (t.repeat !== Infinity) throw new NotLiteral();
        const loop = {
          repeatType: t.repeatType ?? 'loop',
          ...(t.repeatDelay === undefined ? {} : { repeatDelay: t.repeatDelay }),
        };
        effects.push({
          trigger: 'loop',
          ...from,
          to: animate,
          transition: t.transition,
          loop,
        } as Animation);
      }
    } else if (initial !== undefined || viewport !== undefined || transition !== undefined) {
      throw new NotLiteral();
    }
    return checked([...effects, ...readGestures(props)]);
  } catch {
    return custom;
  }
}

type OwnedProps = Partial<Record<(typeof OWNED)[number], unknown>>;

/** The values of the props this module owns, or `null` if the element has foreign ones. */
function readOwned(tree: NextSourceTree, node: NextNode): OwnedProps | null {
  if (node.attributes.some((a) => a.name === null || FOREIGN.has(a.name))) return null;
  try {
    const out: OwnedProps = {};
    for (const name of OWNED) {
      const attr = node.attributes.find((a) => a.name === name);
      if (!attr?.value) {
        if (attr) return null; // a bare `initial` means `true`: not ours
        continue;
      }
      const text = tree.code.slice(attr.value.range.start + 1, attr.value.range.end - 1);
      // `initial="hidden"`: a JSX string has no escapes.
      if (attr.value.kind === 'string') out[name] = text;
      else {
        const expr = parseExpression(text, { plugins: ['typescript', 'jsx'] });
        out[name] = literal(expr, name === 'variants' ? staggerCall(tree) : undefined);
      }
    }
    return out;
  } catch {
    return null;
  }
}

function readGestures(props: OwnedProps): Animation[] {
  const effects: Animation[] = [];
  for (const [trigger, gesture] of [
    ['hover', props.whileHover],
    ['press', props.whileTap],
  ] as const) {
    if (gesture === undefined) continue;
    if (!isRecord(gesture)) throw new NotLiteral();
    const { transition: own, ...to } = gesture;
    if (own === undefined) {
      effects.push({ trigger, to } as Animation);
      continue;
    }
    const t = toTransition(own);
    if (t.repeat !== undefined) throw new NotLiteral();
    effects.push({ trigger, to, transition: t.transition } as Animation);
  }
  return effects;
}

/** The schema is the last word on what the IR can hold (unknown keyframe keys, etc.). */
function checked(effects: Animation[], inStagger = false): ReadResult {
  const results = effects.map((e) => AnimationSchema.safeParse(e));
  if (results.some((c) => !c.success)) return { effects: [], custom: true };
  return {
    effects: results.map((c) => c.data!),
    custom: false,
    ...(inStagger ? { inStagger: true } : {}),
  };
}

const keysAre = (v: Record<string, unknown>, allowed: string[]) =>
  Object.keys(v).every((k) => allowed.includes(k));

/** `{ visible: { transition: { delayChildren: stagger(0.1) } } }`, or `staggerChildren`. */
function asStaggerParent(v: unknown): Animation['stagger'] | undefined {
  if (!isRecord(v) || !keysAre(v, ['hidden', 'visible'])) return undefined;
  if (v.hidden !== undefined && !(isRecord(v.hidden) && Object.keys(v.hidden).length === 0)) {
    return undefined;
  }
  const visible = v.visible;
  if (!isRecord(visible) || !keysAre(visible, ['transition'])) return undefined;
  const t = visible.transition;
  if (!isRecord(t) || t instanceof StaggerCall) return undefined;
  if (t.delayChildren instanceof StaggerCall && keysAre(t, ['delayChildren'])) {
    const { each, from } = t.delayChildren;
    return from && from !== 'first' ? { each, from } : { each };
  }
  if (
    typeof t.staggerChildren === 'number' &&
    keysAre(t, ['staggerChildren', 'staggerDirection'])
  ) {
    if (t.staggerDirection === -1) return { each: t.staggerChildren, from: 'last' };
    if (t.staggerDirection === undefined || t.staggerDirection === 1) {
      return { each: t.staggerChildren };
    }
  }
  return undefined;
}

/** `{ hidden: from, visible: { ...to, transition } }` on a staggered child. */
function asStaggerChild(v: unknown) {
  if (!isRecord(v) || !keysAre(v, ['hidden', 'visible'])) throw new NotLiteral();
  const { hidden, visible } = v;
  if (!isRecord(hidden) || !isRecord(visible)) throw new NotLiteral();
  const { transition, ...to } = withoutCleanUp(visible) as Record<string, unknown>;
  const t = toTransition(transition);
  if (t.repeat !== undefined) throw new NotLiteral();
  return { from: hidden, to, transition: t.transition };
}

/**
 * A stagger parent's entrance: the trigger and viewport from the parent, the states and
 * timing from its children, which must all agree. Anything else is custom code.
 */
function readStaggerParent(
  tree: NextSourceTree,
  node: NextNode,
  props: OwnedProps,
  stagger: NonNullable<Animation['stagger']>,
): ReadResult {
  const { initial, animate, whileInView, viewport, transition } = props;
  const inView = whileInView === 'visible' && animate === undefined;
  const appear = animate === 'visible' && whileInView === undefined && viewport === undefined;
  if (initial !== 'hidden' || (!inView && !appear) || transition !== undefined) {
    return { effects: [], custom: true };
  }
  const children = staggerTargets(node);
  if (children.length === 0) return { effects: [], custom: true };
  let states: ReturnType<typeof asStaggerChild> | undefined;
  for (const child of children) {
    const own = child.name.startsWith('motion.') ? readOwned(tree, child) : null;
    if (!own || own.variants === undefined) return { effects: [], custom: true };
    if ([own.initial, own.animate, own.whileInView, own.viewport, own.transition].some(Boolean)) {
      return { effects: [], custom: true };
    }
    const found = asStaggerChild(own.variants);
    if (states && JSON.stringify(states) !== JSON.stringify(found)) {
      return { effects: [], custom: true };
    }
    states = found;
  }
  const view =
    inView && viewport !== undefined
      ? { viewport: { once: false, amount: 'some', ...(viewport as object) } }
      : {};
  const entrance = {
    trigger: inView ? 'inView' : 'appear',
    ...(Object.keys(states!.from).length > 0 ? { from: states!.from } : {}),
    to: states!.to,
    transition: states!.transition,
    ...view,
    stagger,
  } as Animation;
  return checked([entrance, ...readGestures(props)]);
}

// ---------------------------------------------------------------- writing

const eolOf = (code: string) => (code.includes('\r\n') ? '\r\n' : '\n');
const lineStart = (code: string, pos: number) => code.lastIndexOf('\n', pos - 1) + 1;

/**
 * Sets, replaces or removes one effect on an element.
 *
 * `animation` replaces the effect in its group: an element has one entrance (Appear or In
 * view) and one continuous effect (Loop), plus Hover and Press. `null` with a `trigger`
 * removes that effect; `null` alone removes them all.
 */
export function setAnimation(
  tree: NextSourceTree,
  node: NextNode,
  animation: Animation | null,
  trigger: Trigger | undefined,
): Splice[] | Rejection {
  if (node.kind === 'fragment') return reject('locked', 'A fragment cannot be animated');
  if (node.kind === 'component' && !node.name.startsWith('motion.')) {
    return reject(
      'unsupported',
      'Animating a component directly is not supported yet. Wrap it in a stack and animate that',
    );
  }
  // The element's own Motion props; a scroll effect lives on its wrapper (see scroll.ts).
  const current = readOwnAnimations(tree, node);
  if (current.custom) {
    return reject(
      'locked',
      'This element has hand-written animation code. Edit it in your code editor',
    );
  }
  if (animation?.trigger === 'scroll' || (animation === null && trigger === 'scroll')) {
    return reject('unsupported', 'Scroll effects are written by the scroll wrapper');
  }
  if (animation?.stagger && animation.trigger !== 'appear' && animation.trigger !== 'inView') {
    return reject('unsupported', 'Only Appear and In view effects can stagger children');
  }
  if (current.inStagger && animation && TRIGGER_GROUP[animation.trigger] !== 'gesture') {
    return reject(
      'unsupported',
      "This element is animated by its parent's stagger. Edit the effect on the parent",
    );
  }

  let effects: Animation[];
  if (animation === null) {
    effects = trigger ? current.effects.filter((e) => e.trigger !== trigger) : [];
  } else {
    const group = TRIGGER_GROUP[animation.trigger];
    const others = current.effects.filter((e) =>
      group === 'gesture' ? e.trigger !== animation.trigger : TRIGGER_GROUP[e.trigger] !== group,
    );
    // An entrance and a loop both drive `animate`; one element cannot carry both.
    const rival = others.find((e) => TRIGGER_GROUP[e.trigger] !== 'gesture' && group !== 'gesture');
    if (rival) {
      return reject(
        'unsupported',
        'An entrance and a loop cannot share one element. Wrap the element and put one of them on the wrapper',
      );
    }
    effects = [...others, animation];
  }

  const client = tree.isClient;
  const oldStagger = current.effects.find((e) => e.stagger);
  const newStagger = effects.find((e) => e.stagger);
  if (newStagger?.stagger?.from === 'center' && !client) {
    return reject(
      'unsupported',
      'Staggering from the center needs a client component. Add "use client" to this file, or stagger from the first or last child',
    );
  }

  // This element's own props; a staggered child keeps the variants its parent gave it.
  const parentStagger = current.inStagger
    ? readAnimations(tree, findParent(tree, node)!).effects.find((e) => e.stagger)
    : undefined;
  const own = { client, ...(parentStagger ? { staggerChild: parentStagger } : {}) };
  const edits: ElementEdit[] = [
    { node, before: motionProps(current.effects, own), after: motionProps(effects, own) },
  ];

  // The children a stagger animates get, or lose, their variants with it.
  if (oldStagger || newStagger) {
    const children = staggerTargets(node);
    if (newStagger && children.length === 0) {
      return reject(
        'unsupported',
        'Stagger animates the children of an element, and this one has none',
      );
    }
    for (const child of children) {
      const read = readAnimations(tree, child);
      if (newStagger) {
        if (child.kind !== 'host') {
          return reject(
            'unsupported',
            `<${child.name || 'Fragment'}> is a component. Wrap it in a stack so the stagger can animate the stack`,
          );
        }
        if (read.custom) {
          return reject(
            'locked',
            'A child has hand-written animation code. Edit it in your code editor',
          );
        }
        if (!read.inStagger && read.effects.some((e) => TRIGGER_GROUP[e.trigger] !== 'gesture')) {
          return reject(
            'unsupported',
            'A child has its own entrance or loop. Remove it before staggering',
          );
        }
      } else if (read.custom) {
        continue;
      }
      const gestures = read.effects.filter((e) => TRIGGER_GROUP[e.trigger] === 'gesture');
      const ctx = (s: Animation | undefined) => ({ client, ...(s ? { staggerChild: s } : {}) });
      edits.push({
        node: child,
        before: motionProps(read.effects, ctx(oldStagger)),
        after: motionProps(gestures, ctx(newStagger)),
      });
    }
  }

  const changed = edits.filter((e) => JSON.stringify(e.before) !== JSON.stringify(e.after));
  if (changed.length === 0) return [];
  const splices = changed.flatMap((e) => rewriteElement(tree, e.node, e.after));
  splices.push(...importSplices(tree, changed));
  return splices;
}

type ElementEdit = { node: NextNode; before: [string, string][]; after: [string, string][] };

/** Replaces an element's Motion props with `next`, renaming `section` <-> `motion.section`. */
function rewriteElement(tree: NextSourceTree, node: NextNode, next: [string, string][]): Splice[] {
  const { code } = tree;
  const eol = eolOf(code);
  const splices: Splice[] = [];

  // 1. Drop the props this module owns, each with the whitespace in front of it.
  const owned = (a: NextAttribute) => a.name !== null && OWNED.includes(a.name);
  node.attributes.forEach((attr, i) => {
    if (!owned(attr)) return;
    const previous = node.attributes[i - 1];
    splices.push({
      start: previous ? previous.range.end : node.attrInsertPos,
      end: attr.range.end,
      text: '',
    });
  });

  // 2. Write the new ones after the last prop that is not ours.
  if (next.length > 0) {
    const kept = node.attributes.filter((a) => !owned(a)).at(-1);
    const at = kept ? kept.range.end : node.attrInsertPos;
    const ownLine =
      kept !== undefined &&
      code.slice(lineStart(code, kept.range.start), kept.range.start).trim() === '';
    const gap = ownLine
      ? eol + code.slice(lineStart(code, kept.range.start), kept.range.start)
      : ' ';
    // A plain state name is written as a JSX string: `initial="hidden"`.
    const attr = ([name, value]: [string, string]) =>
      /^"[a-z]+"$/.test(value) ? `${name}=${value}` : `${name}={${value}}`;
    splices.push({ start: at, end: at, text: next.map((p) => gap + attr(p)).join('') });
  }

  // 3. section <-> motion.section
  const isMotion = node.name.startsWith('motion.');
  const rename =
    next.length > 0 && !isMotion
      ? `motion.${node.name}`
      : next.length === 0 && isMotion
        ? node.name.slice(7)
        : null;
  if (rename) {
    splices.push({ ...node.openingNameRange, text: rename });
    if (node.closingNameRange) splices.push({ ...node.closingNameRange, text: rename });
  }
  return splices;
}

const MOTION_IMPORT =
  /^import (?:\* as motion|\{ motion(, stagger)? \}) from (["'])(motion\/react-client|motion\/react|framer-motion)\2;?[ \t]*\r?\n/m;

/**
 * The imports: `motion` is added with the first animated element in a file and removed with
 * the last; in client files `stagger` joins it while any `stagger()` is written.
 */
function importSplices(tree: NextSourceTree, edits: ElementEdit[]): Splice[] {
  const { code } = tree;
  const eol = eolOf(code);
  const edited = new Set(edits.map((e) => e.node));
  const motionAfter =
    edits.some((e) => e.after.length > 0) ||
    [...allNodes(tree)].some((n) => !edited.has(n) && n.name.startsWith('motion.'));
  const writesCall = (props: [string, string][]) => props.some(([, v]) => v.includes('stagger('));
  const callsBefore = (code.match(/\bstagger\(/g) ?? []).length;
  const callsAfter =
    callsBefore -
    edits.filter((e) => writesCall(e.before)).length +
    edits.filter((e) => writesCall(e.after)).length;
  const hasStagger = tree.importMap.get('stagger')?.imported === 'stagger';
  const found = MOTION_IMPORT.exec(code);

  if (motionAfter && !tree.imports.has('motion')) {
    // The file's own imports decide; a file with none follows the project's formatter.
    const quote = /^import[^'"\n]*'/m.test(code)
      ? "'"
      : tree.hasImports
        ? '"'
        : (tree.preferredQuote ?? '"');
    const semi = tree.hasImports && code[tree.importInsertPos - 1] !== ';' ? '' : ';';
    const names = callsAfter > 0 && !hasStagger ? 'motion, stagger' : 'motion';
    // A Server Component stays one: `motion/react-client` needs no "use client".
    const line = tree.isClient
      ? `import { ${names} } from ${quote}motion/react${quote}${semi}`
      : `import * as motion from ${quote}motion/react-client${quote}${semi}`;
    const pos = tree.importInsertPos;
    return [
      {
        start: pos,
        end: pos,
        text: pos === 0 ? line + eol + eol : eol + (tree.hasImports ? '' : eol) + line,
      },
    ];
  }
  if (!motionAfter && tree.imports.has('motion')) {
    if (!found) return [];
    let end = found.index + found[0].length;
    // An import with a blank line on both sides (or the top of the file above it) takes one
    // of them with it, so no double blank line is left behind.
    const blankAbove = found.index === 0 || code.slice(0, found.index).endsWith(eol + eol);
    if (blankAbove && code.startsWith(eol, end)) end += eol.length;
    return [{ start: found.index, end, text: '' }];
  }
  // `motion` stays imported; `stagger` follows the calls.
  if (!found || found[3] === 'motion/react-client' || !found[0].includes('{')) return [];
  const braces = found.index + found[0].indexOf('{');
  const close = found.index + found[0].indexOf('}') + 1;
  if (callsAfter > 0 && !hasStagger) {
    return [{ start: braces, end: close, text: '{ motion, stagger }' }];
  }
  if (callsAfter === 0 && found[1]) return [{ start: braces, end: close, text: '{ motion }' }];
  return [];
}
