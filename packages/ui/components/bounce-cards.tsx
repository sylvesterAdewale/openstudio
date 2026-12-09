// OpenStudio UI library: bounce-cards v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { Children, type ReactNode } from 'react';

const CARD =
  'absolute h-56 w-40 overflow-hidden rounded-2xl border-4 border-white bg-zinc-200 shadow-xl';

export type BounceCardsProps = {
  children?: ReactNode;
  /**
   * How far the side cards move out, in pixels.
   * @min 0 @max 300 @step 1
   */
  spread?: number;
  /**
   * How far the side cards turn, in degrees.
   * @min 0 @max 45 @step 1
   */
  tilt?: number;
  /**
   * How much they overshoot as they land: 0 is none.
   * @min 0 @max 1 @step 0.05
   */
  bounce?: number;
  /**
   * How far a card lifts on hover, in pixels.
   * @min 0 @max 40 @step 1
   */
  lift?: number;
  className?: string;
};

/** Three cards that spring out into a fan as they come into view, each lifting on hover. */
export function BounceCards({
  children,
  spread = 120,
  tilt = 8,
  bounce = 0.4,
  lift = 10,
  className,
}: BounceCardsProps) {
  const cards = Children.toArray(children);
  return (
    <div className={cn('relative flex h-72 w-full items-center justify-center', className)}>
      <motion.div
        className={CARD}
        initial={{ opacity: 0, x: 0, scale: 0.6, rotate: 0 }}
        whileInView={{ opacity: 1, x: -spread, scale: 1, rotate: -tilt }}
        viewport={{ once: true, amount: 0.5 }}
        whileHover={{ y: -lift, transition: { type: 'spring', duration: 0.3, bounce: 0 } }}
        transition={{ type: 'spring', duration: 0.8, bounce }}
      >
        {cards[0]}
      </motion.div>
      <motion.div
        className={CARD}
        initial={{ opacity: 0, x: 0, scale: 0.6, rotate: 0 }}
        whileInView={{ opacity: 1, x: spread, scale: 1, rotate: tilt }}
        viewport={{ once: true, amount: 0.5 }}
        whileHover={{ y: -lift, transition: { type: 'spring', duration: 0.3, bounce: 0 } }}
        transition={{ type: 'spring', duration: 0.8, bounce }}
      >
        {cards[2]}
      </motion.div>
      <motion.div
        className={`${CARD} z-10`}
        initial={{ opacity: 0, scale: 0.6 }}
        whileInView={{ opacity: 1, scale: 1 }}
        viewport={{ once: true, amount: 0.5 }}
        whileHover={{ y: -lift, transition: { type: 'spring', duration: 0.3, bounce: 0 } }}
        transition={{ type: 'spring', duration: 0.8, bounce }}
      >
        {cards[1]}
      </motion.div>
    </div>
  );
}
