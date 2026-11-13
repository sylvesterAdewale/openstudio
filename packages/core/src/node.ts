import { z } from 'zod';

/** A JSON-like value that can be written into source as a literal. */
export type Literal = string | number | boolean | null | Literal[] | { [key: string]: Literal };

export const LiteralSchema: z.ZodType<Literal> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(LiteralSchema),
    z.record(z.string(), LiteralSchema),
  ]),
);

/**
 * Points at one JSX element in one version of one file.
 * `contentHash` pins the version: an op computed against a stale file is re-targeted
 * through `jsxPath` or rejected, never applied blind.
 */
export const NodeRefSchema = z.object({
  /** Short hash of the project-relative path. */
  fileId: z.string().min(1),
  /** Character offset of the element's `<`. */
  start: z.number().int().nonnegative(),
  /**
   * Index chain that survives reformatting: component index in the file, root index in
   * the component, then the index among meaningful children at each level (whitespace-only
   * text and comments are skipped). An element inside an expression child (`.map()`, `&&`)
   * adds two steps: the expression's index, then its index among the elements in it.
   */
  jsxPath: z.array(z.number().int().nonnegative()),
  /** Hash of the file content this ref was computed against. */
  contentHash: z.string().min(1),
});
export type NodeRef = z.infer<typeof NodeRefSchema>;

/** A node that does not exist in source yet (insert, wrap). */
export type NewNode = {
  /** Host tag (`div`) or component name (`Button`). */
  tag: string;
  /** Tailwind classes, written as a string-literal `className`. */
  classes?: string[] | undefined;
  props?: Record<string, Literal> | undefined;
  /** Plain text content. Mutually exclusive with `children`. */
  text?: string | undefined;
  children?: NewNode[] | undefined;
  /** Import the tag needs, for component inserts. */
  import?: { from: string; name: string; default?: boolean | undefined } | undefined;
};

export const NewNodeSchema: z.ZodType<NewNode> = z.lazy(() =>
  z
    .object({
      tag: z.string().min(1),
      classes: z.array(z.string()).optional(),
      props: z.record(z.string(), LiteralSchema).optional(),
      text: z.string().optional(),
      children: z.array(NewNodeSchema).optional(),
      import: z
        .object({ from: z.string(), name: z.string(), default: z.boolean().optional() })
        .optional(),
    })
    .refine((n) => !(n.text !== undefined && n.children !== undefined), {
      message: 'A new node has either text or children, not both',
    }),
);

/** What the studio may change on a node. See Phase 0 §0.2 editability rules. */
export type Editability = {
  /** Insert, move or remove this node among its siblings. */
  structure: boolean;
  props: boolean;
  classes: boolean;
  /**
   * Classes are editable, but the class list also has parts computed in code
   * (`cn("p-4", className)`), which may override what is written here.
   */
  classesPartial?: boolean;
  text: boolean;
  /** Why a capability is off, shown in the UI on the locked node. */
  reason?: LockReason;
};

export type LockReason =
  | 'map'
  | 'conditional'
  /** Inside some other expression, e.g. JSX passed as a prop or held in a variable. */
  | 'expression'
  | 'spread'
  | 'dynamic-class'
  | 'external-component'
  | 'syntax-error'
  /** A component's root element: removing or moving it would break every usage. */
  | 'root';

export type Range = { start: number; end: number };

/** One JSX element as the shared node model sees it. */
export type SourceNode = {
  /** Host tag or component name as written, e.g. `div`, `motion.section`, `Card`. */
  name: string;
  /** Fragments (`<>…</>`) are in the tree as parents but can never be selected on screen. */
  kind: 'host' | 'component' | 'fragment';
  range: Range;
  openingNameRange: Range;
  /** Absent for self-closing elements. */
  closingNameRange?: Range;
  jsxPath: number[];
  editability: Editability;
  children: SourceNode[];
};

export type SourceComponent = {
  name: string;
  range: Range;
  /** JSX roots returned by the component. */
  roots: SourceNode[];
};

export type SourceTree = {
  path: string;
  fileId: string;
  contentHash: string;
  /** True when the file starts with the `"use client"` directive. */
  isClient: boolean;
  /** Set when the file did not parse; every node is then locked. */
  syntaxError?: string;
  components: SourceComponent[];
};
