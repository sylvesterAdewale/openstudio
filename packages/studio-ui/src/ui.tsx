import type { ButtonHTMLAttributes, ReactNode } from 'react';

/** Small shared pieces of the editor chrome. */

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

export function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <rect width="20" height="20" rx="6" fill="var(--color-accent)" />
      <circle cx="10" cy="10" r="4.25" fill="none" stroke="#fff" strokeWidth="2" />
    </svg>
  );
}

export function IconButton({
  label,
  active,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={cx(
        'grid size-7 place-items-center rounded-control transition-colors',
        active ? 'bg-control-active text-fg' : 'text-fg-2 hover:bg-control hover:text-fg',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/** A titled block in the inspector, separated from its neighbours by a hairline. */
export function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="border-b border-line px-4 py-3">
      <header className="flex h-7 items-center justify-between">
        <h3 className="font-semibold text-fg">{title}</h3>
        {action}
      </header>
      {children && <div className="mt-1 flex flex-col gap-2">{children}</div>}
    </section>
  );
}

/** Label on the left, control filling the right two thirds. */
export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[76px_1fr] items-center gap-2">
      <span className="truncate text-fg-2">{label}</span>
      <div className="flex min-w-0 gap-2">{children}</div>
    </div>
  );
}

export function ReadOnlyField({
  value,
  placeholder = '—',
}: {
  value?: string | undefined;
  placeholder?: string;
}) {
  return (
    <div
      className={cx(
        'flex h-7 min-w-0 flex-1 items-center truncate rounded-control bg-control px-2',
        value ? 'text-fg' : 'text-fg-3',
      )}
    >
      {value ?? placeholder}
    </div>
  );
}

export function NumberField({
  value,
  onChange,
  min,
  max,
  step = 0.05,
  suffix,
  label,
}: {
  value: number;
  onChange(value: number): void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  label: string;
}) {
  return (
    <label className="flex h-7 min-w-0 flex-1 items-center rounded-control bg-control px-2 focus-within:outline focus-within:outline-accent">
      <input
        type="number"
        aria-label={label}
        className="w-full min-w-0 bg-transparent text-fg tabular-nums outline-none"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const next = e.target.valueAsNumber;
          if (Number.isNaN(next)) return;
          onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, next)));
        }}
      />
      {suffix && <span className="pl-1 text-fg-3">{suffix}</span>}
    </label>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: T; label: ReactNode; title?: string }[];
  value: T | undefined;
  onChange?: (value: T) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex h-7 min-w-0 flex-1 rounded-control bg-control p-0.5"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          title={o.title}
          disabled={!onChange}
          onClick={() => onChange?.(o.value)}
          className={cx(
            'grid min-w-0 flex-1 place-items-center truncate rounded-[6px] px-1 transition-colors',
            o.value === value ? 'bg-control-active text-fg' : 'text-fg-2',
            onChange && o.value !== value && 'hover:text-fg',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Pill({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'warn';
}) {
  return (
    <span
      className={cx(
        'inline-flex h-5 items-center rounded-full px-2 text-[11px] font-medium',
        tone === 'warn' ? 'bg-warn/15 text-warn' : 'bg-control text-fg-2',
      )}
    >
      {children}
    </span>
  );
}
