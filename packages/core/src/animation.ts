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
/** A percentage of the element's own size, for Move X and Move Y: '-50%'. */
const PERCENT = z.string().regex(/^-?\d+(\.\d+)?%$/);

export const KeyframeSchema = z
  .object({
    opacity: z.number().min(0).max(1),
    /** Pixels, or a share of the element's own size ('-50%'), decided 2026-12-07. */
    x: z.union([z.number(), PERCENT]),
    y: z.union([z.number(), PERCENT]),
    scale: z.number(),
    rotate: z.number(),
    skewX: z.number(),
    filter: z.string(),
    backgroundColor: z.string(),
    color: z.string(),
    borderRadius: z.number().nonnegative(),
    /** A CSS box-shadow, for hover and press states (PRD A11). */
    boxShadow: z.string(),
    /** A CSS background-position, to move a gradient (Shiny text, Phase 2.5). */
    backgroundPosition: z.string(),
  })
  .partial()
  .strict();
export type Keyframe = z.infer<typeof KeyframeSchema>;

/**
 * The oldest Motion that runs everything OpenStudio writes cleanly (decided 2026-11-25).
 * Client-file stagger uses `delayChildren: stagger()` (from 12.22.0), and from 12.22.0 to
 * 12.34.4 Motion blinks every fade-in to invisible for one frame as it ends; 12.34.5 fixes
 * that. Measured with release-day installs. CI tests this version and the latest (task 2.27).
 */
export const MOTION_MIN_VERSION = '12.34.5';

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
  // Added last, so code written before they existed keeps its exact key order.
  'boxShadow',
  'backgroundPosition',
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

export const AnimationSchema = z
  .object({
    trigger: TriggerSchema,
    /** Start state (`initial`). */
    from: KeyframeSchema.optional(),
    /** End state. */
    to: KeyframeSchema,
    /** Required for entrances and loops. A hover or press may leave timing to Motion. */
    transition: TransitionSchema.optional(),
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
  })
  .refine(
    (a) =>
      a.transition !== undefined ||
      a.trigger === 'hover' ||
      a.trigger === 'press' ||
      a.trigger === 'scroll',
    {
      message: 'Only hover, press and scroll effects can omit the transition',
      path: ['transition'],
    },
  )
  // A scroll effect is driven by the scroll position: it has offsets, not timing.
  .refine((a) => a.trigger !== 'scroll' || a.scroll !== undefined, {
    message: 'A scroll effect needs its scroll offsets',
    path: ['scroll'],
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
  // A scroll effect lives on its own wrapper (ScrollEffect), so it combines with anything.
  if (a === 'scroll' || b === 'scroll') return true;
  const ga = TRIGGER_GROUP[a];
  const gb = TRIGGER_GROUP[b];
  return ga === 'gesture' || gb === 'gesture';
}

/**
 * An effect's timing as the options object Motion takes, in seconds, with keys in the
 * order the generated code writes them. The live preview passes this straight to Motion and
 * the codegen is tested against it, so the preview and the written code cannot drift apart.
 */
export function motionTransition(effect: Pick<Animation, 'transition' | 'loop' | 'trigger'>) {
  const t = effect.transition;
  if (!t) return {};
  const delay = t.delay ? { delay: t.delay } : {};
  const base =
    t.type === 'spring'
      ? { type: 'spring' as const, duration: t.duration, bounce: t.bounce, ...delay }
      : { type: 'tween' as const, duration: t.duration, ...delay, ease: t.ease };
  if (effect.trigger !== 'loop') return base;
  return {
    ...base,
    repeat: Infinity,
    repeatType: effect.loop?.repeatType ?? 'loop',
    ...(effect.loop?.repeatDelay ? { repeatDelay: effect.loop.repeatDelay } : {}),
  };
}

/**
 * The extra delay, in seconds, of child `index` of `total` in a stagger. The same as Motion's
 * `stagger(each, { from })` and `staggerChildren` (with `staggerDirection: -1` for "last").
 */
export function staggerDelay(
  index: number,
  total: number,
  stagger: { each: number; from?: 'first' | 'last' | 'center' | undefined },
): number {
  const origin =
    stagger.from === 'last' ? total - 1 : stagger.from === 'center' ? (total - 1) / 2 : 0;
  return Math.abs(origin - index) * stagger.each;
}

/**
 * Options for Motion's `spring()` generator, which the studio samples to draw the graph.
 * The generator takes `duration` in MILLISECONDS; the written `transition` is in seconds
 * (ADR-006). It samples with `duration`, never `visualDuration`: they are different curves.
 */
export function springGeneratorOptions(t: { duration: number; bounce: number }) {
  return { keyframes: [0, 1], duration: Math.round(t.duration * 1000), bounce: t.bounce };
}
