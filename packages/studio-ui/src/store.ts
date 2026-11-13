import {
  BUILT_IN_PRESETS,
  canCombineTriggers,
  type Animation,
  type Transition,
  type Trigger,
} from '@openstudio/core';
import { create } from 'zustand';
import { INITIAL_EFFECTS } from './mock/project.js';

export type Breakpoint = 'desktop' | 'tablet' | 'phone';
export type LeftTab = 'pages' | 'layers' | 'assets';

type StudioState = {
  /** Open route path, or `null` while on the dashboard. */
  route: string | null;
  selectedId: string | null;
  leftTab: LeftTab;
  breakpoint: Breakpoint;
  zoom: number;
  /** In-memory only until the engine can write `setAnimation` ops. */
  effects: Record<string, Animation[]>;

  openRoute(path: string): void;
  closeRoute(): void;
  select(id: string | null): void;
  setLeftTab(tab: LeftTab): void;
  setBreakpoint(bp: Breakpoint): void;
  setZoom(zoom: number): void;
  addEffect(nodeId: string, trigger: Trigger): void;
  applyPreset(nodeId: string, index: number, presetId: string): void;
  setTransition(nodeId: string, index: number, transition: Transition): void;
  removeEffect(nodeId: string, index: number): void;
};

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
      return {
        trigger,
        from: { y: 0 },
        to: { y: -80 },
        transition: { type: 'tween', duration: 0, ease: 'linear' },
        scroll: { offset: ['start end', 'end start'], range: [0, 1] },
      };
  }
}

function patchEffect(
  effects: Record<string, Animation[]>,
  nodeId: string,
  index: number,
  patch: (a: Animation) => Animation,
): Record<string, Animation[]> {
  const list = effects[nodeId] ?? [];
  return { ...effects, [nodeId]: list.map((a, i) => (i === index ? patch(a) : a)) };
}

/** Triggers that can still be added next to the ones a node already has. */
export function availableTriggers(existing: readonly Animation[], all: readonly Trigger[]) {
  return all.filter((t) => existing.every((a) => canCombineTriggers(a.trigger, t)));
}

/** The open route lives in the URL hash (`#/pricing`) so a reload stays on the same page. */
const initialRoute = location.hash.startsWith('#/') ? location.hash.slice(1) : null;

export const useStudio = create<StudioState>((set) => ({
  route: initialRoute,
  selectedId: initialRoute === null ? null : 'hero',
  leftTab: 'layers',
  breakpoint: 'desktop',
  zoom: 0.5,
  effects: INITIAL_EFFECTS,

  openRoute: (path) => {
    history.replaceState(null, '', `#${path}`);
    set({ route: path, selectedId: 'hero', leftTab: 'layers' });
  },
  closeRoute: () => {
    history.replaceState(null, '', location.pathname + location.search);
    set({ route: null, selectedId: null });
  },
  select: (id) => set({ selectedId: id }),
  setLeftTab: (leftTab) => set({ leftTab }),
  setBreakpoint: (breakpoint) => set({ breakpoint }),
  setZoom: (zoom) => set({ zoom: Math.min(2, Math.max(0.1, Math.round(zoom * 100) / 100)) }),

  addEffect: (nodeId, trigger) =>
    set((s) => {
      const list = s.effects[nodeId] ?? [];
      if (!list.every((a) => canCombineTriggers(a.trigger, trigger))) return s;
      return { effects: { ...s.effects, [nodeId]: [...list, defaultEffect(trigger)] } };
    }),

  applyPreset: (nodeId, index, presetId) =>
    set((s) => {
      const preset = BUILT_IN_PRESETS.find((p) => p.id === presetId);
      if (!preset) return s;
      // A preset supplies the states and timing; the effect keeps its own trigger options.
      return {
        effects: patchEffect(s.effects, nodeId, index, (a) => {
          const { from: _from, ...rest } = a;
          const { from, to, transition } = preset.animation;
          return { ...rest, ...(from ? { from } : {}), to, transition };
        }),
      };
    }),

  setTransition: (nodeId, index, transition) =>
    set((s) => ({ effects: patchEffect(s.effects, nodeId, index, (a) => ({ ...a, transition })) })),

  removeEffect: (nodeId, index) =>
    set((s) => ({
      effects: { ...s.effects, [nodeId]: (s.effects[nodeId] ?? []).filter((_, i) => i !== index) },
    })),
}));
