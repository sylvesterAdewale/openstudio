import {
  LibraryEntrySchema,
  MOTION_MIN_VERSION,
  type LibraryEntry,
  type NewNode,
} from '@openstudio/core';

/**
 * The OpenStudio UI library (Phase 2.5). Each component is a plain source file in
 * `components/`, copied as it is into a project's `components/ui/`. This package is used by
 * the engine and the studio (for live thumbnails); a project never imports it, and the
 * files import nothing from OpenStudio.
 */

/** Sample items for components that animate their children. */
const items = (tag: string, classes: string[], texts: string[]): NewNode[] =>
  texts.map((text) => ({ tag, classes, text }));
const CARD = ['rounded-xl', 'border', 'border-zinc-200', 'p-6'];

/** Built-in blocks (task C.6): page parts with no animation of their own. */
const link = (text: string): NewNode => ({ tag: 'a', props: { href: '#' }, text });
const plan = (name: string, price: string, points: string[]): NewNode => ({
  tag: 'article',
  children: [
    { tag: 'h3', text: name },
    { tag: 'p', text: price },
    { tag: 'ul', children: points.map((text) => ({ tag: 'li', text })) },
    { tag: 'a', props: { href: '#' }, text: 'Choose ' + name },
  ],
});
const question = (q: string, a: string): NewNode => ({
  tag: 'details',
  children: [
    { tag: 'summary', text: q },
    { tag: 'p', text: a },
  ],
});
const feature = (title: string, body: string): NewNode => ({
  tag: 'article',
  children: [
    { tag: 'h3', text: title },
    { tag: 'p', text: body },
  ],
});
/** Blocks are Server Components with no Motion: they need only cn()'s packages. */
const BLOCK_PACKAGES = { clsx: '2.0.0', 'tailwind-merge': '2.0.0' };

const BLOCKS = [
  {
    id: 'navbar',
    name: 'Navbar',
    export: 'Navbar',
    description: 'The bar at the top: the site name, its links, and one button.',
    node: { tag: 'Navbar', children: ['Features', 'Pricing', 'About'].map(link) },
  },
  {
    id: 'default-hero',
    name: 'Default hero',
    export: 'DefaultHero',
    description: 'The top of a landing page: a heading, a few words, the next step.',
    node: { tag: 'DefaultHero' },
  },
  {
    id: 'features',
    name: 'Features',
    export: 'Features',
    description: 'What the product does, in a grid of short tiles.',
    node: {
      tag: 'Features',
      children: [
        feature('Real code', 'Plain React and Tailwind, in your repo.'),
        feature('Fast', 'Changes show as you make them.'),
        feature('Yours', 'Nothing to uninstall later.'),
      ],
    },
  },
  {
    id: 'pricing',
    name: 'Pricing',
    export: 'Pricing',
    description: 'Plans side by side, each edited on the canvas.',
    node: {
      tag: 'Pricing',
      children: [
        plan('Starter', '$0', ['One project', 'Community support']),
        plan('Pro', '$12', ['Unlimited projects', 'Email support']),
        plan('Team', '$40', ['Everything in Pro', 'Shared library']),
      ],
    },
  },
  {
    id: 'faq',
    name: 'FAQ',
    export: 'Faq',
    description: 'Questions that open to show their answers.',
    node: {
      tag: 'Faq',
      children: [
        question('Is it free?', 'Yes, to start. Pay when you need more.'),
        question('Can I cancel?', 'Any time, from your settings.'),
        question('Do I own my code?', 'Every line, in your own repo.'),
      ],
    },
  },
  {
    id: 'testimonial',
    name: 'Testimonial',
    export: 'Testimonial',
    description: 'One customer, in their own words.',
    node: { tag: 'Testimonial' },
  },
  {
    id: 'cta',
    name: 'Call to action',
    export: 'Cta',
    description: 'A closing line, a sentence, and one button.',
    node: { tag: 'Cta' },
  },
  {
    id: 'footer',
    name: 'Footer',
    export: 'Footer',
    description: 'The foot of the page: the site name, links and small print.',
    node: { tag: 'Footer', children: ['Privacy', 'Terms', 'Contact'].map(link) },
  },
  {
    id: 'action-button',
    name: 'Action button',
    export: 'ActionButton',
    description: 'A button, or a link that looks like one: three looks, three sizes.',
    node: { tag: 'ActionButton' },
  },
  {
    id: 'content-card',
    name: 'Content card',
    export: 'ContentCard',
    description: 'A titled box with a few words, and anything else inside.',
    node: { tag: 'ContentCard' },
  },
].map((block) => ({ ...block, category: 'block' as const, packages: BLOCK_PACKAGES }));

export const LIBRARY: readonly LibraryEntry[] = [
  ...BLOCKS,
  {
    id: 'text-reveal',
    name: 'Text reveal',
    export: 'TextReveal',
    description: 'Words or letters rise and fade in one after another.',
    category: 'text',
    node: { tag: 'TextReveal' },
  },
  {
    id: 'blur-text',
    name: 'Blur text',
    export: 'BlurText',
    description: 'Words come into focus one after another.',
    category: 'text',
    node: { tag: 'BlurText' },
  },
  {
    id: 'shiny-text',
    name: 'Shiny text',
    export: 'ShinyText',
    description: 'A sheen of light passes across the text, again and again.',
    category: 'text',
    node: { tag: 'ShinyText' },
  },
  {
    id: 'typewriter-text',
    name: 'Typewriter text',
    export: 'TypewriterText',
    description: 'Letters appear one at a time behind a blinking cursor.',
    category: 'text',
    node: { tag: 'TypewriterText' },
  },
  {
    id: 'scroll-reveal-text',
    name: 'Scroll reveal text',
    export: 'ScrollRevealText',
    description: 'Words light up as they pass the middle of the screen.',
    category: 'text',
    node: { tag: 'ScrollRevealText' },
  },
  {
    id: 'fade-in',
    name: 'Fade in',
    export: 'FadeIn',
    description: 'Wraps anything and fades it in as it scrolls into view.',
    category: 'section',
    node: {
      tag: 'FadeIn',
      children: [{ tag: 'p', classes: ['text-lg'], text: 'Anything inside fades in.' }],
    },
  },
  {
    id: 'stagger-grid',
    name: 'Stagger grid',
    export: 'StaggerGrid',
    description: 'A grid whose items rise into place one after another.',
    category: 'section',
    node: { tag: 'StaggerGrid', children: items('div', CARD, ['One', 'Two', 'Three']) },
  },
  {
    id: 'animated-list',
    name: 'Animated list',
    export: 'AnimatedList',
    description: 'A list whose items slide in one after another.',
    category: 'section',
    node: {
      tag: 'AnimatedList',
      children: items('span', [], ['First item', 'Second item', 'Third item']),
    },
  },
  {
    id: 'scroll-stack',
    name: 'Scroll stack',
    export: 'ScrollStack',
    description: 'Cards pin one below the other as you scroll, each springing in.',
    category: 'section',
    node: {
      tag: 'ScrollStack',
      children: items('div', [...CARD, 'bg-white', 'h-64'], ['One', 'Two', 'Three']),
    },
  },
  {
    id: 'marquee',
    name: 'Marquee',
    export: 'Marquee',
    description: 'An endless row of logos or quotes that glides sideways.',
    category: 'section',
    node: {
      tag: 'Marquee',
      children: items(
        'span',
        ['text-2xl', 'font-semibold', 'text-zinc-400'],
        ['Northwind', 'Lumen', 'Fieldstone', 'Arcadia', 'Kestrel'],
      ),
    },
  },
  {
    id: 'hover-card',
    name: 'Hover card',
    export: 'HoverCard',
    description: 'A card that lifts towards the pointer, with a soft shadow.',
    category: 'card',
    node: {
      tag: 'HoverCard',
      children: [
        { tag: 'h3', classes: ['text-lg', 'font-semibold'], text: 'Card title' },
        { tag: 'p', classes: ['text-zinc-600'], text: 'A few words about it.' },
      ],
    },
  },
  {
    id: 'bounce-cards',
    name: 'Bounce cards',
    export: 'BounceCards',
    description: 'Three cards spring out into a fan, each lifting on hover.',
    category: 'card',
    node: {
      tag: 'BounceCards',
      children: [
        { tag: 'div', classes: ['h-full', 'bg-gradient-to-br', 'from-rose-200', 'to-rose-400'] },
        { tag: 'div', classes: ['h-full', 'bg-gradient-to-br', 'from-sky-200', 'to-sky-400'] },
        { tag: 'div', classes: ['h-full', 'bg-gradient-to-br', 'from-amber-200', 'to-amber-400'] },
      ],
    },
  },
  {
    id: 'press-button',
    name: 'Press button',
    export: 'PressButton',
    description: 'Grows a little under the pointer and pushes in when pressed.',
    category: 'button',
    node: { tag: 'PressButton' },
  },
  {
    id: 'floating-badge',
    name: 'Floating badge',
    export: 'FloatingBadge',
    description: 'A small badge that drifts gently up and down.',
    category: 'button',
    node: { tag: 'FloatingBadge' },
  },
  {
    id: 'parallax-image',
    name: 'Parallax image',
    export: 'ParallaxImage',
    description: 'An image that moves against the scroll, as if further back.',
    category: 'media',
    node: { tag: 'ParallaxImage' },
    requires: ['scroll-effect'],
  },
  {
    id: 'border-beam',
    name: 'Border beam',
    export: 'BorderBeam',
    description: 'A card with a beam of light running around its border.',
    category: 'card',
    node: {
      tag: 'BorderBeam',
      children: [
        { tag: 'h3', classes: ['text-lg', 'font-semibold'], text: 'Card title' },
        { tag: 'p', classes: ['text-zinc-600'], text: 'A few words about it.' },
      ],
    },
  },
  {
    id: 'aurora-background',
    name: 'Aurora background',
    export: 'AuroraBackground',
    description: 'Soft blurred colour drifting slowly behind what is inside.',
    category: 'background',
    node: {
      tag: 'AuroraBackground',
      children: [
        { tag: 'h2', classes: ['text-4xl', 'font-semibold', 'text-white'], text: 'Hello there' },
      ],
    },
  },
  {
    id: 'ripple-rings',
    name: 'Ripple rings',
    export: 'RippleRings',
    description: 'Rings spread out from the middle one after another.',
    category: 'background',
    node: { tag: 'RippleRings' },
  },
  {
    id: 'spinner',
    name: 'Spinner',
    export: 'Spinner',
    description: 'A ring that turns while something loads.',
    category: 'loader',
    node: { tag: 'Spinner' },
  },
  {
    id: 'thinking-dots',
    name: 'Thinking dots',
    export: 'ThinkingDots',
    description: 'Three dots that hop one after another.',
    category: 'loader',
    node: { tag: 'ThinkingDots' },
  },
  {
    id: 'shimmer-skeleton',
    name: 'Shimmer skeleton',
    export: 'ShimmerSkeleton',
    description: 'A loading placeholder with a sheen sweeping across it.',
    category: 'loader',
    node: { tag: 'ShimmerSkeleton' },
  },
  {
    id: 'pulse-dot',
    name: 'Pulse dot',
    export: 'PulseDot',
    description: 'A status dot with a ring that grows out of it and fades.',
    category: 'loader',
    node: { tag: 'PulseDot' },
  },
  {
    id: 'bento-grid',
    name: 'Bento grid',
    export: 'BentoGrid',
    description: 'Tiles of mixed sizes rise in one after another and lift on hover.',
    category: 'section',
    node: {
      tag: 'BentoGrid',
      children: items(
        'div',
        [...CARD, 'h-full', 'bg-white'],
        ['Main', 'Two', 'Three', 'Four', 'Five'],
      ),
    },
  },
  {
    id: 'logo-cloud',
    name: 'Logo cloud',
    export: 'LogoCloud',
    description: 'Logos fade in one after another, rest dim and brighten on hover.',
    category: 'section',
    node: {
      tag: 'LogoCloud',
      children: items(
        'span',
        ['text-2xl', 'font-semibold'],
        ['Northwind', 'Lumen', 'Fieldstone', 'Arcadia', 'Kestrel', 'Halcyon'],
      ),
    },
  },
  {
    id: 'zoom-image-card',
    name: 'Zoom image card',
    export: 'ZoomImageCard',
    description: 'A card whose picture zooms in gently on hover.',
    category: 'card',
    node: {
      tag: 'ZoomImageCard',
      children: [
        { tag: 'h3', classes: ['text-lg', 'font-semibold'], text: 'Card title' },
        { tag: 'p', classes: ['text-zinc-600'], text: 'A few words about it.' },
      ],
    },
  },
  {
    id: 'sheen-button',
    name: 'Sheen button',
    export: 'SheenButton',
    description: 'A button with a streak of light sweeping across it now and then.',
    category: 'button',
    node: { tag: 'SheenButton' },
  },
  {
    id: 'image-reveal',
    name: 'Image reveal',
    export: 'ImageReveal',
    description: 'An image settles out of a zoom and blur as it comes into view.',
    category: 'media',
    node: { tag: 'ImageReveal' },
  },
  {
    id: 'orbit-icons',
    name: 'Orbit icons',
    export: 'OrbitIcons',
    description: 'Icons circle a centre, each staying upright as it goes round.',
    category: 'media',
    node: {
      tag: 'OrbitIcons',
      children: items(
        'span',
        [
          'flex',
          'size-12',
          'items-center',
          'justify-center',
          'rounded-full',
          'bg-white',
          'text-sm',
          'font-semibold',
          'shadow-md',
        ],
        ['UI', 'JS', 'AI', 'DB'],
      ),
    },
  },
].map((entry: { requires?: readonly string[]; packages?: Record<string, string> }) =>
  // Every component runs on Motion, from the oldest version OpenStudio supports; blocks,
  // which have no animation, say what they need instead.
  LibraryEntrySchema.parse({
    version: 1,
    ...entry,
    // Every component merges its classes with cn() from lib/utils (clsx + tailwind-merge).
    requires: ['cn', ...(entry.requires ?? [])],
    packages: entry.packages ?? {
      motion: MOTION_MIN_VERSION,
      clsx: '2.0.0',
      'tailwind-merge': '2.0.0',
    },
  }),
);
