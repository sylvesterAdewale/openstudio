import {
  BUILT_IN_PRESETS,
  canCombineTriggers,
  type Animation,
  type EditOp,
  type NewNode,
  type NodeRef,
  type Preset,
  type Route,
  type Keyframe,
  type Transition,
  type Trigger,
} from '@openstudio/core';
import type { GitStatus, OutlineFile, OutlineNode } from '@openstudio/engine';
import type { InstanceIndex } from '@openstudio/next';
import { create } from 'zustand';
import type { View } from './canvas/coords.js';
import { holdState, moveHold, releaseHold, replay } from './canvas/preview.js';
import { scrollTest } from './canvas/scrollTest.js';
import { api, connect, hasToken, type Connection } from './engine.js';
import {
  followInstance,
  locate,
  locateByPath,
  reselect,
  withOwner,
  type InstanceRef,
  type Located,
  type Selection,
} from './selection.js';
export { locate, reselect, type InstanceRef, type Located, type Selection } from './selection.js';

export type Breakpoint = 'desktop' | 'tablet' | 'phone';
export type InspectorTab = 'design' | 'animate' | 'code';
export type Status = 'offline' | 'connecting' | 'connected' | 'disconnected';

/** Ops as the UI writes them: the store fills in the target ref. */
export type NodeOp =
  | { kind: 'setText'; text: string }
  /** Props of a component instance (task L.6). */
  | { kind: 'setProp'; name: string; value: string | number | boolean }
  | { kind: 'removeProp'; name: string }
  | { kind: 'setClasses'; add: string[]; remove: string[]; breakpoint?: 'md' | 'lg' }
  | { kind: 'remove' }
  | { kind: 'duplicate' }
  /** Puts a new element around the selection. */
  | { kind: 'wrap'; with: NewNode }
  | { kind: 'setAnimation'; animation: Animation | null; trigger?: Trigger; layer?: boolean }
  /** Adds a new element as the last child of the selection. */
  | { kind: 'insert'; node: NewNode }
  /** Adds a library component as the last child of the selection (task L.5). */
  | { kind: 'addFromLibrary'; id: string }
  /** Moves the selection into a component of its own (task C.5). */
  | { kind: 'extractComponent'; name: string }
  /** Adds one of the project's own components inside the selection (task C.4). */
  | { kind: 'addComponent'; file: string; export: string };

type StudioState = {
  status: Status;
  routes: Route[];
  /** Open route path, or `null` while on the dashboard. */
  route: string | null;
  /** The route's layout chain and page, then any other file a selection landed in. */
  files: OutlineFile[];
  selection: Selection | null;
  hoverId: string | null;
  inspectorTab: InspectorTab;
  breakpoint: Breakpoint;
  view: View;
  /** Short message for the user, e.g. why an op was refused. */
  notice: string | null;
  /** Which component instances render which root elements; used to drag instances. */
  instances: InstanceIndex;
  /** In memory only until Phase 2 writes `setAnimation`. Keyed by file and path. */
  /** An effect being edited in the Effects panel: shown and replayed at once, written shortly after. */
  effectDraft: { trigger: Trigger; effect: Animation } | null;
  /** The project's own presets, from `openstudio/presets.ts`. */
  userPresets: Preset[];
  /** Why entries of that file were skipped. */
  presetProblems: string[];
  /** The project folder's name, for the top bar. */
  projectName: string;
  /** Uncommitted changes in the project, or `null` before the first look. */
  git: GitStatus | null;
  /** Whether the root layout respects the OS reduced-motion setting (task 2.23). */
  reducedMotion: { layout: string | null; on: boolean } | null;
  /** The frames show the page as a visitor who asked for reduced motion sees it. */
  previewReduced: boolean;
  /** A hover or press state held on the selected element in the frames (task 2.16). */
  held: { id: string; trigger: Trigger } | null;
  /**
   * Layers rows whose children are hidden (task C.2), by `<file>#<jsxPath>`: a place in the
   * file, which ordinary edits elsewhere do not move.
   */
  collapsed: ReadonlySet<string>;

  init(): void;
  say(message: string): void;
  openRoute(path: string): Promise<void>;
  closeRoute(): void;
  select(id: string | null): Promise<void>;
  setHover(id: string | null): void;
  setInspectorTab(tab: InspectorTab): void;
  setBreakpoint(bp: Breakpoint): void;
  setView(view: View): void;
  /** Runs an op on the selection, or on `on`: the instance whose props are being edited. */
  run(op: NodeOp, on?: InstanceRef): Promise<void>;
  /** Records the instance that rendered the selected element, if `id` is still selected. */
  setOwner(id: string, owner: InstanceRef): void;
  /** Moves a node to `index` among the other children of `parentId`. */
  move(targetId: string, parentId: string, index: number): Promise<void>;
  /** Sets the text of the element with this ID (inline editing on the canvas). */
  editText(id: string, text: string): Promise<void>;
  /** Creates `app/<path>/page.tsx` and opens it. */
  createPage(path: string): Promise<boolean>;
  undo(): Promise<void>;
  redo(): Promise<void>;
  /** With `layer`, wraps the element in a motion layer to make room for it (task 2.7). */
  addEffect(key: string, trigger: Trigger, layer?: boolean): void;
  applyPreset(key: string, index: number, presetId: string): void;
  loadPresets(): Promise<void>;
  loadGit(): Promise<void>;
  loadReducedMotion(): Promise<void>;
  setReducedMotion(on: boolean): Promise<void>;
  setPreviewReduced(on: boolean): void;
  /** Commits exactly `files` with `message`. Resolves true when committed. */
  commit(message: string, files: string[]): Promise<boolean>;
  /** Saves the effect at `index` as a preset in the project. Resolves true when written. */
  savePreset(index: number, name: string): Promise<boolean>;
  setTransition(key: string, index: number, transition: Transition): void;
  /** Sets where a scroll effect starts and ends, relative to the viewport. */
  setScrollOffset(index: number, offset: [string, string]): void;
  /** Switches the entrance at `index` between Appear and In view. */
  setTrigger(index: number, trigger: 'appear' | 'inView'): void;
  /** Staggers the entrance at `index` over the element's children, or stops staggering. */
  setStagger(index: number, stagger: Animation['stagger']): void;
  /** Sets the start and end states of the effect at `index`. */
  setStates(index: number, from: Keyframe | undefined, to: Keyframe): void;
  removeEffect(key: string, index: number): void;
  /** Holds the hover or press effect at `index` on the element, or lets it go. */
  toggleHold(index: number): void;
  toggleCollapsed(key: string): void;
  setCollapsed(keys: Iterable<string>): void;
  /** Scrolls the element into view on the canvas and fires its In view effect (2.16). */
  scrollTestEffect(index: number): void;
  /** Plays the effect at `index` on the selected element, in the frames. */
  replayEffect(index: number): void;
};

/**
 * Mobile-first, as the TSD defines it: the Phone frame edits unprefixed (base) classes, the
 * Tablet frame writes `md:` and the Desktop frame writes `lg:`.
 */
export const FRAME_PREFIX: Record<Breakpoint, 'md' | 'lg' | undefined> = {
  phone: undefined,
  tablet: 'md',
  desktop: 'lg',
};
export const FRAME_WIDTH: Record<Breakpoint, number> = { phone: 390, tablet: 768, desktop: 1440 };

export const effectKey = (selection: Selection) =>
  `${selection.file}#${selection.jsxPath.join('.')}`;

const DEFAULT_TRANSITION: Transition = { type: 'spring', duration: 0.6, bounce: 0.2 };

function defaultEffect(trigger: Trigger): Animation {
  switch (trigger) {
    case 'appear':
      return { trigger, from: { opacity: 0 }, to: { opacity: 1 }, transition: DEFAULT_TRANSITION };
    case 'inView':
      return {
        trigger,
        from: { opacity: 0, y: 24 },
        to: { opacity: 1, y: 0 },
        transition: DEFAULT_TRANSITION,
        viewport: { once: true, amount: 0.3 },
      };
    case 'hover':
      return { trigger, to: { scale: 1.04 }, transition: DEFAULT_TRANSITION };
    case 'press':
      return { trigger, to: { scale: 0.96 }, transition: DEFAULT_TRANSITION };
    case 'loop':
      return {
        trigger,
        to: { y: -8 },
        transition: { type: 'tween', duration: 2, ease: 'easeInOut' },
        loop: { repeatType: 'mirror' },
      };
    case 'scroll':
      // Parallax: drifts up as the page scrolls past. Scroll effects have no timing.
      return {
        trigger,
        from: { y: 40 },
        to: { y: -40 },
        scroll: { offset: ['start end', 'end start'], range: [0, 1] },
      };
  }
}

/** Triggers that can still be added next to the ones a node already has. */
export function availableTriggers(existing: readonly Animation[], all: readonly Trigger[]) {
  return all.filter((t) => existing.every((a) => canCombineTriggers(a.trigger, t)));
}

/** The open route lives in the URL hash (`#/pricing`) so a reload stays on the same page. */
const initialRoute = location.hash.startsWith('#/') ? location.hash.slice(1) : null;
const keepSearch = () => location.pathname + location.search;

const NO_EFFECTS: Animation[] = [];
/** The effects on the selected element, as read from its source. */
export function selectedEffects(state: Pick<StudioState, 'files' | 'selection'>): Animation[] {
  const found = state.selection ? locate(state.files, state.selection.id) : undefined;
  return found?.node.effects ?? NO_EFFECTS;
}

let draftTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Every edit made in the Effects panel goes through here. The panel and the preview show
 * the new value at once; the file is written once the control has been still for 150 ms,
 * so dragging a value is one edit and one undo step.
 */
function editEffect(next: Animation): void {
  const state = useStudio.getState();
  useStudio.setState({ effectDraft: { trigger: next.trigger, effect: next } });
  if (state.selection) {
    const held = state.held;
    if (held && held.id === state.selection.id && held.trigger === next.trigger) {
      holdState(held.id, next);
    } else {
      replay(state.selection.id, next);
    }
  }
  clearTimeout(draftTimer);
  pendingWrite = () => {
    pendingWrite = undefined;
    return useStudio
      .getState()
      .run({ kind: 'setAnimation', animation: next })
      .finally(() => useStudio.setState({ effectDraft: null }));
  };
  // While a pointer holds a handle, nothing is written: one drag is one write, however slow.
  if (!holding) draftTimer = setTimeout(() => void pendingWrite?.(), 150);
}

/** The edit still waiting for its 150 ms of stillness, if any. */
let pendingWrite: (() => Promise<void>) | undefined;

/**
 * Writes a waiting edit now. Undo and redo call it first, so an edit made just before
 * pressing undo is written and then undone, never written after the undo and so restored.
 */
async function flushPendingWrite(): Promise<void> {
  clearTimeout(draftTimer);
  await pendingWrite?.();
}

let holding = false;
/**
 * A drag on a Timeline bar or a curve handle: `true` when the pointer goes down, `false` when
 * it is released. In between, edits show and replay at once but are not written; the release
 * writes the last one. A drag that pauses mid-way is still one edit and one undo step.
 */
export function holdEffectWrites(on: boolean): void {
  holding = on;
  if (on) clearTimeout(draftTimer);
  else void flushPendingWrite();
}
let connection: Connection | undefined;
/** How many outline refreshes have started; only the latest may apply what it loaded. */
let refreshes = 0;
let noticeTimer: ReturnType<typeof setTimeout> | undefined;

export const useStudio = create<StudioState>((set, get) => {
  const notify = (notice: string) => {
    clearTimeout(noticeTimer);
    set({ notice });
    noticeTimer = setTimeout(() => set({ notice: null }), 5000);
  };

  /** Re-reads every loaded outline and re-points the selection at the same node. */
  const refresh = async (preferId?: string) => {
    const { route, files, selection } = get();
    if (route === null) return;
    const mine = ++refreshes;
    const chain = await api.outline(route);
    const inChain = new Set(chain.map((f) => f.fileId));
    const extra = await Promise.all(
      files.filter((f) => !inChain.has(f.fileId)).map((f) => api.file(f.fileId).catch(() => null)),
    );
    // A newer refresh started while this one loaded: its outline is the newer one, and this
    // one must not overwrite what it sets (two quick file changes, found by the soak test).
    if (mine !== refreshes) return;
    const next = [...chain, ...extra.filter((f): f is OutlineFile => f !== null)];
    // Something else was selected while the outline loaded: that choice is newer than the
    // one this refresh started with, so it is the one to keep (a click right after an undo).
    if (get().selection !== selection) {
      const now = get().selection;
      set({ files: next, selection: now ? reselect(now, next) : now });
      void api.instances().then((instances) => set({ instances }));
      return;
    }
    let nextSelection: Selection | null = null;
    if (selection) {
      const node =
        (preferId ? locate(next, preferId)?.node : undefined) ??
        locateByPath(next, selection.file, selection.jsxPath);
      if (node) {
        const same = { id: node.id, file: selection.file, jsxPath: node.jsxPath };
        nextSelection = withOwner(same, selection, next);
      }
    }
    // A hold follows its element when the element's ID changes with the file.
    const held = get().held;
    const heldNext =
      held && selection && nextSelection && held.id === selection.id
        ? { ...held, id: nextSelection.id }
        : held;
    if (held && heldNext && heldNext.id !== held.id) moveHold(held.id, heldNext.id);
    set({ files: next, selection: nextSelection, held: heldNext });
    void api.instances().then((instances) => set({ instances }));
  };

  const settle = async (reply: Awaited<ReturnType<Connection['send']>>, selectedRef?: NodeRef) => {
    if (reply.type === 'rejected') return notify(reply.message);
    void get().loadGit();
    void get().loadReducedMotion();
    if (reply.type === 'applied' && reply.notice) notify(reply.notice);
    if (reply.type !== 'applied') return;
    const moved = selectedRef
      ? reply.remapped.find((r) => r.from.start === selectedRef.start)?.to
      : undefined;
    await refresh(moved ? `${moved.fileId}:${moved.start}` : undefined);
  };

  return {
    status: hasToken ? 'connecting' : 'offline',
    routes: [],
    route: null,
    files: [],
    selection: null,
    hoverId: null,
    inspectorTab: 'animate',
    projectName: '',
    git: null,
    reducedMotion: null,
    previewReduced: false,
    held: null,
    collapsed: new Set(),
    breakpoint: 'desktop',
    view: { pan: { x: 48, y: 72 }, zoom: 0.4 },
    notice: null,
    effectDraft: null,
    userPresets: [],
    presetProblems: [],

    instances: {},
    say: notify,

    init: () => {
      if (!hasToken || connection) return;
      connection = connect({
        onOpen: () => {
          set({ status: 'connected' });
          void get().loadPresets();
          void get().loadGit();
          void get().loadReducedMotion();
          void api.project().then(
            ({ name }) => set({ projectName: name }),
            () => {},
          );
          void api
            .routes()
            .then((routes) => {
              set({ routes });
              if (initialRoute && routes.some((r) => r.path === initialRoute)) {
                void get().openRoute(initialRoute);
              }
            })
            .catch((error) => notify(String(error)));
        },
        onClose: () => set({ status: 'disconnected' }),
        onFileChanged: () => {
          void refresh().catch(() => {});
          void get().loadGit();
        },
        onPresetsChanged: () => void get().loadPresets(),
      });
    },

    openRoute: async (path) => {
      history.replaceState(null, '', `${keepSearch()}#${path}`);
      set({ route: path, files: [], selection: null, hoverId: null });
      try {
        set({ files: await api.outline(path) });
        set({ instances: await api.instances() });
      } catch (error) {
        notify(`Could not load ${path}: ${String(error)}`);
      }
    },

    closeRoute: () => {
      history.replaceState(null, '', keepSearch());
      set({ route: null, files: [], selection: null, hoverId: null });
      void api.routes().then((routes) => set({ routes }));
    },

    select: async (id) => {
      const held = get().held;
      if (held && held.id !== id) {
        releaseHold(held.id);
        set({ held: null });
      }
      if (id === null) return set({ selection: null });
      let found = locate(get().files, id);
      if (!found) {
        // The element comes from a component file outside the route's layout chain.
        const extra = await api.file(id.split(':')[0]!).catch(() => null);
        if (!extra) return notify('This element has no known source');
        set({ files: [...get().files.filter((f) => f.fileId !== extra.fileId), extra] });
        found = locate(get().files, id);
      }
      if (!found) return notify('This element has no known source');
      set({ selection: { id, file: found.file.file, jsxPath: found.node.jsxPath } });
    },

    setHover: (hoverId) => {
      if (get().hoverId !== hoverId) set({ hoverId });
    },
    setInspectorTab: (inspectorTab) => set({ inspectorTab }),
    setBreakpoint: (breakpoint) => set({ breakpoint }),
    setView: (view) => set({ view }),

    setOwner: (id, owner) => {
      const { selection } = get();
      if (selection?.id === id) set({ selection: { ...selection, owner } });
    },

    run: async (nodeOp, on) => {
      const { selection, files } = get();
      // The file may have changed since the instance was found: use where it is now.
      const at = on ? followInstance(on, files) : selection;
      const found = at && locate(files, at.id);
      if (!at || !found || !connection) return;
      const target: NodeRef = {
        fileId: found.file.fileId,
        start: Number(at.id.split(':')[1]),
        jsxPath: at.jsxPath,
        contentHash: found.file.contentHash,
      };
      const op: EditOp =
        nodeOp.kind === 'insert'
          ? { kind: 'insert', parent: target, index: found.node.slots, node: nodeOp.node }
          : nodeOp.kind === 'addComponent'
            ? {
                kind: 'addComponent',
                parent: target,
                index: found.node.slots,
                file: nodeOp.file,
                export: nodeOp.export,
              }
            : nodeOp.kind === 'addFromLibrary'
              ? { kind: 'addFromLibrary', parent: target, index: found.node.slots, id: nodeOp.id }
              : nodeOp.kind === 'wrap'
                ? { kind: 'wrap', targets: [target], with: nodeOp.with }
                : { ...nodeOp, target };
      // An edit to the instance leaves the element inside it selected.
      await settle(await connection.send({ type: 'op', op }), on ? undefined : target);
    },

    editText: async (id, text) => {
      await get().select(id);
      if (get().selection?.id === id) await get().run({ kind: 'setText', text });
    },

    createPage: async (input) => {
      if (!connection) return false;
      const path = '/' + input.trim().replace(/^\/+|\/+$/g, '');
      const reply = await connection.send({ type: 'op', op: { kind: 'createRoute', path } });
      if (reply.type === 'rejected') {
        notify(reply.message);
        return false;
      }
      set({ routes: await api.routes() });
      // The app's dev server needs a moment to notice a brand-new route. Opening it at
      // once shows a 404 in every frame that never refreshes, so wait until it answers.
      for (let attempt = 0; attempt < 100; attempt++) {
        const ready = await fetch(path, { cache: 'no-store' }).then(
          (res) => res.ok,
          () => false,
        );
        if (ready) break;
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      await get().openRoute(path);
      return true;
    },

    move: async (targetId, parentId, index) => {
      const { files } = get();
      const moving = locate(files, targetId);
      const into = locate(files, parentId);
      if (!moving || !into || !connection) return;
      if (moving.file.fileId !== into.file.fileId) {
        return notify('Moving between files is not supported yet');
      }
      const refOf = (found: Located): NodeRef => ({
        fileId: found.file.fileId,
        start: Number(found.node.id.split(':')[1]),
        jsxPath: found.node.jsxPath,
        contentHash: found.file.contentHash,
      });
      const target = refOf(moving);
      // Select what is being moved, so the selection follows it to its new place.
      set({ selection: { id: targetId, file: moving.file.file, jsxPath: moving.node.jsxPath } });
      const op: EditOp = { kind: 'move', target, parent: refOf(into), index };
      await settle(await connection.send({ type: 'op', op }), target);
    },

    undo: async () => {
      await flushPendingWrite();
      if (connection) await settle(await connection.send({ type: 'undo' }));
    },
    redo: async () => {
      await flushPendingWrite();
      if (connection) await settle(await connection.send({ type: 'redo' }));
    },

    // The Effects panel edits the selected element's real Motion props. `key` is unused:
    // the panel always works on the selection.
    addEffect: (_key, trigger, layer) => {
      if (layer) {
        void get().run({ kind: 'setAnimation', animation: defaultEffect(trigger), layer: true });
        return;
      }
      if (selectedEffects(get()).every((a) => canCombineTriggers(a.trigger, trigger))) {
        void get().run({ kind: 'setAnimation', animation: defaultEffect(trigger) });
      }
    },

    applyPreset: (_key, index, presetId) => {
      const effect = selectedEffects(get())[index];
      const preset = [...BUILT_IN_PRESETS, ...get().userPresets].find((p) => p.id === presetId);
      if (!effect || !preset) return;
      // A preset supplies the states and timing; the effect keeps its own trigger options.
      const { from: _from, ...rest } = effect;
      const { from, to, transition } = preset.animation;
      void get().run({
        kind: 'setAnimation',
        animation: { ...rest, ...(from ? { from } : {}), to, transition },
      });
    },

    loadReducedMotion: async () => {
      const reducedMotion = await api.reducedMotion().catch(() => null);
      if (reducedMotion) set({ reducedMotion });
    },

    setReducedMotion: async (on) => {
      if (!connection) return;
      await settle(await connection.send({ type: 'setReducedMotion', on }));
    },

    setPreviewReduced: (previewReduced) => set({ previewReduced }),

    loadGit: async () => {
      const git = await api.git().catch(() => null);
      if (git) set({ git });
    },

    commit: async (message, files) => {
      if (!connection) return false;
      const reply = await connection.send({ type: 'commit', message, files });
      if (reply.type === 'rejected') {
        notify(reply.message);
        return false;
      }
      await get().loadGit();
      if (reply.type === 'committed') notify(`Committed ${reply.hash}`);
      return true;
    },

    loadPresets: async () => {
      const { presets, problems } = await api
        .presets()
        .catch(() => ({ presets: [] as Preset[], problems: [] as string[] }));
      set({ userPresets: presets, presetProblems: problems });
    },

    savePreset: async (index, name) => {
      const draft = get().effectDraft;
      const effect = selectedEffects(get())[index];
      if (!effect || !connection) return false;
      // Save what the panel shows, including a value still waiting to be written.
      const animation = draft?.trigger === effect.trigger ? draft.effect : effect;
      const reply = await connection.send({ type: 'savePreset', name, animation });
      if (reply.type === 'rejected') {
        notify(reply.message);
        return false;
      }
      await get().loadPresets();
      notify(`Saved “${name.trim()}” to openstudio/presets.ts`);
      return true;
    },

    setTransition: (_key, index, transition) => {
      const effect = selectedEffects(get())[index];
      if (effect) editEffect({ ...effect, transition });
    },

    setScrollOffset: (index, offset) => {
      const effect = selectedEffects(get())[index];
      if (effect?.scroll) editEffect({ ...effect, scroll: { ...effect.scroll, offset } });
    },

    setTrigger: (index, trigger) => {
      const effect = selectedEffects(get())[index];
      if (!effect || effect.trigger === trigger) return;
      const { viewport, ...rest } = effect;
      editEffect(
        trigger === 'inView'
          ? { ...rest, trigger, viewport: viewport ?? { once: true, amount: 0.3 } }
          : { ...rest, trigger },
      );
    },

    setStagger: (index, stagger) => {
      const effect = selectedEffects(get())[index];
      if (!effect) return;
      const { stagger: _old, ...rest } = effect;
      editEffect(stagger ? { ...rest, stagger } : rest);
    },

    setStates: (index, from, to) => {
      const effect = selectedEffects(get())[index];
      if (!effect) return;
      const { from: _old, ...rest } = effect;
      editEffect({ ...rest, ...(from && Object.keys(from).length > 0 ? { from } : {}), to });
    },

    toggleCollapsed: (key) => {
      const next = new Set(get().collapsed);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      set({ collapsed: next });
    },
    setCollapsed: (keys) => set({ collapsed: new Set(keys) }),

    toggleHold: (index) => {
      const effect = selectedEffects(get())[index];
      const selected = get().selection;
      if (!effect || !selected) return;
      const held = get().held;
      if (held) {
        releaseHold(held.id);
        set({ held: null });
        // There is one hold at a time: pressing Hold on the held effect lets it go.
        if (held.trigger === effect.trigger) return;
      }
      // Held even while the frame reloads; it shows as soon as the page is ready.
      const shown = holdState(selected.id, effect);
      set({ held: { id: selected.id, trigger: effect.trigger } });
      if (!shown && !document.querySelector('iframe[data-frame]')) {
        notify('Preview is not ready: the page is still loading, or "motion" is not installed');
      }
    },

    scrollTestEffect: (index) => {
      const effect = selectedEffects(get())[index];
      const selected = get().selection;
      if (!effect || !selected) return;
      const ok = scrollTest(
        selected.id,
        effect,
        () => get().view,
        (view) => set({ view }),
      );
      if (!ok)
        notify('Preview is not ready: the page is still loading, or "motion" is not installed');
    },

    replayEffect: (index) => {
      const effect = selectedEffects(get())[index];
      const selected = get().selection;
      if (effect && selected && !replay(selected.id, effect)) {
        notify('Preview is not ready: the page is still loading, or "motion" is not installed');
      }
    },

    removeEffect: (_key, index) => {
      const held = get().held;
      if (held && held.trigger === selectedEffects(get())[index]?.trigger) {
        releaseHold(held.id);
        set({ held: null });
      }
      const effect = selectedEffects(get())[index];
      if (effect)
        void get().run({ kind: 'setAnimation', animation: null, trigger: effect.trigger });
    },
  };
});
