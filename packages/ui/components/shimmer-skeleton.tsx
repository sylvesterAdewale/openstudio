// OpenStudio UI library: shimmer-skeleton v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/utils';

export type ShimmerSkeletonProps = {
  /**
   * How many lines to show.
   * @min 1 @max 12 @step 1
   */
  lines?: number;
  /**
   * Seconds for one sweep of the sheen.
   * @min 0.3 @max 5 @step 0.1
   */
  duration?: number;
  className?: string;
};

/** A loading placeholder: grey lines with a sheen sweeping across them. */
export function ShimmerSkeleton({ lines = 3, duration = 1.5, className }: ShimmerSkeletonProps) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={cn('flex flex-col gap-3 w-full max-w-md', className)}
    >
      {Array.from({ length: lines }, (_, i) => (
        // The last line is shorter, like the end of a paragraph.
        <div
          key={i}
          className={`relative h-4 overflow-hidden rounded-md bg-zinc-200 ${i === lines - 1 && lines > 1 ? 'w-2/3' : 'w-full'}`}
        >
          <motion.div
            className="absolute inset-0 bg-gradient-to-r from-transparent via-white/70 to-transparent"
            initial={{ x: '-100%' }}
            animate={{ x: '100%' }}
            transition={{
              type: 'tween',
              duration,
              ease: 'linear',
              repeat: Infinity,
              repeatType: 'loop',
            }}
          />
        </div>
      ))}
    </div>
  );
}
