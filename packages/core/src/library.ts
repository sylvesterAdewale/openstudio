import { z } from 'zod';
import { NewNodeSchema } from './node.js';

/**
 * The OpenStudio UI library (Phase 2.5): animated components copied into a project as
 * plain source, into `components/ui/`. Nothing here is imported by the user's app.
 */

export const LIBRARY_CATEGORIES = [
  // Built-in blocks (task C.6): navbar, header, footer and co. No animation of their own.
  'block',
  'text',
  'section',
  'card',
  'button',
  'media',
  'background',
  'loader',
] as const;

export const LibraryEntrySchema = z.object({
  /** Stable id and file name without extension: `text-reveal`. */
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  /** Shown in the Insert panel: `Text reveal`. */
  name: z.string().min(1),
  /** The component the file exports: `TextReveal`. */
  export: z.string().regex(/^[A-Z][A-Za-z0-9]*$/),
  description: z.string().min(1),
  category: z.enum(LIBRARY_CATEGORIES),
  /**
   * What is inserted into a page: the component with its defaults (`<TextReveal />`), and
   * any children it shows. The engine adds the import.
   */
  node: NewNodeSchema,
  /**
   * A built-in block: `node` is ordinary markup written straight into the page (decided
   * 2026-12-13). It has no file, no import and no packages; `export` is only the name
   * "Make component" would suit it with.
   */
  inline: z.boolean().optional(),
  /**
   * Shared files the engine writes before the component: `scroll-effect` is
   * components/openstudio/ScrollEffect.tsx, `cn` is lib/utils.ts with the `cn()` helper.
   */
  requires: z.array(z.enum(['scroll-effect', 'cn'])).optional(),
  /**
   * npm packages the component needs, with the lowest version that works: `{ motion:
   * '12.34.5' }`. Adding it checks the project has them (task L.12).
   */
  packages: z.record(z.string(), z.string().regex(/^\d+\.\d+\.\d+$/)),
  /** Named in the header of the copied file, for telling copies apart after updates. */
  version: z.number().int().positive(),
});
export type LibraryEntry = z.infer<typeof LibraryEntrySchema>;

/**
 * One editable prop of a component, read from its signature (decided 2026-12-06): the
 * default from the destructuring, the kind from the TypeScript type, and the rest from
 * doc-comment tags (`@min`, `@max`, `@step`, `@kind`).
 */
export const PropSpecSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('text'),
    name: z.string(),
    label: z.string(),
    hint: z.string().optional(),
    default: z.string().optional(),
    /** `long` for a paragraph, `colour` for a CSS colour, `image` for a URL or path. */
    format: z.enum(['short', 'long', 'colour', 'image']),
  }),
  z.object({
    kind: z.literal('number'),
    name: z.string(),
    label: z.string(),
    hint: z.string().optional(),
    default: z.number().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    step: z.number().optional(),
  }),
  z.object({
    kind: z.literal('boolean'),
    name: z.string(),
    label: z.string(),
    hint: z.string().optional(),
    default: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('choice'),
    name: z.string(),
    label: z.string(),
    hint: z.string().optional(),
    default: z.string().optional(),
    options: z.array(z.string()).min(1),
  }),
]);
export type PropSpec = z.infer<typeof PropSpecSchema>;

/** One prop of a selected component instance, for the Props panel (task L.6). */
export const InstancePropSchema = z.object({
  spec: PropSpecSchema,
  /** Written on this instance. When not, the component's default applies. */
  set: z.boolean(),
  /** The value written, when it is a literal. */
  value: z.union([z.string(), z.number(), z.boolean()]).optional(),
  /** Written as code the studio cannot read or rewrite (`text={title}`): shown read-only. */
  computed: z.boolean(),
});
export type InstanceProp = z.infer<typeof InstancePropSchema>;

export const InstancePropsSchema = z.object({
  /** The component's name as used here, and the file that defines it. */
  component: z.string(),
  file: z.string(),
  props: z.array(InstancePropSchema),
});
export type InstanceProps = z.infer<typeof InstancePropsSchema>;

/** One of the project's own components, for the Insert menu's Components tab (task C.4). */
export const ProjectComponentSchema = z.object({
  /** The name it is used by: `<Card />`. */
  name: z.string(),
  /** How the file exports it: a name, or `default`. */
  export: z.string(),
  /** The file it lives in, relative to the project. */
  file: z.string(),
  /** A required prop no placeholder can stand in for: it cannot be inserted from the studio. */
  blocked: z.string().optional(),
});
export type ProjectComponent = z.infer<typeof ProjectComponentSchema>;
