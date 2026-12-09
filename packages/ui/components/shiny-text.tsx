// OpenStudio UI library: shiny-text v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';
import type { CSSProperties } from 'react';

export type ShinyTextProps = {
  /** The text to show. */
  text?: string;
  /**
   * The text's own colour.
   * @kind colour
   */
  base?: string;
  /**
   * The colour of the sheen.
   * @kind colour
   */
  shine?: string;
  /**
   * Seconds for one pass of the sheen.
   * @min 0.5 @max 10 @step 0.1
   */
  duration?: number;
  className?: string;
};

/** Text with a sheen of light that passes across it, again and again. */
export function ShinyText({
  text = 'Now in public alpha',
  base = '#71717a',
  shine = '#ffffff',
  duration = 3,
  className,
}: ShinyTextProps) {
  // Endless motion stops for people who ask their system for less of it (WCAG 2.2.2).
  const reduce = useReducedMotion();
  return (
    <span
      className={cn('text-lg font-medium', className)}
      style={{ '--base': base, '--shine': shine } as CSSProperties}
    >
      {reduce ? (
        <span className="text-[var(--base)]">{text}</span>
      ) : (
        <motion.span
          className="inline-block bg-[linear-gradient(110deg,var(--base)_40%,var(--shine)_50%,var(--base)_60%)] bg-[length:200%_100%] bg-clip-text text-transparent"
          initial={{ backgroundPosition: '200% 50%' }}
          animate={{ backgroundPosition: '-200% 50%' }}
          transition={{
            type: 'tween',
            duration,
            ease: 'linear',
            repeat: Infinity,
            repeatType: 'loop',
          }}
        >
          {text}
        </motion.span>
      )}
    </span>
  );
}
