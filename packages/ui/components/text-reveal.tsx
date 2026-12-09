// OpenStudio UI library: text-reveal v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion, stagger } from 'motion/react';
import { cn } from '@/lib/utils';

export type TextRevealProps = {
  /** The text to reveal. */
  text?: string;
  /** Reveal it a word at a time, or a letter at a time. */
  by?: 'words' | 'letters';
  /**
   * Seconds between one piece and the next.
   * @min 0 @max 1 @step 0.01
   */
  each?: number;
  /**
   * How far each piece rises, in pixels.
   * @min 0 @max 200 @step 1
   */
  rise?: number;
  /**
   * Seconds each piece takes.
   * @min 0 @max 5 @step 0.05
   */
  duration?: number;
  className?: string;
};

/** Words or letters rise and fade in one after another as the text scrolls into view. */
export function TextReveal({
  text = 'Build something people love',
  by = 'words',
  each = 0.08,
  rise = 16,
  duration = 0.5,
  className,
}: TextRevealProps) {
  const pieces = by === 'letters' ? Array.from(text) : text.split(' ');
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
        {pieces.map((piece, i) => (
          <motion.span
            key={i}
            className="inline-block whitespace-pre"
            variants={{
              hidden: { opacity: 0, y: rise },
              visible: {
                opacity: 1,
                y: 0,
                transition: { type: 'tween', duration, ease: 'easeOut' },
              },
            }}
          >
            {by === 'words' && i < pieces.length - 1 ? `${piece} ` : piece}
          </motion.span>
        ))}
      </motion.span>
    </p>
  );
}
