import { twMerge } from 'tailwind-merge';

/**
 * Tailwind class lists as style properties. Pure and browser-safe: the studio uses it to
 * show what a class list means at one breakpoint, and to plan the smallest class change.
 *
 * Values come from Tailwind's default scales. Reading the project's own theme is task 1.23.
 */

/** Tailwind's default breakpoints: the width at which each prefix starts to apply. */
export const BREAKPOINTS = { sm: 640, md: 768, lg: 1024, xl: 1280, '2xl': 1536 } as const;
export type BreakpointName = keyof typeof BREAKPOINTS;
const isBreakpoint = (v: string): v is BreakpointName => v in BREAKPOINTS;

export type ParsedToken = {
  token: string;
  /** Breakpoint variant, if any. */
  breakpoint?: BreakpointName;
  /** Every other variant: `hover`, `dark`, `group-hover`, `[&>p]`… */
  variants: string[];
  /** The class without variants or the `!` marker: `px-4`, `-mt-2`, `bg-[#fff]`. */
  utility: string;
};

/** Splits `md:hover:px-4` into its variants and utility. Colons inside `[...]` are kept. */
export function parseToken(token: string): ParsedToken {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of token) {
    if (ch === '[' || ch === '(') depth++;
    else if (ch === ']' || ch === ')') depth--;
    if (ch === ':' && depth === 0) {
      parts.push(current);
      current = '';
    } else current += ch;
  }
  const utility = current.replace(/^!/, '').replace(/!$/, '');
  const breakpoint = parts.find(isBreakpoint);
  return {
    token,
    ...(breakpoint ? { breakpoint } : {}),
    variants: parts.filter((p) => !isBreakpoint(p)),
    utility,
  };
}

const SPACING = [
  '0',
  'px',
  '0.5',
  '1',
  '1.5',
  '2',
  '3',
  '4',
  '5',
  '6',
  '8',
  '10',
  '12',
  '16',
  '20',
  '24',
  '32',
];
const SIZES = [
  'auto',
  'full',
  'screen',
  'fit',
  'min',
  'max',
  '1/2',
  '1/3',
  '2/3',
  '1/4',
  '3/4',
  ...SPACING,
  '40',
  '48',
  '64',
  '80',
  '96',
];
const NAMED_COLOURS = /^(inherit|current|transparent|black|white)$/;
const COLOUR = /^[a-z]+-(50|[1-9]00|950)(\/\d{1,3})?$/;
const ARBITRARY = /^\[.+\]$/;

export type StyleProperty = {
  key: string;
  label: string;
  /** Suggested values, in display order. Free-form properties (colours) have none. */
  options?: readonly string[];
  /** The value part if this utility sets the property, else `null`. */
  read(utility: string): string | null;
  /** The utility that sets the property to `value`. */
  write(value: string): string;
};

/** A property whose utilities are an exact set of class names. */
const exact = (key: string, label: string, map: Record<string, string>): StyleProperty => {
  const byUtility = new Map(Object.entries(map).map(([value, utility]) => [utility, value]));
  return {
    key,
    label,
    options: Object.keys(map),
    read: (u) => byUtility.get(u) ?? null,
    write: (v) => map[v] ?? v,
  };
};

/** A property written as `prefix-value`, accepting listed values and `[arbitrary]` ones. */
const scaled = (
  key: string,
  label: string,
  prefix: string,
  options: readonly string[],
  accept?: (value: string) => boolean,
): StyleProperty => ({
  key,
  label,
  options,
  read: (u) => {
    if (!u.startsWith(`${prefix}-`)) return null;
    const value = u.slice(prefix.length + 1);
    return options.includes(value) || ARBITRARY.test(value) || accept?.(value) ? value : null;
  },
  write: (v) => `${prefix}-${v}`,
});

const colour = (key: string, label: string, prefix: string): StyleProperty => ({
  key,
  label,
  read: (u) => {
    if (!u.startsWith(`${prefix}-`)) return null;
    const value = u.slice(prefix.length + 1);
    const base = value.replace(/\/\d{1,3}$/, '');
    return COLOUR.test(value) || NAMED_COLOURS.test(base) || /^\[(#|rgb|hsl|oklch|var)/.test(value)
      ? value
      : null;
  },
  write: (v) => `${prefix}-${v}`,
});

const TEXT_SIZES = [
  'xs',
  'sm',
  'base',
  'lg',
  'xl',
  '2xl',
  '3xl',
  '4xl',
  '5xl',
  '6xl',
  '7xl',
  '8xl',
  '9xl',
];
const numeric = (v: string) => /^\d+(\.5)?$/.test(v);

/** The properties the inspector understands, grouped the way its sections are. */
export const PROPERTIES = {
  display: exact('display', 'Display', {
    block: 'block',
    flex: 'flex',
    grid: 'grid',
    inline: 'inline-block',
    hidden: 'hidden',
  }),
  direction: exact('direction', 'Direction', { row: 'flex-row', column: 'flex-col' }),
  align: exact('align', 'Align', {
    start: 'items-start',
    center: 'items-center',
    end: 'items-end',
    stretch: 'items-stretch',
    baseline: 'items-baseline',
  }),
  justify: exact('justify', 'Distribute', {
    start: 'justify-start',
    center: 'justify-center',
    end: 'justify-end',
    between: 'justify-between',
    around: 'justify-around',
    evenly: 'justify-evenly',
  }),
  wrap: exact('wrap', 'Wrap', { wrap: 'flex-wrap', nowrap: 'flex-nowrap' }),
  gap: scaled('gap', 'Gap', 'gap', SPACING, numeric),
  padding: scaled('padding', 'Padding', 'p', SPACING, numeric),
  paddingX: scaled('paddingX', 'Padding X', 'px', SPACING, numeric),
  paddingY: scaled('paddingY', 'Padding Y', 'py', SPACING, numeric),
  width: scaled('width', 'Width', 'w', SIZES, numeric),
  height: scaled('height', 'Height', 'h', SIZES, numeric),
  maxWidth: scaled('maxWidth', 'Max width', 'max-w', [
    'none',
    'xs',
    'sm',
    'md',
    'lg',
    'xl',
    '2xl',
    '3xl',
    '4xl',
    '5xl',
    '6xl',
    '7xl',
    'full',
    'prose',
  ]),
  fontSize: scaled('fontSize', 'Font size', 'text', TEXT_SIZES),
  fontWeight: scaled('fontWeight', 'Weight', 'font', [
    'thin',
    'extralight',
    'light',
    'normal',
    'medium',
    'semibold',
    'bold',
    'extrabold',
    'black',
  ]),
  textAlign: scaled('textAlign', 'Text align', 'text', ['left', 'center', 'right', 'justify']),
  textColour: colour('textColour', 'Text colour', 'text'),
  fill: colour('fill', 'Fill', 'bg'),
  radius: {
    key: 'radius',
    label: 'Radius',
    options: ['none', 'sm', 'default', 'md', 'lg', 'xl', '2xl', '3xl', 'full'],
    read: (u) =>
      u === 'rounded'
        ? 'default'
        : /^rounded-(none|sm|md|lg|xl|2xl|3xl|full|\[.+\])$/.test(u)
          ? u.slice('rounded-'.length)
          : null,
    write: (v) => (v === 'default' ? 'rounded' : `rounded-${v}`),
  },
} satisfies Record<string, StyleProperty>;
export type PropertyKey = keyof typeof PROPERTIES;

export type StyleValue = {
  value: string;
  /** The class that supplies it. */
  token: string;
  /** Which breakpoint that class belongs to; `base` for an unprefixed class. */
  from: BreakpointName | 'base';
};

/**
 * What a class list means at a given width, mobile-first: the class from the widest
 * breakpoint that applies wins. Classes with other variants (`hover:`, `dark:`…) describe
 * states, not the resting style, and are left out.
 */
export function readStyle(
  tokens: readonly string[],
  width: number,
): Partial<Record<PropertyKey, StyleValue>> {
  const out: Partial<Record<PropertyKey, StyleValue>> = {};
  const rank = (from: StyleValue['from']) => (from === 'base' ? 0 : BREAKPOINTS[from]);
  for (const token of tokens) {
    const parsed = parseToken(token);
    if (parsed.variants.length > 0) continue;
    const from = parsed.breakpoint ?? 'base';
    if (rank(from) > width) continue;
    for (const key of Object.keys(PROPERTIES) as PropertyKey[]) {
      const value = PROPERTIES[key].read(parsed.utility);
      if (value === null) continue;
      const current = out[key];
      // A later class at the same breakpoint wins, as it does in the generated CSS for
      // classes of equal weight.
      if (!current || rank(from) >= rank(current.from)) out[key] = { value, token, from };
    }
  }
  return out;
}

export type ClassChange = { add: string[]; remove: string[] };

/**
 * The class change that sets `property` to `value` at one breakpoint (`undefined` for the
 * base), or clears it there when `value` is `null`.
 *
 * Only classes at that same breakpoint are touched. Conflicts are found with
 * tailwind-merge, so `p-6` replaces `p-4` and `px-2`, while `px-2` leaves `p-4` alone.
 */
export function planChange(
  tokens: readonly string[],
  key: PropertyKey,
  value: string | null,
  breakpoint: BreakpointName | undefined,
): ClassChange {
  const property = PROPERTIES[key];
  const sameScope = (token: string) => {
    const parsed = parseToken(token);
    return parsed.variants.length === 0 && parsed.breakpoint === breakpoint;
  };
  if (value === null) {
    const remove = tokens.filter(
      (t) => sameScope(t) && property.read(parseToken(t).utility) !== null,
    );
    return { add: [], remove };
  }
  const token = (breakpoint ? `${breakpoint}:` : '') + property.write(value);
  if (tokens.includes(token)) return { add: [], remove: [] };
  const survivors = new Set(twMerge([...tokens, token].join(' ')).split(/\s+/));
  return { add: [token], remove: tokens.filter((t) => !survivors.has(t)) };
}

/**
 * The class change for adding raw classes: the new ones are appended, and any existing
 * class they override is removed, so `py-24` replaces `py-16` instead of sitting next to
 * it. Classes already present are left where they are.
 */
export function planAdd(tokens: readonly string[], adding: readonly string[]): ClassChange {
  const add = [...new Set(adding)].filter((t) => !tokens.includes(t));
  if (add.length === 0) return { add: [], remove: [] };
  const survivors = new Set(twMerge([...tokens, ...add].join(' ')).split(/\s+/));
  return {
    // Two new classes that override each other: only the last one is worth writing.
    add: add.filter((t) => survivors.has(t)),
    remove: tokens.filter((t) => !survivors.has(t)),
  };
}
