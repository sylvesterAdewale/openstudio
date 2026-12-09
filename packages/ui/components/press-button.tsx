// OpenStudio UI library: press-button v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/utils';

export type PressButtonProps = {
  /** What the button says. */
  label?: string;
  /**
   * Its size under the pointer: 1 is its own size.
   * @min 1 @max 1.3 @step 0.01
   */
  grow?: number;
  /**
   * Its size while pressed: 1 is its own size.
   * @min 0.7 @max 1 @step 0.01
   */
  press?: number;
  className?: string;
};

/** A button that grows a little under the pointer and pushes in when pressed. */
export function PressButton({
  label = 'Get started',
  grow = 1.04,
  press = 0.96,
  className,
}: PressButtonProps) {
  return (
    <motion.button
      type="button"
      className={cn('rounded-full bg-zinc-900 px-6 py-3 font-medium text-white', className)}
      whileHover={{ scale: grow, transition: { type: 'spring', duration: 0.3, bounce: 0.3 } }}
      whileTap={{ scale: press, transition: { type: 'spring', duration: 0.2, bounce: 0 } }}
    >
      {label}
    </motion.button>
  );
}
