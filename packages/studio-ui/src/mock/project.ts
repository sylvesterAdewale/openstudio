/**
 * MOCK DATA. Until the engine exists (Phase 1), the studio shell renders this sample
 * project instead of a real app. Nothing here is read from or written to disk.
 */
import type { Animation, LockReason } from '@openstudio/core';

export type MockNode = {
  id: string;
  name: string;
  /** Tag as it would appear in source. */
  tag: string;
  /** Tailwind classes; `@…:` variants respond to the frame width. */
  cls?: string;
  text?: string;
  locked?: LockReason;
  /** Rendered this many times, like a `.map()` over data. */
  repeat?: number;
  children?: MockNode[];
};

export const PROJECT = { name: 'my-site', stack: 'Next.js · App Router · Tailwind v4' };

export type MockRoute = { path: string; name: string; file: string };

export const ROUTES: MockRoute[] = [
  { path: '/', name: 'Home', file: 'app/page.tsx' },
  { path: '/pricing', name: 'Pricing', file: 'app/pricing/page.tsx' },
  { path: '/about', name: 'About', file: 'app/about/page.tsx' },
  { path: '/blog/[slug]', name: 'Blog post', file: 'app/blog/[slug]/page.tsx' },
];

export const PAGE: MockNode = {
  id: 'page',
  locked: 'root',
  name: 'Page',
  tag: 'main',
  cls: 'flex flex-col bg-white text-zinc-900',
  children: [
    {
      id: 'nav',
      name: 'Nav',
      tag: 'header',
      cls: 'flex items-center justify-between px-6 py-4 border-b border-zinc-100',
      children: [
        { id: 'logo', name: 'Logo', tag: 'span', cls: 'text-base font-semibold', text: 'Acme' },
        {
          id: 'links',
          name: 'Links',
          tag: 'nav',
          cls: 'hidden @2xl:flex items-center gap-6 text-sm text-zinc-500',
          children: [
            { id: 'link-1', name: 'Link', tag: 'a', text: 'Product' },
            { id: 'link-2', name: 'Link', tag: 'a', text: 'Pricing' },
            { id: 'link-3', name: 'Link', tag: 'a', text: 'Docs' },
          ],
        },
        {
          id: 'nav-cta',
          name: 'Button',
          tag: 'Button',
          cls: 'rounded-full bg-zinc-900 px-4 py-2 text-sm font-medium text-white',
          text: 'Sign in',
        },
      ],
    },
    {
      id: 'hero',
      name: 'Hero',
      tag: 'section',
      cls: 'flex flex-col items-center gap-6 px-6 py-24 text-center',
      children: [
        {
          id: 'hero-title',
          name: 'Heading',
          tag: 'h1',
          cls: 'max-w-3xl text-4xl @3xl:text-6xl font-semibold tracking-tight',
          text: 'Ship polished pages without leaving your repo',
        },
        {
          id: 'hero-sub',
          name: 'Text',
          tag: 'p',
          cls: 'max-w-xl text-base @3xl:text-lg text-zinc-500',
          text: 'Design and animate on the real app. Every change is a clean diff you can review.',
        },
        {
          id: 'hero-actions',
          name: 'Stack',
          tag: 'div',
          cls: 'flex flex-wrap items-center justify-center gap-3',
          children: [
            {
              id: 'hero-primary',
              name: 'Button',
              tag: 'Button',
              cls: 'rounded-full bg-blue-600 px-5 py-2.5 text-sm font-medium text-white',
              text: 'Get started',
            },
            {
              id: 'hero-secondary',
              name: 'Button',
              tag: 'Button',
              cls: 'rounded-full bg-zinc-100 px-5 py-2.5 text-sm font-medium text-zinc-900',
              text: 'Read the docs',
            },
          ],
        },
      ],
    },
    {
      id: 'features',
      name: 'Features',
      tag: 'section',
      cls: 'grid grid-cols-1 @3xl:grid-cols-3 gap-4 px-6 pb-24',
      children: [
        {
          id: 'feature-card',
          name: 'Card',
          tag: 'article',
          locked: 'map',
          repeat: 3,
          cls: 'flex flex-col gap-2 rounded-2xl bg-zinc-50 p-6',
          children: [
            {
              id: 'feature-icon',
              name: 'Icon',
              tag: 'div',
              cls: 'mb-2 size-9 rounded-lg bg-blue-600/10',
            },
            {
              id: 'feature-title',
              name: 'Heading',
              tag: 'h3',
              cls: 'text-base font-semibold',
              text: 'Real code',
            },
            {
              id: 'feature-body',
              name: 'Text',
              tag: 'p',
              cls: 'text-sm text-zinc-500',
              text: 'Plain React, Tailwind and Motion. Nothing to uninstall later.',
            },
          ],
        },
      ],
    },
    {
      id: 'footer',
      name: 'Footer',
      tag: 'footer',
      cls: 'flex items-center justify-between border-t border-zinc-100 px-6 py-6 text-sm text-zinc-400',
      children: [
        { id: 'footer-copy', name: 'Text', tag: 'span', text: '© Acme' },
        { id: 'footer-link', name: 'Link', tag: 'a', text: 'GitHub' },
      ],
    },
  ],
};

/** Effects already "in the file" when the shell opens, keyed by node id. */
export const INITIAL_EFFECTS: Record<string, Animation[]> = {
  hero: [
    {
      trigger: 'inView',
      from: { opacity: 0, y: 24 },
      to: { opacity: 1, y: 0 },
      transition: { type: 'spring', duration: 0.6, bounce: 0.2 },
      viewport: { once: true, amount: 0.3 },
    },
  ],
};

/** Root-to-node chain for `id`, or an empty array. */
export function pathTo(id: string, node: MockNode = PAGE): MockNode[] {
  if (node.id === id) return [node];
  for (const child of node.children ?? []) {
    const rest = pathTo(id, child);
    if (rest.length > 0) return [node, ...rest];
  }
  return [];
}

export function countNodes(node: MockNode = PAGE): number {
  return 1 + (node.children ?? []).reduce((n, c) => n + countNodes(c), 0);
}
