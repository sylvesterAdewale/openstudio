import type { OutlineNode } from '@openstudio/engine';
import { resolveStaticInstance } from '@openstudio/next/dom';
import { locate, useStudio, type Located } from '../store.js';
import type { Box, Point } from './coords.js';

/** Where a drag would land. `line` is in the frame's own pixels. */
export type Drop = { parentId: string; index: number; line: Box; position: number };
/** What the previous pointer position resolved to, for hysteresis. */
export type DropMemory = { parentId: string; position: number };

/** How close to a container's edge the pointer must be to mean "next to it", not "inside it". */
const EDGE = 10;
/** The pointer must travel this far past a midpoint before the drop position changes. */
const HYSTERESIS = 4;

const idOf = (el: Element | null | undefined) => el?.getAttribute('data-os') ?? null;
const hostAbove = (el: Element | null | undefined) =>
  el?.parentElement?.closest('[data-os]') ?? null;

function isWithin(ancestor: OutlineNode, id: string): boolean {
  return ancestor.id === id || ancestor.children.some((child) => isWithin(child, id));
}

/**
 * The node a press on `el` would drag. A component's root element cannot move, so a press
 * on it drags the component instance that rendered it instead (`<Counter />`, not the
 * `<button>` inside Counter.tsx). Returns the reason when nothing here can move.
 */
export function draggableAt(el: Element): { id: string } | { reason: string } {
  const { files, instances } = useStudio.getState();
  const host = el.closest('[data-os]');
  const direct = host ? locate(files, idOf(host)!) : undefined;
  if (direct?.node.editability.structure) return { id: direct.node.id };
  const instanceId = resolveStaticInstance(el, instances);
  const instance = instanceId ? locate(files, instanceId) : undefined;
  if (instance?.node.editability.structure) return { id: instance.node.id };
  switch ((instance ?? direct)?.node.editability.reason) {
    case 'map':
      return { reason: 'List items come from data, so they cannot be moved one by one' };
    case 'conditional':
      return { reason: 'This element is inside a conditional, so it cannot be moved' };
    default:
      return { reason: 'This element cannot be moved here. Try moving it in Layers' };
  }
}

/** The rendered element of each movable child of `parent`, in source order, minus `skip`. */
function renderedChildren(container: Element, parent: OutlineNode, skip: string) {
  const { instances } = useStudio.getState();
  // Component children have no element of their own: find the root elements they render.
  const rootsOf = new Map<string, Set<string>>();
  for (const [hostId, sites] of Object.entries(instances)) {
    for (const site of sites) {
      if (!rootsOf.has(site.instance)) rootsOf.set(site.instance, new Set());
      rootsOf.get(site.instance)!.add(hostId);
    }
  }
  const all = Array.from(container.querySelectorAll('[data-os]'));
  const taken = new Map<string, number>();
  const out: { node: OutlineNode; rect: DOMRect }[] = [];
  for (const child of parent.children) {
    if (!child.editability.structure) continue;
    let el: Element | undefined;
    if (child.kind === 'host') {
      el = all.find((e) => idOf(e) === child.id);
    } else if (child.kind === 'component') {
      const roots = rootsOf.get(child.id);
      if (roots) {
        // The same component twice renders the same root ID twice: match by order.
        const key = [...roots].sort().join(',');
        const nth = taken.get(key) ?? 0;
        taken.set(key, nth + 1);
        el = all.filter((e) => roots.has(idOf(e)!))[nth];
      }
    }
    if (el && child.id !== skip) out.push({ node: child, rect: el.getBoundingClientRect() });
  }
  return out;
}

type Axis = 'vertical' | 'horizontal' | 'grid';
function axisOf(container: Element): Axis {
  const style = container.ownerDocument.defaultView!.getComputedStyle(container);
  if (style.display.includes('grid')) return 'grid';
  if (style.display.includes('flex')) {
    return style.flexDirection.startsWith('row') ? 'horizontal' : 'vertical';
  }
  return 'vertical';
}

/**
 * Works out where the dragged node would land for a pointer at `point` (frame pixels).
 *
 * 1. Container: the element under the pointer, or its parent when the pointer is at its edge.
 * 2. Axis: from the container's computed layout (flex direction, grid, otherwise vertical).
 * 3. Position: before the first child whose midpoint lies past the pointer, else at the end.
 */
export function computeDrop(
  doc: Document,
  point: Point,
  draggedId: string,
  memory: DropMemory | undefined,
): Drop | null {
  const { files } = useStudio.getState();
  const dragged = locate(files, draggedId);
  if (!dragged) return null;

  const valid = (found: Located | undefined): found is Located =>
    !!found &&
    found.node.kind === 'host' &&
    found.file.fileId === dragged.file.fileId &&
    !isWithin(dragged.node, found.node.id);

  let el = doc.elementFromPoint(point.x, point.y)?.closest('[data-os]') ?? null;
  let found = el ? locate(files, idOf(el)!) : undefined;
  while (el && !valid(found)) {
    el = hostAbove(el);
    found = el ? locate(files, idOf(el)!) : undefined;
  }
  if (!el || !valid(found)) return null;

  // At the edge of an element the intent is "beside it" in its parent, not "inside it".
  // Keep stepping out while that holds: the top pixel of a card in a grid in a page is the
  // top edge of the card, of the grid, and so a position in the page.
  for (;;) {
    const outer = hostAbove(el);
    const outerFound = outer ? locate(files, idOf(outer)!) : undefined;
    if (!outer || !valid(outerFound) || !outerFound.node.children.includes(found.node)) break;
    const r = el.getBoundingClientRect();
    const near =
      axisOf(outer) === 'horizontal'
        ? point.x - r.left < EDGE || r.right - point.x < EDGE
        : point.y - r.top < EDGE || r.bottom - point.y < EDGE;
    if (!near) break;
    el = outer;
    found = outerFound;
  }

  const parent = found.node;
  const axis = axisOf(el);
  const items = renderedChildren(el, parent, draggedId);
  const sticky = memory?.parentId === parent.id ? memory.position : undefined;

  let position = items.length;
  for (let i = 0; i < items.length; i++) {
    const r = items[i]!.rect;
    // Already before this child: it takes HYSTERESIS extra pixels to pass it, and back.
    const bias = sticky === undefined ? 0 : sticky <= i ? HYSTERESIS : -HYSTERESIS;
    const before =
      axis === 'horizontal'
        ? point.x < r.left + r.width / 2 + bias
        : axis === 'vertical'
          ? point.y < r.top + r.height / 2 + bias
          : point.y < r.top || (point.y <= r.bottom && point.x < r.left + r.width / 2 + bias);
    if (before) {
      position = i;
      break;
    }
  }

  // Indexes count the parent's children without the dragged node (see the move op).
  const sameParent = dragged.parent?.id === parent.id;
  const draggedSlot = sameParent ? dragged.node.jsxPath.at(-1)! : Infinity;
  const beforeNode = items[position]?.node;
  let index: number;
  if (beforeNode) {
    const slot = beforeNode.jsxPath.at(-1)!;
    index = draggedSlot < slot ? slot - 1 : slot;
  } else {
    const last = items.at(-1)?.node;
    const lastSlot = last ? last.jsxPath.at(-1)! : -1;
    index = last
      ? draggedSlot < lastSlot
        ? lastSlot
        : lastSlot + 1
      : parent.slots - (sameParent ? 1 : 0);
  }

  const box = el.getBoundingClientRect();
  const next = items[position]?.rect;
  const prev = items[position - 1]?.rect;
  const T = 3;
  let line: Box;
  if (axis === 'vertical') {
    const y =
      next && prev
        ? (prev.bottom + next.top) / 2
        : next
          ? next.top
          : prev
            ? prev.bottom
            : box.top + 8;
    line = { x: box.left, y: y - T / 2, width: box.width, height: T };
  } else {
    const x =
      next && prev && axis === 'horizontal'
        ? (prev.right + next.left) / 2
        : next
          ? next.left
          : prev
            ? prev.right
            : box.left + 8;
    const ref = next ?? prev ?? box;
    line = { x: x - T / 2, y: ref.top, width: T, height: ref.height };
  }
  return { parentId: parent.id, index, line, position };
}
