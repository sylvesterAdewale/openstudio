import { z } from 'zod';

/**
 * The framework-agnostic animation IR. It exists only in memory: adapters compile it to
 * their framework's idiom (Motion props for Next.js) and rebuild it from code on every read.
 */

export const TRIGGERS = ['appear', 'inView', 'hover', 'press', 'loop', 'scroll'] as const;
export const TriggerSchema = z.enum(TRIGGERS);
export type Trigger = z.infer<typeof TriggerSchema>;

/**
 * Keys are listed in the order codegen writes them, so output is deterministic:
 * opacity, x, y, scale, rotate, skewX, filter, colours, radius.
 */
export const KeyframeSchema = z
  .object({
    opacity: z.number().min(0).max(1),
    x: z.number(),
    y: z.number(),
    scale: z.number(),
    rotate: z.number(),
    skewX: z.number(),
    filter: z.string(),
    backgroundColor: z.string(),
    color: z.string(),
    borderRadius: z.number().nonnegative(),
  })
  .partial()
  .strict();
export type Keyframe = z.infer<typeof KeyframeSchema>;

export const KEYFRAME_KEY_ORDER = [
  'opacity',
  'x',
  'y',
  'scale',
  'rotate',
  'skewX',
  'filter',
  'backgroundColor',
  'color',
  'borderRadius',
] as const satisfies readonly (keyof Keyframe)[];

export const NAMED_EASINGS = [
  'linear',
  'easeIn',
  'easeOut',
  'easeInOut',
  'backOut',
  'anticipate',
] as const;

const BezierSchema = z.tuple([
  z.number().min(0).max(1), // x1
  z.number(), // y1 (overshoot allowed)
  z.number().min(0).max(1), // x2
  z.number(), // y2
]);
export type CubicBezier = z.infer<typeof BezierSchema>;

export const EasingSchema = z.union([z.enum(NAMED_EASINGS), BezierSchema]);
export type Easing = z.infer<typeof EasingSchema>;

/** Durations and delays are in seconds. */
export const TransitionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('spring'),
    duration: z.number().positive(),
    bounce: z.number().min(0).max(1),
    delay: z.number().nonnegative().optional(),
  }),
  z.object({
    type: z.literal('tween'),
    duration: z.number().nonnegative(),
    delay: z.number().nonnegative().optional(),
    ease: EasingSchema,
  }),
]);
export type Transition = z.infer<typeof TransitionSchema>;

export const AnimationSchema = z.object({
  trigger: TriggerSchema,
  /** Start state (`initial`). */
  from: KeyframeSchema.optional(),
  /** End state. */
  to: KeyframeSchema,
  transition: TransitionSchema,
  viewport: z
    .object({
      once: z.boolean(),
      amount: z.union([z.number().min(0).max(1), z.enum(['some', 'all'])]),
      margin: z.string().optional(),
    })
    .optional(),
  loop: z
    .object({
      repeatType: z.enum(['loop', 'reverse', 'mirror']),
      repeatDelay: z.number().nonnegative().optional(),
    })
    .optional(),
  scroll: z
    .object({
      offset: z.tuple([z.string(), z.string()]),
      range: z.tuple([z.number(), z.number()]),
    })
    .optional(),
  stagger: z
    .object({
      each: z.number().nonnegative(),
      from: z.enum(['first', 'last', 'center']).optional(),
    })
    .optional(),
});
export type Animation = z.infer<typeof AnimationSchema>;

/** What `motion.read` returns for code the reader does not fully understand. */
export type CustomAnimation = { custom: true };

/**
 * Trigger groups (Phase 2 §2.2). One element carries at most one trigger per exclusive
 * group; gestures combine with anything.
 */
export const TRIGGER_GROUP: Record<Trigger, 'entrance' | 'continuous' | 'gesture'> = {
  appear: 'entrance',
  inView: 'entrance',
  loop: 'continuous',
  scroll: 'continuous',
  hover: 'gesture',
  press: 'gesture',
};

/**
 * Whether two triggers can sit on the same element. Entrance and continuous triggers
 * fight over the same values, so the studio offers "Wrap in a motion layer" instead.
 */
export function canCombineTriggers(a: Trigger, b: Trigger): boolean {
  if (a === b) return false;
  const ga = TRIGGER_GROUP[a];
  const gb = TRIGGER_GROUP[b];
  return ga === 'gesture' || gb === 'gesture';
}
