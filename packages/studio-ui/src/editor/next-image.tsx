import type { CSSProperties } from 'react';

/**
 * Stands in for next/image in the Library thumbnails (task L.15). The real one needs the
 * Next.js runtime, which the studio window does not have; a thumbnail only needs a picture.
 */
export default function Image({
  src,
  alt,
  fill,
  className,
}: {
  src: string;
  alt: string;
  fill?: boolean;
  sizes?: string;
  className?: string;
}) {
  const style: CSSProperties | undefined = fill
    ? { position: 'absolute', inset: 0, width: '100%', height: '100%' }
    : undefined;
  return <img src={src} alt={alt} className={className} style={style} />;
}
