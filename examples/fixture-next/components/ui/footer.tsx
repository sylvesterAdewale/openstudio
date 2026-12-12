// OpenStudio UI library: footer v1. Yours to edit; OpenStudio never overwrites this file.
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type FooterProps = {
  children?: ReactNode;
  /** The site's name. */
  brand?: string;
  /** The small print. */
  note?: string;
  className?: string;
};

/** The foot of every page: the site's name, its links, and the small print. */
export function Footer({
  children,
  brand = 'Acme',
  note = '© 2026 Acme. All rights reserved.',
  className,
}: FooterProps) {
  return (
    <footer className={cn('text-base w-full border-t border-zinc-200', className)}>
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-12 md:flex-row md:items-center md:justify-between lg:px-4 lg:py-8 lg:max-w-4xl">
        <p className="font-semibold tracking-tight">{brand}</p>
        <nav
          aria-label="Footer"
          className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-zinc-600 [&>a:hover]:text-zinc-900"
        >
          {children}
        </nav>
        <p className="text-sm text-zinc-500">{note}</p>
      </div>
    </footer>
  );
}
