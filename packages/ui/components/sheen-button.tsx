// OpenStudio UI library: sheen-button v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/utils';

export type SheenButtonProps = {
  /** What the button says. */
  label?: string;
  /**
   * Seconds for one sweep.
   * @min 0.2 @max 5 @step 0.1
   */
  duration?: number;
  /**
   * Seconds between sweeps.
   * @min 0 @max 10 @step 0.1
   */
  pause?: number;
  /**
   * Its size under the pointer: 1 is its own size.
   * @min 1 @max 1.3 @step 0.01
   */
  grow?: number;
  className?: string;
};

/** A button with a streak of light sweeping across it now and then. */
export function SheenButton({
  label = 'Start free trial',
  duration = 0.9,
  pause = 2.5,
  grow = 1.03,
  className,
}: SheenButtonProps) {
  return (
    <motion.button
      type="button"
      className={cn(
        'relative overflow-hidden rounded-full bg-zinc-900 px-6 py-3 font-medium text-white',
        className,
      )}
      whileHover={{ scale: grow, transition: { type: 'spring', duration: 0.3, bounce: 0.3 } }}
      whileTap={{ scale: 0.97, transition: { type: 'spring', duration: 0.2, bounce: 0 } }}
    >
      <motion.span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/40 to-transparent"
        initial={{ x: '-150%' }}
        animate={{ x: '300%' }}
        transition={{
          type: 'tween',
          duration,
          ease: 'easeInOut',
          repeat: Infinity,
          repeatType: 'loop',
          repeatDelay: pause,
        }}
      />
      <span className="relative">{label}</span>
    </motion.button>
  );
}
