import { describe, expect, it } from 'vitest';
import { parseToken, planAdd, planChange, PROPERTIES, readStyle } from '../src/index.js';

describe('parseToken', () => {
  it('splits variants from the utility', () => {
    expect(parseToken('px-4')).toEqual({ token: 'px-4', variants: [], utility: 'px-4' });
    expect(parseToken('md:hover:px-4')).toEqual({
      token: 'md:hover:px-4',
      breakpoint: 'md',
      variants: ['hover'],
      utility: 'px-4',
    });
    expect(parseToken('dark:lg:!-mt-2').utility).toBe('-mt-2');
  });

  it('keeps colons inside arbitrary values and variants', () => {
    expect(parseToken('bg-[url(https://x.dev/a.png)]').utility).toBe(
      'bg-[url(https://x.dev/a.png)]',
    );
    expect(parseToken('[&:nth-child(3)]:md:p-2')).toMatchObject({
      breakpoint: 'md',
      variants: ['[&:nth-child(3)]'],
      utility: 'p-2',
    });
  });
});

describe('properties', () => {
  it('tells the three meanings of text-* apart', () => {
    const { fontSize, textAlign, textColour } = PROPERTIES;
    expect([
      fontSize.read('text-lg'),
      textAlign.read('text-lg'),
      textColour.read('text-lg'),
    ]).toEqual(['lg', null, null]);
    expect([fontSize.read('text-center'), textAlign.read('text-center')]).toEqual([null, 'center']);
    expect(textColour.read('text-zinc-500')).toBe('zinc-500');
    expect(textColour.read('text-white/80')).toBe('white/80');
    expect(textColour.read('text-[#0af]')).toBe('[#0af]');
    expect(fontSize.read('text-zinc-500')).toBeNull();
  });

  it('reads and writes radius, including the bare class', () => {
    expect(PROPERTIES.radius.read('rounded')).toBe('default');
    expect(PROPERTIES.radius.read('rounded-2xl')).toBe('2xl');
    expect(PROPERTIES.radius.read('rounded-t-lg')).toBeNull();
    expect(PROPERTIES.radius.write('default')).toBe('rounded');
    expect(PROPERTIES.radius.write('full')).toBe('rounded-full');
  });

  it('accepts scale and arbitrary values, not unrelated classes', () => {
    expect(PROPERTIES.gap.read('gap-4')).toBe('4');
    expect(PROPERTIES.gap.read('gap-[18px]')).toBe('[18px]');
    expect(PROPERTIES.gap.read('gap-x-4')).toBeNull();
    expect(PROPERTIES.padding.read('px-4')).toBeNull();
    expect(PROPERTIES.width.read('w-1/2')).toBe('1/2');
  });
});

describe('readStyle', () => {
  const tokens =
    'grid gap-4 md:gap-8 lg:flex lg:flex-col p-6 hover:p-8 text-sm text-zinc-500'.split(' ');

  it('is mobile-first: the widest applicable breakpoint wins', () => {
    expect(readStyle(tokens, 390).gap).toEqual({ value: '4', token: 'gap-4', from: 'base' });
    expect(readStyle(tokens, 768).gap).toEqual({ value: '8', token: 'md:gap-8', from: 'md' });
    expect(readStyle(tokens, 1440).gap?.from).toBe('md');
    expect(readStyle(tokens, 390).display?.value).toBe('grid');
    expect(readStyle(tokens, 1440).display).toEqual({
      value: 'flex',
      token: 'lg:flex',
      from: 'lg',
    });
    expect(readStyle(tokens, 768).direction).toBeUndefined();
  });

  it('ignores state variants and keeps separate properties apart', () => {
    const style = readStyle(tokens, 1440);
    expect(style.padding?.value).toBe('6');
    expect(style.fontSize?.value).toBe('sm');
    expect(style.textColour?.value).toBe('zinc-500');
  });

  it('lets a later class at the same breakpoint win', () => {
    expect(readStyle(['p-2', 'p-4'], 390).padding?.token).toBe('p-4');
  });
});

describe('planChange', () => {
  it('replaces the conflicting class at the same breakpoint only', () => {
    const tokens = ['flex', 'gap-4', 'md:gap-8'];
    expect(planChange(tokens, 'gap', '6', undefined)).toEqual({
      add: ['gap-6'],
      remove: ['gap-4'],
    });
    expect(planChange(tokens, 'gap', '2', 'md')).toEqual({
      add: ['md:gap-2'],
      remove: ['md:gap-8'],
    });
    expect(planChange(tokens, 'gap', '2', 'lg')).toEqual({ add: ['lg:gap-2'], remove: [] });
  });

  it('uses Tailwind conflict rules, not just the same property', () => {
    // p-6 overrides px-2; px-2 refines p-4 and leaves it alone.
    expect(planChange(['p-4', 'px-2'], 'padding', '6', undefined)).toEqual({
      add: ['p-6'],
      remove: ['p-4', 'px-2'],
    });
    expect(planChange(['p-4'], 'paddingX', '2', undefined)).toEqual({ add: ['px-2'], remove: [] });
    expect(planChange(['flex', 'flex-row'], 'direction', 'column', undefined)).toEqual({
      add: ['flex-col'],
      remove: ['flex-row'],
    });
    expect(planChange(['block'], 'display', 'flex', undefined)).toEqual({
      add: ['flex'],
      remove: ['block'],
    });
  });

  it('does not confuse text size, alignment and colour', () => {
    const tokens = ['text-sm', 'text-center', 'text-zinc-500'];
    expect(planChange(tokens, 'fontSize', 'lg', undefined)).toEqual({
      add: ['text-lg'],
      remove: ['text-sm'],
    });
    expect(planChange(tokens, 'textColour', 'blue-600', undefined)).toEqual({
      add: ['text-blue-600'],
      remove: ['text-zinc-500'],
    });
  });

  it('is a no-op when the value is already set, and clears with null', () => {
    expect(planChange(['gap-4'], 'gap', '4', undefined)).toEqual({ add: [], remove: [] });
    expect(planChange(['gap-4', 'md:gap-8', 'hover:gap-2'], 'gap', null, undefined)).toEqual({
      add: [],
      remove: ['gap-4'],
    });
    expect(planChange(['gap-4', 'md:gap-8'], 'gap', null, 'md')).toEqual({
      add: [],
      remove: ['md:gap-8'],
    });
  });

  it('leaves state variants alone', () => {
    expect(planChange(['bg-white', 'hover:bg-zinc-100'], 'fill', 'zinc-50', undefined)).toEqual({
      add: ['bg-zinc-50'],
      remove: ['bg-white'],
    });
  });
});

describe('planAdd', () => {
  // Regression: building the dogfood page left `py-16 … py-24` on the hero section, because
  // typing classes into "Add classes" never removed what they overrode.
  it('removes the classes that the new ones override', () => {
    expect(planAdd(['px-6', 'py-16'], ['flex', 'py-24', 'text-center'])).toEqual({
      add: ['flex', 'py-24', 'text-center'],
      remove: ['py-16'],
    });
  });

  it('respects breakpoints and leaves unrelated classes alone', () => {
    expect(planAdd(['py-16', 'md:py-20'], ['md:py-24'])).toEqual({
      add: ['md:py-24'],
      remove: ['md:py-20'],
    });
    expect(planAdd(['py-16'], ['lg:py-24'])).toEqual({ add: ['lg:py-24'], remove: [] });
  });

  it('skips classes that are already there, and keeps only the last of two rivals', () => {
    expect(planAdd(['flex', 'gap-4'], ['flex'])).toEqual({ add: [], remove: [] });
    expect(planAdd(['flex'], ['p-2', 'p-4'])).toEqual({ add: ['p-4'], remove: [] });
  });

  it('keeps unknown classes, which Tailwind cannot judge', () => {
    expect(planAdd(['os-a'], ['os-b', 'custom-thing'])).toEqual({
      add: ['os-b', 'custom-thing'],
      remove: [],
    });
  });
});
