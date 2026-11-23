/**
 * The shared client component behind scroll-linked effects (task 2.22, decided 2026-11-22).
 * The engine writes it once, the first time a scroll effect is added, and never edits it:
 * each use passes its values as literal props, so the page holds them.
 *
 * One `useTransform` per animatable property, always called, so hooks never change order
 * and the file passes `react-hooks/rules-of-hooks`.
 */
export const SCROLL_EFFECT_SOURCE = `// Scroll-linked effects, added by OpenStudio. It is plain React and Motion, safe to commit,
// and OpenStudio never edits it: each use passes its own values as props.
'use client';

import { motion, useScroll, useTransform, type MotionStyle } from 'motion/react';
import { useRef, type ReactNode } from 'react';

type Values = {
  opacity?: number;
  x?: number;
  y?: number;
  scale?: number;
  rotate?: number;
  skewX?: number;
  filter?: string;
  backgroundColor?: string;
  color?: string;
  borderRadius?: number;
};
type Offset = NonNullable<Parameters<typeof useScroll>[0]>['offset'];

export function ScrollEffect({
  from,
  to,
  offset = ['start end', 'end start'],
  range = [0, 1],
  children,
}: {
  from: Values;
  to: Values;
  offset?: Offset;
  range?: [number, number];
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset });
  const ends = (key: keyof Values): (number | string)[] => [
    from[key] ?? to[key] ?? 0,
    to[key] ?? from[key] ?? 0,
  ];
  const values = {
    opacity: useTransform(scrollYProgress, range, ends('opacity')),
    x: useTransform(scrollYProgress, range, ends('x')),
    y: useTransform(scrollYProgress, range, ends('y')),
    scale: useTransform(scrollYProgress, range, ends('scale')),
    rotate: useTransform(scrollYProgress, range, ends('rotate')),
    skewX: useTransform(scrollYProgress, range, ends('skewX')),
    filter: useTransform(scrollYProgress, range, ends('filter')),
    backgroundColor: useTransform(scrollYProgress, range, ends('backgroundColor')),
    color: useTransform(scrollYProgress, range, ends('color')),
    borderRadius: useTransform(scrollYProgress, range, ends('borderRadius')),
  };
  // Only the properties this use animates are applied.
  const style: Record<string, unknown> = {};
  for (const key of Object.keys(values) as (keyof Values)[]) {
    if (from[key] !== undefined || to[key] !== undefined) style[key] = values[key];
  }
  return (
    <motion.div ref={ref} style={style as MotionStyle}>
      {children}
    </motion.div>
  );
}
`;
