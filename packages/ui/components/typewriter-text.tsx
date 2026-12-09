// OpenStudio UI library: typewriter-text v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion, stagger, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

export type TypewriterTextProps = {
  /** The text to type. */
  text?: string;
  /**
   * Seconds between one letter and the next.
   * @min 0.01 @max 0.5 @step 0.01
   */
  each?: number;
  /** Show a blinking cursor after the text. */
  cursor?: boolean;
  className?: string;
};

/** Letters appear one at a time, as if typed, behind a blinking cursor. */
export function TypewriterText({
  text = 'Hello, world.',
  each = 0.06,
  cursor = true,
  className,
}: TypewriterTextProps) {
  // Endless motion stops for people who ask their system for less of it (WCAG 2.2.2).
  const reduce = useReducedMotion();
  return (
    <span className={cn('font-mono text-2xl', className)}>
      {/* Read once, whole, by screen readers; the animated pieces are hidden from them. */}
      <span className="sr-only">{text}</span>
      <motion.span
        aria-hidden="true"
        initial="hidden"
        whileInView="visible"
        viewport={{ once: true, amount: 0.5 }}
        variants={{ visible: { transition: { delayChildren: stagger(each) } } }}
      >
        {Array.from(text).map((letter, i) => (
          <motion.span
            key={i}
            className="whitespace-pre"
            variants={{
              hidden: { opacity: 0 },
              visible: { opacity: 1, transition: { type: 'tween', duration: 0, ease: 'linear' } },
            }}
          >
            {letter}
          </motion.span>
        ))}
      </motion.span>
      {cursor && reduce && (
        <span
          aria-hidden="true"
          className="ml-0.5 inline-block w-[0.08em] self-stretch bg-current align-[-0.1em]"
        >
          &nbsp;
        </span>
      )}
      {cursor && !reduce && (
        <motion.span
          aria-hidden="true"
          className="ml-0.5 inline-block w-[0.08em] self-stretch bg-current align-[-0.1em]"
          initial={{ opacity: 1 }}
          animate={{ opacity: 0 }}
          transition={{
            type: 'tween',
            duration: 0.5,
            ease: 'easeInOut',
            repeat: Infinity,
            repeatType: 'mirror',
          }}
        >
          &nbsp;
        </motion.span>
      )}
    </span>
  );
}
