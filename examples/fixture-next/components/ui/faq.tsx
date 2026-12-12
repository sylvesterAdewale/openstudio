// OpenStudio UI library: faq v1. Yours to edit; OpenStudio never overwrites this file.
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type FaqProps = {
  /** The questions: each a <details> with a <summary> question and an answer. */
  children?: ReactNode;
  title?: string;
  className?: string;
};

/**
 * Questions that open to show their answers. Built on <details>, so it works with a
 * keyboard and screen readers, and without JavaScript.
 */
export function Faq({ children, title = 'Questions', className }: FaqProps) {
  return (
    <section
      className={cn('text-base mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-16', className)}
    >
      <h2 className="text-3xl font-semibold tracking-tight">{title}</h2>
      <div className="flex flex-col divide-y divide-zinc-200 border-y border-zinc-200 [&>details]:py-4 [&_p]:pt-2 [&_p]:text-zinc-600 [&_summary]:cursor-pointer [&_summary]:font-medium">
        {children}
      </div>
    </section>
  );
}
