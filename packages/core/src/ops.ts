import { z } from 'zod';
import { AnimationSchema, TriggerSchema } from './animation.js';
import { LiteralSchema, NewNodeSchema, NodeRefSchema } from './node.js';

const index = z.number().int().nonnegative();

/** Framework-agnostic edit operations. Adapters compile each one to text splices. */
export const EditOpSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('insert'),
    parent: NodeRefSchema,
    index,
    node: NewNodeSchema,
  }),
  /**
   * Inserts a component from the OpenStudio UI library (Phase 2.5). The engine writes its
   * file into components/ui/ once, then inserts it as an ordinary `insert`.
   */
  z.object({
    kind: z.literal('addFromLibrary'),
    parent: NodeRefSchema,
    index,
    id: z.string().min(1),
  }),
  /**
   * Inserts one of the project's own components (task C.4), with its import and a
   * placeholder for each prop it cannot be used without.
   */
  z.object({
    kind: z.literal('addComponent'),
    parent: NodeRefSchema,
    index,
    file: z.string().min(1),
    export: z.string().min(1),
  }),
  z.object({
    kind: z.literal('move'),
    target: NodeRefSchema,
    parent: NodeRefSchema,
    index,
  }),
  z.object({ kind: z.literal('remove'), target: NodeRefSchema }),
  /** Copies an element, source and all, and places the copy right after it. */
  z.object({ kind: z.literal('duplicate'), target: NodeRefSchema }),
  z.object({ kind: z.literal('setText'), target: NodeRefSchema, text: z.string() }),
  z.object({
    kind: z.literal('setClasses'),
    target: NodeRefSchema,
    add: z.array(z.string()),
    remove: z.array(z.string()),
    breakpoint: z.enum(['md', 'lg', 'xl']).optional(),
    state: z.enum(['hover', 'focus']).optional(),
  }),
  z.object({
    kind: z.literal('setProp'),
    target: NodeRefSchema,
    name: z.string().min(1),
    value: LiteralSchema,
  }),
  /** Removes a prop, so a component falls back to its default (task L.6). */
  z.object({ kind: z.literal('removeProp'), target: NodeRefSchema, name: z.string().min(1) }),
  z.object({
    kind: z.literal('setAnimation'),
    target: NodeRefSchema,
    animation: AnimationSchema.nullable(),
    /** With `animation: null`: remove only this trigger's effect. Without it, remove all. */
    trigger: TriggerSchema.optional(),
    /**
     * Wrap in a motion layer (task 2.7): wrap the element in a `motion.div` that takes the
     * entrance, so the element can keep a loop; or wrap a component instance, which cannot
     * be animated itself. Adds one DOM node, so the studio only sends it when asked.
     */
    layer: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('wrap'),
    targets: z.array(NodeRefSchema).min(1),
    with: NewNodeSchema,
  }),
  z.object({
    kind: z.literal('createRoute'),
    path: z.string().startsWith('/'),
    layout: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('extractComponent'),
    target: NodeRefSchema,
    name: z.string().regex(/^[A-Z][A-Za-z0-9]*$/, 'Component names are PascalCase'),
  }),
]);
export type EditOp = z.infer<typeof EditOpSchema>;
export type EditOpKind = EditOp['kind'];

/** Why an adapter or the engine refused an op. A refusal never writes anything. */
export type RejectionReason =
  | 'stale-target' // file changed and the node could not be found again by jsxPath
  | 'locked' // editability rules forbid this capability on the node
  | 'cross-file' // V1 keeps moves within one file
  | 'would-not-parse' // the result failed the re-parse safety net
  | 'outside-root' // path escapes the project root, or is under node_modules/.git
  | 'unsupported';

export type Rejection = { rejected: true; reason: RejectionReason; message: string };

export function reject(reason: RejectionReason, message: string): Rejection {
  return { rejected: true, reason, message };
}

export function isRejection(value: unknown): value is Rejection {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { rejected?: unknown }).rejected === true
  );
}
