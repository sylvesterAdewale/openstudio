// OpenStudio UI library: spinner v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/utils';

export type SpinnerProps = {
  /**
   * Seconds for one turn.
   * @min 0.2 @max 5 @step 0.05
   */
  duration?: number;
  className?: string;
};

/** A ring that turns while something loads. */
export function Spinner({ duration = 0.8, className }: SpinnerProps) {
  return (
    <motion.div
      role="status"
      aria-label="Loading"
      className={cn('rounded-full size-8 border-4 border-zinc-200 border-t-zinc-900', className)}
      initial={{ rotate: 0 }}
      animate={{ rotate: 360 }}
      transition={{ type: 'tween', duration, ease: 'linear', repeat: Infinity, repeatType: 'loop' }}
    />
  );
}
