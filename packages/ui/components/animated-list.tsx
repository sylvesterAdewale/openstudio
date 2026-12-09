// OpenStudio UI library: animated-list v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion, stagger } from 'motion/react';
import { cn } from '@/lib/utils';
import { Children, type ReactNode } from 'react';

export type AnimatedListProps = {
  children?: ReactNode;
  /**
   * Seconds between one item and the next.
   * @min 0 @max 1 @step 0.01
   */
  each?: number;
  /**
   * Where each item slides in from, in pixels: below 0 from the left, above 0 from the right.
   * @min -400 @max 400 @step 1
   */
  shift?: number;
  /**
   * Seconds each item takes.
   * @min 0 @max 5 @step 0.05
   */
  duration?: number;
  className?: string;
};

/** A list whose items slide in one after another as it scrolls into view. */
export function AnimatedList({
  children,
  each = 0.08,
  shift = -24,
  duration = 0.4,
  className,
}: AnimatedListProps) {
  return (
    <motion.ul
      className={cn(className)}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.3 }}
      variants={{ visible: { transition: { delayChildren: stagger(each) } } }}
    >
      {Children.toArray(children).map((child, i) => (
        <motion.li
          key={i}
          variants={{
            hidden: { opacity: 0, x: shift },
            visible: { opacity: 1, x: 0, transition: { type: 'tween', duration, ease: 'easeOut' } },
          }}
        >
          {child}
        </motion.li>
      ))}
    </motion.ul>
  );
}
