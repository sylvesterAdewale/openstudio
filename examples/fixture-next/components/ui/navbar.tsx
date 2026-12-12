// OpenStudio UI library: navbar v1. Yours to edit; OpenStudio never overwrites this file.
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type NavbarProps = {
  children?: ReactNode;
  /** The site's name, linking home. */
  brand?: string;
  /** The button on the right. */
  actionLabel?: string;
  /** Where the button goes. */
  actionHref?: string;
  className?: string;
};

/** The bar at the top of every page: the site's name, its links, and one button. */
export function Navbar({
  children,
  brand = 'Acme',
  actionLabel = 'Get started',
  actionHref = '#',
  className,
}: NavbarProps) {
  return (
    <header
      className={cn(
        'text-base sticky top-0 z-40 w-full border-b border-zinc-200 bg-white/80 backdrop-blur',
        className,
      )}
    >
      <nav
        aria-label="Main"
        className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-6 lg:max-w-4xl"
      >
        <a href="/" className="font-semibold tracking-tight">
          {brand}
        </a>
        <div className="hidden flex-1 items-center gap-6 text-sm text-zinc-600 md:flex [&>a:hover]:text-zinc-900">
          {children}
        </div>
        <a
          href={actionHref}
          className="ml-auto rounded-full bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700"
        >
          {actionLabel}
        </a>
      </nav>
    </header>
  );
}
