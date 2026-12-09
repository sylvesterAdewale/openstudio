// OpenStudio UI library: floating-badge v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/utils';

export type FloatingBadgeProps = {
  /** What the badge says. */
  text?: string;
  /**
   * How far it drifts, in pixels.
   * @min 0 @max 40 @step 1
   */
  distance?: number;
  /**
   * Seconds for one drift up.
   * @min 0.2 @max 10 @step 0.1
   */
  duration?: number;
  className?: string;
};

/** A small badge that drifts gently up and down. */
export function FloatingBadge({
  text = 'New',
  distance = 6,
  duration = 1.6,
  className,
}: FloatingBadgeProps) {
  return (
    <motion.span
      className={cn(
        'inline-flex rounded-full bg-zinc-900 px-3 py-1 text-sm font-medium text-white',
        className,
      )}
      initial={{ y: 0 }}
      animate={{ y: -distance }}
      transition={{
        type: 'tween',
        duration,
        ease: 'easeInOut',
        repeat: Infinity,
        repeatType: 'mirror',
      }}
    >
      {text}
    </motion.span>
  );
}
