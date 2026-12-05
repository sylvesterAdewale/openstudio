import type { Animation } from '@openstudio/core';
import type { View } from './coords.js';
import { replay, showStart } from './preview.js';

/**
 * "Scroll test" for In view effects (task 2.16). In the studio a frame is as tall as its
 * page, so a page never scrolls inside it: everything is always "in view". The scroll is
 * played on the canvas instead. The element starts just below the visible canvas, in the
 * state a visitor sees before it arrives, and glides up to the middle; the effect fires the
 * moment the visible share of the element reaches the effect's own `viewport.amount`, as a
 * visitor's browser would fire it.
 */

const GLIDE_MS = 1400;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** How much of the element must show: `some` is any of it, `all` the whole of it. */
function threshold(effect: Animation): number {
  const amount = effect.viewport?.amount ?? 'some';
  if (amount === 'some') return 0.001;
  if (amount === 'all') return 1;
  return Math.max(0.001, amount);
}

export function scrollTest(
  id: string,
  effect: Animation,
  getView: () => View,
  setView: (view: View) => void,
): boolean {
  const frame = document.querySelector<HTMLIFrameElement>('iframe[data-frame]');
  const canvas = document.querySelector('[data-canvas]')?.getBoundingClientRect();
  const el = frame?.contentDocument?.querySelector(`[data-os="${id}"]`);
  if (!frame || !canvas || !el) return false;
  const box = el.getBoundingClientRect();
  const { zoom, pan } = getView();
  const height = box.height * zoom;
  // Start: the element's top just below the bottom of the canvas. End: centred.
  const startY = canvas.height + 8 - box.top * zoom;
  const endY = canvas.height / 2 - (box.top + box.height / 2) * zoom;
  // An element taller than the canvas can never show "all" of itself.
  const need = Math.min(threshold(effect), canvas.height / Math.max(1, height));

  if (!showStart(id, effect)) return false;
  setView({ zoom, pan: { x: pan.x, y: startY } });
  const began = performance.now();
  let fired = false;
  const tick = () => {
    const t = Math.min(1, (performance.now() - began) / GLIDE_MS);
    const y = startY + (endY - startY) * ease(t);
    setView({ zoom, pan: { x: pan.x, y } });
    // The visible share of the element in the canvas, as an IntersectionObserver measures it:
    // the box as drawn now, start-state offset included, and where the frame is on screen
    // now, not where the pan just asked for, which is drawn a frame or two later.
    const f = frame.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const top = f.top + r.top * zoom - canvas.top;
    const h = r.height * zoom;
    const shown = Math.max(0, Math.min(canvas.height, top + h) - Math.max(0, top));
    if (!fired && shown / Math.max(1, h) >= need) {
      fired = true;
      replay(id, effect);
    }
    if (t < 1) requestAnimationFrame(tick);
    else if (!fired) replay(id, effect);
  };
  requestAnimationFrame(tick);
  return true;
}
