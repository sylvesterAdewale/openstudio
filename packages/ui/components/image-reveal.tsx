// OpenStudio UI library: image-reveal v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import Image from 'next/image';

export type ImageRevealProps = {
  /**
   * The image: a path in public/, or a URL from a host listed in next.config under
   * images.remotePatterns. Empty shows a gradient.
   * @kind image
   */
  src?: string;
  /** What the image shows, for people who cannot see it. */
  alt?: string;
  /**
   * How wide the picture shows at each screen width, so the browser downloads the right size.
   * @kind long
   */
  sizes?: string;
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
  sizes = '100vw',
  zoom = 1.2,
  duration = 1.2,
  className,
}: ImageRevealProps) {
  return (
    // A grid, so the picture fills the frame's height.
    <div className={cn('grid overflow-hidden h-80 w-full rounded-2xl', className)}>
      <motion.div
        className="relative h-full"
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
          <Image src={src} alt={alt} sizes={sizes} fill className="object-cover" />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-indigo-300 to-violet-600" />
        )}
      </motion.div>
    </div>
  );
}
