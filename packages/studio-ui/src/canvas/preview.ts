import { motionTransition, staggerDelay, type Animation } from '@openstudio/core';

/**
 * Live preview: replays an effect on the real element in each frame, so what is seen is
 * what the page will do.
 *
 * It runs the FRAME's own copy of Motion (the project's version, loaded into the frame by
 * the engine), never the studio window's: an element from another frame is not an
 * `Element` to code in this window, and Motion would animate it as a plain object
 * (ADR-004). Timing comes from `motionTransition`, the same function the generated code is
 * checked against.
 */

type Controls = PromiseLike<unknown> & { stop?: () => void };
type FrameMotion = {
  animate(el: Element, keyframes: object, options?: object): Controls;
};

const SCRIPT_ID = 'openstudio-preview-motion';
/** The computed properties an effect can change; used to put the element back as it looked. */
const VISUAL = [
  'opacity',
  'transform',
  'filter',
  'backgroundColor',
  'color',
  'borderRadius',
  'boxShadow',
  'backgroundPosition',
] as const;
type Before = { inline: string; looked: Record<(typeof VISUAL)[number], string> };

const saved = new WeakMap<Element, Before>();
const running = new WeakMap<Element, Controls>();

/** Loads Motion into a frame once. Called whenever a frame's document (re)loads. */
export function ensureMotion(doc: Document): void {
  if (doc.getElementById(SCRIPT_ID)) return;
  const script = doc.createElement('script');
  script.id = SCRIPT_ID;
  script.src = '/__openstudio/preview/motion.js';
  doc.head.append(script);
}

function snapshot(el: HTMLElement): Before {
  const computed = el.ownerDocument.defaultView!.getComputedStyle(el);
  const looked = {} as Before['looked'];
  for (const prop of VISUAL) looked[prop] = computed[prop];
  return { inline: el.style.cssText, looked };
}

/**
 * Puts the element back exactly as it looked before the preview.
 *
 * Restoring the inline style alone is not enough. An element that Motion has already
 * animated in often keeps its hidden starting state in its inline style and shows its end
 * state through the finished animation, which the preview has just replaced. So after
 * restoring the inline style, any property that no longer matches how the element looked
 * is pinned to that look.
 */
function restore(el: HTMLElement, before: Before): void {
  el.style.cssText = before.inline;
  const computed = el.ownerDocument.defaultView!.getComputedStyle(el);
  for (const prop of VISUAL) {
    if (computed[prop] !== before.looked[prop]) el.style[prop] = before.looked[prop];
  }
}

/** Elements held in a hover or press state ("Hold state", task 2.16), until released. */
const held = new WeakSet<Element>();
const INSTANT = { type: 'tween', duration: 0, ease: 'linear' } as const;
/** The inline styles a hold animation left on its element once it arrived. */
const pinned = new WeakMap<Element, Record<(typeof VISUAL)[number], string>>();
/** When a hold animation should have ended by, with some slack. */
const holdDeadline = new WeakMap<Element, number>();
/** The held effect per element ID, so the hold can be put back when the page drops it. */
const holds = new Map<string, Animation>();
let watcher: ReturnType<typeof setInterval> | undefined;

function play(motion: FrameMotion, el: HTMLElement, effect: Animation, keep = false): void {
  // A scroll effect moves its ScrollEffect wrapper with the scroll position. The preview
  // plays the whole scroll range on the wrapper in a second and a half.
  if (effect.trigger === 'scroll') {
    const wrapper = el.parentElement;
    if (!wrapper) return;
    play(motion, wrapper, {
      trigger: 'appear',
      ...(effect.from ? { from: effect.from } : {}),
      to: effect.to,
      transition: { type: 'tween', duration: 1.5, ease: 'linear' },
    });
    return;
  }
  // A stagger animates the children, each one later than the last, exactly as the page will.
  if (effect.stagger && effect.transition) {
    const { stagger, ...rest } = effect;
    const children = Array.from(el.children) as HTMLElement[];
    children.forEach((child, i) => {
      const delay = (effect.transition!.delay ?? 0) + staggerDelay(i, children.length, stagger);
      play(motion, child, { ...rest, transition: { ...effect.transition!, delay } } as Animation);
    });
    return;
  }
  running.get(el)?.stop?.();
  if (!saved.has(el)) saved.set(el, snapshot(el));

  // Give Motion both ends of each value. Jumping to the start state and then animating in
  // the same instant does not work: the animation reads the element before the jump lands
  // and plays from where it already is, which shows nothing.
  const from = (effect.from ?? {}) as Record<string, string | number>;
  const keyframes = Object.fromEntries(
    Object.entries(effect.to).map(([key, end]) => [key, key in from ? [from[key], end] : end]),
  );
  const options = effect.transition ? motionTransition(effect) : {};
  // A loop would never end; two passes show its shape.
  const controls = motion.animate(el, keyframes, {
    ...options,
    ...(effect.trigger === 'loop' ? { repeat: 1 } : {}),
  });
  running.set(el, controls);
  // Held: the state stays on the element until it is released. Once this animation has had
  // its length, the watcher keeps putting the exact state back (see keepHolds).
  if (keep) {
    held.add(el);
    pinned.delete(el);
    const t = effect.transition;
    const seconds = (t?.duration ?? 1) + (t?.delay ?? 0);
    holdDeadline.set(el, performance.now() + seconds * 1000 + 500);
    // Once it has arrived, the styles this animation wrote are the held state.
    Promise.resolve(controls).then(
      () => {
        if (running.get(el) !== controls) return;
        const pin = {} as Record<(typeof VISUAL)[number], string>;
        for (const prop of VISUAL) pin[prop] = el.style[prop];
        pinned.set(el, pin);
      },
      () => undefined,
    );
    return;
  }
  held.delete(el);

  const finish = () => {
    // A newer preview on this element owns it now.
    if (running.get(el) !== controls) return;
    const before = saved.get(el);
    saved.delete(el);
    running.delete(el);
    if (before) restore(el, before);
  };
  // Gestures hold their end state briefly so it can be seen.
  const hold = effect.trigger === 'hover' || effect.trigger === 'press' ? 500 : 150;
  Promise.resolve(controls).then(
    () => setTimeout(finish, hold),
    () => finish(),
  );
}

/** Every rendered copy of the element with this ID, in every frame, with that frame's Motion. */
function copiesOf(id: string): { motion: FrameMotion; el: HTMLElement }[] {
  const out: { motion: FrameMotion; el: HTMLElement }[] = [];
  for (const frame of Array.from(document.querySelectorAll('iframe'))) {
    const doc = frame.contentDocument;
    const motion = (frame.contentWindow as unknown as { Motion?: FrameMotion } | null)?.Motion;
    if (!doc || !motion) continue;
    doc
      .querySelectorAll(`[data-os="${id}"]`)
      .forEach((el) => out.push({ motion, el: el as HTMLElement }));
  }
  return out;
}

/** Replays `effect` on every rendered copy of the element with this ID, in every frame. */
export function replay(id: string, effect: Animation): boolean {
  const copies = copiesOf(id);
  for (const { motion, el } of copies) play(motion, el, effect);
  return copies.length > 0;
}

/**
 * "Hold state" (task 2.16): shows a hover or press state on the element and keeps it there,
 * so it can be looked at and edited. Calling it again with the edited effect moves the held
 * state; `releaseHold` puts the element back as it looked.
 */
export function holdState(id: string, effect: Animation): boolean {
  const shown = { ...effect, trigger: 'appear', from: undefined } as Animation;
  const copies = copiesOf(id);
  for (const { motion, el } of copies) play(motion, el, shown, true);
  // Kept even when no frame can show it yet (one reloading after a file write, before its
  // Motion has loaded): the watcher puts it on as soon as the element is there.
  holds.set(id, shown);
  watcher ??= setInterval(keepHolds, 250);
  return copies.length > 0;
}

/**
 * The page can drop a held state: a re-render after a file write lets Motion put the
 * element's values back, and a reload replaces the element. Put the hold back at once.
 */
function keepHolds(): void {
  for (const [id, effect] of holds) {
    for (const { motion, el } of copiesOf(id)) {
      // A copy that is new (the frame reloaded) gets the hold played onto it.
      if (!held.has(el)) {
        play(motion, el, effect, true);
        continue;
      }
      // Arrived: write its styles back wherever something changed them. The page runs its
      // own Motion on the same element, and a re-render after a file write lets that one put
      // the element back at rest. Playing the hold again through the preview's Motion does
      // nothing then: it believes the element is still held (found by the hold trace).
      const pin = pinned.get(el);
      if (pin) {
        for (const prop of VISUAL) if (el.style[prop] !== pin[prop]) el.style[prop] = pin[prop];
        continue;
      }
      // Not arrived, long after it should have: play the state again, at once.
      if (performance.now() > (holdDeadline.get(el) ?? 0)) {
        play(motion, el, { ...effect, transition: INSTANT }, true);
      }
    }
  }
}

/**
 * An element's ID moves with the file (it is its offset in the source), so a hold follows it
 * there; otherwise the watcher would look for the old ID and find nothing.
 */
export function moveHold(from: string, to: string): void {
  const effect = holds.get(from);
  if (!effect || from === to) return;
  holds.delete(from);
  holds.set(to, effect);
}

export function releaseHold(id: string): void {
  holds.delete(id);
  if (holds.size === 0 && watcher !== undefined) {
    clearInterval(watcher);
    watcher = undefined;
  }
  for (const { el } of copiesOf(id)) {
    if (!held.has(el)) continue;
    held.delete(el);
    running.get(el)?.stop?.();
    running.delete(el);
    const before = saved.get(el);
    saved.delete(el);
    if (before) restore(el, before);
  }
}

/**
 * Shows an effect's start state on the element and keeps it, for the Scroll test: the
 * element waits below the view in the state a visitor sees before it scrolls into view.
 */
export function showStart(id: string, effect: Animation): boolean {
  const copies = copiesOf(id);
  for (const { motion, el } of copies) {
    play(
      motion,
      el,
      {
        trigger: 'appear',
        to: effect.from ?? {},
        transition: INSTANT,
      } as Animation,
      true,
    );
  }
  return copies.length > 0;
}
