import type { Animation, CustomAnimation } from './animation.js';
import type { SourceNode, SourceTree } from './node.js';
import type { EditOp, Rejection } from './ops.js';
import type { Splice } from './splice.js';

/** A whole-file change, shown to the user as a diff before it is written. */
export type FileChange = {
  /** Project-relative path, forward slashes. */
  path: string;
  /** `null` when the file is created. */
  before: string | null;
  /** `null` when the file is deleted. */
  after: string | null;
};

export type Route = {
  /** URL path, e.g. `/pricing` or `/blog/[slug]`. */
  path: string;
  /** Project-relative file that renders it. */
  file: string;
  /** Layout files that wrap it, outermost first. */
  layouts: string[];
  /** Dynamic segment names; the user supplies a sample value for each. */
  params: string[];
};

export type ScaffoldOptions = {
  dir: string;
  name: string;
  packageManager: 'npm' | 'pnpm' | 'yarn' | 'bun';
};

export type DevOptions = {
  root: string;
  port: number;
  /** Extra environment for the framework's dev server (`OPENSTUDIO=1` is always set). */
  env?: Record<string, string>;
};

/**
 * Everything that differs per framework. The studio UI, engine, edit ops and animation IR
 * are shared; an adapter supplies parsing and printing, instrumentation, routing, the dev
 * server and animation codegen.
 */
export interface FrameworkAdapter {
  /** 'next', 'nuxt', 'vue-vite', 'angular' */
  id: string;
  detect(root: string): Promise<boolean>;
  scaffold(opts: ScaffoldOptions): Promise<FileChange[]>;
  init(root: string): Promise<FileChange[]>;
  dev: { start(opts: DevOptions): Promise<{ url: string; stop(): Promise<void> }> };
  instrument: { configChanges(root: string): Promise<FileChange[]> };
  routes: {
    list(root: string): Promise<Route[]>;
    create(path: string, opts: { layout?: boolean }): Promise<FileChange[]>;
  };
  source: {
    extensions: string[];
    parse(path: string, code: string): SourceTree;
    apply(tree: SourceTree, op: EditOp): Splice[] | Rejection;
  };
  motion: {
    emit(node: SourceNode, anim: Animation | null): Splice[];
    read(node: SourceNode): Animation | CustomAnimation;
  };
  /** V1: Tailwind only, through the shared writer. */
  styling: 'tailwind';
}
