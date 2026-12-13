// OpenStudio UI library: default-hero v1. Yours to edit; OpenStudio never overwrites this file.
import { cn } from '@/lib/utils';

export type DefaultHeroProps = {
  /** A short line above the title. Empty hides it. */
  eyebrow?: string;
  /** The page's main heading. */
  title?: string;
  /** A sentence or two under the title. @kind long */
  subtitle?: string;
  /** The main button. */
  primaryLabel?: string;
  /** Where the main button goes. */
  primaryHref?: string;
  /** The second button. Empty hides it. */
  secondaryLabel?: string;
  /** Where the second button goes. */
  secondaryHref?: string;
  className?: string;
};

/** The top of a landing page: a heading, a few words, and the next step. */
export function DefaultHero({
  eyebrow = 'Now in public alpha',
  title = 'Build pages people remember',
  subtitle = 'Design and animate on your real app. Every change is plain code in your repo.',
  primaryLabel = 'Get started',
  primaryHref = '#',
  secondaryLabel = 'Learn more',
  secondaryHref = '#',
  className,
}: DefaultHeroProps) {
  return (
    <section
      className={cn(
        'text-base mx-auto flex max-w-3xl flex-col items-center gap-6 px-6 py-24 text-center',
        className,
      )}
    >
      {eyebrow && (
        <p className="rounded-full border border-zinc-200 px-3 py-1 text-sm text-zinc-600">
          {eyebrow}
        </p>
      )}
      <h1 className="text-5xl font-semibold tracking-tight text-balance">{title}</h1>
      <p className="max-w-xl text-lg text-pretty text-zinc-600">{subtitle}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <a
          href={primaryHref}
          className="rounded-full bg-zinc-900 px-6 py-3 font-medium text-white hover:bg-zinc-700"
        >
          {primaryLabel}
        </a>
        {secondaryLabel && (
          <a
            href={secondaryHref}
            className="rounded-full border border-zinc-200 px-6 py-3 font-medium hover:bg-zinc-50"
          >
            {secondaryLabel}
          </a>
        )}
      </div>
    </section>
  );
}
