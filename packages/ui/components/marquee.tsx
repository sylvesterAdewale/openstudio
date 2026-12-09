// OpenStudio UI library: marquee v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { Children, type ReactNode } from 'react';

export type MarqueeProps = {
  children?: ReactNode;
  /**
   * Seconds for one full pass: higher is slower.
   * @min 2 @max 120 @step 1
   */
  duration?: number;
  className?: string;
};

/** An endless row (logos, quotes) that glides sideways and never ends. */
export function Marquee({ children, duration = 20, className }: MarqueeProps) {
  const items = Children.toArray(children);
  return (
    <div className={cn('overflow-hidden', className)}>
      {/* Two copies side by side; moving by half the track brings the second where the first was. */}
      <motion.div
        className="flex w-max"
        initial={{ x: 0 }}
        animate={{ x: '-50%' }}
        transition={{
          type: 'tween',
          duration,
          ease: 'linear',
          repeat: Infinity,
          repeatType: 'loop',
        }}
      >
        {[0, 1].map((copy) => (
          <div
            key={copy}
            aria-hidden={copy === 1}
            className="flex shrink-0 items-center gap-12 pr-12"
          >
            {items}
          </div>
        ))}
      </motion.div>
    </div>
  );
}
