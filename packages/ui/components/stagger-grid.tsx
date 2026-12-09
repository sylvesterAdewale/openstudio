// OpenStudio UI library: stagger-grid v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion, stagger } from 'motion/react';
import { cn } from '@/lib/utils';
import { Children, type ReactNode } from 'react';

const COLUMNS = {
  '2': 'sm:grid-cols-2',
  '3': 'sm:grid-cols-2 lg:grid-cols-3',
  '4': 'sm:grid-cols-2 lg:grid-cols-4',
};

export type StaggerGridProps = {
  children?: ReactNode;
  /** Columns on wide screens. */
  columns?: '2' | '3' | '4';
  /**
   * Seconds between one item and the next.
   * @min 0 @max 1 @step 0.01
   */
  each?: number;
  /**
   * How far each item rises, in pixels.
   * @min 0 @max 200 @step 1
   */
  rise?: number;
  /**
   * Seconds each item takes.
   * @min 0 @max 5 @step 0.05
   */
  duration?: number;
  className?: string;
};

/** A grid whose items rise into place one after another as it scrolls into view. */
export function StaggerGrid({
  children,
  columns = '3',
  each = 0.1,
  rise = 24,
  duration = 0.5,
  className,
}: StaggerGridProps) {
  return (
    <motion.div
      className={cn('grid gap-4', COLUMNS[columns], className)}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.2 }}
      variants={{ visible: { transition: { delayChildren: stagger(each) } } }}
    >
      {Children.toArray(children).map((child, i) => (
        <motion.div
          key={i}
          variants={{
            hidden: { opacity: 0, y: rise },
            visible: { opacity: 1, y: 0, transition: { type: 'tween', duration, ease: 'easeOut' } },
          }}
        >
          {child}
        </motion.div>
      ))}
    </motion.div>
  );
}
