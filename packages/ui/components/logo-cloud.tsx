// OpenStudio UI library: logo-cloud v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion, stagger } from 'motion/react';
import { cn } from '@/lib/utils';
import { Children, type ReactNode } from 'react';

export type LogoCloudProps = {
  children?: ReactNode;
  /**
   * Seconds between one logo and the next.
   * @min 0 @max 1 @step 0.01
   */
  each?: number;
  /**
   * How visible a logo is at rest: 1 is fully.
   * @min 0.1 @max 1 @step 0.05
   */
  dim?: number;
  className?: string;
};

/** Logos that fade in one after another, resting dim and brightening under the pointer. */
export function LogoCloud({ children, each = 0.08, dim = 0.5, className }: LogoCloudProps) {
  return (
    <motion.div
      className={cn('flex flex-wrap items-center justify-center gap-x-12 gap-y-6', className)}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.5 }}
      variants={{ visible: { transition: { delayChildren: stagger(each) } } }}
    >
      {Children.toArray(children).map((logo, i) => (
        <motion.div
          key={i}
          variants={{
            hidden: { opacity: 0, y: 8 },
            visible: {
              opacity: dim,
              y: 0,
              transition: { type: 'tween', duration: 0.5, ease: 'easeOut' },
            },
          }}
          whileHover={{ opacity: 1, transition: { type: 'tween', duration: 0.2, ease: 'easeOut' } }}
        >
          {logo}
        </motion.div>
      ))}
    </motion.div>
  );
}
