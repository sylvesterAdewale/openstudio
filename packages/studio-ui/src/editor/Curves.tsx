import { springGeneratorOptions, type CubicBezier } from '@openstudio/core';
import { anticipate, spring } from 'motion';
import { useMemo, useRef, useState, type PointerEvent } from 'react';
import { holdEffectWrites } from '../store.js';

// Plot area in SVG units. The graph is drawn at the panel's width.
const W = 216;
const H = 120;
/** Vertical room around 0..1 so overshoot and anticipation stay visible. */
const BASE_RANGE: [number, number] = [-0.5, 1.5];

type Range = [number, number];

function rangeFor(values: number[]): Range {
  const lo = Math.min(BASE_RANGE[0], ...values.map((v) => v - 0.15));
  const hi = Math.max(BASE_RANGE[1], ...values.map((v) => v + 0.15));
  return [lo, hi];
}

const mapper = ([lo, hi]: Range) => ({
  px: (x: number) => x * W,
  py: (y: number) => H - ((y - lo) / (hi - lo)) * H,
});

function Guides({ range }: { range: Range }) {
  const { py } = mapper(range);
  return (
    <>
      <line x1={0} y1={py(0)} x2={W} y2={py(0)} stroke="var(--color-line)" />
      <line x1={0} y1={py(1)} x2={W} y2={py(1)} stroke="var(--color-line)" />
    </>
  );
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The bezier curve with draggable handles (task 2.19). Dragging writes through `onChange`,
 * which shows the change at once and writes the file once the pointer is still.
 */
export function BezierGraph({
  curve,
  onChange,
}: {
  curve: CubicBezier;
  onChange(curve: CubicBezier): void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  // While dragging, the vertical range is frozen so the plot does not slide under the pointer.
  const [frozen, setFrozen] = useState<Range | null>(null);
  const range = frozen ?? rangeFor([curve[1], curve[3]]);
  const { px, py } = mapper(range);
  const [x1, y1, x2, y2] = curve;

  const drag = (handle: 0 | 1) => ({
    onPointerDown(e: PointerEvent<SVGCircleElement>) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setFrozen(range);
      holdEffectWrites(true);
    },
    onPointerMove(e: PointerEvent<SVGCircleElement>) {
      if (!e.currentTarget.hasPointerCapture(e.pointerId) || !svg.current) return;
      const box = svg.current.getBoundingClientRect();
      const [lo, hi] = frozen ?? range;
      const x = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
      const y = lo + (1 - (e.clientY - box.top) / box.height) * (hi - lo);
      const next = [...curve] as CubicBezier;
      next[handle * 2] = round2(x);
      next[handle * 2 + 1] = round2(Math.min(2, Math.max(-1, y)));
      if (next.some((v, i) => v !== curve[i])) onChange(next);
    },
    onPointerUp(e: PointerEvent<SVGCircleElement>) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setFrozen(null);
      holdEffectWrites(false);
    },
  });

  return (
    <svg
      ref={svg}
      viewBox={`0 0 ${W} ${H}`}
      className="w-full touch-none overflow-visible rounded-control border border-line bg-panel"
      role="img"
      aria-label="Easing curve"
    >
      <Guides range={range} />
      <line x1={px(0)} y1={py(0)} x2={px(x1)} y2={py(y1)} stroke="var(--color-fg-3)" />
      <line x1={px(1)} y1={py(1)} x2={px(x2)} y2={py(y2)} stroke="var(--color-fg-3)" />
      <path
        d={`M ${px(0)} ${py(0)} C ${px(x1)} ${py(y1)}, ${px(x2)} ${py(y2)}, ${px(1)} ${py(1)}`}
        fill="none"
        stroke="var(--color-accent)"
        strokeWidth={2}
        strokeLinecap="round"
      />
      {([0, 1] as const).map((h) => (
        <circle
          key={h}
          data-handle={h + 1}
          aria-label={`Curve handle ${h + 1}`}
          cx={px(curve[h * 2]!)}
          cy={py(curve[h * 2 + 1]!)}
          r={6}
          fill="var(--color-accent)"
          stroke="var(--color-panel)"
          strokeWidth={2}
          className="cursor-grab active:cursor-grabbing"
          {...drag(h)}
        />
      ))}
    </svg>
  );
}

/** A curve drawn by sampling an easing function, for easings that are not one bezier. */
export function SampledEaseGraph({ name }: { name: 'anticipate' }) {
  const ease = name === 'anticipate' ? anticipate : (x: number) => x;
  const points = useMemo(
    () => Array.from({ length: 101 }, (_, i) => [i / 100, ease(i / 100)] as const),
    [ease],
  );
  const range = rangeFor(points.map(([, y]) => y));
  const { px, py } = mapper(range);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full rounded-control border border-line bg-panel"
      role="img"
      aria-label="Easing curve"
    >
      <Guides range={range} />
      <polyline
        points={points.map(([x, y]) => `${px(x)},${py(y)}`).join(' ')}
        fill="none"
        stroke="var(--color-accent)"
        strokeWidth={2}
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * The spring's motion over time, sampled from Motion's own generator (task 2.17, ADR-006),
 * so the graph is the curve the page will run.
 */
export function SpringGraph({ duration, bounce }: { duration: number; bounce: number }) {
  const { points, settle } = useMemo(() => sampleSpring(duration, bounce), [duration, bounce]);
  const range = rangeFor(points.map(([, y]) => y));
  const { px, py } = mapper(range);
  const end = points[points.length - 1]![0];
  return (
    <div className="flex flex-col gap-1">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full rounded-control border border-line bg-panel"
        role="img"
        aria-label="Spring curve"
      >
        <Guides range={range} />
        <polyline
          points={points.map(([t, y]) => `${px(t / end)},${py(y)}`).join(' ')}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <p className="text-fg-3" data-settle>
        Settles at {Math.round(settle)} ms
      </p>
    </div>
  );
}

/** Samples a spring from 0 to 1 until it reports done. Times are in milliseconds. */
export function sampleSpring(duration: number, bounce: number) {
  const options = springGeneratorOptions({ duration, bounce });
  const gen = spring(options);
  const step = Math.max(1, options.duration / 120);
  const points: [number, number][] = [];
  let settle = options.duration;
  // Never sample forever: a spring that does not settle is cut at four times its duration.
  for (let t = 0; t <= options.duration * 4; t += step) {
    const { value, done } = gen.next(t);
    points.push([t, value as number]);
    if (done) {
      settle = t;
      break;
    }
  }
  return { points, settle };
}
