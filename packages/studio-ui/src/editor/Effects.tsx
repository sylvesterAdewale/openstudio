import {
  BUILT_IN_PRESETS,
  NAMED_EASINGS,
  TRIGGERS,
  type Animation,
  type CubicBezier,
  type Easing,
  type Keyframe,
  type Transition,
  type Trigger,
} from '@openstudio/core';
import { ChevronsUp, Layers, Pin, Play, Plus, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { api } from '../engine.js';
import { availableTriggers, locate, selectedEffects, useStudio } from '../store.js';
import { BezierGraph, SampledEaseGraph, SpringGraph } from './Curves.js';
import { cx, IconButton, NumberField, Row, Section, Segmented } from '../ui.js';

const TRIGGER_LABEL: Record<Trigger, string> = {
  appear: 'Appear',
  inView: 'In view',
  hover: 'Hover',
  press: 'Press',
  loop: 'Loop',
  scroll: 'Scroll',
};

export function EffectsSection({
  nodeId,
  inStagger,
  parentId,
  component,
}: {
  nodeId: string;
  /** Animated by its parent's stagger: only Hover and Press can be added here. */
  inStagger?: boolean;
  parentId?: string;
  /** A component instance: effects go on a wrapper, never on the instance itself. */
  component?: boolean;
}) {
  const effects = useStudio(selectedEffects);
  const addEffect = useStudio((s) => s.addEffect);
  const select = useStudio((s) => s.select);
  const [picking, setPicking] = useState(false);
  const [layering, setLayering] = useState<Trigger | null>(null);
  const [openIndex, setOpenIndex] = useState(0);
  // The effect shown: the one picked, or the last one when that is gone.
  const active = Math.min(openIndex, effects.length - 1);
  const direct = component
    ? []
    : availableTriggers(effects, TRIGGERS).filter(
        (t) => t !== 'scroll' && (!inStagger || t === 'hover' || t === 'press'),
      );
  // A scroll effect always wraps the element in ScrollEffect, so it is asked about first.
  const scrollable = !inStagger && !effects.some((e) => e.trigger === 'scroll');
  // Triggers that can only be added by wrapping the element in a motion layer (task 2.7).
  const hasEntrance = effects.some((e) => e.trigger === 'appear' || e.trigger === 'inView');
  const hasLoop = effects.some((e) => e.trigger === 'loop');
  const layered: Trigger[] = inStagger
    ? []
    : component
      ? TRIGGERS.filter((t) => t !== 'scroll')
      : hasLoop && !hasEntrance
        ? ['appear', 'inView']
        : hasEntrance && !hasLoop && !effects.some((e) => e.stagger)
          ? ['loop']
          : [];
  const addable: Trigger[] = [...direct, ...layered, ...(scrollable ? (['scroll'] as const) : [])];

  return (
    <Section
      title="Effects"
      action={
        addable.length > 0 && (
          <IconButton label="Add effect" active={picking} onClick={() => setPicking(!picking)}>
            <Plus size={14} />
          </IconButton>
        )
      }
    >
      {picking && (
        <div className="grid grid-cols-3 gap-1">
          {addable.map((trigger) => {
            const needsLayer = layered.includes(trigger) || trigger === 'scroll';
            return (
              <button
                key={trigger}
                type="button"
                title={needsLayer ? 'Adds a motion layer around this element' : undefined}
                onClick={() => {
                  setPicking(false);
                  if (needsLayer) return setLayering(trigger);
                  addEffect(nodeId, trigger);
                  setOpenIndex(effects.length);
                }}
                className="flex h-7 items-center justify-center gap-1 rounded-control bg-control font-medium text-fg-2 hover:bg-control-hover hover:text-fg"
              >
                {TRIGGER_LABEL[trigger]}
                {needsLayer && (
                  <Layers size={11} className="text-fg-3" aria-label="needs a layer" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {layering && (
        <div
          role="dialog"
          aria-label="Wrap in a motion layer"
          className="flex flex-col gap-2 rounded-control bg-control p-2"
        >
          <p className="font-medium">
            {layering === 'scroll' ? 'Wrap in a scroll effect?' : 'Wrap in a motion layer?'}
          </p>
          <p className="text-fg-2">
            {layering === 'scroll'
              ? 'Scroll effects run in a small client component. A <ScrollEffect> around this element carries it, and components/openstudio/ScrollEffect.tsx is added to the project once.'
              : component
                ? 'A component cannot be animated directly. A <motion.div> around it will carry the effect.'
                : layering === 'loop'
                  ? 'An entrance and a loop animate the same values. The entrance moves to a <motion.div> around this element, and the element keeps the loop.'
                  : 'An entrance and a loop animate the same values. A <motion.div> around this element takes the entrance, and the element keeps its loop.'}{' '}
            This adds one element to the page.
          </p>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => {
                addEffect(nodeId, layering, layering !== 'scroll');
                setLayering(null);
              }}
              className="h-7 rounded-control bg-accent px-2 font-medium text-on-accent"
            >
              Wrap and add {TRIGGER_LABEL[layering]}
            </button>
            <button
              type="button"
              onClick={() => setLayering(null)}
              className="h-7 rounded-control px-2 font-medium text-fg-2 hover:bg-control-hover hover:text-fg"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {inStagger && (
        <p className="text-fg-3">
          Its entrance comes from its parent&apos;s stagger.{' '}
          {parentId && (
            <button
              type="button"
              onClick={() => void select(parentId)}
              className="font-medium text-accent hover:underline"
            >
              Edit it on the parent
            </button>
          )}
        </p>
      )}

      {effects.length === 0 && !picking && !layering && !inStagger && (
        <button
          type="button"
          onClick={() => setPicking(true)}
          className="h-7 rounded-control bg-control text-left font-medium text-fg-3 hover:bg-control-hover hover:text-fg-2"
        >
          <span className="px-2">Add…</span>
        </button>
      )}

      {effects.length > 1 && (
        <div role="tablist" aria-label="Effects on this element" className="flex flex-wrap gap-1">
          {effects.map((effect, i) => (
            <button
              key={`${effect.trigger}-${i}`}
              role="tab"
              type="button"
              aria-selected={active === i}
              onClick={() => setOpenIndex(i)}
              className={chip(active === i)}
            >
              {TRIGGER_LABEL[effect.trigger]}
            </button>
          ))}
        </div>
      )}
      {effects.length > 0 && <ReducedMotionRow />}
      {effects[active] && (
        <EffectEditor
          key={`${effects[active]!.trigger}-${active}`}
          nodeId={nodeId}
          index={active}
          effect={effects[active]!}
        />
      )}
    </Section>
  );
}

/**
 * Reduced motion for the whole project (task 2.23): the root layout's MotionProvider makes
 * visitors who ask their system for less motion get it. Added with the first animation.
 */
function ReducedMotionRow() {
  const state = useStudio((s) => s.reducedMotion);
  const setReducedMotion = useStudio((s) => s.setReducedMotion);
  if (!state?.layout) return null;
  return (
    <div
      title={`Wraps the pages in ${state.layout} so Motion follows the visitor's system setting`}
    >
      <PropRow label="Reduced motion">
        <InlineSelect
          label="Reduced motion"
          value={state.on ? 'respect' : 'off'}
          options={[
            { value: 'respect', label: 'Respect the system' },
            { value: 'off', label: 'Off' },
          ]}
          onChange={(v) => void setReducedMotion(v === 'respect')}
        />
      </PropRow>
    </div>
  );
}

/** Preset chips and tabs: lime when chosen, outlined otherwise (design mockup). */
const chip = (on: boolean) =>
  cx(
    'h-7 rounded-control px-2.5 transition-colors',
    on
      ? 'bg-accent text-on-accent'
      : 'border border-line bg-control text-fg-2 hover:bg-control-hover hover:text-fg',
  );

/** A small uppercase heading inside a section. */
function SubHead({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <div className="mt-2 flex h-6 items-center justify-between">
      <h4 className="text-[11px] tracking-[0.08em] text-fg-2 uppercase">{children}</h4>
      {action}
    </div>
  );
}

/** One filled row: the name on the left, its value on the right (design mockup). */
function PropRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex h-8 items-center justify-between gap-3 rounded-control bg-control px-2.5">
      <span className="shrink-0 text-fg-2">{label}</span>
      <div className="flex min-w-0 items-center justify-end gap-1 text-fg">{children}</div>
    </div>
  );
}

/**
 * A value the component sets per use (task L.7): its code uses one of its props here, so each
 * instance passes its own in the Props panel, and this file holds only the default. Shown
 * instead of a field, so an edit here can never replace the prop with a number.
 */
function PerUse({ label, prop, value }: { label: string; prop: string; value: string }) {
  return (
    <span
      role="note"
      aria-label={`${label}: set per use by the ${prop} prop`}
      title={`Set per use by the "${prop}" prop. Each instance passes its own in Props; ${value} is the default, in the component's signature.`}
      className="truncate rounded-control bg-accent/10 px-1.5 text-accent"
    >
      {prop} · {value}
    </span>
  );
}

/** A number typed in place, right-aligned, inside a PropRow. */
function InlineNumber({
  label,
  value,
  onChange,
  min,
  max,
  step = 0.05,
  suffix,
}: {
  label: string;
  value: number;
  onChange(value: number): void;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
}) {
  return (
    <label className="flex items-center">
      <input
        type="number"
        aria-label={label}
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const next = e.target.valueAsNumber;
          if (!Number.isNaN(next)) onChange(Math.min(max, Math.max(min, next)));
        }}
        className="w-16 bg-transparent text-right text-fg tabular-nums outline-none select-text"
      />
      {suffix && <span className="text-fg">{suffix}</span>}
    </label>
  );
}

/** A choice made in place, right-aligned, inside a PropRow. */
function InlineSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange(value: T): void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className="max-w-full cursor-pointer appearance-none bg-transparent text-right text-fg outline-none"
      style={{ textAlignLast: 'right' }}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value} className="bg-panel">
          {o.label}
        </option>
      ))}
    </select>
  );
}

function EffectEditor({
  nodeId,
  index,
  effect,
}: {
  nodeId: string;
  index: number;
  effect: Animation;
}) {
  const removeEffect = useStudio((s) => s.removeEffect);
  const applyPreset = useStudio((s) => s.applyPreset);
  const setTransition = useStudio((s) => s.setTransition);
  const setTrigger = useStudio((s) => s.setTrigger);
  // While a value is being edited, show it, not the one still in the file.
  const draft = useStudio((s) => s.effectDraft);
  const shown = draft?.trigger === effect.trigger ? draft.effect : effect;
  const transition = shown.transition;
  const setStates = useStudio((s) => s.setStates);
  // Gestures animate from wherever the element is; only entrances and loops have a start.
  const isEntrance = effect.trigger === 'appear' || effect.trigger === 'inView';
  const hasStart = isEntrance || effect.trigger === 'loop' || effect.trigger === 'scroll';
  const set = (next: Transition) => setTransition(nodeId, index, next);
  const userPresets = useStudio((s) => s.userPresets);
  const problems = useStudio((s) => s.presetProblems);
  // A preset fits an effect of the same kind: entrance, gesture, or the same trigger.
  const presets = [...BUILT_IN_PRESETS, ...userPresets].filter((p) =>
    fits(p.animation.trigger, effect.trigger),
  );
  const own = new Set(userPresets.map((p) => p.id));
  const label = TRIGGER_LABEL[effect.trigger];
  const isHeld = useStudio(
    (s) => s.held !== null && s.held.id === s.selection?.id && s.held.trigger === effect.trigger,
  );
  // Values the component sets per use (task L.3): its code keeps the prop names.
  const perUse = useStudio((s) =>
    s.selection ? locate(s.files, s.selection.id)?.node.perUse : undefined,
  );
  /** The prop that sets this value per use, by its path in the effect (`transition.delay`). */
  const boundAt = (path: string) => perUse?.[`${effect.trigger}.${path}`];
  const anyPerUse = Object.keys(perUse ?? {}).some((p) => p.startsWith(`${effect.trigger}.`));

  return (
    <div className="flex flex-col gap-1.5">
      {anyPerUse && (
        <p className="text-fg-3">
          Values tagged with a prop name are set per use: each instance passes its own in Props.
        </p>
      )}
      {presets.length > 0 && (
        <>
          <SubHead>Preset</SubHead>
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button
                key={`${own.has(p.id) ? 'own' : 'built-in'}-${p.id}`}
                type="button"
                title={own.has(p.id) ? 'Your preset, from openstudio/presets.ts' : undefined}
                onClick={() => applyPreset(nodeId, index, p.id)}
                className={chip(sameStates(p.animation, effect))}
              >
                {p.name}
              </button>
            ))}
          </div>
          {problems.length > 0 && (
            <p className="text-fg-3" title={problems.join('\n')}>
              {problems.length === 1
                ? problems[0]
                : `${problems.length} problems in openstudio/presets.ts`}
            </p>
          )}
        </>
      )}

      <div className="mt-2 flex flex-col gap-1.5">
        <PropRow label="Trigger">
          {isEntrance ? (
            <InlineSelect
              label="Trigger"
              value={effect.trigger as 'appear' | 'inView'}
              options={[
                { value: 'inView', label: 'In view' },
                { value: 'appear', label: 'Appear' },
              ]}
              onChange={(trigger) => setTrigger(index, trigger)}
            />
          ) : (
            <span>{label}</span>
          )}
          {effect.trigger === 'inView' && (
            <IconButton
              label="Scroll test"
              title="Scroll the element into view and play the effect where it would start"
              onClick={() => useStudio.getState().scrollTestEffect(index)}
            >
              <ChevronsUp size={12} />
            </IconButton>
          )}
          {(effect.trigger === 'hover' || effect.trigger === 'press') && (
            <IconButton
              label="Hold state"
              active={isHeld}
              onClick={() => useStudio.getState().toggleHold(index)}
            >
              <Pin size={11} />
            </IconButton>
          )}
          <IconButton
            label={`Replay ${label} effect`}
            onClick={() => useStudio.getState().replayEffect(index)}
          >
            <Play size={11} />
          </IconButton>
          <IconButton label={`Remove ${label} effect`} onClick={() => removeEffect(nodeId, index)}>
            <X size={12} />
          </IconButton>
        </PropRow>

        {effect.trigger === 'scroll' && shown.scroll && (
          <ScrollRows index={index} offset={shown.scroll.offset} />
        )}
        {effect.trigger !== 'scroll' && !transition && (
          <button
            type="button"
            onClick={() => set({ type: 'spring', duration: 0.3, bounce: 0 })}
            className="flex h-8 items-center rounded-control bg-control px-2.5 text-left text-fg-2 hover:bg-control-hover hover:text-fg"
          >
            Uses Motion&apos;s default timing. Set timing…
          </button>
        )}
        {effect.trigger !== 'scroll' && transition && (
          <>
            <PropRow label="Type">
              <InlineSelect
                label="Transition type"
                value={transition.type}
                options={[
                  { value: 'tween', label: 'Ease' },
                  { value: 'spring', label: 'Spring' },
                ]}
                onChange={(type) =>
                  set(
                    type === 'spring'
                      ? { type, duration: transition.duration || 0.6, bounce: 0.2 }
                      : { type, duration: transition.duration, ease: 'easeOut' },
                  )
                }
              />
            </PropRow>
            <PropRow label="Duration">
              {boundAt('transition.duration') ? (
                <PerUse
                  label="Duration"
                  prop={boundAt('transition.duration')!}
                  value={`${transition.duration}s`}
                />
              ) : (
                <InlineNumber
                  label="Duration in seconds"
                  value={transition.duration}
                  min={0.05}
                  max={10}
                  suffix="s"
                  onChange={(duration) => set({ ...transition, duration })}
                />
              )}
            </PropRow>
            <PropRow label="Delay">
              {boundAt('transition.delay') ? (
                <PerUse
                  label="Delay"
                  prop={boundAt('transition.delay')!}
                  value={`${transition.delay ?? 0}s`}
                />
              ) : (
                <InlineNumber
                  label="Delay in seconds"
                  value={transition.delay ?? 0}
                  min={0}
                  max={10}
                  suffix="s"
                  onChange={(delay) => set({ ...transition, delay })}
                />
              )}
            </PropRow>
            {transition.type === 'spring' ? (
              <>
                <PropRow label="Bounce">
                  {boundAt('transition.bounce') ? (
                    <PerUse
                      label="Bounce"
                      prop={boundAt('transition.bounce')!}
                      value={String(transition.bounce)}
                    />
                  ) : (
                    <InlineNumber
                      label="Bounce"
                      value={transition.bounce}
                      min={0}
                      max={1}
                      onChange={(bounce) => set({ ...transition, bounce })}
                    />
                  )}
                </PropRow>
                <SpringGraph duration={transition.duration} bounce={transition.bounce} />
              </>
            ) : (
              <EaseEditor
                ease={transition.ease}
                onChange={(ease) => set({ ...transition, ease })}
              />
            )}
          </>
        )}
      </div>

      {isEntrance && (
        <StaggerEditor index={index} stagger={shown.stagger} eachProp={boundAt('stagger.each')} />
      )}

      {hasStart && (
        <StateEditor
          title={shown.stagger ? 'Each child from' : 'From'}
          state={shown.from ?? {}}
          emptyText="Current style"
          boundAt={(key) => boundAt(`from.${key}`)}
          noShadow={effect.trigger === 'scroll'}
          onChange={(from) => setStates(index, from, shown.to)}
        />
      )}
      <StateEditor
        title={shown.stagger ? 'Each child to' : hasStart ? 'To' : 'While active'}
        state={shown.to}
        emptyText="Nothing changes"
        boundAt={(key) => boundAt(`to.${key}`)}
        keepOne
        noShadow={effect.trigger === 'scroll'}
        onChange={(to) => setStates(index, shown.from, to)}
      />

      <div className="mt-1">
        <SavePreset index={index} />
      </div>
      <MotionCode nodeId={nodeId} />
    </div>
  );
}

/** The element's code as it is in the file: what the panel just wrote. */
function MotionCode({ nodeId }: { nodeId: string }) {
  const id = useStudio((s) => s.selection?.id);
  const version = useStudio((s) => (id ? locate(s.files, id)?.file.contentHash : undefined));
  const [lines, setLines] = useState<string[] | null>(null);
  useEffect(() => {
    if (!id) return;
    let current = true;
    api
      .source(id)
      .then((source) => {
        if (!current) return;
        // The opening tag is what the panel writes; that is what is shown.
        const end = source.lines.findIndex((l) => /^\s*>$|>\s*$/.test(l));
        const tag = source.lines.slice(0, end === -1 ? 8 : Math.min(end + 1, 14));
        const indent = Math.min(
          ...tag.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)![0].length),
        );
        setLines(tag.map((l) => l.slice(indent)));
      })
      .catch(() => current && setLines(null));
    return () => {
      current = false;
    };
  }, [id, version, nodeId]);
  if (!lines) return null;
  return (
    <pre
      data-motion-code
      className="mt-1.5 overflow-x-auto rounded-control bg-control p-2.5 text-[11px] leading-relaxed text-code select-text"
    >
      {lines.join('\n')}
    </pre>
  );
}

/** Where a scroll effect starts and ends: an edge of the element meeting an edge of the view. */
const SCROLL_EDGES = [
  { value: 'start end', label: 'Enters the view' },
  { value: 'start center', label: 'Top reaches the middle' },
  { value: 'start start', label: 'Top reaches the top' },
  { value: 'center center', label: 'Centred in the view' },
  { value: 'end end', label: 'Bottom reaches the bottom' },
  { value: 'end center', label: 'Bottom reaches the middle' },
  { value: 'end start', label: 'Leaves the view' },
] as const;

function ScrollRows({ index, offset }: { index: number; offset: [string, string] }) {
  const setScrollOffset = useStudio((s) => s.setScrollOffset);
  // A hand-written edge that is not in the list is kept and shown as it is.
  const options = (current: string) => [
    ...SCROLL_EDGES,
    ...(SCROLL_EDGES.some((e) => e.value === current) ? [] : [{ value: current, label: current }]),
  ];
  return (
    <>
      <PropRow label="Starts">
        <InlineSelect
          label="Scroll effect starts when"
          value={offset[0]}
          options={options(offset[0])}
          onChange={(start) => setScrollOffset(index, [start, offset[1]])}
        />
      </PropRow>
      <PropRow label="Ends">
        <InlineSelect
          label="Scroll effect ends when"
          value={offset[1]}
          options={options(offset[1])}
          onChange={(end) => setScrollOffset(index, [offset[0], end])}
        />
      </PropRow>
    </>
  );
}

type Stagger = NonNullable<Animation['stagger']>;

/**
 * Stagger: the effect's states and timing play on each child in turn instead of on this
 * element. Writes `variants` on the element and its children (task 2.21).
 */
function StaggerEditor({
  index,
  stagger,
  eachProp,
}: {
  index: number;
  stagger: Stagger | undefined;
  /** The prop that sets the interval per use (task L.7). */
  eachProp?: string | undefined;
}) {
  const setStagger = useStudio((s) => s.setStagger);
  return (
    <div className="flex flex-col gap-2">
      <Row label="Children">
        <Segmented
          label="Stagger children"
          value={stagger ? 'stagger' : 'together'}
          onChange={(v) => setStagger(index, v === 'stagger' ? { each: 0.1 } : undefined)}
          options={[
            { value: 'together', label: 'Off' },
            { value: 'stagger', label: 'Stagger' },
          ]}
        />
      </Row>
      {stagger && (
        <>
          <Row label="Each">
            {eachProp ? (
              <PerUse label="Each" prop={eachProp} value={`${stagger.each}s`} />
            ) : (
              <NumberField
                label="Stagger each child by, in seconds"
                value={stagger.each}
                min={0.01}
                max={2}
                step={0.01}
                suffix="s"
                onChange={(each) => setStagger(index, { ...stagger, each })}
              />
            )}
          </Row>
          <Row label="From">
            <Segmented
              label="Stagger from"
              value={stagger.from ?? 'first'}
              onChange={(from) =>
                setStagger(index, from === 'first' ? { each: stagger.each } : { ...stagger, from })
              }
              options={[
                { value: 'first', label: 'First' },
                { value: 'last', label: 'Last' },
                { value: 'center', label: 'Center' },
              ]}
            />
          </Row>
        </>
      )}
    </div>
  );
}

function fits(preset: Trigger, effect: Trigger): boolean {
  if (preset === effect) return true;
  const group = (t: Trigger) =>
    t === 'appear' || t === 'inView' ? 'entrance' : t === 'hover' || t === 'press' ? 'gesture' : t;
  return group(preset) === group(effect);
}

/** Saves the effect as it is now to the project's `openstudio/presets.ts`. */
function SavePreset({ index }: { index: number }) {
  const savePreset = useStudio((s) => s.savePreset);
  const [name, setName] = useState<string | null>(null);
  if (name === null) {
    return (
      <button
        type="button"
        onClick={() => setName('')}
        className="h-6 self-start rounded-full px-2 font-medium text-fg-3 hover:bg-control-hover hover:text-fg"
      >
        Save as preset…
      </button>
    );
  }
  const save = async () => {
    if (name.trim() && (await savePreset(index, name))) setName(null);
  };
  return (
    <div className="flex gap-1">
      <input
        aria-label="Preset name"
        placeholder="Preset name"
        autoFocus
        maxLength={40}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') void save();
          if (e.key === 'Escape') setName(null);
        }}
        className="h-7 min-w-0 flex-1 select-text rounded-control bg-control px-2 text-fg outline-none placeholder:text-fg-3 focus:outline focus:outline-accent"
      />
      <button
        type="button"
        disabled={!name.trim()}
        onClick={() => void save()}
        className="h-7 rounded-control bg-accent px-2 font-medium text-on-accent disabled:opacity-40"
      >
        Save
      </button>
    </div>
  );
}

function summary(effect: Animation): string {
  const t = effect.transition;
  if (!t) return 'Default timing';
  const timing = t.type === 'spring' ? `Spring · ${t.duration}s` : `Ease · ${t.duration}s`;
  return effect.stagger ? `${timing} · stagger ${effect.stagger.each}s` : timing;
}

function sameStates(a: Animation, b: Animation): boolean {
  return JSON.stringify([a.from, a.to]) === JSON.stringify([b.from, b.to]);
}

type StateKey = keyof Keyframe;
/**
 * Move X / Move Y: pixels, or a share of the element's own size (`'-50%'`, decided
 * 2026-12-07). The switch keeps the number and changes what it means.
 */
function MoveValue({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | string;
  onChange(value: number | string): void;
}) {
  const percent = typeof value === 'string';
  const amount = percent ? parseFloat(value) : value;
  const write = (n: number, asPercent: boolean) => onChange(asPercent ? `${n}%` : n);
  return (
    <>
      <NumberField
        label={label}
        value={amount}
        min={percent ? -1000 : -2000}
        max={percent ? 1000 : 2000}
        step={1}
        onChange={(n) => write(n, percent)}
      />
      <button
        type="button"
        aria-label={`${label} unit`}
        title={percent ? "A share of the element's own size" : 'Pixels'}
        onClick={() => write(amount, !percent)}
        className="h-7 w-8 shrink-0 rounded-control bg-control text-fg-2 hover:text-fg"
      >
        {percent ? '%' : 'px'}
      </button>
    </>
  );
}

type Spec = {
  label: string;
  kind: 'number' | 'text';
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  fresh: string | number;
  css?: string;
};

/** The ten animatable properties: how each is edited, and its value when first added. */
const PROPS: Record<StateKey, Spec> = {
  opacity: { label: 'Opacity', kind: 'number', min: 0, max: 1, step: 0.05, fresh: 1 },
  x: { label: 'Move X', kind: 'number', min: -2000, max: 2000, step: 1, suffix: 'px', fresh: 0 },
  y: { label: 'Move Y', kind: 'number', min: -2000, max: 2000, step: 1, suffix: 'px', fresh: 0 },
  scale: { label: 'Scale', kind: 'number', min: 0, max: 10, step: 0.05, fresh: 1 },
  rotate: {
    label: 'Rotate',
    kind: 'number',
    min: -3600,
    max: 3600,
    step: 1,
    suffix: '°',
    fresh: 0,
  },
  skewX: { label: 'Skew', kind: 'number', min: -89, max: 89, step: 1, suffix: '°', fresh: 0 },
  filter: { label: 'Filter', kind: 'text', fresh: 'blur(0px)', css: 'filter' },
  backgroundColor: { label: 'Fill', kind: 'text', fresh: '#ffffff', css: 'background-color' },
  color: { label: 'Text colour', kind: 'text', fresh: '#000000', css: 'color' },
  boxShadow: {
    label: 'Shadow',
    kind: 'text',
    fresh: '0 12px 24px rgba(0, 0, 0, 0.12)',
    css: 'box-shadow',
  },
  backgroundPosition: {
    label: 'Fill position',
    kind: 'text',
    fresh: '0% 50%',
    css: 'background-position',
  },
  borderRadius: {
    label: 'Radius',
    kind: 'number',
    min: 0,
    max: 1000,
    step: 1,
    suffix: 'px',
    fresh: 0,
  },
};
const ORDER = Object.keys(PROPS) as StateKey[];

/** One state of an effect (From, To): a row per property, and a way to add more. */
function StateEditor({
  title,
  state,
  emptyText,
  keepOne,
  noShadow,
  boundAt,
  onChange,
}: {
  title: string;
  state: Keyframe;
  emptyText: string;
  /** The end state of an effect must change at least one property. */
  keepOne?: boolean;
  /**
   * Scroll effects: ScrollEffect.tsx files already in projects do not animate a shadow or
   * a fill position.
   */
  noShadow?: boolean;
  /** The prop that sets a property's value per use (task L.7). */
  boundAt?: (key: StateKey) => string | undefined;
  onChange(state: Keyframe): void;
}) {
  const keys = ORDER.filter((k) => state[k] !== undefined);
  const missing = ORDER.filter(
    (k) =>
      state[k] === undefined && !(noShadow && (k === 'boxShadow' || k === 'backgroundPosition')),
  );
  const put = (key: StateKey, value: string | number | undefined) => {
    const next: Record<string, string | number> = { ...(state as Record<string, string | number>) };
    if (value === undefined) delete next[key];
    else next[key] = value;
    onChange(next as Keyframe);
  };

  return (
    <div className="mt-2 flex flex-col gap-1.5" role="group" aria-label={`${title} state`}>
      <div className="flex h-6 items-center justify-between">
        <h4 className="text-[11px] tracking-[0.08em] text-fg-2 uppercase">{title}</h4>
        {missing.length > 0 && (
          <select
            aria-label={`Add property to ${title}`}
            value=""
            onChange={(e) => {
              const key = e.target.value as StateKey;
              if (key) put(key, PROPS[key].fresh);
            }}
            className="h-6 cursor-pointer rounded-control bg-transparent px-1 text-fg-2 outline-none hover:text-fg focus:outline focus:outline-accent"
          >
            <option value="">+ Property</option>
            {missing.map((k) => (
              <option key={k} value={k}>
                {PROPS[k].label}
              </option>
            ))}
          </select>
        )}
      </div>
      {keys.length === 0 && <p className="pl-1 text-fg-3">{emptyText}</p>}
      {keys.map((key) => {
        const spec = PROPS[key];
        return (
          <Row key={key} label={spec.label}>
            {boundAt?.(key) ? (
              <PerUse
                label={`${title} ${spec.label}`}
                prop={boundAt(key)!}
                value={`${String(state[key])}${spec.suffix ?? ''}`}
              />
            ) : (key === 'x' || key === 'y') && !noShadow ? (
              <MoveValue
                label={`${title} ${spec.label}`}
                value={state[key]!}
                onChange={(value) => put(key, value)}
              />
            ) : spec.kind === 'number' ? (
              <NumberField
                label={`${title} ${spec.label}`}
                value={Number(state[key])}
                {...(spec.min !== undefined ? { min: spec.min } : {})}
                {...(spec.max !== undefined ? { max: spec.max } : {})}
                {...(spec.step !== undefined ? { step: spec.step } : {})}
                {...(spec.suffix ? { suffix: spec.suffix } : {})}
                onChange={(value) => put(key, value)}
              />
            ) : (
              <CssValue
                label={`${title} ${spec.label}`}
                property={spec.css!}
                value={String(state[key])}
                onCommit={(value) => put(key, value)}
              />
            )}
            {!(keepOne && keys.length === 1) && (
              <IconButton
                label={`Remove ${spec.label} from ${title}`}
                onClick={() => put(key, undefined)}
              >
                <X size={11} />
              </IconButton>
            )}
          </Row>
        );
      })}
    </div>
  );
}

/** A CSS value typed by hand (a colour, a filter). Commits on Enter or blur if the browser accepts it. */
function CssValue({
  label,
  property,
  value,
  onCommit,
}: {
  label: string;
  property: string;
  value: string;
  onCommit(value: string): void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? value;
  const valid = CSS.supports(property, text.trim());
  const commit = () => {
    if (draft === null) return;
    if (valid && draft.trim() !== value) onCommit(draft.trim());
    else if (!valid) useStudio.getState().say(`“${draft.trim()}” is not a valid ${property} value`);
    setDraft(null);
  };
  const field = (
    <input
      aria-label={label}
      value={text}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') setDraft(null);
      }}
      className={cx(
        'h-7 min-w-0 flex-1 select-text rounded-control bg-control px-2 font-mono text-[11px] outline-none focus:outline focus:outline-accent',
        valid ? 'text-fg' : 'text-warn',
      )}
    />
  );
  if (!/color$/.test(property)) return field;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1">
      <input
        type="color"
        aria-label={`${label} swatch`}
        value={toHex(value)}
        onChange={(e) => e.target.value !== toHex(value) && onCommit(e.target.value)}
        className="size-7 shrink-0 cursor-pointer rounded-control border border-line bg-control p-0.5"
      />
      {field}
    </div>
  );
}

/** A colour as #rrggbb for the swatch; anything it cannot show (a named colour, rgba) is black. */
function toHex(value: string): string {
  const v = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(v);
  if (short)
    return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toLowerCase();
  return '#000000';
}

/** Bezier equivalents of the named easings. `anticipate` is not a single cubic curve. */
const NAMED_BEZIER: Partial<Record<Exclude<Easing, CubicBezier>, CubicBezier>> = {
  linear: [0, 0, 1, 1],
  easeIn: [0.42, 0, 1, 1],
  easeOut: [0, 0, 0.58, 1],
  easeInOut: [0.42, 0, 0.58, 1],
  // Motion's own control points (motion-utils), so the graph is the curve the page runs.
  backOut: [0.33, 1.53, 0.69, 0.99],
};

function EaseEditor({ ease, onChange }: { ease: Easing; onChange(ease: Easing): void }) {
  const curve = typeof ease === 'string' ? NAMED_BEZIER[ease] : ease;

  return (
    <div className="flex flex-col gap-1.5">
      <PropRow label="Easing">
        <InlineSelect
          label="Easing"
          value={typeof ease === 'string' ? ease : 'custom'}
          options={[
            ...NAMED_EASINGS.map((name) => ({ value: name, label: name })),
            ...(typeof ease === 'string' ? [] : [{ value: 'custom' as const, label: 'custom' }]),
          ]}
          onChange={(name) => {
            if (name !== 'custom') onChange(name);
          }}
        />
      </PropRow>
      {curve ? (
        <>
          <BezierGraph curve={curve} onChange={onChange} />
          <div className="flex gap-1">
            {curve.map((v, i) => (
              <NumberField
                key={i}
                label={['x1', 'y1', 'x2', 'y2'][i]!}
                value={v}
                step={0.01}
                // x stays inside 0..1; y may overshoot.
                min={i % 2 === 0 ? 0 : -1}
                max={i % 2 === 0 ? 1 : 2}
                onChange={(next) => {
                  const edited = [...curve] as CubicBezier;
                  edited[i] = next;
                  onChange(edited);
                }}
              />
            ))}
          </div>
        </>
      ) : ease === 'anticipate' ? (
        <>
          <SampledEaseGraph name="anticipate" />
          <p className="text-fg-3">
            Anticipate is a built-in Motion easing, not a cubic bezier, so it has no handles.
          </p>
        </>
      ) : null}
    </div>
  );
}
