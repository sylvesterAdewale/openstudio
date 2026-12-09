// OpenStudio UI library: border-beam v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import type { CSSProperties, ReactNode } from 'react';

export type BorderBeamProps = {
  children?: ReactNode;
  /**
   * The colour of the beam.
   * @kind colour
   */
  colour?: string;
  /**
   * Seconds for the beam to go round once.
   * @min 0.5 @max 20 @step 0.1
   */
  duration?: number;
  className?: string;
};

/** A card with a beam of light running around its border, again and again. */
export function BorderBeam({
  children,
  colour = '#22d3ee',
  duration = 4,
  className,
}: BorderBeamProps) {
  return (
    <div
      className={cn('relative overflow-hidden rounded-2xl bg-zinc-200 p-0.5', className)}
      style={{ '--beam': colour } as CSSProperties}
    >
      {/* A turning gradient behind the card; only the 2px border lets it show. */}
      <motion.div
        aria-hidden="true"
        className="absolute top-1/2 left-1/2 aspect-square w-[250%] -translate-x-1/2 -translate-y-1/2 bg-[conic-gradient(from_0deg,transparent_0deg,var(--beam)_60deg,transparent_120deg)]"
        initial={{ rotate: 0 }}
        animate={{ rotate: 360 }}
        transition={{
          type: 'tween',
          duration,
          ease: 'linear',
          repeat: Infinity,
          repeatType: 'loop',
        }}
      />
      <div className="relative rounded-[14px] bg-white p-6">{children}</div>
    </div>
  );
}
