// OpenStudio UI library: testimonial v1. Yours to edit; OpenStudio never overwrites this file.
import { cn } from '@/lib/utils';

export type TestimonialProps = {
  /** What they said. @kind long */
  quote?: string;
  /** Who said it. */
  author?: string;
  /** Their role, and where. */
  role?: string;
  className?: string;
};

/** One customer, in their own words. */
export function Testimonial({
  quote = 'We shipped our new site in a week, and every change was a clean pull request.',
  author = 'Sam Rivera',
  role = 'Head of design, Northwind',
  className,
}: TestimonialProps) {
  return (
    <figure
      className={cn(
        'text-base mx-auto flex max-w-2xl flex-col gap-6 px-6 py-16 text-center',
        className,
      )}
    >
      <blockquote className="text-2xl font-medium tracking-tight text-balance">
        “<span>{quote}</span>”
      </blockquote>
      <figcaption className="text-sm text-zinc-600">
        <span className="font-semibold text-zinc-900">{author}</span> · <span>{role}</span>
      </figcaption>
    </figure>
  );
}
