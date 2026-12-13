import type { InstanceProp, InstanceProps } from '@openstudio/core';
import { RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../engine.js';
import { useStudio, type InstanceRef } from '../store.js';
import { IconButton, NumberField, ReadOnlyField, Row, Section, Segmented } from '../ui.js';

/**
 * The Props panel (task L.6): the props of the selected component instance, read from the
 * component's signature, edited for this instance only. A change writes the prop on this
 * instance (`each={0.2}`); reset removes it, so the component's default applies again. A prop
 * written as code (`text={title}`) is shown, not edited.
 */
export function PropsSection({
  id,
  version,
  owner,
}: {
  id: string;
  version: string;
  /** Set when an element inside the component is selected, not the instance itself. */
  owner?: InstanceRef;
}) {
  const [data, setData] = useState<InstanceProps | null>(null);
  useEffect(() => {
    let live = true;
    api.props(id).then(
      (next) => live && setData(next),
      () => live && setData(null),
    );
    return () => {
      live = false;
    };
  }, [id, version]);
  if (!data || data.props.length === 0) return null;
  return (
    <Section title={owner ? `${owner.name} · this copy` : 'Props'}>
      <div className="flex flex-col gap-1.5">
        {data.props.map((prop) => (
          <PropControl key={prop.spec.name} prop={prop} {...(owner ? { owner } : {})} />
        ))}
        <p className="truncate text-fg-3" title={data.file}>
          From {data.file}
        </p>
      </div>
    </Section>
  );
}

/** Numbers and text are written once typing pauses, so one change is one undo step. */
const SETTLE_MS = 400;

function PropControl({ prop, owner }: { prop: InstanceProp; owner?: InstanceRef }) {
  const run = useStudio((s) => s.run);
  const { spec } = prop;
  const shown = prop.set ? prop.value : spec.default;
  const write = (value: string | number | boolean) =>
    void run({ kind: 'setProp', name: spec.name, value }, owner);
  const reset = prop.set && !prop.computed && (
    <IconButton
      label={`Reset ${spec.label}`}
      onClick={() => void run({ kind: 'removeProp', name: spec.name }, owner)}
    >
      <RotateCcw size={11} />
    </IconButton>
  );

  let control;
  if (prop.computed) {
    control = <ReadOnlyField value="Set in code" />;
  } else if (spec.kind === 'number') {
    control = (
      <DraftNumber
        label={spec.label}
        value={typeof shown === 'number' ? shown : 0}
        onSettle={write}
        {...(spec.min !== undefined ? { min: spec.min } : {})}
        {...(spec.max !== undefined ? { max: spec.max } : {})}
        {...(spec.step !== undefined ? { step: spec.step } : {})}
      />
    );
  } else if (spec.kind === 'text') {
    control = (
      <DraftText
        label={spec.label}
        value={typeof shown === 'string' ? shown : ''}
        long={spec.format === 'long'}
        onSettle={write}
      />
    );
  } else if (spec.kind === 'boolean') {
    control = (
      <Segmented
        label={spec.label}
        value={shown === true ? 'on' : 'off'}
        onChange={(v) => write(v === 'on')}
        options={[
          { value: 'off', label: 'Off' },
          { value: 'on', label: 'On' },
        ]}
      />
    );
  } else {
    control =
      spec.options.length <= 3 ? (
        <Segmented
          label={spec.label}
          value={typeof shown === 'string' ? shown : undefined}
          onChange={write}
          options={spec.options.map((o) => ({ value: o, label: o }))}
        />
      ) : (
        <select
          aria-label={spec.label}
          value={typeof shown === 'string' ? shown : ''}
          onChange={(e) => write(e.target.value)}
          className="h-7 min-w-0 flex-1 rounded-control bg-control px-2 text-fg outline-none"
        >
          {spec.options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      );
  }

  return (
    <div title={spec.hint}>
      <Row label={spec.label}>
        {control}
        {reset}
      </Row>
    </div>
  );
}

/** Calls `onSettle` once the value has stopped changing, or when the field loses focus. */
function useSettle<T>(value: T, onSettle: (value: T) => void) {
  const [draft, setDraft] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef(false);
  // A new value from the file replaces the draft, unless an edit is waiting to be written.
  useEffect(() => {
    if (!pending.current) setDraft(value);
  }, [value]);
  const flush = (next: T) => {
    clearTimeout(timer.current);
    if (!pending.current) return;
    pending.current = false;
    if (next !== value) onSettle(next);
  };
  const change = (next: T) => {
    setDraft(next);
    pending.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(next), SETTLE_MS);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return { draft, change, blur: () => flush(draft) };
}

function DraftNumber({
  label,
  value,
  onSettle,
  ...range
}: {
  label: string;
  value: number;
  onSettle(value: number): void;
  min?: number;
  max?: number;
  step?: number;
}) {
  const { draft, change, blur } = useSettle(value, onSettle);
  return (
    <div className="flex min-w-0 flex-1" onBlur={blur}>
      <NumberField label={label} value={draft} onChange={change} {...range} />
    </div>
  );
}

function DraftText({
  label,
  value,
  long,
  onSettle,
}: {
  label: string;
  value: string;
  long: boolean;
  onSettle(value: string): void;
}) {
  const { draft, change, blur } = useSettle(value, onSettle);
  const shared = {
    'aria-label': label,
    value: draft,
    onBlur: blur,
    className:
      'min-w-0 flex-1 rounded-control bg-control px-2 text-fg outline-none focus:outline focus:outline-accent',
  };
  return long ? (
    <textarea
      {...shared}
      rows={3}
      className={`${shared.className} py-1.5`}
      onChange={(e) => change(e.target.value)}
    />
  ) : (
    <input
      {...shared}
      className={`${shared.className} h-7`}
      onChange={(e) => change(e.target.value)}
    />
  );
}
