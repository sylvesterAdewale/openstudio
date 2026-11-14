import { describe, expect, it } from 'vitest';
import {
  fit,
  frameToScreen,
  MAX_ZOOM,
  MIN_ZOOM,
  screenToWorld,
  worldToScreen,
  zoomAt,
} from './coords.js';

const view = { pan: { x: 100, y: 40 }, zoom: 0.5 };

describe('coords', () => {
  it('converts a frame rect to screen: pan + (origin + rect) * zoom', () => {
    const box = frameToScreen({ x: 20, y: 300, width: 400, height: 80 }, { x: 1560, y: 0 }, view);
    expect(box).toEqual({ x: 100 + (1560 + 20) * 0.5, y: 40 + 300 * 0.5, width: 200, height: 40 });
  });

  it('round-trips between world and screen', () => {
    const world = { x: 812.5, y: -40 };
    const back = screenToWorld(worldToScreen(world, view), view);
    expect(back.x).toBeCloseTo(world.x);
    expect(back.y).toBeCloseTo(world.y);
  });

  it('keeps the point under the cursor fixed while zooming', () => {
    const anchor = { x: 333, y: 222 };
    const before = screenToWorld(anchor, view);
    const zoomed = zoomAt(view, anchor, 1.7);
    expect(zoomed.zoom).toBeCloseTo(0.85);
    const after = screenToWorld(anchor, zoomed);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('clamps zoom', () => {
    expect(zoomAt(view, { x: 0, y: 0 }, 1000).zoom).toBe(MAX_ZOOM);
    expect(zoomAt(view, { x: 0, y: 0 }, 0.0001).zoom).toBe(MIN_ZOOM);
  });

  it('fits content into the viewport, centred horizontally', () => {
    const content = { x: 0, y: 0, width: 2838, height: 900 };
    const fitted = fit(content, { width: 1000, height: 700 }, 50);
    expect(fitted.zoom).toBeCloseTo(900 / 2838);
    const left = worldToScreen({ x: 0, y: 0 }, fitted);
    const right = worldToScreen({ x: 2838, y: 0 }, fitted);
    expect(left.x).toBeCloseTo(50);
    expect(right.x).toBeCloseTo(950);
    expect(left.y).toBe(50);
  });
});
