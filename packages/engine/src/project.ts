import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tidy } from './format.js';
import {
  isRejection,
  mapOffset,
  reject,
  type EditOp,
  type NewNode,
  type Editability,
  type NodeRef,
  type Rejection,
  type Route,
  type ServerMessage,
  type Animation,
  type Splice,
  BUILT_IN_PRESETS,
  PRESETS_FILE,
  PresetSchema,
  presetId,
  type Preset,
} from '@openstudio/core';
import {
  addPresetSplice,
  newPresetsFile,
  printPreset,
  readPresets,
  applyOp,
  buildInstanceIndex,
  commitSplices,
  fileIdFor,
  findByPath,
  findByStart,
  hashContent,
  parseSource,
  readAnimations,
  resolveWritable,
  staggerTargets,
  printNewNode,
  type InstanceIndex,
  type NextNode,
  type NextSourceTree,
} from '@openstudio/next';

const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', 'out', 'coverage']);
const SOURCE = /\.[jt]sx$/;

export type OutlineNode = {
  /** `<fileId>:<start>`, the ID the loader writes into the DOM. */
  id: string;
  name: string;
  kind: NextNode['kind'];
  jsxPath: number[];
  editability: Editability;
  /** Classes written as literals in source, in order. `null` when none can be edited. */
  classes: string[] | null;
  /** How many meaningful children it has in source (elements, text, expressions). */
  slots: number;
  /** The effects written on this element, read back from its Motion props. */
  effects: Animation[];
  /** It has animation code the studio cannot describe, and so will not rewrite. */
  animationLocked: boolean;
  /** Animated by its parent's stagger: its entrance is edited on the parent. */
  inStagger: boolean;
  children: OutlineNode[];
};
export type OutlineFile = {
  file: string;
  fileId: string;
  contentHash: string;
  syntaxError?: string;
  components: { name: string; roots: OutlineNode[] }[];
};

export type SourceExcerpt = {
  file: string;
  startLine: number;
  endLine: number;
  lines: string[];
  truncated: boolean;
};

type Reply = Extract<ServerMessage, { type: 'applied' | 'rejected' }>;
type HistoryEntry = { file: string; splices: Splice[]; hashBefore: string };

/** True for files the engine parses and may edit. Always given forward-slash paths. */
export function isSourceFile(relativePath: string): boolean {
  const parts = relativePath.split('/');
  return (
    SOURCE.test(relativePath) &&
    !parts.some((p) => SKIP_DIRS.has(p) || (p.startsWith('.') && p !== '.'))
  );
}

/**
 * The engine's view of one project: parsed files, the op executor and the undo log. Files
 * on disk are the truth; the parsed trees are a cache that is dropped whenever a file's
 * hash changes.
 */
export class Project {
  private trees = new Map<string, NextSourceTree>();
  private fileIds = new Map<string, string>();
  /** Hashes the engine wrote itself, so the watcher can tell an echo from an outside edit. */
  private ownWrites = new Map<string, string>();
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];

  constructor(readonly root: string) {}

  /** Parses every source file. Call once at start-up. */
  async scan(): Promise<void> {
    const walk = async (dir: string): Promise<void> => {
      for (const entry of await readdir(path.join(this.root, dir), { withFileTypes: true })) {
        const rel = dir ? `${dir}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith('.')) await walk(rel);
        } else if (isSourceFile(rel)) {
          await this.load(rel);
        }
      }
    };
    await walk('');
  }

  files(): string[] {
    return [...this.trees.keys()].sort();
  }

  private async load(file: string): Promise<NextSourceTree> {
    const tree = parseSource(file, await readFile(path.join(this.root, file), 'utf8'));
    this.trees.set(file, tree);
    this.fileIds.set(tree.fileId, file);
    return tree;
  }

  /** The tree for the file as it is on disk right now. */
  private async fresh(file: string): Promise<NextSourceTree> {
    const cached = this.trees.get(file);
    const code = await readFile(path.join(this.root, file), 'utf8');
    if (cached && cached.contentHash === hashContent(code)) return cached;
    return this.load(file);
  }

  /**
   * Called by the watcher. Returns what to broadcast, or `null` when the change is the
   * engine's own write coming back, or the content did not actually change.
   */
  async onDiskChange(file: string): Promise<{ fileId: string; contentHash: string } | null> {
    if (!isSourceFile(file)) return null;
    let code: string;
    try {
      code = await readFile(path.join(this.root, file), 'utf8');
    } catch {
      this.trees.delete(file);
      return { fileId: fileIdFor(file), contentHash: '' };
    }
    const hash = hashContent(code);
    if (this.ownWrites.get(file) === hash) return null;
    if (this.trees.get(file)?.contentHash === hash) return null;
    const tree = await this.load(file);
    return { fileId: tree.fileId, contentHash: tree.contentHash };
  }

  async applyOp(id: string, op: EditOp): Promise<Reply> {
    if (op.kind === 'createRoute') return this.createRoute(id, op.path, op.layout ?? false);
    const ref =
      'target' in op
        ? op.target
        : 'parent' in op
          ? op.parent
          : 'targets' in op
            ? op.targets[0]
            : undefined;
    if (!ref)
      return this.rejected(id, reject('unsupported', `The "${op.kind}" op is not implemented yet`));
    const file = this.fileIds.get(ref.fileId);
    if (!file) return this.rejected(id, reject('stale-target', 'Unknown file, select again'));

    const tree = await this.fresh(file);
    let snippet: string | undefined;
    if (op.kind === 'insert') {
      // New code is formatted for where it will sit: one level inside its parent.
      const exact =
        op.parent.contentHash === tree.contentHash ? findByStart(tree, op.parent.start) : undefined;
      const parent = exact ?? findByPath(tree, op.parent.jsxPath);
      const lineStart = parent ? tree.code.lastIndexOf('\n', parent.range.start - 1) + 1 : 0;
      const parentIndent = parent ? parent.range.start - lineStart : 0;
      snippet = await formatSnippet(this.root, file, op.node, parentIndent + 2);
    }
    let splices = applyOp(tree, op, { snippet });
    if (isRejection(splices)) return this.rejected(id, splices);

    // A stale ref's offset belongs to an older version of the file. Find where its node is
    // in the version the op was computed against, so the re-map below starts from there.
    const located = refsOf(op).flatMap((ref) => {
      const exact = ref.contentHash === tree.contentHash ? findByStart(tree, ref.start) : undefined;
      const node = exact ?? findByPath(tree, ref.jsxPath);
      return node ? [{ ref, start: node.range.start }] : [];
    });
    // An edit that makes its element too long for the project's line width re-wraps that
    // element, and nothing else.
    const editedStart = located[0]?.start;
    if (
      (op.kind === 'setClasses' ||
        op.kind === 'setProp' ||
        op.kind === 'setText' ||
        op.kind === 'setAnimation') &&
      editedStart !== undefined &&
      splices.length > 0
    ) {
      // Animation props are written as a block, so the tag is always laid out afresh:
      // adding effects spreads it over lines, and removing them brings it back to one.
      splices = await tidy(
        this.root,
        file,
        tree.code,
        splices,
        editedStart,
        op.kind === 'setAnimation',
      );
      // A stagger also rewrites the children it animates: lay out each one it touched.
      if (op.kind === 'setAnimation') {
        const edited = findByStart(tree, editedStart);
        for (const child of edited ? staggerTargets(edited) : []) {
          const tagEnd = child.innerRange?.start ?? child.range.end;
          const touched = splices.some((s) => s.start < tagEnd && s.end > child.range.start);
          if (touched) {
            splices = await tidy(this.root, file, tree.code, splices, child.range.start, true);
          }
        }
      }
    }
    const reply = await this.write(id, file, tree.contentHash, splices, located);
    if (reply.type === 'applied' && op.kind === 'move') {
      // The moved node's old offset maps to nothing useful. It is now the child at
      // `index` of the (re-mapped) parent, so report that instead.
      const parentTo = reply.remapped.find((r) => r.from === op.parent)?.to;
      const after = this.trees.get(file);
      const parent = parentTo && after ? findByStart(after, parentTo.start) : undefined;
      const moved = parent?.children.find(
        (c) => c.editability.structure && c.jsxPath.at(-1) === op.index,
      );
      reply.remapped = reply.remapped.filter((r) => r.from !== op.target);
      if (moved && after) {
        reply.remapped.push({
          from: op.target,
          to: {
            fileId: after.fileId,
            start: moved.range.start,
            jsxPath: moved.jsxPath,
            contentHash: after.contentHash,
          },
        });
      }
    }
    if (reply.type === 'applied' && splices.length > 0) {
      this.undoStack.push({ file, splices: this.lastInverse!, hashBefore: reply.contentHash });
      this.redoStack = [];
    }
    return reply;
  }

  undo(id: string): Promise<Reply> {
    return this.replay(id, this.undoStack, this.redoStack, 'Nothing to undo');
  }

  redo(id: string): Promise<Reply> {
    return this.replay(id, this.redoStack, this.undoStack, 'Nothing to redo');
  }

  /**
   * Applies the top entry of `from` and pushes its inverse onto `to`. If the file is not
   * exactly as that entry left it, nothing is written and the entry stays where it is.
   */
  private async replay(id: string, from: HistoryEntry[], to: HistoryEntry[], empty: string) {
    const entry = from.at(-1);
    if (!entry) return this.rejected(id, reject('unsupported', empty));
    const reply = await this.write(id, entry.file, entry.hashBefore, entry.splices, []);
    if (reply.type === 'rejected') {
      return reply.reason === 'stale-target'
        ? { ...reply, message: 'This file changed outside OpenStudio' }
        : reply;
    }
    from.pop();
    to.push({ file: entry.file, splices: this.lastInverse!, hashBefore: reply.contentHash });
    return reply;
  }

  private lastInverse: Splice[] | undefined;

  private async write(
    id: string,
    file: string,
    expectedHash: string,
    splices: Splice[],
    refs: { ref: NodeRef; start: number }[],
  ): Promise<Reply> {
    const done = await commitSplices(this.root, file, expectedHash, splices);
    if (isRejection(done)) return this.rejected(id, done);
    this.lastInverse = done.inverse;
    this.ownWrites.set(file, done.contentHash);
    const tree = parseSource(file, done.code);
    this.trees.set(file, tree);

    // Offsets moved, so the DOM IDs of touched nodes changed. Tell the UI what became what.
    const remapped = refs.flatMap(({ ref: from, start }) => {
      const node = findByStart(tree, mapOffset(start, splices));
      if (!node) return [];
      const to: NodeRef = {
        fileId: tree.fileId,
        start: node.range.start,
        jsxPath: node.jsxPath,
        contentHash: tree.contentHash,
      };
      return [{ from, to }];
    });
    return { type: 'applied', id, fileId: tree.fileId, contentHash: tree.contentHash, remapped };
  }

  private rejected(id: string, r: Rejection): Reply {
    return { type: 'rejected', id, reason: r.reason, message: r.message };
  }

  /** App Router routes, from `app/**​/page.tsx` (or `src/app`). */
  routes(): Route[] {
    const files = this.files();
    const routes: Route[] = [];
    for (const file of files) {
      const match = /^((?:src\/)?app)\/(?:(.*)\/)?page\.[jt]sx$/.exec(file);
      if (!match) continue;
      const appDir = match[1]!;
      const segments = (match[2] ?? '').split('/').filter(Boolean);
      if (segments.some((s) => s.startsWith('@') || s.startsWith('_'))) continue;
      // Route groups "(marketing)" organise files without appearing in the URL.
      const visible = segments.filter((s) => !/^\(.*\)$/.test(s));
      const layouts: string[] = [];
      for (let depth = 0; depth <= segments.length; depth++) {
        const dir = [appDir, ...segments.slice(0, depth)].join('/');
        const layout = files.find((f) => new RegExp(`^${escape(dir)}/layout\\.[jt]sx$`).test(f));
        if (layout) layouts.push(layout);
      }
      routes.push({
        path: `/${visible.join('/')}`,
        file,
        layouts,
        params: visible.flatMap((s) => /^\[+\.{0,3}(.+?)\]+$/.exec(s)?.[1] ?? []),
      });
    }
    return routes.sort((a, b) => a.path.localeCompare(b.path));
  }

  /** The layout chain and page of a route as trees the layers panel can show. */
  async outline(routePath: string): Promise<OutlineFile[] | undefined> {
    const route = this.routes().find((r) => r.path === routePath);
    if (!route) return undefined;
    const out: OutlineFile[] = [];
    for (const file of [...route.layouts, route.file]) out.push(await this.outlineOf(file));
    return out;
  }

  /**
   * The outline of any one file, by its ID. A click on the canvas can land in a component
   * file that is not part of the route's layout chain.
   */
  async outlineFile(fileId: string): Promise<OutlineFile | undefined> {
    const file = this.fileIds.get(fileId);
    return file ? this.outlineOf(file) : undefined;
  }

  private async outlineOf(file: string): Promise<OutlineFile> {
    const tree = await this.fresh(file);
    const toOutline = (node: NextNode, motion = readAnimations(tree, node)): OutlineNode => ({
      id: `${tree.fileId}:${node.range.start}`,
      name: node.name,
      kind: node.kind,
      jsxPath: node.jsxPath,
      editability: node.editability,
      slots: node.slots.length,
      effects: motion.effects,
      animationLocked: motion.custom,
      inStagger: motion.inStagger ?? false,
      classes: node.classSegments
        ? node.classSegments.flatMap((r) =>
            tree.code.slice(r.start, r.end).split(/\s+/).filter(Boolean),
          )
        : null,
      children: node.children.map((c) => toOutline(c)),
    });
    return {
      file,
      fileId: tree.fileId,
      contentHash: tree.contentHash,
      ...(tree.syntaxError ? { syntaxError: tree.syntaxError } : {}),
      components: tree.components.map((c) => ({
        name: c.name,
        roots: c.roots.map((r) => toOutline(r)),
      })),
    };
  }

  /**
   * Creates `app/<path>/page.tsx` (and `layout.tsx` if asked). It only ever adds files: an
   * existing page is never overwritten. Not part of undo; delete the file to take it back.
   */
  private async createRoute(id: string, routePath: string, layout: boolean): Promise<Reply> {
    const segments = routePath.split('/').filter(Boolean);
    if (segments.length === 0 || !segments.every((s) => /^[a-z0-9][a-z0-9-]*$/.test(s))) {
      return this.rejected(
        id,
        reject(
          'unsupported',
          'Use lowercase letters, numbers and dashes, like /pricing or /blog/archive',
        ),
      );
    }
    const appDir = this.files().some((f) => f.startsWith('src/app/')) ? 'src/app' : 'app';
    const dir = [appDir, ...segments].join('/');
    const pageFile = `${dir}/page.tsx`;
    if (this.files().some((f) => f.startsWith(`${dir}/page.`))) {
      return this.rejected(id, reject('unsupported', `/${segments.join('/')} already exists`));
    }
    const full = resolveWritable(this.root, pageFile);
    if (typeof full !== 'string') return this.rejected(id, full);

    const title = segments
      .at(-1)!
      .replace(/(^|-)([a-z0-9])/g, (_, dash, ch) => (dash ? ' ' : '') + ch.toUpperCase());
    const name = title.replace(/[^A-Za-z0-9]/g, '').replace(/^(\d)/, '_$1');
    const page = [
      `export default function ${name}Page() {`,
      '  return (',
      '    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6">',
      `      <h1 className="text-4xl font-semibold">${title}</h1>`,
      '    </main>',
      '  );',
      '}',
      '',
    ].join('\n');
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, page, { flag: 'wx' });
    this.ownWrites.set(pageFile, hashContent(page));
    if (layout) {
      const layoutFile = `${dir}/layout.tsx`;
      const layoutCode = [
        "import type { ReactNode } from 'react';",
        '',
        `export default function ${name}Layout({ children }: { children: ReactNode }) {`,
        '  return <div>{children}</div>;',
        '}',
        '',
      ].join('\n');
      await writeFile(path.join(this.root, layoutFile), layoutCode, { flag: 'wx' });
      this.ownWrites.set(layoutFile, hashContent(layoutCode));
      await this.load(layoutFile);
    }
    const tree = await this.load(pageFile);
    return {
      type: 'applied',
      id,
      fileId: tree.fileId,
      contentHash: tree.contentHash,
      remapped: [],
    };
  }

  /** The project's own presets from `openstudio/presets.ts`, read as data, never run. */
  async presets(): Promise<{ presets: Preset[]; problems: string[] }> {
    let code: string;
    try {
      code = await readFile(path.join(this.root, PRESETS_FILE), 'utf8');
    } catch {
      return { presets: [], problems: [] };
    }
    const read = readPresets(code);
    const problems = [...read.problems];
    const presets = read.presets.filter((p) => {
      const taken = BUILT_IN_PRESETS.some((b) => b.id === p.id);
      if (taken) problems.push(`"${p.name}" was skipped: a built-in preset already has that name`);
      return !taken;
    });
    return { presets, problems };
  }

  /**
   * Adds one preset to `openstudio/presets.ts` as a single splice, or creates the file. Not
   * part of undo: it changes the project's presets, not a page.
   */
  async savePreset(id: string, name: string, animation: Animation): Promise<Reply> {
    const preset: Preset = { id: presetId(name), name: name.trim(), animation };
    const valid = PresetSchema.safeParse(preset);
    if (!valid.success) {
      return this.rejected(
        id,
        reject('unsupported', 'Give the preset a name with a letter or number'),
      );
    }
    if (BUILT_IN_PRESETS.some((b) => b.id === preset.id)) {
      return this.rejected(
        id,
        reject('unsupported', `"${preset.name}" is a built-in preset; choose another name`),
      );
    }
    const full = resolveWritable(this.root, PRESETS_FILE);
    if (typeof full !== 'string') return this.rejected(id, full);
    const printed = await formatPreset(this.root, preset);
    let code: string | undefined;
    try {
      code = await readFile(full, 'utf8');
    } catch {
      code = undefined;
    }
    let written: string;
    if (code === undefined) {
      written = newPresetsFile(printed);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, written, { flag: 'wx' });
    } else {
      const splice = addPresetSplice(code, readPresets(code), preset, printed);
      if (isRejection(splice)) return this.rejected(id, splice);
      const committed = await commitSplices(this.root, PRESETS_FILE, hashContent(code), [splice]);
      if (isRejection(committed)) return this.rejected(id, committed);
      written = committed.code;
    }
    // The safety net: what was written must read back with the new preset in it.
    if (!readPresets(written).presets.some((p) => p.id === preset.id)) {
      return this.rejected(
        id,
        reject('unsupported', 'The preset was written but did not read back'),
      );
    }
    return {
      type: 'applied',
      id,
      fileId: fileIdFor(PRESETS_FILE),
      contentHash: hashContent(written),
      remapped: [],
    };
  }

  /** The source lines of one node, for the code panel. */
  async sourceOf(nodeId: string): Promise<SourceExcerpt | undefined> {
    const [fileId, start] = nodeId.split(':');
    const file = fileId ? this.fileIds.get(fileId) : undefined;
    if (!file) return undefined;
    const tree = await this.fresh(file);
    const node = findByStart(tree, Number(start));
    if (!node) return undefined;
    const before = tree.code.slice(0, node.range.start);
    const startLine = before.split('\n').length;
    const from = before.lastIndexOf('\n') + 1;
    const lineEnd = tree.code.indexOf('\n', node.range.end);
    const lines = tree.code
      .slice(from, lineEnd === -1 ? tree.code.length : lineEnd)
      .replaceAll('\r', '')
      .split('\n');
    return {
      file,
      startLine,
      endLine: startLine + lines.length - 1,
      lines: lines.slice(0, 80),
      truncated: lines.length > 80,
    };
  }

  instanceIndex(): InstanceIndex {
    return buildInstanceIndex([...this.trees.values()]);
  }
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function refsOf(op: EditOp): NodeRef[] {
  const refs: NodeRef[] = [];
  if ('target' in op) refs.push(op.target);
  if ('parent' in op) refs.push(op.parent);
  if ('targets' in op) refs.push(...op.targets);
  return refs;
}

/** A preset as source, formatted with the project's Prettier config to sit one level in. */
async function formatPreset(root: string, preset: Preset): Promise<string> {
  const raw = printPreset(preset);
  try {
    const prettier = await import('prettier');
    const config = (await prettier.resolveConfig(path.join(root, PRESETS_FILE))) ?? {};
    const formatted = await prettier.format(`x = ${raw};\n`, {
      ...config,
      parser: 'babel-ts',
      printWidth: (config.printWidth ?? 80) - (config.tabWidth ?? 2),
    });
    const body = formatted.trimEnd();
    if (!body.startsWith('x = {') || !body.endsWith('};')) return raw;
    return body.slice('x = '.length, -1);
  } catch {
    return raw;
  }
}

/**
 * Formats new JSX with Prettier and the project's own config, so inserted code looks like
 * the code around it. Returns `undefined` on any surprise; the adapter then falls back to
 * its built-in printer, which is always valid.
 */
export async function formatSnippet(
  root: string,
  file: string,
  node: NewNode,
  indentColumns = 0,
): Promise<string | undefined> {
  try {
    const prettier = await import('prettier');
    const config = (await prettier.resolveConfig(path.join(root, file))) ?? {};
    const raw = printNewNode(node, '', '  ', '\n');
    const formatted = await prettier.format(`<>\n${raw}\n</>;\n`, {
      ...config,
      parser: 'babel-ts',
      // The snippet will sit `indentColumns` in; the wrapper here indents it by one level.
      printWidth: (config.printWidth ?? 80) - indentColumns + (config.tabWidth ?? 2),
    });
    const lines = formatted.trimEnd().split(/\r?\n/);
    const first = lines[0]?.trim();
    const last = lines.at(-1)?.trim();
    if ((first !== '<>' && first !== ';<>') || (last !== '</>;' && last !== '</>'))
      return undefined;
    const inner = lines.slice(1, -1);
    const indent = /^[ \t]*/.exec(inner[0] ?? '')![0];
    if (inner.length === 0 || !inner.every((l) => l === '' || l.startsWith(indent)))
      return undefined;
    return inner.map((l) => l.slice(indent.length)).join('\n');
  } catch {
    return undefined;
  }
}
