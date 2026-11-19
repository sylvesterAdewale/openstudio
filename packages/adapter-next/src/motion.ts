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
import { allNodes, type NextAttribute, type NextNode, type NextSourceTree } from './parse.js';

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
  'whileHover',
  'whileTap',
  'transition',
];
/** Props that mean the element is animated in ways the IR cannot describe. */
const FOREIGN = new Set([
  'variants',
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

export type ReadResult = { effects: Animation[]; custom: boolean };

// ---------------------------------------------------------------- printing

const num = (n: number) => (n === Infinity ? 'Infinity' : String(Number(n.toFixed(3))));
const str = (s: string) => JSON.stringify(s);
const obj = (entries: [string, string][]) =>
  entries.length === 0 ? '{}' : `{ ${entries.map(([k, v]) => `${k}: ${v}`).join(', ')} }`;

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

/** The Motion props for a set of effects, as `[name, expression]` in writing order. */
export function motionProps(effects: readonly Animation[]): [string, string][] {
  const find = (...triggers: Trigger[]) => effects.find((e) => triggers.includes(e.trigger));
  const entrance = find('appear', 'inView');
  const loop = find('loop');
  const hover = find('hover');
  const press = find('press');
  const base = entrance ?? loop;
  const out: [string, string][] = [];

  if (base?.from) out.push(['initial', obj(keyframeEntries(base.from))]);
  if (entrance?.trigger === 'appear' || loop) out.push(['animate', obj(keyframeEntries(base!.to))]);
  if (entrance?.trigger === 'inView') {
    out.push(['whileInView', obj(keyframeEntries(entrance.to))]);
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
  if (entrance) out.push(['transition', obj(transitionEntries(entrance.transition!))]);
  else if (loop) {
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
export function literal(node: AnyNode): unknown {
  switch (node.type) {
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
      const value = literal(node.argument);
      if (node.operator === '-' && typeof value === 'number') return -value;
      throw new NotLiteral();
    }
    case 'TemplateLiteral':
      if (node.expressions.length === 0) return node.quasis[0]!.value.cooked;
      throw new NotLiteral();
    case 'ArrayExpression':
      return node.elements.map((el) => {
        if (!el || el.type === 'SpreadElement') throw new NotLiteral();
        return literal(el);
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
        out[key] = literal(prop.value);
      }
      return out;
    }
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'ParenthesizedExpression':
      return literal(node.expression);
    default:
      throw new NotLiteral();
  }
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
  if (!node.name.startsWith('motion.')) return { effects: [], custom: false };
  const named = (name: string) => node.attributes.find((a) => a.name === name);
  if (node.attributes.some((a) => a.name === null || (a.name !== null && FOREIGN.has(a.name)))) {
    return { effects: [], custom: true };
  }

  try {
    const value = (attr: NextAttribute | undefined): unknown => {
      if (!attr) return undefined;
      if (attr.value?.kind !== 'expression') throw new NotLiteral();
      const text = tree.code.slice(attr.value.range.start + 1, attr.value.range.end - 1);
      return literal(parseExpression(text, { plugins: ['typescript', 'jsx'] }));
    };
    const [initial, animate, whileInView, viewport, whileHover, whileTap, transition] = OWNED.map(
      (n) => value(named(n)),
    );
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
        to: whileInView,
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
          to: animate,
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

    for (const [trigger, gesture] of [
      ['hover', whileHover],
      ['press', whileTap],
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

    // The schema is the last word on what the IR can hold (unknown keyframe keys, etc.).
    const checked = effects.map((e) => AnimationSchema.safeParse(e));
    if (checked.some((c) => !c.success)) return { effects: [], custom: true };
    return { effects: checked.map((c) => c.data!), custom: false };
  } catch {
    return { effects: [], custom: true };
  }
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
  const current = readAnimations(tree, node);
  if (current.custom) {
    return reject(
      'locked',
      'This element has hand-written animation code. Edit it in your code editor',
    );
  }
  if (animation?.trigger === 'scroll' || animation?.stagger) {
    return reject('unsupported', 'Scroll-linked and staggered effects are not built yet');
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

  const next = motionProps(effects);
  const before = motionProps(current.effects);
  if (JSON.stringify(next) === JSON.stringify(before)) return [];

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
    splices.push({
      start: at,
      end: at,
      text: next.map(([name, value]) => `${gap}${name}={${value}}`).join(''),
    });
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

  // 4. The import: added with the first animation in a file, removed with the last.
  if (next.length > 0 && !tree.imports.has('motion')) {
    const quote = /^import[^'"\n]*'/m.test(code) ? "'" : '"';
    const semi = tree.hasImports && code[tree.importInsertPos - 1] !== ';' ? '' : ';';
    // A Server Component stays one: `motion/react-client` needs no "use client".
    const line = tree.isClient
      ? `import { motion } from ${quote}motion/react${quote}${semi}`
      : `import * as motion from ${quote}motion/react-client${quote}${semi}`;
    const pos = tree.importInsertPos;
    splices.push({
      start: pos,
      end: pos,
      text: pos === 0 ? line + eol + eol : eol + (tree.hasImports ? '' : eol) + line,
    });
  } else if (next.length === 0 && isMotion) {
    const stillUsed = [...allNodes(tree)].some((n) => n !== node && n.name.startsWith('motion.'));
    const found =
      /^import (?:\* as motion|\{ motion \}) from (["'])(?:motion\/react-client|motion\/react|framer-motion)\1;?[ \t]*\r?\n/m.exec(
        code,
      );
    if (!stillUsed && found) {
      let end = found.index + found[0].length;
      // An import that had the top of the file to itself takes its blank line with it.
      if (found.index === 0 && code.startsWith(eol, end)) end += eol.length;
      splices.push({ start: found.index, end, text: '' });
    }
  }
  return splices;
}
