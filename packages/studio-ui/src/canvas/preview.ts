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

function play(motion: FrameMotion, el: HTMLElement, effect: Animation): void {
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

/** Replays `effect` on every rendered copy of the element with this ID, in every frame. */
export function replay(id: string, effect: Animation): boolean {
  let played = false;
  for (const frame of Array.from(document.querySelectorAll('iframe'))) {
    const doc = frame.contentDocument;
    const motion = (frame.contentWindow as unknown as { Motion?: FrameMotion } | null)?.Motion;
    if (!doc || !motion) continue;
    doc.querySelectorAll(`[data-os="${id}"]`).forEach((el) => {
      play(motion, el as HTMLElement, effect);
      played = true;
    });
  }
  return played;
}
