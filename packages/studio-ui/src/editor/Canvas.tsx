import { ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { fit, frameToScreen, zoomAt, type Box, type Point } from '../canvas/coords.js';
import { computeDrop, draggableAt, type Drop, type DropMemory } from '../canvas/drag.js';
import { ensureMotion } from '../canvas/preview.js';
import { locate, useStudio, type Breakpoint } from '../store.js';
import { cx } from '../ui.js';

/** Frames sit side by side in world space. Widths will come from the Tailwind config (1.23). */
const GAP = 120;
export const FRAMES: { id: Breakpoint; label: string; width: number; x: number }[] = [
  { id: 'desktop', label: 'Desktop', width: 1440, x: 0 },
  { id: 'tablet', label: 'Tablet', width: 768, x: 1440 + GAP },
  { id: 'phone', label: 'Phone', width: 390, x: 1440 + GAP + 768 + GAP },
];
const WORLD_WIDTH = 1440 + GAP + 768 + GAP + 390;
const LABEL_HEIGHT = 28;

type Outline = Box & { key: string; kind: 'hover' | 'selected'; label?: string };

/**
 * The canvas: the running app in one same-origin iframe per breakpoint, panned and zoomed
 * as a whole, with hover and selection boxes drawn in a layer above the frames.
 */
export function Canvas() {
  const route = useStudio((s) => s.route);
  const view = useStudio((s) => s.view);
  const breakpoint = useStudio((s) => s.breakpoint);
  const container = useRef<HTMLDivElement>(null);
  const frames = useRef(new Map<Breakpoint, HTMLIFrameElement>());
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [outlines, setOutlines] = useState<Outline[]>([]);
  /** Where the element being dragged would land, and in which frame. */
  const [drop, setDrop] = useState<(Drop & { frameX: number }) | null>(null);
  const dropRef = useRef<Drop | null>(null);

  /** Wheel pans; with Ctrl or Cmd it zooms around the pointer. `at` is in canvas pixels. */
  const onWheel = useRef((event: WheelEvent, at: Point) => {
    event.preventDefault();
    const { view: current, setView } = useStudio.getState();
    if (event.ctrlKey || event.metaKey) {
      setView(zoomAt(current, at, Math.exp(-event.deltaY * 0.0015)));
    } else {
      setView({
        zoom: current.zoom,
        pan: { x: current.pan.x - event.deltaX, y: current.pan.y - event.deltaY },
      });
    }
  }).current;

  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    useStudio.getState().setView(fit({ x: 0, y: 0, width: WORLD_WIDTH, height: 900 }, rect));
    const handler = (event: WheelEvent) => {
      const box = el.getBoundingClientRect();
      onWheel(event, { x: event.clientX - box.left, y: event.clientY - box.top });
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, [onWheel]);

  // One loop keeps frame heights and overlay boxes in step with the app: it covers scroll,
  // resize, HMR and animations without wiring an observer to each. State only changes when
  // a measured value does.
  useEffect(() => {
    let raf = 0;
    let lastHeights = '';
    let lastOutlines = '';
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const { view: v, hoverId, selection, files } = useStudio.getState();

      const measured: Record<string, number> = {};
      for (const frame of FRAMES) {
        const doc = frames.current.get(frame.id)?.contentDocument;
        if (doc?.body) measured[frame.id] = Math.max(600, doc.documentElement.scrollHeight);
      }
      const heightsKey = JSON.stringify(measured);
      if (heightsKey !== lastHeights) {
        lastHeights = heightsKey;
        setHeights(measured);
      }

      const next: Outline[] = [];
      const add = (id: string, kind: Outline['kind']) => {
        const name = kind === 'selected' ? locate(files, id)?.node.name : undefined;
        for (const frame of FRAMES) {
          const doc = frames.current.get(frame.id)?.contentDocument;
          if (!doc) continue;
          // A list item or a component used twice renders several elements with one ID:
          // they are all the same source node, so all of them are outlined.
          doc.querySelectorAll(`[data-os="${id}"]`).forEach((el, i) => {
            const r = el.getBoundingClientRect();
            const box = frameToScreen(
              { x: r.x, y: r.y, width: r.width, height: r.height },
              { x: frame.x, y: LABEL_HEIGHT },
              v,
            );
            next.push({
              ...box,
              kind,
              key: `${kind}-${frame.id}-${i}`,
              ...(name && i === 0 ? { label: name } : {}),
            });
          });
        }
      };
      if (hoverId && hoverId !== selection?.id) add(hoverId, 'hover');
      if (selection) add(selection.id, 'selected');
      const outlinesKey = JSON.stringify(next);
      if (outlinesKey !== lastOutlines) {
        lastOutlines = outlinesKey;
        setOutlines(next);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  /** Select mode: the app's own clicks and links are swallowed while the studio is open. */
  const attach = (frame: (typeof FRAMES)[number], iframe: HTMLIFrameElement) => {
    const doc = iframe.contentDocument;
    if (!doc) return;
    ensureMotion(doc);
    // Elements in the frame belong to the frame's own realm, so `instanceof Element` from
    // this window is false for them (ADR-004). Check for the method instead.
    const idOf = (target: EventTarget | null) => {
      const el = target as Element | null;
      return el && typeof el.closest === 'function'
        ? (el.closest('[data-os]')?.getAttribute('data-os') ?? null)
        : null;
    };
    doc.addEventListener('pointermove', (e) => useStudio.getState().setHover(idOf(e.target)), true);
    doc.addEventListener('pointerleave', () => useStudio.getState().setHover(null));

    // Drag to move. A press becomes a drag once the pointer has travelled 5px.
    let press: { x: number; y: number; target: Element } | null = null;
    let drag: { id: string; memory?: DropMemory } | null = null;
    let suppressClick = false;
    const show = (next: Drop | null) => {
      dropRef.current = next;
      setDrop(next ? { ...next, frameX: frame.x } : null);
    };
    doc.addEventListener(
      'pointerdown',
      (e) => {
        const target = e.target as Element | null;
        press =
          target && typeof target.closest === 'function'
            ? { x: e.clientX, y: e.clientY, target }
            : null;
      },
      true,
    );
    doc.addEventListener(
      'pointermove',
      (e) => {
        if (!press || editing) return;
        if (!drag) {
          if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5) return;
          const what = draggableAt(press.target);
          if ('reason' in what) {
            press = null;
            return useStudio.getState().say(what.reason);
          }
          drag = { id: what.id };
          void useStudio.getState().select(what.id);
        }
        const next = computeDrop(doc, { x: e.clientX, y: e.clientY }, drag.id, drag.memory);
        if (next) drag.memory = { parentId: next.parentId, position: next.position };
        show(next);
      },
      true,
    );
    const finish = (commit: boolean) => () => {
      const landing = dropRef.current;
      if (drag) {
        suppressClick = commit;
        if (commit && landing) {
          void useStudio.getState().move(drag.id, landing.parentId, landing.index);
        }
      }
      press = null;
      drag = null;
      show(null);
    };
    doc.addEventListener('pointerup', finish(true), true);
    doc.addEventListener('pointerleave', finish(false));
    // Double-click edits plain text in place, in the page itself.
    let editing: HTMLElement | null = null;
    const startEditing = async (target: EventTarget | null) => {
      const el = (target as Element | null)?.closest?.('[data-os]') as HTMLElement | null;
      const id = idOf(el);
      if (!el || !id) return;
      const state = useStudio.getState();
      await state.select(id);
      const node = locate(useStudio.getState().files, id)?.node;
      if (!node?.editability.text) {
        return state.say(
          'Only plain text can be edited here. Edit this element in your code editor',
        );
      }
      const original = el.textContent ?? '';
      const finish = (commit: boolean) => {
        if (editing !== el) return;
        editing = null;
        el.removeAttribute('contenteditable');
        const text = (el.textContent ?? '').trim();
        // Put the page back as React rendered it; the real change arrives through HMR.
        el.textContent = original;
        if (commit && text !== original.trim()) void useStudio.getState().editText(id, text);
      };
      editing = el;
      el.setAttribute('contenteditable', 'plaintext-only');
      el.focus();
      doc.getSelection()?.selectAllChildren(el);
      el.addEventListener('blur', () => finish(true), { once: true });
      el.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          finish(true);
        } else if (e.key === 'Escape') {
          finish(false);
        }
      });
    };

    for (const type of ['click', 'mousedown', 'pointerdown', 'submit', 'dblclick'] as const) {
      doc.addEventListener(
        type,
        (e) => {
          // While text is being edited, clicks inside it place the caret as usual.
          if (editing && editing.contains(e.target as Node)) return;
          e.preventDefault();
          e.stopPropagation();
          if (type === 'dblclick') return void startEditing(e.target);
          if (type !== 'click') return;
          // The click that ends a drag is not a selection.
          if (suppressClick) {
            suppressClick = false;
            return;
          }
          const state = useStudio.getState();
          state.setBreakpoint(frame.id);
          void state.select(idOf(e.target));
        },
        true,
      );
    }
    doc.addEventListener(
      'wheel',
      (e) => {
        const v = useStudio.getState().view;
        onWheel(e, {
          x: v.pan.x + (frame.x + e.clientX) * v.zoom,
          y: v.pan.y + (LABEL_HEIGHT + e.clientY) * v.zoom,
        });
      },
      { passive: false, capture: true },
    );
    doc.addEventListener('keydown', (e) => {
      // Typing in an inline edit must not reach the studio's shortcuts (Delete, Ctrl+Z…).
      if (!editing) window.dispatchEvent(new KeyboardEvent('keydown', e));
    });
  };

  return (
    <div
      ref={container}
      data-canvas
      className="relative min-h-0 min-w-0 overflow-hidden bg-canvas"
      onClick={() => void useStudio.getState().select(null)}
    >
      <div
        className="absolute left-0 top-0 origin-top-left"
        style={{ transform: `translate(${view.pan.x}px, ${view.pan.y}px) scale(${view.zoom})` }}
      >
        {FRAMES.map((frame) => (
          <div
            key={frame.id}
            className="absolute top-0"
            style={{ left: frame.x, width: frame.width }}
          >
            <div
              // Counter-scaled so the label stays the same size at any zoom.
              className="flex origin-bottom-left items-end gap-2 whitespace-nowrap font-medium"
              style={{
                height: LABEL_HEIGHT,
                transform: `scale(${1 / view.zoom})`,
                paddingBottom: 6,
              }}
            >
              <span className={breakpoint === frame.id ? 'text-accent' : 'text-fg-3'}>
                {frame.label}
              </span>
              <span className="tabular-nums text-fg-3">{frame.width}</span>
            </div>
            {route !== null && (
              <iframe
                title={`${frame.label} preview`}
                src={route}
                ref={(el) => {
                  if (el) frames.current.set(frame.id, el);
                  else frames.current.delete(frame.id);
                }}
                onLoad={(e) => attach(frame, e.currentTarget)}
                className="block border-0 bg-white shadow-2xl shadow-black/40"
                style={{ width: frame.width, height: heights[frame.id] ?? 900 }}
              />
            )}
          </div>
        ))}
      </div>

      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {outlines.map((o) => (
          <div
            key={o.key}
            className={cx(
              'absolute',
              o.kind === 'selected' ? 'border-2 border-accent' : 'border border-accent/70',
            )}
            style={{ left: o.x, top: o.y, width: o.width, height: o.height }}
          >
            {o.label && (
              <span className="absolute -top-5 left-[-2px] rounded-t-[4px] bg-accent px-1.5 text-[11px] font-medium leading-5 text-white">
                {o.label}
              </span>
            )}
          </div>
        ))}
      </div>
      {drop &&
        (() => {
          const line = frameToScreen(drop.line, { x: drop.frameX, y: LABEL_HEIGHT }, view);
          return (
            <div
              data-drop-indicator
              className="pointer-events-none absolute rounded-full bg-accent"
              style={{
                left: line.x,
                top: line.y,
                width: Math.max(3, line.width),
                height: Math.max(3, line.height),
              }}
            />
          );
        })()}
      <Breadcrumbs />
      <Notice />
    </div>
  );
}

function Breadcrumbs() {
  const selection = useStudio((s) => s.selection);
  const files = useStudio((s) => s.files);
  if (!selection) return null;
  const path: { id: string; name: string }[] = [];
  for (let id: string | undefined = selection.id; id;) {
    const found = locate(files, id);
    if (!found) break;
    path.unshift({ id, name: found.node.name || 'Fragment' });
    id = found.parent?.id;
  }
  if (path.length === 0) return null;

  return (
    <nav
      aria-label="Selection path"
      onClick={(e) => e.stopPropagation()}
      className="absolute bottom-3 left-3 flex h-8 max-w-[calc(100%-24px)] items-center gap-0.5 overflow-hidden rounded-control bg-panel/95 px-1.5 shadow-lg ring-1 ring-line"
    >
      {path.map((node, i) => (
        <span key={node.id} className="flex shrink-0 items-center gap-0.5">
          {i > 0 && <ChevronRight size={11} className="text-fg-3" />}
          <button
            type="button"
            onClick={() => void useStudio.getState().select(node.id)}
            className={cx(
              'h-6 rounded-[6px] px-1.5 font-medium hover:bg-control',
              i === path.length - 1 ? 'text-fg' : 'text-fg-2',
            )}
          >
            {node.name}
          </button>
        </span>
      ))}
    </nav>
  );
}

function Notice() {
  const notice = useStudio((s) => s.notice);
  if (!notice) return null;
  return (
    <div
      role="status"
      className="absolute bottom-3 left-1/2 max-w-[60%] -translate-x-1/2 rounded-control bg-panel px-3 py-2 font-medium shadow-lg ring-1 ring-warn/40"
    >
      {notice}
    </div>
  );
}
