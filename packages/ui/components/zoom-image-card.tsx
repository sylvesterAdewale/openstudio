// OpenStudio UI library: zoom-image-card v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { motion } from 'motion/react';
import type { ReactNode } from 'react';

/** A card whose picture zooms in gently under the pointer. */
export function ZoomImageCard({
  children,
  src = '',
  alt = '',
  zoom = 1.08,
  className = 'w-full max-w-sm rounded-2xl border border-zinc-200 bg-white',
}: {
  children?: ReactNode;
  /**
   * The picture: a URL, or a path in public/. Empty shows a gradient.
   * @kind image
   */
  src?: string;
  /** What the picture shows, for people who cannot see it. */
  alt?: string;
  /**
   * How far the picture zooms in on hover: 1 is not at all.
   * @min 1 @max 1.5 @step 0.01
   */
  zoom?: number;
  className?: string;
}) {
  return (
    <div className={`overflow-hidden ${className}`}>
      <div className="grid aspect-[4/3] overflow-hidden">
        <motion.div
          className="h-full"
          whileHover={{
            scale: zoom,
            transition: { type: 'tween', duration: 0.5, ease: 'easeOut' },
          }}
        >
          {src ? (
            <img src={src} alt={alt} className="h-full w-full object-cover" />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-emerald-200 to-teal-500" />
          )}
        </motion.div>
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}
