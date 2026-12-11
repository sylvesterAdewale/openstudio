// OpenStudio UI library: content-card v1. Yours to edit; OpenStudio never overwrites this file.
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type ContentCardProps = {
  children?: ReactNode;
  title?: string;
  /** @kind long */
  description?: string;
  className?: string;
};

/** A titled box with a few words, and anything else inside it. */
export function ContentCard({
  children,
  title = 'Card title',
  description = 'A few words about it.',
  className,
}: ContentCardProps) {
  return (
    <article
      className={cn(
        'text-base flex flex-col gap-2 rounded-2xl border border-zinc-200 bg-white p-6',
        className,
      )}
    >
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="text-zinc-600">{description}</p>
      {children}
    </article>
  );
}
