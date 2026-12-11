// OpenStudio UI library: cta v1. Yours to edit; OpenStudio never overwrites this file.
import { cn } from '@/lib/utils';

export type CtaProps = {
  title?: string;
  /** @kind long */
  subtitle?: string;
  /** The button. */
  actionLabel?: string;
  /** Where the button goes. */
  actionHref?: string;
  className?: string;
};

/** A closing call to action: one line, one sentence, one button. */
export function Cta({
  title = 'Ready to start?',
  subtitle = 'Set it up in a minute. No credit card needed.',
  actionLabel = 'Get started',
  actionHref = '#',
  className,
}: CtaProps) {
  return (
    <section
      className={cn(
        'text-base mx-auto flex w-full max-w-5xl flex-col items-center gap-4 rounded-3xl bg-zinc-900 px-6 py-16 text-center text-white',
        className,
      )}
    >
      <h2 className="text-3xl font-semibold tracking-tight">{title}</h2>
      <p className="max-w-lg text-zinc-300">{subtitle}</p>
      <a
        href={actionHref}
        className="mt-2 rounded-full bg-white px-6 py-3 font-medium text-zinc-900 hover:bg-zinc-200"
      >
        {actionLabel}
      </a>
    </section>
  );
}
