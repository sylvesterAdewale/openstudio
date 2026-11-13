import type { Animation } from './animation.js';

export type Preset = {
  id: string;
  name: string;
  /** The trigger is a default; applying a preset under another entrance trigger keeps the rest. */
  animation: Animation;
};

const spring = { type: 'spring', duration: 0.6, bounce: 0.2 } as const;

/** Built-in presets (PRD A5). User presets live in the project's `openstudio/presets.ts`. */
export const BUILT_IN_PRESETS: readonly Preset[] = [
  {
    id: 'fade',
    name: 'Fade',
    animation: {
      trigger: 'inView',
      from: { opacity: 0 },
      to: { opacity: 1 },
      transition: { type: 'tween', duration: 0.5, ease: 'easeOut' },
      viewport: { once: true, amount: 0.3 },
    },
  },
  {
    id: 'fade-up',
    name: 'Fade up',
    animation: {
      trigger: 'inView',
      from: { opacity: 0, y: 24 },
      to: { opacity: 1, y: 0 },
      transition: spring,
      viewport: { once: true, amount: 0.3 },
    },
  },
  {
    id: 'slide-in',
    name: 'Slide in',
    animation: {
      trigger: 'inView',
      from: { opacity: 0, x: -48 },
      to: { opacity: 1, x: 0 },
      transition: spring,
      viewport: { once: true, amount: 0.3 },
    },
  },
  {
    id: 'pop',
    name: 'Pop',
    animation: {
      trigger: 'inView',
      from: { opacity: 0, scale: 0.8 },
      to: { opacity: 1, scale: 1 },
      transition: { type: 'spring', duration: 0.5, bounce: 0.45 },
      viewport: { once: true, amount: 0.3 },
    },
  },
  {
    id: 'blur-in',
    name: 'Blur in',
    animation: {
      trigger: 'inView',
      from: { opacity: 0, filter: 'blur(12px)' },
      to: { opacity: 1, filter: 'blur(0px)' },
      transition: { type: 'tween', duration: 0.6, ease: 'easeOut' },
      viewport: { once: true, amount: 0.3 },
    },
  },
  {
    id: 'float-loop',
    name: 'Float loop',
    animation: {
      trigger: 'loop',
      to: { y: -8 },
      transition: { type: 'tween', duration: 2, ease: 'easeInOut' },
      loop: { repeatType: 'mirror' },
    },
  },
];
