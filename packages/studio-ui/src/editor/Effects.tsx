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
import { Layers, Play, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { availableTriggers, selectedEffects, useStudio } from '../store.js';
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
  const [openIndex, setOpenIndex] = useState<number | null>(effects.length > 0 ? 0 : null);
  const direct = component
    ? []
    : availableTriggers(effects, TRIGGERS).filter(
        (t) => !inStagger || t === 'hover' || t === 'press',
      );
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
  const addable = [...direct, ...layered];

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
            const needsLayer = layered.includes(trigger);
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
          <p className="font-medium">Wrap in a motion layer?</p>
          <p className="text-fg-2">
            {component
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
                addEffect(nodeId, layering, true);
                setLayering(null);
              }}
              className="h-7 rounded-control bg-accent px-2 font-medium text-white"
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

      {effects.map((effect, i) => (
        <EffectCard
          key={`${effect.trigger}-${i}`}
          nodeId={nodeId}
          index={i}
          effect={effect}
          open={openIndex === i}
          onToggle={() => setOpenIndex(openIndex === i ? null : i)}
        />
      ))}
    </Section>
  );
}

function EffectCard({
  nodeId,
  index,
  effect,
  open,
  onToggle,
}: {
  nodeId: string;
  index: number;
  effect: Animation;
  open: boolean;
  onToggle(): void;
}) {
  const removeEffect = useStudio((s) => s.removeEffect);
  const applyPreset = useStudio((s) => s.applyPreset);
  const setTransition = useStudio((s) => s.setTransition);
  // While a value is being edited, show it, not the one still in the file.
  const draft = useStudio((s) => s.effectDraft);
  const shown = draft?.trigger === effect.trigger ? draft.effect : effect;
  const transition = shown.transition;
  const setStates = useStudio((s) => s.setStates);
  // Gestures animate from wherever the element is; only entrances and loops have a start.
  const isEntrance = effect.trigger === 'appear' || effect.trigger === 'inView';
  const hasStart = isEntrance || effect.trigger === 'loop';
  const set = (next: Transition) => setTransition(nodeId, index, next);
  const userPresets = useStudio((s) => s.userPresets);
  const problems = useStudio((s) => s.presetProblems);
  // A preset fits an effect of the same kind: entrance, gesture, or the same trigger.
  const presets = [...BUILT_IN_PRESETS, ...userPresets].filter((p) =>
    fits(p.animation.trigger, effect.trigger),
  );
  const own = new Set(userPresets.map((p) => p.id));

  return (
    <div className={cx('rounded-control', open ? 'bg-control/60 ring-1 ring-line' : 'bg-control')}>
      <div className="flex h-7 items-center pl-2">
        <button
          type="button"
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span className="shrink-0 font-medium whitespace-nowrap">
            {TRIGGER_LABEL[effect.trigger]}
          </span>
          <span className="truncate text-fg-3">{summary(effect)}</span>
        </button>
        <IconButton
          label={`Replay ${TRIGGER_LABEL[effect.trigger]} effect`}
          onClick={() => useStudio.getState().replayEffect(index)}
        >
          <Play size={11} />
        </IconButton>
        <IconButton
          label={`Remove ${TRIGGER_LABEL[effect.trigger]} effect`}
          onClick={() => removeEffect(nodeId, index)}
        >
          <X size={12} />
        </IconButton>
      </div>

      {open && (
        <div className="flex flex-col gap-2 p-2 pt-1">
          {presets.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {presets.map((p) => (
                <button
                  key={`${own.has(p.id) ? 'own' : 'built-in'}-${p.id}`}
                  type="button"
                  title={own.has(p.id) ? 'Your preset, from openstudio/presets.ts' : undefined}
                  onClick={() => applyPreset(nodeId, index, p.id)}
                  className={cx(
                    'h-6 rounded-full px-2 font-medium',
                    sameStates(p.animation, effect)
                      ? 'bg-accent text-white'
                      : 'bg-control text-fg-2 hover:bg-control-hover hover:text-fg',
                    own.has(p.id) && !sameStates(p.animation, effect) && 'ring-1 ring-line',
                  )}
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}
          {problems.length > 0 && (
            <p className="text-fg-3" title={problems.join('\n')}>
              {problems.length === 1
                ? problems[0]
                : `${problems.length} problems in openstudio/presets.ts`}
            </p>
          )}
          <SavePreset index={index} />

          {isEntrance && <StaggerEditor index={index} stagger={shown.stagger} />}

          {hasStart && (
            <StateEditor
              title={shown.stagger ? 'Each child from' : 'From'}
              state={shown.from ?? {}}
              emptyText="Current style"
              onChange={(from) => setStates(index, from, shown.to)}
            />
          )}
          <StateEditor
            title={shown.stagger ? 'Each child to' : hasStart ? 'To' : 'While active'}
            state={shown.to}
            emptyText="Nothing changes"
            keepOne
            onChange={(to) => setStates(index, shown.from, to)}
          />

          {effect.trigger !== 'scroll' && !transition && (
            <button
              type="button"
              onClick={() => set({ type: 'spring', duration: 0.3, bounce: 0 })}
              className="h-7 rounded-control bg-control px-2 text-left font-medium text-fg-2 hover:bg-control-hover hover:text-fg"
            >
              Uses Motion's default timing. Set timing…
            </button>
          )}
          {effect.trigger !== 'scroll' && transition && (
            <>
              <Row label="Type">
                <Segmented
                  label="Transition type"
                  value={transition.type}
                  onChange={(type) =>
                    set(
                      type === 'spring'
                        ? { type, duration: transition.duration || 0.6, bounce: 0.2 }
                        : { type, duration: transition.duration, ease: 'easeOut' },
                    )
                  }
                  options={[
                    { value: 'spring', label: 'Spring' },
                    { value: 'tween', label: 'Ease' },
                  ]}
                />
              </Row>
              <Row label="Time">
                <NumberField
                  label="Duration in seconds"
                  value={transition.duration}
                  min={0.05}
                  max={10}
                  suffix="s"
                  onChange={(duration) => set({ ...transition, duration })}
                />
                <NumberField
                  label="Delay in seconds"
                  value={transition.delay ?? 0}
                  min={0}
                  max={10}
                  suffix="s"
                  onChange={(delay) => set({ ...transition, delay })}
                />
              </Row>
              {transition.type === 'spring' ? (
                <Row label="Bounce">
                  <input
                    type="range"
                    aria-label="Bounce"
                    min={0}
                    max={1}
                    step={0.05}
                    value={transition.bounce}
                    onChange={(e) => set({ ...transition, bounce: e.target.valueAsNumber })}
                    className="h-7 min-w-0 flex-1 accent-(--color-accent)"
                  />
                  <span className="w-8 self-center text-right tabular-nums text-fg-2">
                    {transition.bounce.toFixed(2)}
                  </span>
                </Row>
              ) : null}
              {transition.type === 'spring' ? (
                <SpringGraph duration={transition.duration} bounce={transition.bounce} />
              ) : (
                <EaseEditor
                  ease={transition.ease}
                  onChange={(ease) => set({ ...transition, ease })}
                />
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

type Stagger = NonNullable<Animation['stagger']>;

/**
 * Stagger: the effect's states and timing play on each child in turn instead of on this
 * element. Writes `variants` on the element and its children (task 2.21).
 */
function StaggerEditor({ index, stagger }: { index: number; stagger: Stagger | undefined }) {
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
            <NumberField
              label="Stagger each child by, in seconds"
              value={stagger.each}
              min={0.01}
              max={2}
              step={0.01}
              suffix="s"
              onChange={(each) => setStagger(index, { ...stagger, each })}
            />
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
        className="h-7 rounded-control bg-accent px-2 font-medium text-white disabled:opacity-40"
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
  onChange,
}: {
  title: string;
  state: Keyframe;
  emptyText: string;
  /** The end state of an effect must change at least one property. */
  keepOne?: boolean;
  onChange(state: Keyframe): void;
}) {
  const keys = ORDER.filter((k) => state[k] !== undefined);
  const missing = ORDER.filter((k) => state[k] === undefined);
  const put = (key: StateKey, value: string | number | undefined) => {
    const next: Record<string, string | number> = { ...(state as Record<string, string | number>) };
    if (value === undefined) delete next[key];
    else next[key] = value;
    onChange(next as Keyframe);
  };

  return (
    <div className="flex flex-col gap-1" role="group" aria-label={`${title} state`}>
      <div className="flex h-6 items-center justify-between">
        <span className="text-fg-2">{title}</span>
        {missing.length > 0 && (
          <select
            aria-label={`Add property to ${title}`}
            value=""
            onChange={(e) => {
              const key = e.target.value as StateKey;
              if (key) put(key, PROPS[key].fresh);
            }}
            className="h-6 rounded-[6px] bg-control px-1 text-fg-2 outline-none hover:text-fg focus:outline focus:outline-accent"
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
            {spec.kind === 'number' ? (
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
  return (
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
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1">
        {NAMED_EASINGS.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => onChange(name)}
            className={cx(
              'h-6 rounded-full px-2 font-medium',
              ease === name
                ? 'bg-accent text-white'
                : 'bg-control text-fg-2 hover:bg-control-hover hover:text-fg',
            )}
          >
            {name}
          </button>
        ))}
      </div>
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
