import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { diffSplice, tidy, tidyMany } from './format.js';
import { formatNew, keepClean } from './style.js';
import { installCommand, missingPackages } from './packages.js';
import { MOTION_PROVIDER_SOURCE } from './provider-file.js';
import { SCROLL_EFFECT_SOURCE } from './scroll-file.js';
import {
  applySplices,
  TRIGGER_GROUP,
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
  type LibraryEntry,
  type InstanceProps,
  type ProjectComponent,
} from '@openstudio/core';
import { LIBRARY } from '@openstudio/ui';
import { componentSource, utilsSource } from '@openstudio/ui/source';
import {
  addPresetSplice,
  allNodes,
  addProvider,
  findProvider,
  PROVIDER_FILE,
  removeProvider,
  usesMotion,
  newPresetsFile,
  printPreset,
  readPresets,
  applyOp,
  attributeValue,
  extractPlan,
  buildInstanceIndex,
  describeProps,
  requiredProps,
  commitSplices,
  fileIdFor,
  findByPath,
  findByStart,
  textPropOf,
  findParent,
  hashContent,
  parseSource,
  readAnimations,
  resolveImport,
  resolveWritable,
  SCROLL_COMPONENT,
  SCROLL_FILE,
  scrollImport,
  setAnimation,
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
  /**
   * Values its component sets per use, by IR path (`appear.transition.delay`) -> prop
   * name (task L.3). Each instance may pass its own; the Props panel edits them.
   */
  perUse: Record<string, string>;
  /** Its own literal text, shortened, for labels in Layers. `null` when it has none. */
  text: string | null;
  /** The component's prop its whole text comes from (`<h1>{title}</h1>`), if any. */
  textProp?: string;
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
    if (op.kind === 'addFromLibrary') return this.addFromLibrary(id, op);
    if (op.kind === 'addComponent') return this.addComponent(id, op);
    if (op.kind === 'extractComponent') return this.extractComponent(id, op);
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
    tree.preferredQuote = await preferredQuote(this.root, file);
    if (op.kind === 'setAnimation' && op.layer) return this.motionLayer(id, file, tree, op);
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
    // The first animation in a project also brings the reduced-motion provider (2.23).
    const firstAnimation =
      op.kind === 'setAnimation' &&
      op.animation !== null &&
      ![...this.trees.values()].some((t) => usesMotion(t));
    // A scroll effect needs the shared ScrollEffect component; it is written once.
    let scrollFile: string | undefined;
    if (op.kind === 'setAnimation' && op.animation?.trigger === 'scroll') {
      const ensured = await this.ensureScrollFile();
      if (isRejection(ensured)) return this.rejected(id, ensured);
      scrollFile = ensured;
    }
    let splices = applyOp(tree, op, { snippet, scrollFile });
    const scrollOp =
      op.kind === 'setAnimation' && (op.animation?.trigger === 'scroll' || op.trigger === 'scroll');
    if (isRejection(splices)) return this.rejected(id, splices);
    // Deleting a component takes its import too, once nothing else in the file uses it, so
    // no import is left behind to clash with the next one of that name (found by Raphael).
    if (op.kind === 'remove') {
      const removed =
        (op.target.contentHash === tree.contentHash
          ? findByStart(tree, op.target.start)
          : undefined) ?? findByPath(tree, op.target.jsxPath);
      const names = new Set<string>();
      const collect = (n: NextNode) => {
        if (n.kind === 'component') names.add(n.name.split('.')[0]!);
        n.children.forEach(collect);
      };
      if (removed) collect(removed);
      if (names.size > 0) {
        const next = applySplices(tree.code, splices).code;
        const cleaned = dropUnusedImports(next, names);
        if (cleaned !== next) splices = diffSplice(tree.code, cleaned);
      }
    }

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
      // Changing a scroll effect edits the ScrollEffect wrapper's props: lay out that tag.
      const edited = findByStart(tree, editedStart);
      const around = scrollOp && edited ? findParent(tree, edited) : undefined;
      const layoutStart =
        around?.name === SCROLL_COMPONENT && op.kind === 'setAnimation' && op.animation
          ? around.range.start
          : editedStart;
      // A stagger also rewrites the children it animates. A scroll effect wraps the element
      // instead, so its children are only moved, not edited.
      const raw = splices;
      const children =
        op.kind === 'setAnimation' && !scrollOp && edited
          ? staggerTargets(edited).filter((child) => {
              const tagEnd = child.innerRange?.start ?? child.range.end;
              return raw.some((s) => s.start < tagEnd && s.end > child.range.start);
            })
          : [];
      splices =
        children.length > 0
          ? // The element and every child it touched, laid out on the edited text.
            await tidyMany(this.root, file, tree.code, raw, [
              layoutStart,
              ...children.map((c) => c.range.start),
            ])
          : await tidy(this.root, file, tree.code, raw, layoutStart, op.kind === 'setAnimation');
    }
    const reply = await this.write(id, file, tree.contentHash, splices, located);
    if (reply.type === 'applied' && op.kind === 'setAnimation' && scrollOp) {
      // The selection stays on the element, where a scroll effect is read and edited. A wrap
      // puts ScrollEffect at the element's old path with the element inside it; an unwrap
      // puts the element back at the wrapper's path. Offsets cannot say this: the edit is
      // one splice that the old offset falls inside.
      const after = this.trees.get(file)!;
      const at = findByPath(after, op.target.jsxPath);
      const element =
        at?.name === SCROLL_COMPONENT
          ? at.children[0]
          : op.animation === null
            ? findByPath(after, op.target.jsxPath.slice(0, -1))
            : at;
      if (element) {
        reply.remapped = [
          {
            from: op.target,
            to: {
              fileId: after.fileId,
              start: element.range.start,
              jsxPath: element.jsxPath,
              contentHash: after.contentHash,
            },
          },
        ];
      }
    }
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
      if (firstAnimation) {
        const added = await this.addProviderWithFirstAnimation();
        if (added) reply.notice = added;
      }
    }
    return reply;
  }

  /** The root layout: `app/layout.tsx` or `src/app/layout.tsx`. */
  private rootLayout(): string | undefined {
    return this.files().find((f) => /^(src\/)?app\/layout\.[jt]sx$/.test(f));
  }

  /** Whether the root layout respects the OS's reduced-motion setting. */
  async reducedMotion(): Promise<{ layout: string | null; on: boolean }> {
    const layout = this.rootLayout();
    if (!layout) return { layout: null, on: false };
    return { layout, on: findProvider(await this.fresh(layout)) !== undefined };
  }

  /** Adds or removes MotionProvider in the root layout. An ordinary, undoable edit. */
  async setReducedMotion(id: string, on: boolean): Promise<Reply> {
    const layout = this.rootLayout();
    if (!layout)
      return this.rejected(id, reject('unsupported', 'This project has no app/layout.tsx'));
    const providerFile = on ? await this.ensureProviderFile() : undefined;
    if (providerFile && isRejection(providerFile)) return this.rejected(id, providerFile);
    const tree = await this.fresh(layout);
    tree.preferredQuote = await preferredQuote(this.root, layout);
    const splices = on ? addProvider(tree, providerFile as string) : removeProvider(tree);
    if (isRejection(splices)) return this.rejected(id, splices);
    const reply = await this.write(id, layout, tree.contentHash, splices, []);
    if (reply.type === 'applied' && splices.length > 0) {
      this.undoStack.push({
        file: layout,
        splices: this.lastInverse!,
        hashBefore: reply.contentHash,
      });
      this.redoStack = [];
    }
    return reply;
  }

  /**
   * With a project's first animation: the provider, as its own undo step placed before the
   * animation's, so one undo takes back only the animation. Returns what to tell the user,
   * or nothing if it was not added (no layout, no {children}, already there).
   */
  private async addProviderWithFirstAnimation(): Promise<string | undefined> {
    const effect = this.undoStack.pop()!;
    const state = await this.reducedMotion();
    const reply =
      state.layout && !state.on ? await this.setReducedMotion('provider', true) : undefined;
    this.undoStack.push(effect);
    if (reply?.type !== 'applied') return undefined;
    return `Added reduced-motion support to ${state.layout}: visitors who ask their system for less motion get it. Turn it off in the Animate tab.`;
  }

  /**
   * Inserts a component with its import, `name` from `from`. A different `name` the file
   * imports but no longer uses (left behind when its elements were deleted) is replaced, and
   * the cleanup and the insert are one undo step. A different `name` still in use is refused.
   */
  private async insertImported(
    id: string,
    file: string,
    op: Extract<EditOp, { kind: 'insert' }>,
    name: string,
    from: string,
  ): Promise<Reply> {
    const page = await this.fresh(file);
    const taken = page.importMap.get(name);
    if (!taken || taken.source === from) return this.applyOp(id, op);
    if (usesName(page.code, name)) {
      return this.rejected(
        id,
        reject(
          'unsupported',
          `This page already uses a different ${name}, from "${taken.source}". Remove it from the page first`,
        ),
      );
    }
    const before = page.code;
    const cleaned = dropUnusedImports(before, new Set([name]));
    if (cleaned === before) {
      return this.rejected(
        id,
        reject(
          'unsupported',
          `This file already imports a different ${name} from "${taken.source}"`,
        ),
      );
    }
    const dropped = await this.write(id, file, page.contentHash, diffSplice(before, cleaned), []);
    if (dropped.type !== 'applied') return dropped;
    this.undoStack.push({ file, splices: this.lastInverse!, hashBefore: dropped.contentHash });
    this.redoStack = [];
    const reply = await this.applyOp(id, op);
    if (reply.type !== 'applied') {
      // Put the import back, so a refused add changes nothing.
      await this.undo(`${id}-restore`);
      this.redoStack.pop();
      return reply;
    }
    this.undoStack.pop();
    this.undoStack.pop();
    const after = (await this.fresh(file)).code;
    this.undoStack.push({
      file,
      splices: diffSplice(after, before),
      hashBefore: reply.contentHash,
    });
    return reply;
  }

  /** Writes the MotionProvider component once, next to ScrollEffect, and returns its path. */
  private async ensureProviderFile(): Promise<string | Rejection> {
    const base = this.files().some((f) => f.startsWith('src/app/')) ? 'src/' : '';
    const file = `${base}${PROVIDER_FILE}`;
    if (this.trees.has(file)) return file;
    // `openstudio init` writes it as .jsx in a JavaScript project.
    const plain = file.replace(/\.tsx$/, '.jsx');
    if (this.trees.has(plain)) return plain;
    const full = resolveWritable(this.root, file);
    if (typeof full !== 'string') return full;
    try {
      await mkdir(path.dirname(full), { recursive: true });
      const source = await formatNew(this.root, file, MOTION_PROVIDER_SOURCE, this.sample());
      await writeFile(full, source, { flag: 'wx' });
      this.ownWrites.set(file, hashContent(source));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    await this.load(file);
    return file;
  }

  /**
   * Wrap in a motion layer (task 2.7), as one edit and one undo step. A wrapper `motion.div`
   * takes the entrance and the element keeps its loop; a component instance, which cannot be
   * animated itself, gets the effect on the wrapper. The steps run in order on the file as
   * each previous one left it, and are written once.
   */
  private async motionLayer(
    id: string,
    file: string,
    tree: NextSourceTree,
    op: Extract<EditOp, { kind: 'setAnimation' }>,
  ): Promise<Reply> {
    const fail = (message: string) => this.rejected(id, reject('unsupported', message));
    const exact =
      op.target.contentHash === tree.contentHash ? findByStart(tree, op.target.start) : undefined;
    const node = exact ?? findByPath(tree, op.target.jsxPath);
    if (!node) return this.rejected(id, reject('stale-target', 'File changed, select again'));
    const animation = op.animation;
    if (!animation) return fail('Choose the effect to put on the motion layer');

    const current = readAnimations(tree, node);
    if (current.custom) {
      return this.rejected(
        id,
        reject(
          'locked',
          'This element has hand-written animation code. Edit it in your code editor',
        ),
      );
    }
    if (current.inStagger) return fail("This element is animated by its parent's stagger");
    const component = node.kind === 'component' && !node.name.startsWith('motion.');
    const entrance = current.effects.find((e) => TRIGGER_GROUP[e.trigger] === 'entrance');
    const loop = current.effects.find((e) => e.trigger === 'loop');
    const isEntrance = TRIGGER_GROUP[animation.trigger] === 'entrance';

    let onWrapper: Animation;
    let onElement: Animation | undefined;
    if (component) onWrapper = animation;
    else if (isEntrance && loop) onWrapper = animation;
    else if (animation.trigger === 'loop' && entrance) {
      onWrapper = entrance;
      onElement = animation;
    } else {
      return fail('This effect fits on the element itself; no motion layer is needed');
    }
    if (onWrapper.stagger) {
      return fail('A staggered entrance animates the children, so it cannot move to a wrapper');
    }

    // Each step edits the file as the step before left it.
    let code = tree.code;
    let current_ = tree;
    let start = node.range.start;
    const step = async (
      at: number,
      edit: (t: NextSourceTree, n: NextNode) => Splice[] | Rejection,
      layout: boolean,
    ): Promise<Rejection | Splice[]> => {
      const target = findByStart(current_, at);
      if (!target) return reject('stale-target', 'File changed, select again');
      let splices = edit(current_, target);
      if (isRejection(splices)) return splices;
      if (layout && splices.length > 0) {
        splices = await tidy(this.root, file, code, splices, at, true);
      }
      code = applySplices(code, splices).code;
      current_ = parseSource(file, code);
      if (tree.preferredQuote) current_.preferredQuote = tree.preferredQuote;
      if (current_.syntaxError) return reject('would-not-parse', 'The edit would break the file');
      return splices;
    };
    const run = async (...args: Parameters<typeof step>) => {
      const splices = await step(...args);
      if (isRejection(splices)) return splices;
      start = mapOffset(start, splices);
      return undefined;
    };

    // 1. A loop asked for on an element with an entrance: the entrance leaves the element.
    if (onElement) {
      const off = await run(start, (t, n) => setAnimation(t, n, null, entrance!.trigger), true);
      if (off) return this.rejected(id, off);
      const on = await run(start, (t, n) => setAnimation(t, n, onElement!, undefined), true);
      if (on) return this.rejected(id, on);
    }
    // 2. The wrapper. It starts where the element did.
    const wrapped = await run(
      start,
      (t, n) =>
        applyOp(t, {
          kind: 'wrap',
          targets: [
            {
              fileId: t.fileId,
              start: n.range.start,
              jsxPath: n.jsxPath,
              contentHash: t.contentHash,
            },
          ],
          with: { tag: 'div' },
        }),
      false,
    );
    if (wrapped) return this.rejected(id, wrapped);
    // 3. The wrapper's effect.
    const wrapperStart = start;
    const animated = await run(
      wrapperStart,
      (t, n) => setAnimation(t, n, onWrapper, undefined),
      true,
    );
    if (animated) return this.rejected(id, animated);

    const reply = await this.write(id, file, tree.contentHash, diffSplice(tree.code, code), []);
    if (reply.type !== 'applied') return reply;
    this.undoStack.push({ file, splices: this.lastInverse!, hashBefore: reply.contentHash });
    this.redoStack = [];
    // Select where the new effect lives: the wrapper, or the element for a loop.
    const after = this.trees.get(file)!;
    const wrapper = findByStart(after, this.settled(start));
    const selected = onElement ? wrapper?.children[0] : wrapper;
    if (selected) {
      reply.remapped = [
        {
          from: op.target,
          to: {
            fileId: after.fileId,
            start: selected.range.start,
            jsxPath: selected.jsxPath,
            contentHash: after.contentHash,
          },
        },
      ];
    }
    return reply;
  }

  /**
   * Adds a component from the OpenStudio UI library (Phase 2.5): its file goes into
   * `components/ui/` once, then it is inserted as an ordinary `insert` with its import, which
   * is the one undo step. Like ScrollEffect, the file is shared and not part of undo.
   */
  /**
   * The project's own components, for the Insert menu (task C.4): every component exported
   * from a file under components/ (or src/components/), shadcn/ui and other installed ones
   * included. OpenStudio's own shared files are left out.
   */
  async projectComponents(): Promise<ProjectComponent[]> {
    const out: ProjectComponent[] = [];
    for (const file of this.files()) {
      if (!/^(src\/)?components\/.+\.[jt]sx$/.test(file)) continue;
      if (/(^|\/)components\/openstudio\//.test(file)) continue;
      const tree = await this.fresh(file);
      if (tree.syntaxError) continue;
      const components = new Set(tree.components.map((c) => c.name));
      for (const [exported, local] of tree.exportMap) {
        if (!components.has(local)) continue;
        // A default export is used by its own name, or else by its file's.
        const name =
          exported === 'default'
            ? /^[A-Z]/.test(local)
              ? local
              : pascal(path.posix.basename(file).replace(/\.[jt]sx$/, ''))
            : exported;
        if (!/^[A-Z][A-Za-z0-9]*$/.test(name)) continue;
        const required = requiredProps(tree.code, exported);
        out.push({
          name,
          export: exported,
          file,
          ...('blocked' in required ? { blocked: required.blocked } : {}),
        });
      }
    }
    return out.sort((a, b) => a.file.localeCompare(b.file) || a.name.localeCompare(b.name));
  }

  /**
   * "Make component" (task C.5): the selected element's markup moves into a file of its own,
   * components/<Name>.tsx, with the imports it uses; the page gets <Name /> in its place and
   * imports it. The page's edit is one undo step; the new file stays (as library files do).
   */
  private async extractComponent(
    id: string,
    op: Extract<EditOp, { kind: 'extractComponent' }>,
  ): Promise<Reply> {
    const file = this.fileIds.get(op.target.fileId);
    if (!file) return this.rejected(id, reject('stale-target', 'Unknown file, select again'));
    const tree = await this.fresh(file);
    const node =
      (op.target.contentHash === tree.contentHash
        ? findByStart(tree, op.target.start)
        : undefined) ?? findByPath(tree, op.target.jsxPath);
    if (!node)
      return this.rejected(id, reject('stale-target', 'The element moved, select it again'));
    const plan = extractPlan(tree, node);
    if (isRejection(plan)) return this.rejected(id, plan);

    const name = op.name;
    const base = this.files().some((f) => f.startsWith('src/app/')) ? 'src/' : '';
    const target = `${base}components/${name}.tsx`;
    const full = resolveWritable(this.root, target);
    if (typeof full !== 'string') return this.rejected(id, full);
    if (existsSync(full)) {
      return this.rejected(
        id,
        reject('unsupported', `${target} already exists. Choose another name`),
      );
    }
    if (
      tree.importMap.has(name) ||
      new RegExp(`\\b(function|const|let|class)\\s+${name}\\b`).test(tree.code)
    ) {
      return this.rejected(
        id,
        reject('unsupported', `This file already has a ${name}. Choose another name`),
      );
    }

    // The new file: the page's 'use client', the imports the markup uses (relative paths
    // re-pointed from the new folder), and the markup in an exported component.
    const dir = path.posix.dirname(target);
    const repoint = (source: string) => {
      if (!source.startsWith('.')) return source;
      const rel = path.posix.relative(dir, path.posix.join(path.posix.dirname(file), source));
      return rel.startsWith('.') ? rel : `./${rel}`;
    };
    const bySource = new Map<string, typeof plan.carried>();
    for (const c of plan.carried) {
      const source = repoint(c.source);
      bySource.set(source, [...(bySource.get(source) ?? []), c]);
    }
    const importLines = [...bySource].flatMap(([source, list]) => {
      const lines: string[] = [];
      for (const c of list.filter((x) => x.imported === '*')) {
        lines.push(`import * as ${c.local} from '${source}';`);
      }
      const def = list.find((x) => x.imported === 'default');
      const named = list
        .filter((x) => x.imported !== '*' && x.imported !== 'default')
        .map((x) => (x.imported === x.local ? x.local : `${x.imported} as ${x.local}`));
      if (def || named.length > 0) {
        const parts = [def?.local, named.length > 0 ? `{ ${named.join(', ')} }` : undefined];
        lines.push(`import ${parts.filter(Boolean).join(', ')} from '${source}';`);
      }
      return lines;
    });
    let source =
      (tree.isClient ? "'use client';\n\n" : '') +
      (importLines.length > 0 ? `${importLines.join('\n')}\n\n` : '') +
      `export function ${name}() {\n  return (\n    ${plan.jsx}\n  );\n}\n`;
    source = await formatNew(this.root, target, source, tree.code);
    if (parseSource(target, source).syntaxError) {
      return this.rejected(
        id,
        reject('would-not-parse', `${name} could not be written as a component`),
      );
    }

    // The page: <Name /> in the element's place, its import, and no import left unused.
    const from = scrollImport(tree, target, this.projectUsesAlias());
    const quote =
      /^import[^\n]*"/m.test(tree.code) && !/^import[^\n]*'/m.test(tree.code) ? '"' : "'";
    let next =
      tree.code.slice(0, node.range.start) + `<${name} />` + tree.code.slice(node.range.end);
    const importLine = `import { ${name} } from ${quote}${from}${quote};`;
    next =
      tree.importInsertPos > 0
        ? `${next.slice(0, tree.importInsertPos)}\n${importLine}${next.slice(tree.importInsertPos)}`
        : `${importLine}\n\n${next}`;
    next = dropUnusedImports(next, new Set(plan.carried.map((c) => c.local)));
    if (parseSource(file, next).syntaxError) {
      return this.rejected(id, reject('would-not-parse', 'The page would not parse afterwards'));
    }

    try {
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, source, { flag: 'wx' });
      this.ownWrites.set(target, hashContent(source));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        return this.rejected(
          id,
          reject('unsupported', `${target} already exists. Choose another name`),
        );
      }
      throw error;
    }
    await this.load(target);
    const reply = await this.write(id, file, tree.contentHash, diffSplice(tree.code, next), []);
    if (reply.type === 'applied') {
      this.undoStack.push({ file, splices: this.lastInverse!, hashBefore: reply.contentHash });
      this.redoStack = [];
    }
    return reply;
  }

  /** Inserts one of the project's own components, with its import (task C.4). */
  private async addComponent(
    id: string,
    op: Extract<EditOp, { kind: 'addComponent' }>,
  ): Promise<Reply> {
    const entry = (await this.projectComponents()).find(
      (c) => c.file === op.file && c.export === op.export,
    );
    if (!entry)
      return this.rejected(id, reject('unsupported', `No component "${op.export}" in ${op.file}`));
    if (entry.blocked) {
      return this.rejected(
        id,
        reject(
          'unsupported',
          `${entry.name} needs its "${entry.blocked}" prop, which can only be set in code`,
        ),
      );
    }
    const file = this.fileIds.get(op.parent.fileId);
    if (!file) return this.rejected(id, reject('stale-target', 'Unknown file, select again'));
    if (file === entry.file) {
      return this.rejected(
        id,
        reject('unsupported', `${entry.name} cannot be placed inside itself`),
      );
    }
    const page = await this.fresh(file);
    const from = scrollImport(page, entry.file, this.projectUsesAlias());
    const code = (await this.fresh(entry.file)).code;
    const required = requiredProps(code, entry.export);
    const props = Array.isArray(required)
      ? Object.fromEntries(required.map((p) => [p.name, p.value]))
      : {};
    return this.insertImported(
      id,
      file,
      {
        kind: 'insert',
        parent: op.parent,
        index: op.index,
        node: {
          tag: entry.name,
          ...(Object.keys(props).length > 0 ? { props } : {}),
          import: {
            name: entry.name,
            from,
            ...(entry.export === 'default' ? { default: true } : {}),
          },
        },
      },
      entry.name,
      from,
    );
  }

  private async addFromLibrary(
    id: string,
    op: Extract<EditOp, { kind: 'addFromLibrary' }>,
  ): Promise<Reply> {
    const entry = LIBRARY.find((e) => e.id === op.id);
    if (!entry) return this.rejected(id, reject('unsupported', `No library component "${op.id}"`));
    const file = this.fileIds.get(op.parent.fileId);
    if (!file) return this.rejected(id, reject('stale-target', 'Unknown file, select again'));
    // A block is ordinary markup: an insert like any other.
    if (entry.inline) {
      return this.applyOp(id, {
        kind: 'insert',
        parent: op.parent,
        index: op.index,
        node: entry.node,
      });
    }
    // Clicking a library component on the canvas selects an element in its own file; adding
    // the component there would put it inside itself, and the page would no longer build.
    if (path.posix.basename(file) === `${entry.id}.tsx` && /(^|\/)components\/ui\//.test(file)) {
      return this.rejected(
        id,
        reject(
          'unsupported',
          `${entry.name} cannot be placed inside itself. Select an element on the page, outside it`,
        ),
      );
    }
    // Its first animation brings the reduced-motion provider, as a first effect does (L.14).
    const firstAnimation =
      'motion' in entry.packages && ![...this.trees.values()].some((t) => usesMotion(t));
    // The packages it imports must be installed, or the page would not build (task L.12).
    const missing = missingPackages(this.root, entry.packages);
    if (missing.length > 0) {
      const what = missing
        .map((m) => `${m.name} ${m.need} or later${m.have ? ` (this project has ${m.have})` : ''}`)
        .join(' and ');
      const command = installCommand(
        this.root,
        missing.map((m) => (m.have ? `${m.name}@latest` : m.name)),
      );
      return this.rejected(
        id,
        reject('unsupported', `${entry.name} needs ${what}. Run: ${command}`),
      );
    }
    // Shared files it imports come first, so the component never points at nothing.
    if (entry.requires?.includes('cn')) {
      const utils = await this.ensureUtilsFile();
      if (isRejection(utils)) return this.rejected(id, utils);
    }
    if (entry.requires?.includes('scroll-effect')) {
      const scroll = await this.ensureScrollFile();
      if (isRejection(scroll)) return this.rejected(id, scroll);
    }
    const libraryFile = await this.ensureLibraryFile(entry);
    if (isRejection(libraryFile)) return this.rejected(id, libraryFile);
    const page = await this.fresh(file);
    // A new page has no imports to copy: it follows the rest of the project.
    const from = scrollImport(page, libraryFile, this.projectUsesAlias());
    const reply = await this.insertImported(
      id,
      file,
      {
        kind: 'insert',
        parent: op.parent,
        index: op.index,
        node: { ...entry.node, import: { name: entry.export, from } },
      },
      entry.export,
      from,
    );
    if (reply.type === 'applied' && firstAnimation) {
      const added = await this.addProviderWithFirstAnimation();
      if (added) reply.notice = added;
    }
    return reply;
  }

  /**
   * Writes a library component's file if it is not there yet, formatted with the project's
   * Prettier, and returns its path. A file already there that exports the component is used
   * as it is (it may hold the user's own changes); any other file of that name is never
   * overwritten, and the add is refused.
   */
  private async ensureLibraryFile(entry: LibraryEntry): Promise<string | Rejection> {
    const base = this.files().some((f) => f.startsWith('src/app/')) ? 'src/' : '';
    const file = `${base}components/ui/${entry.id}.tsx`;
    const full = resolveWritable(this.root, file);
    if (typeof full !== 'string') return full;
    const existing = await readFile(full, 'utf8').catch(() => undefined);
    if (existing !== undefined) {
      const tree = await this.load(file);
      if (tree.exportMap.has(entry.export)) return file;
      return reject(
        'unsupported',
        `${file} already exists and is not the library's ${entry.name}. Rename that file to add ${entry.name}`,
      );
    }
    let source = componentSource(entry.id);
    // Components import cn from '@/lib/utils', as shadcn/ui does. A project without the @/
    // alias gets a relative path to its lib/utils instead.
    if (!this.projectUsesAlias()) {
      const relative = path.posix.relative(path.posix.dirname(file), `${base}lib/utils`);
      source = source.replaceAll("from '@/lib/utils'", `from '${relative}'`);
    }
    source = await formatNew(this.root, file, source, this.sample());
    if (parseSource(file, source).syntaxError) {
      return reject('would-not-parse', `The library's ${entry.name} could not be prepared`);
    }
    try {
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, source, { flag: 'wx' });
      this.ownWrites.set(file, hashContent(source));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    const tree = await this.load(file);
    if (!tree.exportMap.has(entry.export)) {
      return reject('unsupported', `${file} was written by someone else just now. Try again`);
    }
    return file;
  }

  /** Whether the project imports through the `@/` alias: in its files, or in tsconfig.json. */
  private projectUsesAlias(): boolean {
    const inFiles = [...this.trees.values()].some((t) =>
      [...t.importMap.values()].some((i) => i.source.startsWith('@/')),
    );
    if (inFiles) return true;
    try {
      return /"@\/\*"\s*:/.test(readFileSync(path.join(this.root, 'tsconfig.json'), 'utf8'));
    } catch {
      return false;
    }
  }

  /**
   * Writes `lib/utils.ts` with the `cn()` helper library components import (task L.13), if
   * the project has none. One already there that exports `cn` (a shadcn/ui project's) is
   * used as it is; one without it is never touched, and the add is refused.
   */
  private async ensureUtilsFile(): Promise<string | Rejection> {
    const base = this.files().some((f) => f.startsWith('src/app/')) ? 'src/' : '';
    for (const ext of ['ts', 'tsx', 'js', 'jsx']) {
      const candidate = `${base}lib/utils.${ext}`;
      if (!existsSync(path.join(this.root, candidate))) continue;
      const tree = await this.load(candidate);
      if (tree.exportMap.has('cn')) return candidate;
      return reject(
        'unsupported',
        `${candidate} has no cn() helper, which library components import. Add one that joins classes with clsx and tailwind-merge, or rename that file`,
      );
    }
    const file = `${base}lib/utils.ts`;
    const full = resolveWritable(this.root, file);
    if (typeof full !== 'string') return full;
    let source = utilsSource();
    source = await formatNew(this.root, file, source, this.sample());
    try {
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, source, { flag: 'wx' });
      this.ownWrites.set(file, hashContent(source));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    await this.load(file);
    return file;
  }

  /**
   * Writes `components/openstudio/ScrollEffect.tsx` (under `src/` when the app lives there)
   * if it is not there yet, and returns its path. It is never overwritten and is not part
   * of undo: it is shared by every scroll effect in the project.
   */
  private async ensureScrollFile(): Promise<string | Rejection> {
    const base = this.files().some((f) => f.startsWith('src/app/')) ? 'src/' : '';
    const file = `${base}${SCROLL_FILE}`;
    if (this.trees.has(file)) return file;
    const full = resolveWritable(this.root, file);
    if (typeof full !== 'string') return full;
    try {
      await mkdir(path.dirname(full), { recursive: true });
      const source = await formatNew(this.root, file, SCROLL_EFFECT_SOURCE, this.sample());
      await writeFile(full, source, { flag: 'wx' });
      this.ownWrites.set(file, hashContent(source));
    } catch (error) {
      // Already there (written by hand, or by another session): use it as it is.
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    await this.load(file);
    return file;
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
    const reply = await this.write(id, entry.file, entry.hashBefore, entry.splices, [], true);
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
  /** Where an element of the last edit, as it was before formatting, starts on disk. */
  private settled: (start: number) => number = (start) => start;

  /** Code of the project's own, to copy its style from when it has no Prettier config. */
  private sample(): string {
    const layout = this.rootLayout();
    const tree = (layout && this.trees.get(layout)) || [...this.trees.values()][0];
    return tree?.code ?? '';
  }

  private async write(
    id: string,
    file: string,
    expectedHash: string,
    splices: Splice[],
    refs: { ref: NodeRef; start: number }[],
    /** Undo and redo put back exact text, so it is not formatted. */
    exact = false,
  ): Promise<Reply> {
    this.settled = (start) => start;
    const before = this.trees.get(file);
    let written = splices;
    if (!exact && before?.contentHash === expectedHash && splices.length > 0) {
      const edited = applySplices(before.code, splices).code;
      const styled = await keepClean(this.root, file, before.code, edited, this.sample());
      if (styled !== edited) {
        // Formatting moves elements but never adds, drops or reorders them: the nth stays nth.
        const from = [...allNodes(parseSource(file, edited))];
        const to = [...allNodes(parseSource(file, styled))];
        if (from.length === to.length && from.every((n, i) => n.name === to[i]!.name)) {
          written = diffSplice(before.code, styled);
          const starts = new Map(from.map((n, i) => [n.range.start, to[i]!.range.start]));
          this.settled = (start) => starts.get(start) ?? start;
        }
      }
    }
    const done = await commitSplices(this.root, file, expectedHash, written);
    if (isRejection(done)) return this.rejected(id, done);
    this.lastInverse = done.inverse;
    this.ownWrites.set(file, done.contentHash);
    const tree = parseSource(file, done.code);
    this.trees.set(file, tree);

    // Offsets moved, so the DOM IDs of touched nodes changed. Tell the UI what became what.
    const remapped = refs.flatMap(({ ref: from, start }) => {
      const node = findByStart(tree, this.settled(mapOffset(start, splices)));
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
    const textProp = (node: NextNode) => {
      const name = textPropOf(tree, node);
      return name ? { textProp: name } : {};
    };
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
      perUse: motion.perUse ?? {},
      text: textOf(tree.code, node),
      ...textProp(node),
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
    const newPage = [
      `export default function ${name}Page() {`,
      '  return (',
      '    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6">',
      `      <h1 className="text-4xl font-semibold">${title}</h1>`,
      '    </main>',
      '  );',
      '}',
      '',
    ].join('\n');
    const page = await formatNew(this.root, pageFile, newPage, this.sample());
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, page, { flag: 'wx' });
    this.ownWrites.set(pageFile, hashContent(page));
    if (layout) {
      const layoutFile = `${dir}/layout.tsx`;
      const newLayout = [
        "import type { ReactNode } from 'react';",
        '',
        `export default function ${name}Layout({ children }: { children: ReactNode }) {`,
        '  return <div>{children}</div>;',
        '}',
        '',
      ].join('\n');
      const layoutCode = await formatNew(this.root, layoutFile, newLayout, this.sample());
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
      written = await formatNew(this.root, PRESETS_FILE, newPresetsFile(printed), this.sample());
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, written, { flag: 'wx' });
    } else {
      const splice = addPresetSplice(code, readPresets(code), preset, printed);
      if (isRejection(splice)) return this.rejected(id, splice);
      const edited = applySplices(code, [splice]).code;
      const styled = await keepClean(this.root, PRESETS_FILE, code, edited, this.sample());
      const committed = await commitSplices(
        this.root,
        PRESETS_FILE,
        hashContent(code),
        diffSplice(code, styled),
      );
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

  /**
   * The editable props of a component instance, for the Props panel (task L.6): read from the
   * signature of the component it uses, with what this instance passes for each.
   */
  async propsOf(nodeId: string): Promise<InstanceProps | undefined> {
    const [fileId, start] = nodeId.split(':');
    const file = fileId ? this.fileIds.get(fileId) : undefined;
    if (!file) return undefined;
    const tree = await this.fresh(file);
    const node = findByStart(tree, Number(start));
    if (!node || node.kind !== 'component' || node.name.includes('.')) return undefined;
    // Imported from another file of the project, or defined in this one.
    const imported = tree.importMap.get(node.name);
    let defining = file;
    let exportName = node.name;
    if (imported) {
      const target = resolveImport(file, imported.source, new Set(this.trees.keys()));
      if (!target || imported.imported === '*') return undefined;
      defining = target;
      exportName = imported.imported;
    }
    const code = (await this.fresh(defining)).code;
    const props = describeProps(code, exportName).map((spec) => {
      const found = attributeValue(tree, node, spec.name);
      return {
        spec,
        set: found.set,
        computed: 'computed' in found,
        ...('value' in found ? { value: found.value } : {}),
      };
    });
    return { component: node.name, file: defining, props };
  }

  instanceIndex(): InstanceIndex {
    return buildInstanceIndex([...this.trees.values()]);
  }
}

/** The literal text directly inside an element, on one line and at most 40 characters. */
function textOf(code: string, node: NextNode): string | null {
  const text = node.slots
    .filter((s) => s.kind === 'text')
    .map((s) => code.slice(s.range.start, s.range.end))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  return text.length > 40 ? `${text.slice(0, 39)}…` : text;
}

/**
 * Removes import specifiers among `candidates` that nothing in the code uses any more, and an
 * import left with none. A name still written anywhere else counts as used: at worst an
 * unused import stays, never a used one goes.
 */
const IMPORT_RE = /^import\s+(?!type\b)([^;'"]+?)\s+from\s+(['"])([^'"]+)\2;?[ \t]*\r?\n/gm;

/** Whether `name` is written anywhere in the code besides its import declarations. */
function usesName(code: string, name: string): boolean {
  return new RegExp(`(?<![\\w$.])${name}(?![\\w$])`).test(code.replace(IMPORT_RE, ''));
}

function dropUnusedImports(code: string, candidates: ReadonlySet<string>): string {
  const importRe = new RegExp(IMPORT_RE.source, IMPORT_RE.flags);
  const used = (name: string) => usesName(code, name);
  return code.replace(importRe, (whole, clause: string, q: string, source: string) => {
    const ns = clause.match(/^\*\s+as\s+(\w+)$/);
    if (ns) return candidates.has(ns[1]!) && !used(ns[1]!) ? '' : whole;
    const braces = clause.match(/\{([^}]*)\}/);
    const def =
      clause
        .replace(/\{[^}]*\}/, '')
        .replace(/,/g, '')
        .trim() || undefined;
    const named = (braces?.[1] ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const localOf = (spec: string) => spec.split(/\s+as\s+/).at(-1)!;
    const keepDef = def && !(candidates.has(def) && !used(def)) ? def : undefined;
    const keepNamed = named.filter((s) => !(candidates.has(localOf(s)) && !used(localOf(s))));
    if (keepDef === def && keepNamed.length === named.length) return whole;
    if (!keepDef && keepNamed.length === 0) return '';
    const parts = [keepDef, keepNamed.length > 0 ? `{ ${keepNamed.join(', ')} }` : undefined];
    const eol = whole.endsWith('\r\n') ? '\r\n' : '\n';
    return `import ${parts.filter(Boolean).join(', ')} from ${q}${source}${q};${eol}`;
  });
}

/** `pricing-card` -> `PricingCard`. */
const pascal = (name: string) =>
  name.replace(/(^|[-_\s]+)([a-z0-9])/gi, (_, _sep, c: string) => c.toUpperCase());

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function refsOf(op: EditOp): NodeRef[] {
  const refs: NodeRef[] = [];
  if ('target' in op) refs.push(op.target);
  if ('parent' in op) refs.push(op.parent);
  if ('targets' in op) refs.push(...op.targets);
  return refs;
}

/** The quote the project's Prettier config prefers, for imports in a file that has none. */
async function preferredQuote(root: string, file: string): Promise<"'" | '"'> {
  try {
    const prettier = await import('prettier');
    const config = await prettier.resolveConfig(path.join(root, file));
    return config?.singleQuote ? "'" : '"';
  } catch {
    return '"';
  }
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
