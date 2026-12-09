// OpenStudio UI library: bento-grid v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion, stagger } from 'motion/react';
import { cn } from '@/lib/utils';
import { Children, type ReactNode } from 'react';

export type BentoGridProps = {
  children?: ReactNode;
  /**
   * Seconds between one tile and the next.
   * @min 0 @max 1 @step 0.01
   */
  each?: number;
  /**
   * How far each tile rises as it comes in, in pixels.
   * @min 0 @max 200 @step 1
   */
  rise?: number;
  /**
   * How far a tile lifts on hover, in pixels.
   * @min 0 @max 40 @step 1
   */
  lift?: number;
  className?: string;
};

/** Tiles of mixed sizes that rise in one after another, and lift on hover. */
export function BentoGrid({
  children,
  each = 0.08,
  rise = 24,
  lift = 4,
  className,
}: BentoGridProps) {
  return (
    <motion.div
      className={cn('grid w-full auto-rows-[10rem] gap-4 sm:grid-cols-3', className)}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.2 }}
      variants={{ visible: { transition: { delayChildren: stagger(each) } } }}
    >
      {Children.toArray(children).map((child, i) => (
        // The first tile is the big one; the rest fill in around it.
        <motion.div
          key={i}
          className={i === 0 ? 'sm:col-span-2 sm:row-span-2' : ''}
          variants={{
            hidden: { opacity: 0, y: rise },
            visible: {
              opacity: 1,
              y: 0,
              transition: { type: 'tween', duration: 0.5, ease: 'easeOut' },
            },
          }}
          whileHover={{ y: -lift, transition: { type: 'spring', duration: 0.3, bounce: 0 } }}
        >
          {child}
        </motion.div>
      ))}
    </motion.div>
  );
}
