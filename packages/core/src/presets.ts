import { z } from 'zod';
import { AnimationSchema, type Animation } from './animation.js';

export type Preset = {
  id: string;
  name: string;
  /** The trigger is a default; applying a preset under another entrance trigger keeps the rest. */
  animation: Animation;
};

/** A user preset as stored in the project's `openstudio/presets.ts`. */
export const PresetSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]*$/, 'Use lowercase letters, numbers and dashes for a preset id'),
  name: z.string().trim().min(1).max(40),
  animation: AnimationSchema,
});

/** Where user presets live, relative to the project root (PRD A5). */
export const PRESETS_FILE = 'openstudio/presets.ts';

/** A preset id made from its name: "Soft rise" -> "soft-rise". */
export function presetId(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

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
  {
    id: 'lift',
    name: 'Lift',
    animation: {
      trigger: 'hover',
      to: { y: -4, boxShadow: '0 12px 24px rgba(0, 0, 0, 0.12)' },
      transition: { type: 'spring', duration: 0.3, bounce: 0 },
    },
  },
  {
    id: 'push-in',
    name: 'Push in',
    animation: {
      trigger: 'press',
      to: { scale: 0.97 },
      transition: { type: 'spring', duration: 0.2, bounce: 0 },
    },
  },
  {
    id: 'parallax',
    name: 'Parallax',
    animation: {
      trigger: 'scroll',
      from: { y: 40 },
      to: { y: -40 },
      scroll: { offset: ['start end', 'end start'], range: [0, 1] },
    },
  },
];
