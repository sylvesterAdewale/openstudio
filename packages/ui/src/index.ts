import { LibraryEntrySchema, type LibraryEntry, type NewNode } from '@openstudio/core';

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

export const LIBRARY: readonly LibraryEntry[] = [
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
].map((entry) => LibraryEntrySchema.parse(entry));
