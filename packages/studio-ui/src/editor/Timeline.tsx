import { staggerDelay, type Animation, type Transition } from '@openstudio/core';
import type { OutlineFile, OutlineNode } from '@openstudio/engine';
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { holdEffectWrites, selectedEffects, useStudio } from '../store.js';
import { cx } from '../ui.js';

/**
 * The Timeline (decided 2026-11-21, with draggable bars): every entrance and loop on the
 * page, one row per animated property, placed by its delay and duration. Dragging a bar
 * moves it (delay); dragging an end changes how long it runs. Edits go through the same
 * path as the Animate tab, so they show at once and are written when the pointer is still.
 */

type Row = {
  key: string;
  nodeId: string;
  trigger: Animation['trigger'];
  label: string;
  start: number;
  end: number;
  kind: 'property' | 'stagger';
  transition: Transition;
};

const TIMED = new Set<Animation['trigger']>(['appear', 'inView', 'loop']);
const LABEL_WIDTH = 160;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** How many children a stagger animates, as rendered in the frame. */
function childCount(nodeId: string): number {
  const doc = document.querySelector<HTMLIFrameElement>('iframe[data-frame]')?.contentDocument;
  return doc?.querySelector(`[data-os="${nodeId}"]`)?.children.length ?? 1;
}

function rowsOf(
  files: readonly OutlineFile[],
  draft: { nodeId: string; effect: Animation } | null,
): Row[] {
  const rows: Row[] = [];
  const visit = (node: OutlineNode) => {
    const name = node.name.replace(/^motion\./, '');
    for (const stored of node.effects) {
      const effect =
        draft && draft.nodeId === node.id && draft.effect.trigger === stored.trigger
          ? draft.effect
          : stored;
      if (!TIMED.has(effect.trigger) || !effect.transition) continue;
      const t = effect.transition;
      const start = t.delay ?? 0;
      if (effect.stagger) {
        const n = childCount(node.id);
        const spread = Math.max(
          ...Array.from({ length: n }, (_, i) => staggerDelay(i, n, effect.stagger!)),
        );
        rows.push({
          key: `${node.id}-${effect.trigger}-stagger`,
          nodeId: node.id,
          trigger: effect.trigger,
          label: `${name} · stagger`,
          start,
          end: start + spread + t.duration,
          kind: 'stagger',
          transition: t,
        });
        continue;
      }
      for (const prop of Object.keys(effect.to)) {
        rows.push({
          key: `${node.id}-${effect.trigger}-${prop}`,
          nodeId: node.id,
          trigger: effect.trigger,
          label: `${name} · ${prop}`,
          start,
          end: start + t.duration,
          kind: 'property',
          transition: t,
        });
      }
    }
    node.children.forEach(visit);
  };
  for (const file of files) file.components.forEach((c) => c.roots.forEach(visit));
  return rows;
}

export function Timeline() {
  const files = useStudio((s) => s.files);
  const selectedId = useStudio((s) => s.selection?.id);
  const effectDraft = useStudio((s) => s.effectDraft);
  const [open, setOpen] = useState(true);
  const draft =
    effectDraft && selectedId ? { nodeId: selectedId, effect: effectDraft.effect } : null;
  const rows = rowsOf(files, draft);
  // The scale only grows while dragging, so a bar never jumps under the pointer.
  const longest = Math.max(1.2, ...rows.map((r) => r.end));
  const scaleRef = useRef(1.2);
  const [dragging, setDragging] = useState(false);
  if (!dragging) scaleRef.current = Math.ceil(longest / 0.2 - 1e-9) * 0.2;
  const scale = Math.max(scaleRef.current, longest);
  const ticks = Array.from({ length: Math.round(scale / 0.2) + 1 }, (_, i) => i * 0.2);

  return (
    <section
      aria-label="Timeline"
      className="mx-3 mt-2.5 mb-3 flex flex-col rounded-card bg-panel px-3.5 py-2.5"
    >
      <div className="flex h-7 items-center">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex shrink-0 items-center gap-3 tracking-[0.08em] text-fg uppercase"
          style={{ width: LABEL_WIDTH }}
        >
          <span
            aria-hidden="true"
            className={cx('text-[9px] transition-transform', open && 'rotate-90')}
          >
            ▶
          </span>
          Timeline
        </button>
        {open && (
          <div className="relative h-full flex-1 text-[11px] text-fg-2">
            {ticks.map((t, i) => (
              <span
                key={t}
                className="absolute top-1/2 -translate-y-1/2"
                style={
                  i === ticks.length - 1
                    ? { right: 0 }
                    : i === 0
                      ? { left: 0 }
                      : { left: `${(t / scale) * 100}%`, transform: 'translate(-50%, -50%)' }
                }
              >
                {t.toFixed(1)}s
              </span>
            ))}
          </div>
        )}
      </div>
      {open && (
        <div className="flex max-h-40 flex-col gap-1.5 overflow-y-auto pt-1.5">
          {rows.length === 0 && (
            <p className="py-2 text-fg-3">
              Nothing on this page animates yet. Add an effect in the Animate tab.
            </p>
          )}
          {rows.map((row) => (
            <TimelineRow
              key={row.key}
              row={row}
              scale={scale}
              selected={row.nodeId === selectedId}
              onDragging={setDragging}
            />
          ))}
        </div>
      )}
    </section>
  );
}

type Grip = 'move' | 'start' | 'end';

function TimelineRow({
  row,
  scale,
  selected,
  onDragging,
}: {
  row: Row;
  scale: number;
  selected: boolean;
  onDragging(dragging: boolean): void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ grip: Grip; x: number; index: number; from: Transition } | null>(null);

  const begin = async (grip: Grip, e: ReactPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget as HTMLElement;
    const pointer = e.pointerId;
    const x = e.clientX;
    target.setPointerCapture(pointer);
    const state = useStudio.getState();
    if (state.selection?.id !== row.nodeId) await state.select(row.nodeId);
    const index = selectedEffects(useStudio.getState()).findIndex((a) => a.trigger === row.trigger);
    if (index === -1) return;
    drag.current = { grip, x, index, from: row.transition };
    onDragging(true);
    holdEffectWrites(true);
  };
  const last = useRef<string>('');
  const move = (e: ReactPointerEvent) => {
    e.stopPropagation();
    const d = drag.current;
    const width = track.current?.getBoundingClientRect().width;
    if (!d || !width) return;
    const delta = ((e.clientX - d.x) / width) * scale;
    const delay = d.from.delay ?? 0;
    let next: Transition = d.from;
    if (d.grip === 'move') next = { ...d.from, delay: round2(Math.max(0, delay + delta)) };
    if (d.grip === 'end') {
      next = { ...d.from, duration: round2(Math.max(0.05, d.from.duration + delta)) };
    }
    if (d.grip === 'start') {
      // The start moves; the end stays where it was.
      const shift = Math.min(Math.max(-delay, delta), d.from.duration - 0.05);
      next = {
        ...d.from,
        delay: round2(delay + shift),
        duration: round2(d.from.duration - shift),
      };
    }
    const key = JSON.stringify(next);
    if (key !== last.current) {
      last.current = key;
      useStudio.getState().setTransition('', d.index, next);
    }
  };
  const end = (e: ReactPointerEvent) => {
    e.stopPropagation();
    last.current = '';
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    if (drag.current) {
      onDragging(false);
      holdEffectWrites(false);
    }
    drag.current = null;
  };

  const left = (row.start / scale) * 100;
  const width = Math.max(0.5, ((row.end - row.start) / scale) * 100);
  const color =
    row.kind === 'stagger' ? 'bg-muted-bar' : selected ? 'bg-accent' : 'bg-accent-light';
  const handlers = (grip: Grip) => ({
    onPointerDown: (e: ReactPointerEvent) => void begin(grip, e),
    onPointerMove: move,
    onPointerUp: end,
    onPointerCancel: end,
  });

  return (
    <div className="flex h-5 items-center" data-timeline-row={row.label}>
      <button
        type="button"
        onClick={() => void useStudio.getState().select(row.nodeId)}
        className={cx(
          'shrink-0 truncate text-left text-[11px]',
          selected ? 'text-fg' : 'text-fg-2 hover:text-fg',
        )}
        style={{ width: LABEL_WIDTH }}
        title={row.label}
      >
        {row.label}
      </button>
      <div ref={track} className="relative h-full flex-1 rounded-[3px] bg-control">
        <div
          role="slider"
          aria-label={`${row.label} timing`}
          aria-valuemin={0}
          aria-valuemax={scale}
          aria-valuenow={round2(row.start)}
          aria-valuetext={`${round2(row.start)}s to ${round2(row.end)}s`}
          title={`${round2(row.start)}s → ${round2(row.end)}s · drag to move, drag an end to resize`}
          className={cx(
            'absolute inset-y-0.5 cursor-grab rounded-[2px] active:cursor-grabbing',
            color,
          )}
          style={{ left: `${left}%`, width: `${width}%` }}
          {...handlers('move')}
        >
          {(['start', 'end'] as const).map((grip) => (
            <span
              key={grip}
              data-grip={grip}
              className={cx(
                'absolute top-1/2 grid h-full w-3 -translate-y-1/2 cursor-ew-resize place-items-center',
                grip === 'start' ? 'left-0' : 'right-0',
              )}
              {...handlers(grip)}
            >
              <span className="size-[7px] rotate-45 bg-panel" />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
