import type { NewNode } from '@openstudio/core';

/**
 * Built-in blocks (task C.6): page parts with no animation of their own. Inserting one
 * writes its markup straight into the page (decided 2026-12-13: as components, only their
 * props could be edited per page). Nothing is copied or imported, and "Make component" turns
 * one into a component to reuse.
 *
 * Every element carries its own classes, never styles its children from above
 * (`[&>a]:…`), and holds either text or elements, never both: that is what makes each one
 * editable on the canvas and in the Design tab.
 */

const el = (tag: string, classes: string, content?: string | NewNode[]): NewNode => ({
  tag,
  ...(classes ? { classes: classes.split(' ') } : {}),
  ...(typeof content === 'string' ? { text: content } : content ? { children: content } : {}),
});
const link = (classes: string, text: string, href = '#'): NewNode => ({
  ...el('a', classes, text),
  props: { href },
});

const TITLE = 'text-3xl font-semibold tracking-tight';
const MUTED = 'text-zinc-600';

const feature = (title: string, body: string) =>
  el('article', 'flex flex-col gap-2', [el('h3', 'font-semibold', title), el('p', MUTED, body)]);

const plan = (name: string, price: string, points: string[]) =>
  el('article', 'flex flex-col gap-4 rounded-2xl border border-zinc-200 p-6', [
    el('h3', 'font-semibold', name),
    el('p', 'text-3xl font-semibold', price),
    el(
      'ul',
      'flex flex-1 flex-col gap-2',
      points.map((point) => el('li', 'text-sm text-zinc-600', point)),
    ),
    link(
      'rounded-full bg-zinc-900 px-4 py-2 text-center font-medium text-white hover:bg-zinc-700',
      `Choose ${name}`,
    ),
  ]);

const question = (q: string, a: string) =>
  el('details', 'py-4', [
    el('summary', 'cursor-pointer font-medium', q),
    el('p', 'pt-2 text-zinc-600', a),
  ]);

export type Block = {
  id: string;
  name: string;
  /** The name "Make component" would suit it with. */
  export: string;
  description: string;
  node: NewNode;
};

export const BLOCKS: readonly Block[] = [
  {
    id: 'navbar',
    name: 'Navbar',
    export: 'Navbar',
    description: 'The bar at the top: the site name, its links, and one button.',
    node: el(
      'header',
      'sticky top-0 z-40 w-full border-b border-zinc-200 bg-white/80 text-base backdrop-blur',
      [
        {
          ...el('nav', 'mx-auto flex h-16 max-w-6xl items-center gap-8 px-6', [
            link('font-semibold tracking-tight', 'Acme', '/'),
            el(
              'div',
              'hidden flex-1 items-center gap-6 text-sm text-zinc-600 md:flex',
              ['Features', 'Pricing', 'About'].map((t) => link('hover:text-zinc-900', t)),
            ),
            link(
              'ml-auto rounded-full bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700',
              'Get started',
            ),
          ]),
          props: { 'aria-label': 'Main' },
        },
      ],
    ),
  },
  {
    id: 'hero',
    name: 'Hero',
    export: 'DefaultHero',
    description: 'The top of a landing page: a heading, a few words, the next step.',
    node: el(
      'section',
      'mx-auto flex max-w-3xl flex-col items-center gap-6 px-6 py-24 text-center text-base',
      [
        el(
          'p',
          'rounded-full border border-zinc-200 px-3 py-1 text-sm text-zinc-600',
          'Now in public alpha',
        ),
        el(
          'h1',
          'text-5xl font-semibold tracking-tight text-balance',
          'Build pages people remember',
        ),
        el(
          'p',
          'max-w-xl text-lg text-pretty text-zinc-600',
          'Design and animate on your real app. Every change is plain code in your repo.',
        ),
        el('div', 'flex flex-wrap justify-center gap-3', [
          link(
            'rounded-full bg-zinc-900 px-6 py-3 font-medium text-white hover:bg-zinc-700',
            'Get started',
          ),
          link(
            'rounded-full border border-zinc-200 px-6 py-3 font-medium hover:bg-zinc-50',
            'Learn more',
          ),
        ]),
      ],
    ),
  },
  {
    id: 'features',
    name: 'Features',
    export: 'Features',
    description: 'What the product does, in a grid of short tiles.',
    node: el('section', 'mx-auto flex w-full max-w-5xl flex-col gap-10 px-6 py-16 text-base', [
      el('div', 'flex flex-col gap-2', [
        el('h2', TITLE, 'Everything you need'),
        el('p', MUTED, 'The parts that matter, and nothing in the way.'),
      ]),
      el('div', 'grid gap-8 sm:grid-cols-2 lg:grid-cols-3', [
        feature('Real code', 'Plain React and Tailwind, in your repo.'),
        feature('Fast', 'Changes show as you make them.'),
        feature('Yours', 'Nothing to uninstall later.'),
      ]),
    ]),
  },
  {
    id: 'pricing',
    name: 'Pricing',
    export: 'Pricing',
    description: 'Three plans side by side.',
    node: el('section', 'mx-auto flex w-full max-w-5xl flex-col gap-10 px-6 py-16 text-base', [
      el('div', 'flex flex-col items-center gap-2 text-center', [
        el('h2', TITLE, 'Simple pricing'),
        el('p', MUTED, 'Start free. Upgrade when you need more.'),
      ]),
      el('div', 'grid gap-6 md:grid-cols-2 lg:grid-cols-3', [
        plan('Starter', '$0', ['One project', 'Community support']),
        plan('Pro', '$12', ['Unlimited projects', 'Email support']),
        plan('Team', '$40', ['Everything in Pro', 'Shared library']),
      ]),
    ]),
  },
  {
    id: 'faq',
    name: 'FAQ',
    export: 'Faq',
    description: 'Questions that open to show their answers.',
    node: el('section', 'mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-16 text-base', [
      el('h2', TITLE, 'Questions'),
      el('div', 'flex flex-col divide-y divide-zinc-200 border-y border-zinc-200', [
        question('Is it free?', 'Yes, to start. Pay when you need more.'),
        question('Can I cancel?', 'Any time, from your settings.'),
        question('Do I own my code?', 'Every line, in your own repo.'),
      ]),
    ]),
  },
  {
    id: 'testimonial',
    name: 'Testimonial',
    export: 'Testimonial',
    description: 'One customer, in their own words.',
    node: el('figure', 'mx-auto flex max-w-2xl flex-col gap-6 px-6 py-16 text-center text-base', [
      el(
        'blockquote',
        'text-2xl font-medium tracking-tight text-balance',
        '“We shipped our new site in a week, and every change was a clean pull request.”',
      ),
      el('figcaption', 'flex flex-col gap-1 text-sm', [
        el('span', 'font-semibold text-zinc-900', 'Sam Rivera'),
        el('span', MUTED, 'Head of design, Northwind'),
      ]),
    ]),
  },
  {
    id: 'cta',
    name: 'Call to action',
    export: 'Cta',
    description: 'A closing line, a sentence, and one button.',
    node: el(
      'section',
      'mx-auto flex w-full max-w-5xl flex-col items-center gap-4 rounded-3xl bg-zinc-900 px-6 py-16 text-center text-base text-white',
      [
        el('h2', TITLE, 'Ready to start?'),
        el('p', 'max-w-lg text-zinc-300', 'Set it up in a minute. No credit card needed.'),
        link(
          'mt-2 rounded-full bg-white px-6 py-3 font-medium text-zinc-900 hover:bg-zinc-200',
          'Get started',
        ),
      ],
    ),
  },
  {
    id: 'footer',
    name: 'Footer',
    export: 'Footer',
    description: 'The foot of the page: the site name, links and small print.',
    node: el('footer', 'w-full border-t border-zinc-200 text-base', [
      el(
        'div',
        'mx-auto flex max-w-6xl flex-col gap-6 px-6 py-12 md:flex-row md:items-center md:justify-between',
        [
          el('p', 'font-semibold tracking-tight', 'Acme'),
          {
            ...el(
              'nav',
              'flex flex-wrap gap-x-6 gap-y-2 text-sm text-zinc-600',
              ['Privacy', 'Terms', 'Contact'].map((t) => link('hover:text-zinc-900', t)),
            ),
            props: { 'aria-label': 'Footer' },
          },
          el('p', 'text-sm text-zinc-500', '© 2026 Acme. All rights reserved.'),
        ],
      ),
    ]),
  },
  {
    id: 'action-button',
    name: 'Button',
    export: 'ActionButton',
    description: 'A link that looks like a button.',
    node: link(
      'inline-flex w-fit items-center justify-center rounded-full bg-zinc-900 px-5 py-2.5 text-base font-medium text-white transition-colors hover:bg-zinc-700',
      'Button',
    ),
  },
  {
    id: 'content-card',
    name: 'Card',
    export: 'ContentCard',
    description: 'A titled box with a few words.',
    node: el(
      'article',
      'flex flex-col gap-2 rounded-2xl border border-zinc-200 bg-white p-6 text-base',
      [el('h3', 'text-lg font-semibold', 'Card title'), el('p', MUTED, 'A few words about it.')],
    ),
  },
];
