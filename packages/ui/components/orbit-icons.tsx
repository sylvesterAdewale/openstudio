// OpenStudio UI library: orbit-icons v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { Children, type ReactNode } from 'react';

export type OrbitIconsProps = {
  children?: ReactNode;
  /**
   * How far from the centre the icons circle, in pixels.
   * @min 20 @max 400 @step 1
   */
  radius?: number;
  /**
   * Seconds for one full circle.
   * @min 2 @max 120 @step 1
   */
  duration?: number;
  className?: string;
};

/** Icons circling a centre, each staying upright as it goes round. */
export function OrbitIcons({ children, radius = 110, duration = 20, className }: OrbitIconsProps) {
  const icons = Children.toArray(children);
  return (
    <div className={cn('relative size-72', className)}>
      <div
        aria-hidden="true"
        className="absolute rounded-full border border-zinc-200"
        style={{ inset: `calc(50% - ${radius}px)` }}
      />
      <motion.div
        className="absolute inset-0"
        initial={{ rotate: 0 }}
        animate={{ rotate: 360 }}
        transition={{
          type: 'tween',
          duration,
          ease: 'linear',
          repeat: Infinity,
          repeatType: 'loop',
        }}
      >
        {icons.map((icon, i) => (
          // Each icon's place on the circle, spread evenly.
          <div
            key={i}
            className="absolute top-1/2 left-1/2"
            style={{
              transform: `rotate(${(360 / icons.length) * i}deg) translateX(${radius}px) rotate(${(-360 / icons.length) * i}deg)`,
            }}
          >
            {/* Turning back as the ring turns keeps the icon upright. */}
            <motion.div
              className="-translate-x-1/2 -translate-y-1/2"
              initial={{ rotate: 0 }}
              animate={{ rotate: -360 }}
              transition={{
                type: 'tween',
                duration,
                ease: 'linear',
                repeat: Infinity,
                repeatType: 'loop',
              }}
            >
              {icon}
            </motion.div>
          </div>
        ))}
      </motion.div>
    </div>
  );
}
