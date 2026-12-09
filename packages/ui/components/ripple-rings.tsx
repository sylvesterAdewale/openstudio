// OpenStudio UI library: ripple-rings v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';
import type { CSSProperties, ReactNode } from 'react';

const RING = 'absolute inset-0 rounded-full border-2 border-[var(--ring)]';

export type RippleRingsProps = {
  children?: ReactNode;
  /**
   * The rings' colour.
   * @kind colour
   */
  colour?: string;
  className?: string;
};

/** Rings that spread out from the middle one after another, like ripples on water. */
export function RippleRings({ children, colour = '#6366f1', className }: RippleRingsProps) {
  // Endless motion stops for people who ask their system for less of it (WCAG 2.2.2).
  const reduce = useReducedMotion();
  return (
    <div
      className={cn('relative flex items-center justify-center size-64', className)}
      style={{ '--ring': colour } as CSSProperties}
    >
      {reduce ? (
        <span aria-hidden="true" className={`${RING} scale-75 opacity-40`} />
      ) : (
        <>
          <motion.span
            aria-hidden="true"
            className={RING}
            initial={{ opacity: 0.8, scale: 0.2 }}
            animate={{ opacity: 0, scale: 1 }}
            transition={{
              type: 'tween',
              duration: 2.4,
              ease: 'easeOut',
              repeat: Infinity,
              repeatType: 'loop',
            }}
          />
          <motion.span
            aria-hidden="true"
            className={RING}
            initial={{ opacity: 0.8, scale: 0.2 }}
            animate={{ opacity: 0, scale: 1 }}
            transition={{
              type: 'tween',
              duration: 2.4,
              delay: 0.8,
              ease: 'easeOut',
              repeat: Infinity,
              repeatType: 'loop',
            }}
          />
          <motion.span
            aria-hidden="true"
            className={RING}
            initial={{ opacity: 0.8, scale: 0.2 }}
            animate={{ opacity: 0, scale: 1 }}
            transition={{
              type: 'tween',
              duration: 2.4,
              delay: 1.6,
              ease: 'easeOut',
              repeat: Infinity,
              repeatType: 'loop',
            }}
          />
        </>
      )}
      <div className="relative">{children}</div>
    </div>
  );
}
