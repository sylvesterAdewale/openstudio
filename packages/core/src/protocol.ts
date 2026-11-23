import { z } from 'zod';
import { AnimationSchema } from './animation.js';
import { NodeRefSchema } from './node.js';
import { EditOpSchema, type RejectionReason } from './ops.js';

/** Messages on the studio-UI <-> engine WebSocket (`/__openstudio/ws`). */

export const ClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('op'),
    /** Chosen by the UI; echoed back so replies can be matched to requests. */
    id: z.string().min(1),
    op: EditOpSchema,
  }),
  z.object({ type: z.literal('undo'), id: z.string().min(1) }),
  z.object({ type: z.literal('redo'), id: z.string().min(1) }),
  z.object({
    /** Adds a preset to the project's `openstudio/presets.ts`, creating the file if needed. */
    type: z.literal('savePreset'),
    id: z.string().min(1),
    name: z.string().trim().min(1).max(40),
    animation: AnimationSchema,
  }),
  z.object({
    /** Commits exactly these files (repository-relative) with this message. Never pushes. */
    type: z.literal('commit'),
    id: z.string().min(1),
    message: z.string().trim().min(1).max(2000),
    files: z.array(z.string().min(1)).min(1),
  }),
  z.object({
    /** Adds or removes the reduced-motion provider in the root layout (task 2.23). */
    type: z.literal('setReducedMotion'),
    id: z.string().min(1),
    on: z.boolean(),
  }),
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

const RemapSchema = z.object({ from: NodeRefSchema, to: NodeRefSchema });

export const ServerMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('applied'),
    id: z.string(),
    fileId: z.string(),
    /** Hash of the file after the write. */
    contentHash: z.string(),
    /** Old-to-new refs for the nodes the op touched, so the UI can re-select. */
    remapped: z.array(RemapSchema),
    /** Something the engine did besides the op, for the studio to say (e.g. a file it added). */
    notice: z.string().optional(),
  }),
  z.object({
    type: z.literal('rejected'),
    id: z.string(),
    reason: z.custom<RejectionReason>((v) => typeof v === 'string'),
    message: z.string(),
  }),
  z.object({
    /** A file changed outside the studio (or by an undo); cached refs are stale. */
    type: z.literal('fileChanged'),
    fileId: z.string(),
    contentHash: z.string(),
  }),
  z.object({ type: z.literal('committed'), id: z.string(), hash: z.string() }),
  /** `openstudio/presets.ts` changed; fetch the presets again. */
  z.object({ type: z.literal('presetsChanged') }),
]);
export type ServerMessage = z.infer<typeof ServerMessageSchema>;
