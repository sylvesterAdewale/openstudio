// OpenStudio UI library: action-button v1. Yours to edit; OpenStudio never overwrites this file.
import { cn } from '@/lib/utils';

const VARIANTS = {
  primary: 'bg-zinc-900 text-white hover:bg-zinc-700',
  secondary: 'border border-zinc-200 bg-white hover:bg-zinc-50',
  ghost: 'hover:bg-zinc-100',
};
const SIZES = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-5 py-2.5 text-base',
  lg: 'px-6 py-3 text-lg',
};

export type ActionButtonProps = {
  /** What the button says. */
  label?: string;
  /** Where it goes: a link when set, a button when empty. */
  href?: string;
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
};

/** A button, or a link that looks like one. */
export function ActionButton({
  label = 'Button',
  href = '',
  variant = 'primary',
  size = 'md',
  className,
}: ActionButtonProps) {
  const classes = cn(
    'inline-flex items-center justify-center rounded-full font-medium transition-colors',
    VARIANTS[variant],
    SIZES[size],
    className,
  );
  return href ? (
    <a href={href} className={classes}>
      {label}
    </a>
  ) : (
    <button type="button" className={classes}>
      {label}
    </button>
  );
}
