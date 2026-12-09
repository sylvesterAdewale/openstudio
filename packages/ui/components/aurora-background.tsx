// OpenStudio UI library: aurora-background v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import type { CSSProperties, ReactNode } from 'react';

export type AuroraBackgroundProps = {
  children?: ReactNode;
  /** @kind colour */
  first?: string;
  /** @kind colour */
  second?: string;
  /** @kind colour */
  third?: string;
  /**
   * Seconds for one drift: higher is calmer.
   * @min 2 @max 60 @step 1
   */
  duration?: number;
  className?: string;
};

/** Soft blurred colour drifting slowly behind whatever is inside. */
export function AuroraBackground({
  children,
  first = '#a78bfa',
  second = '#22d3ee',
  third = '#f472b6',
  duration = 12,
  className,
}: AuroraBackgroundProps) {
  return (
    <div
      className={cn(
        'relative isolate flex w-full items-center justify-center overflow-hidden min-h-80 rounded-3xl bg-zinc-950',
        className,
      )}
      style={{ '--first': first, '--second': second, '--third': third } as CSSProperties}
    >
      <motion.div
        aria-hidden="true"
        className="absolute -top-1/4 -left-1/4 -z-10 size-2/3 rounded-full bg-[var(--first)] opacity-50 blur-3xl"
        initial={{ x: 0, y: 0, scale: 1 }}
        animate={{ x: 80, y: 40, scale: 1.2 }}
        transition={{
          type: 'tween',
          duration,
          ease: 'easeInOut',
          repeat: Infinity,
          repeatType: 'mirror',
        }}
      />
      <motion.div
        aria-hidden="true"
        className="absolute -right-1/4 -bottom-1/4 -z-10 size-2/3 rounded-full bg-[var(--second)] opacity-50 blur-3xl"
        initial={{ x: 0, y: 0, scale: 1.1 }}
        animate={{ x: -60, y: -50, scale: 0.9 }}
        transition={{
          type: 'tween',
          duration,
          ease: 'easeInOut',
          repeat: Infinity,
          repeatType: 'mirror',
        }}
      />
      <motion.div
        aria-hidden="true"
        className="absolute top-1/4 left-1/3 -z-10 size-1/2 rounded-full bg-[var(--third)] opacity-40 blur-3xl"
        initial={{ x: 0, y: 0, scale: 0.9 }}
        animate={{ x: 40, y: -60, scale: 1.15 }}
        transition={{
          type: 'tween',
          duration,
          ease: 'easeInOut',
          repeat: Infinity,
          repeatType: 'mirror',
        }}
      />
      <div className="relative">{children}</div>
    </div>
  );
}
