// OpenStudio UI library: fade-in v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

export type FadeInProps = {
  children?: ReactNode;
  /**
   * How far it rises as it fades in, in pixels.
   * @min 0 @max 200 @step 1
   */
  rise?: number;
  /**
   * Seconds the fade takes.
   * @min 0 @max 5 @step 0.05
   */
  duration?: number;
  /**
   * Seconds to wait before it starts.
   * @min 0 @max 5 @step 0.05
   */
  delay?: number;
  /**
   * How much of it must be in view to start: 0 is any of it, 1 all of it.
   * @min 0 @max 1 @step 0.05
   */
  amount?: number;
  className?: string;
};

/** Wraps anything, and fades it in as it scrolls into view. */
export function FadeIn({
  children,
  rise = 24,
  duration = 0.6,
  delay = 0,
  amount = 0.3,
  className,
}: FadeInProps) {
  return (
    <motion.div
      className={cn(className)}
      initial={{ opacity: 0, y: rise }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount }}
      transition={{ type: 'tween', duration, delay, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  );
}
