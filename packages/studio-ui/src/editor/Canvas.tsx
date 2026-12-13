import { BUILT_IN_PRESETS } from '@openstudio/core';
import { useEffect, useRef, useState } from 'react';
import { frameToScreen, zoomAt, type Box, type Point } from '../canvas/coords.js';
import { computeDrop, draggableAt, type Drop, type DropMemory } from '../canvas/drag.js';
import { ownerOf, showsPropOnce } from '../canvas/owner.js';
import { ensureMotion } from '../canvas/preview.js';
import { locate, useStudio, type Breakpoint } from '../store.js';
import { cx } from '../ui.js';

/**
 * One frame at a time, chosen in the top bar (decided 2026-11-21). Widths will come from
 * the Tailwind config (1.23).
 */
export const FRAMES: { id: Breakpoint; label: string; width: number; x: number }[] = [
  { id: 'desktop', label: 'Desktop', width: 1440, x: 0 },
  { id: 'tablet', label: 'Tablet', width: 768, x: 0 },
  { id: 'phone', label: 'Phone', width: 390, x: 0 },
];
const LABEL_HEIGHT = 0;
/** Room around the frame inside the canvas panel. */
const PAD = 36;

type Outline = Box & { key: string; kind: 'hover' | 'selected'; label?: string };

/** Fits the frame to the canvas width, never larger than 1:1, centred, at the top. */
function fitFrame(width: number, canvas: DOMRect) {
  const zoom = Math.min(1, (canvas.width - PAD * 2) / width);
  return { zoom, pan: { x: (canvas.width - width * zoom) / 2, y: PAD } };
}

/** "h1 · Fade up · 0.6s": the element, its effect and how long it runs. */
function selectionLabel(id: string): string | undefined {
  const node = locate(useStudio.getState().files, id)?.node;
  if (!node) return undefined;
  const name = node.name.replace(/^motion\./, '') || 'Fragment';
  const effect = node.effects.find((e) => e.trigger !== 'hover' && e.trigger !== 'press');
  if (!effect) return name;
  const preset = [...BUILT_IN_PRESETS, ...useStudio.getState().userPresets].find(
    (p) =>
      JSON.stringify([p.animation.from, p.animation.to]) ===
      JSON.stringify([effect.from, effect.to]),
  );
  const what = preset?.name ?? TRIGGER_NAME[effect.trigger];
  return effect.transition
    ? `${name} · ${what} · ${effect.transition.duration}s`
    : `${name} · ${what}`;
}
const TRIGGER_NAME = {
  appear: 'Appear',
  inView: 'In view',
  loop: 'Loop',
  scroll: 'Scroll',
  hover: 'Hover',
  press: 'Press',
} as const;

/**
 * The canvas: the running app in a same-origin iframe at the active breakpoint's width,
 * with hover and selection boxes drawn in a layer above it.
 */
export function Canvas() {
  const route = useStudio((s) => s.route);
  const view = useStudio((s) => s.view);
  const breakpoint = useStudio((s) => s.breakpoint);
  const active = FRAMES.find((f) => f.id === breakpoint)!;
  const previewReduced = useStudio((s) => s.previewReduced);
  // The proxy makes a page loaded this way match prefers-reduced-motion (dev only).
  const src = route === null ? null : previewReduced ? `${route}?__openstudio_reduced=1` : route;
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

  // Fit the frame whenever the breakpoint or the panel's size changes.
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const refit = () =>
      useStudio.getState().setView(fitFrame(active.width, el.getBoundingClientRect()));
    refit();
    const observer = new ResizeObserver(refit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [active.width]);

  useEffect(() => {
    const el = container.current;
    if (!el) return;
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
        const name = kind === 'selected' && locate(files, id) ? selectionLabel(id) : undefined;
        // Only the frame on show is outlined.
        const shown = useStudio.getState().breakpoint;
        for (const frame of FRAMES.filter((f) => f.id === shown)) {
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
    // A frame that loaded while the dev server was still compiling a change (a new file, a
    // changed layout) can get Next.js's 500 page, and would keep showing it. Load it again,
    // a moment later, a few times at most.
    if (doc.documentElement.innerHTML.includes('"statusCode":500')) {
      const tries = Number(iframe.dataset.retries ?? 0);
      if (tries < 3) {
        iframe.dataset.retries = String(tries + 1);
        setTimeout(() => iframe.contentWindow?.location.reload(), 1500);
        return;
      }
    } else {
      delete iframe.dataset.retries;
    }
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
    /** Finds the component instance on the page that rendered a selected element. */
    const findOwner = async (el: Element, id: string) => {
      const owner = await ownerOf(el);
      if (owner) useStudio.getState().setOwner(id, owner.ref);
      return owner;
    };
    const selectElement = async (target: EventTarget | null) => {
      const id = idOf(target);
      await useStudio.getState().select(id);
      if (!id || useStudio.getState().selection?.id !== id) return;
      await findOwner((target as Element).closest('[data-os]')!, id);
    };

    // Double-click edits text in place, in the page itself.
    let editing: HTMLElement | null = null;
    const startEditing = async (target: EventTarget | null) => {
      const el = (target as Element | null)?.closest?.('[data-os]') as HTMLElement | null;
      const id = idOf(el);
      if (!el || !id) return;
      const state = useStudio.getState();
      await state.select(id);
      const node = locate(useStudio.getState().files, id)?.node;
      const owner = findOwner(el, id);
      let write = async (text: string) => useStudio.getState().editText(id, text);
      if (!node?.editability.text) {
        // Inside a component the text comes from a prop: it is edited on the copy clicked,
        // `<Hero title="…" />`, and the component's file stays as it is.
        const target = owner.then((found) => {
          if (!found) {
            state.say(
              "Only plain text can be edited here. This text comes from data or code in the page's file",
            );
            return undefined;
          }
          const { ref, props } = found;
          const prop = props.props.find((p) => p.spec.name === node?.textProp);
          if (prop?.computed) {
            state.say(`${prop.spec.label} is set by code where ${ref.name} is used`);
            return undefined;
          }
          if (prop?.spec.kind !== 'text' || !showsPropOnce(el, prop.spec.name)) {
            // Drawn in pieces or from several props: its fields are in the inspector.
            useStudio.getState().setInspectorTab('design');
            state.say(`Edit this text in the Design tab, under ${ref.name}`);
            return undefined;
          }
          return { ref, name: prop.spec.name };
        });
        if (!node?.textProp || !showsPropOnce(el, node.textProp)) return;
        // Typing starts at once, as with plain text; if the copy cannot be found after all,
        // the edit is put back and the reason shown.
        void target.then((found) => found ?? finish(false));
        write = async (value) => {
          const to = await target;
          if (to) await useStudio.getState().run({ kind: 'setProp', name: to.name, value }, to.ref);
        };
      }
      if (editing || !el.isConnected) return;
      const original = el.textContent ?? '';
      const finish = (commit: boolean) => {
        if (editing !== el) return;
        editing = null;
        el.removeAttribute('contenteditable');
        const text = (el.textContent ?? '').trim();
        // Put the page back as React rendered it; the real change arrives through HMR.
        el.textContent = original;
        if (commit && text !== original.trim()) void write(text);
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
        } else if (e.key === ' ' && el.closest('button, summary')) {
          // In a button the space bar presses it, and no space is typed.
          e.preventDefault();
          doc.execCommand('insertText', false, ' ');
        }
      });
    };

    for (const type of ['click', 'mousedown', 'pointerdown', 'submit', 'dblclick'] as const) {
      doc.addEventListener(
        type,
        (e) => {
          // While text is being edited, clicks inside it place the caret as usual.
          if (editing && editing.contains(e.target as Node)) {
            // The caret comes from the press; the click itself must not reach the app.
            if (type === 'click' || type === 'submit') {
              e.preventDefault();
              e.stopPropagation();
            }
            return;
          }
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
          // A question in an FAQ still opens, or its answer could never be reached.
          const details = (e.target as Element).closest?.('summary')?.closest('details');
          if (details) details.open = !details.open;
          void selectElement(e.target);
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
      className="relative min-h-0 min-w-0 overflow-hidden rounded-card bg-canvas"
      onClick={() => void useStudio.getState().select(null)}
    >
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{ transform: `translate(${view.pan.x}px, ${view.pan.y}px) scale(${view.zoom})` }}
      >
        {/* All three stay loaded and only the active one shows: switching is instant, and
            no page is torn down while it is still starting. */}
        {route !== null &&
          FRAMES.map((frame) => (
            <div
              key={frame.id}
              className={cx('overflow-hidden rounded-[6px]', frame.id !== active.id && 'hidden')}
              style={{ width: frame.width }}
            >
              <iframe
                {...(frame.id === active.id ? { 'data-frame': frame.id } : {})}
                title={`${frame.label} preview`}
                src={src!}
                ref={(el) => {
                  if (el) frames.current.set(frame.id, el);
                  else frames.current.delete(frame.id);
                }}
                onLoad={(e) => attach(frame, e.currentTarget)}
                className="block border-0 bg-white"
                style={{ width: frame.width, height: heights[frame.id] ?? 900 }}
              />
            </div>
          ))}
      </div>

      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {outlines.map((o) => (
          <div
            key={o.key}
            data-outline={o.kind}
            className={cx(
              'absolute',
              o.kind === 'selected' ? 'border border-accent-light' : 'border border-accent/60',
            )}
            style={{ left: o.x, top: o.y, width: o.width, height: o.height }}
          >
            {o.kind === 'selected' &&
              [
                '-top-[3.5px] -left-[3.5px]',
                '-top-[3.5px] -right-[3.5px]',
                '-bottom-[3.5px] -left-[3.5px]',
                '-bottom-[3.5px] -right-[3.5px]',
              ].map((corner) => (
                <span
                  key={corner}
                  className={cx('absolute size-1.5 border border-accent-light bg-panel', corner)}
                />
              ))}
            {o.label && (
              <span className="absolute -top-6 -left-px rounded-[3px] bg-accent px-1.5 text-[11px] leading-5 whitespace-nowrap text-on-accent">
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
      <button
        type="button"
        aria-pressed={previewReduced}
        title="Show the page as a visitor who asked their system for less motion sees it"
        onClick={(e) => {
          e.stopPropagation();
          useStudio.getState().setPreviewReduced(!previewReduced);
        }}
        className={cx(
          'absolute top-2.5 right-2.5 h-6 rounded-control px-2 text-[11px] transition-colors',
          previewReduced
            ? 'bg-accent text-on-accent'
            : 'border border-line bg-panel text-fg-2 hover:text-fg',
        )}
      >
        Preview reduced motion
      </button>
      <Notice />
    </div>
  );
}

function Notice() {
  const notice = useStudio((s) => s.notice);
  if (!notice) return null;
  return (
    <div
      role="status"
      className="absolute bottom-3 left-1/2 max-w-[70%] -translate-x-1/2 rounded-control border border-line bg-panel px-3 py-2 shadow-2xl shadow-black/60"
    >
      {notice}
    </div>
  );
}
