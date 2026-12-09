// OpenStudio UI library: scroll-reveal-text v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/utils';

export type ScrollRevealTextProps = {
  /** The paragraph. @kind long */
  text?: string;
  /**
   * How visible a word is before it lights up: 0 is hidden, 1 fully shown.
   * @min 0 @max 1 @step 0.05
   */
  dim?: number;
  /**
   * Seconds a word takes to light up.
   * @min 0 @max 2 @step 0.05
   */
  duration?: number;
  className?: string;
};

/** A paragraph whose words light up as they pass the middle of the screen. */
export function ScrollRevealText({
  text = 'Every word lights up as you read it, and dims again once it has gone by.',
  dim = 0.15,
  duration = 0.3,
  className,
}: ScrollRevealTextProps) {
  const words = text.split(' ');
  return (
    <p className={cn('max-w-3xl text-3xl leading-snug font-medium', className)}>
      {/* Read once, whole, by screen readers; the animated pieces are hidden from them. */}
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((word, i) => (
          <motion.span
            key={i}
            className="inline-block whitespace-pre"
            initial={{ opacity: dim }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: false, amount: 1, margin: '-35% 0px -35% 0px' }}
            transition={{ type: 'tween', duration, ease: 'easeOut' }}
          >
            {i < words.length - 1 ? `${word} ` : word}
          </motion.span>
        ))}
      </span>
    </p>
  );
}
