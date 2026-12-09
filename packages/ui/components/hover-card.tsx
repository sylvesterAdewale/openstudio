// OpenStudio UI library: hover-card v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

export type HoverCardProps = {
  children?: ReactNode;
  /**
   * How far it lifts on hover, in pixels.
   * @min 0 @max 40 @step 1
   */
  lift?: number;
  /**
   * Seconds the lift takes.
   * @min 0.05 @max 2 @step 0.05
   */
  duration?: number;
  className?: string;
};

/** A card that lifts towards the pointer, with a soft shadow under it. */
export function HoverCard({ children, lift = 6, duration = 0.3, className }: HoverCardProps) {
  return (
    <motion.div
      className={cn('rounded-2xl border border-zinc-200 bg-white p-6', className)}
      whileHover={{
        y: -lift,
        boxShadow: '0 20px 40px rgba(0, 0, 0, 0.12)',
        transition: { type: 'spring', duration, bounce: 0 },
      }}
    >
      {children}
    </motion.div>
  );
}
