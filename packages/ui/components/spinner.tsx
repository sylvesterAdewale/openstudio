// OpenStudio UI library: spinner v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';

/** A ring that turns while something loads. */
export function Spinner({
  duration = 0.8,
  className = 'size-8 border-4 border-zinc-200 border-t-zinc-900',
}: {
  /**
   * Seconds for one turn.
   * @min 0.2 @max 5 @step 0.05
   */
  duration?: number;
  className?: string;
}) {
  return (
    <motion.div
      role="status"
      aria-label="Loading"
      className={`rounded-full ${className}`}
      initial={{ rotate: 0 }}
      animate={{ rotate: 360 }}
      transition={{ type: 'tween', duration, ease: 'linear', repeat: Infinity, repeatType: 'loop' }}
    />
  );
}
