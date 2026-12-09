// OpenStudio UI library: parallax-image v1. Yours to edit; OpenStudio never overwrites this file.
'use client';

import { cn } from '@/lib/utils';
import Image from 'next/image';
import { ScrollEffect } from '../openstudio/ScrollEffect';

export type ParallaxImageProps = {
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
  className?: string;
};

/**
 * An image that moves against the scroll, so it seems to sit further back than the page.
 * Its movement is edited in this file with the Animate tab, for every use at once.
 */
export function ParallaxImage({
  src = '',
  alt = '',
  sizes = '100vw',
  className,
}: ParallaxImageProps) {
  return (
    // A grid, so the scroll wrapper and the picture inside it fill the frame's height.
    <div className={cn('relative grid overflow-hidden h-80 w-full rounded-2xl', className)}>
      <ScrollEffect
        from={{ y: -40, scale: 1.3 }}
        to={{ y: 40, scale: 1.3 }}
        offset={['start end', 'end start']}
        range={[0, 1]}
      >
        <div className="relative h-full">
          {src ? (
            <Image src={src} alt={alt} sizes={sizes} fill className="object-cover" />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-zinc-300 to-zinc-600" />
          )}
        </div>
      </ScrollEffect>
    </div>
  );
}
