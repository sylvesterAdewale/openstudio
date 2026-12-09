// OpenStudio UI library: image-reveal v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/utils';

export type ImageRevealProps = {
  /**
   * The image: a URL, or a path in public/. Empty shows a gradient.
   * @kind image
   */
  src?: string;
  /** What the image shows, for people who cannot see it. */
  alt?: string;
  /**
   * How zoomed in it starts: 1 is not at all.
   * @min 1 @max 2 @step 0.05
   */
  zoom?: number;
  /**
   * Seconds it takes to settle.
   * @min 0.1 @max 5 @step 0.05
   */
  duration?: number;
  className?: string;
};

/** An image that settles out of a slight zoom and blur as it scrolls into view. */
export function ImageReveal({
  src = '',
  alt = '',
  zoom = 1.2,
  duration = 1.2,
  className,
}: ImageRevealProps) {
  return (
    // A grid, so the picture fills the frame's height.
    <div className={cn('grid overflow-hidden h-80 w-full rounded-2xl', className)}>
      <motion.div
        className="h-full"
        initial={{ opacity: 0, scale: zoom, filter: 'blur(12px)' }}
        whileInView={{
          opacity: 1,
          scale: 1,
          filter: 'blur(0px)',
          transitionEnd: { filter: 'none' },
        }}
        viewport={{ once: true, amount: 0.3 }}
        transition={{ type: 'tween', duration, ease: 'easeOut' }}
      >
        {src ? (
          <img src={src} alt={alt} className="h-full w-full object-cover" />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-indigo-300 to-violet-600" />
        )}
      </motion.div>
    </div>
  );
}
