/**
 * Canvas coordinates. Three spaces are involved:
 *   frame  - CSS pixels inside one app iframe (what getBoundingClientRect returns there)
 *   world  - the unscaled canvas, where each frame sits at a fixed origin
 *   screen - pixels inside the canvas element, after pan and zoom
 * Every conversion goes through this file.
 */

export type Point = { x: number; y: number };
export type Box = { x: number; y: number; width: number; height: number };
export type View = { pan: Point; zoom: number };

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 4;

export function worldToScreen(point: Point, view: View): Point {
  return { x: view.pan.x + point.x * view.zoom, y: view.pan.y + point.y * view.zoom };
}

export function screenToWorld(point: Point, view: View): Point {
  return { x: (point.x - view.pan.x) / view.zoom, y: (point.y - view.pan.y) / view.zoom };
}

/** A rect measured inside a frame, as a box on screen: `screen = pan + (origin + rect) * z`. */
export function frameToScreen(rect: Box, frameOrigin: Point, view: View): Box {
  const topLeft = worldToScreen({ x: frameOrigin.x + rect.x, y: frameOrigin.y + rect.y }, view);
  return { ...topLeft, width: rect.width * view.zoom, height: rect.height * view.zoom };
}

/** Zooms by `factor` while keeping the world point under `anchor` (screen) where it is. */
export function zoomAt(view: View, anchor: Point, factor: number): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom * factor));
  const world = screenToWorld(anchor, view);
  return { zoom, pan: { x: anchor.x - world.x * zoom, y: anchor.y - world.y * zoom } };
}

/** The view that fits `content` (world) inside a viewport, with a margin, centred. */
export function fit(content: Box, viewport: { width: number; height: number }, margin = 48): View {
  const zoom = Math.min(
    MAX_ZOOM,
    Math.max(
      MIN_ZOOM,
      Math.min(
        (viewport.width - margin * 2) / content.width,
        (viewport.height - margin * 2) / content.height,
      ),
    ),
  );
  return {
    zoom,
    pan: {
      x: (viewport.width - content.width * zoom) / 2 - content.x * zoom,
      y: margin - content.y * zoom,
    },
  };
}
