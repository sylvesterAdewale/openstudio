// OpenStudio UI library: scroll-stack v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { Children, type ReactNode } from 'react';

export type ScrollStackProps = {
  children?: ReactNode;
  /**
   * How far each card rises as it arrives, in pixels.
   * @min 0 @max 200 @step 1
   */
  rise?: number;
  /**
   * Seconds each card takes to arrive.
   * @min 0.05 @max 3 @step 0.05
   */
  duration?: number;
  className?: string;
};

/** Cards that pin one below the other as you scroll, each springing in as it arrives. */
export function ScrollStack({ children, rise = 40, duration = 0.6, className }: ScrollStackProps) {
  return (
    <div className={cn('flex flex-col gap-24 pb-24', className)}>
      {Children.toArray(children).map((child, i) => (
        // Each card pins a little lower than the one before, so the stack shows its edges.
        <div key={i} className="sticky" style={{ top: 96 + i * 20 }}>
          <motion.div
            initial={{ opacity: 0, y: rise, scale: 0.96 }}
            whileInView={{ opacity: 1, y: 0, scale: 1 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ type: 'spring', duration, bounce: 0.2 }}
          >
            {child}
          </motion.div>
        </div>
      ))}
    </div>
  );
}
