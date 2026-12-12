// OpenStudio UI library: features v1. Yours to edit; OpenStudio never overwrites this file.
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type FeaturesProps = {
  /** The features: each an <article> with a heading and a few words. */
  children?: ReactNode;
  title?: string;
  /** @kind long */
  subtitle?: string;
  className?: string;
};

/** What the product does, in a grid of short tiles. */
export function Features({
  children,
  title = 'Everything you need',
  subtitle = 'The parts that matter, and nothing in the way.',
  className,
}: FeaturesProps) {
  return (
    <section
      className={cn(
        'text-base mx-auto flex w-full max-w-5xl flex-col gap-10 px-6 py-16 lg:max-w-4xl',
        className,
      )}
    >
      <div className="flex flex-col gap-2">
        <h2 className="text-3xl font-semibold tracking-tight">{title}</h2>
        <p className="text-zinc-600">{subtitle}</p>
      </div>
      <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3 [&>article]:flex [&>article]:flex-col [&>article]:gap-2 [&_h3]:font-semibold [&_p]:text-zinc-600">
        {children}
      </div>
    </section>
  );
}
