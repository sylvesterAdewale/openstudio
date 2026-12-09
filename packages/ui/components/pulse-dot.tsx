// OpenStudio UI library: pulse-dot v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';
import type { CSSProperties } from 'react';

export type PulseDotProps = {
  /**
   * The dot's colour.
   * @kind colour
   */
  colour?: string;
  /**
   * How large the ring grows: 1 is the dot's own size.
   * @min 1 @max 6 @step 0.1
   */
  grow?: number;
  /**
   * Seconds for one pulse.
   * @min 0.3 @max 6 @step 0.1
   */
  duration?: number;
  className?: string;
};

/** A status dot with a ring that keeps growing out of it and fading away. */
export function PulseDot({
  colour = '#22c55e',
  grow = 2.5,
  duration = 1.5,
  className,
}: PulseDotProps) {
  // Endless motion stops for people who ask their system for less of it (WCAG 2.2.2).
  const reduce = useReducedMotion();
  return (
    <span
      className={cn('relative inline-flex size-3', className)}
      style={{ '--dot': colour } as CSSProperties}
    >
      {!reduce && (
        <motion.span
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-[var(--dot)]"
          initial={{ opacity: 0.6, scale: 1 }}
          animate={{ opacity: 0, scale: grow }}
          transition={{
            type: 'tween',
            duration,
            ease: 'easeOut',
            repeat: Infinity,
            repeatType: 'loop',
          }}
        />
      )}
      <span className="relative inline-flex size-full rounded-full bg-[var(--dot)]" />
    </span>
  );
}
