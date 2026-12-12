// OpenStudio UI library: pricing v1. Yours to edit; OpenStudio never overwrites this file.
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type PricingProps = {
  /** The plans: each an <article> with a heading, a price, a list and a link. */
  children?: ReactNode;
  title?: string;
  /** @kind long */
  subtitle?: string;
  className?: string;
};

/**
 * Plans side by side. Each plan is ordinary markup inside it, edited on the canvas: its
 * name, price, list and button are styled here, so a new plan only needs the same parts.
 */
export function Pricing({
  children,
  title = 'Simple pricing',
  subtitle = 'Start free. Upgrade when you need more.',
  className,
}: PricingProps) {
  return (
    <section
      className={cn(
        'text-base mx-auto flex w-full max-w-5xl flex-col gap-10 px-6 py-16 lg:max-w-4xl',
        className,
      )}
    >
      <div className="flex flex-col items-center gap-2 text-center">
        <h2 className="text-3xl font-semibold tracking-tight">{title}</h2>
        <p className="text-zinc-600">{subtitle}</p>
      </div>
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 [&>article]:flex [&>article]:flex-col [&>article]:gap-4 [&>article]:rounded-2xl [&>article]:border [&>article]:border-zinc-200 [&>article]:p-6 [&_h3]:font-semibold [&_li]:text-sm [&_li]:text-zinc-600 [&_p]:text-3xl [&_p]:font-semibold [&_ul]:flex [&_ul]:flex-1 [&_ul]:flex-col [&_ul]:gap-2 [&>article>a]:rounded-full [&>article>a]:bg-zinc-900 [&>article>a]:px-4 [&>article>a]:py-2 [&>article>a]:text-center [&>article>a]:font-medium [&>article>a]:text-white">
        {children}
      </div>
    </section>
  );
}
