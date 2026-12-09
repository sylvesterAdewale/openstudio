// OpenStudio UI library: blur-text v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion, stagger } from 'motion/react';
import { cn } from '@/lib/utils';

export type BlurTextProps = {
  /** The text to show. */
  text?: string;
  /**
   * Seconds between one word and the next.
   * @min 0 @max 1 @step 0.01
   */
  each?: number;
  /**
   * Seconds each word takes to come into focus.
   * @min 0 @max 5 @step 0.05
   */
  duration?: number;
  className?: string;
};

/** Words come into focus one after another as the text scrolls into view. */
export function BlurText({
  text = 'Sharper with every word',
  each = 0.1,
  duration = 0.6,
  className,
}: BlurTextProps) {
  const words = text.split(' ');
  return (
    <p className={cn('text-4xl font-semibold tracking-tight', className)}>
      {/* Read once, whole, by screen readers; the animated pieces are hidden from them. */}
      <span className="sr-only">{text}</span>
      <motion.span
        aria-hidden="true"
        initial="hidden"
        whileInView="visible"
        viewport={{ once: true, amount: 0.5 }}
        variants={{ visible: { transition: { delayChildren: stagger(each) } } }}
      >
        {words.map((word, i) => (
          <motion.span
            key={i}
            className="inline-block whitespace-pre"
            variants={{
              hidden: { opacity: 0, filter: 'blur(10px)' },
              visible: {
                opacity: 1,
                filter: 'blur(0px)',
                transitionEnd: { filter: 'none' },
                transition: { type: 'tween', duration, ease: 'easeOut' },
              },
            }}
          >
            {i < words.length - 1 ? `${word} ` : word}
          </motion.span>
        ))}
      </motion.span>
    </p>
  );
}
