// OpenStudio UI library: thinking-dots v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/utils';

const DOT = 'size-2.5 rounded-full bg-current';

export type ThinkingDotsProps = {
  /**
   * How high each dot hops, in pixels.
   * @min 0 @max 30 @step 1
   */
  height?: number;
  /**
   * Seconds for one hop up.
   * @min 0.1 @max 2 @step 0.05
   */
  duration?: number;
  className?: string;
};

/** Three dots that hop one after another, while something is being worked out. */
export function ThinkingDots({ height = 6, duration = 0.4, className }: ThinkingDotsProps) {
  return (
    <span
      role="status"
      aria-label="Thinking"
      className={cn('inline-flex items-end gap-1.5 py-2 text-zinc-500', className)}
    >
      <motion.span
        className={DOT}
        initial={{ y: 0 }}
        animate={{ y: -height }}
        transition={{
          type: 'tween',
          duration,
          ease: 'easeInOut',
          repeat: Infinity,
          repeatType: 'mirror',
        }}
      />
      <motion.span
        className={DOT}
        initial={{ y: 0 }}
        animate={{ y: -height }}
        transition={{
          type: 'tween',
          duration,
          delay: 0.15,
          ease: 'easeInOut',
          repeat: Infinity,
          repeatType: 'mirror',
        }}
      />
      <motion.span
        className={DOT}
        initial={{ y: 0 }}
        animate={{ y: -height }}
        transition={{
          type: 'tween',
          duration,
          delay: 0.3,
          ease: 'easeInOut',
          repeat: Infinity,
          repeatType: 'mirror',
        }}
      />
    </span>
  );
}
