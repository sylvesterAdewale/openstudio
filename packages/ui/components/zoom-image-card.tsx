// OpenStudio UI library: zoom-image-card v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import Image from 'next/image';
import type { ReactNode } from 'react';

export type ZoomImageCardProps = {
  children?: ReactNode;
  /**
   * The image: a path in public/, or a URL from a host listed in next.config under
   * images.remotePatterns. Empty shows a gradient.
   * @kind image
   */
  src?: string;
  /** What the picture shows, for people who cannot see it. */
  alt?: string;
  /**
   * How wide the picture shows at each screen width, so the browser downloads the right size.
   * @kind long
   */
  sizes?: string;
  /**
   * How far the picture zooms in on hover: 1 is not at all.
   * @min 1 @max 1.5 @step 0.01
   */
  zoom?: number;
  className?: string;
};

/** A card whose picture zooms in gently under the pointer. */
export function ZoomImageCard({
  children,
  src = '',
  alt = '',
  sizes = '(min-width: 640px) 384px, 100vw',
  zoom = 1.08,
  className,
}: ZoomImageCardProps) {
  return (
    <div
      className={cn(
        'overflow-hidden w-full max-w-sm rounded-2xl border border-zinc-200 bg-white',
        className,
      )}
    >
      <div className="grid aspect-[4/3] overflow-hidden">
        <motion.div
          className="relative h-full"
          whileHover={{
            scale: zoom,
            transition: { type: 'tween', duration: 0.5, ease: 'easeOut' },
          }}
        >
          {src ? (
            <Image src={src} alt={alt} sizes={sizes} fill className="object-cover" />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-emerald-200 to-teal-500" />
          )}
        </motion.div>
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}
