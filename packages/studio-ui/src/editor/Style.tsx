import {
  planChange,
  PROPERTIES,
  readStyle,
  type PropertyKey,
  type StyleValue,
} from '@openstudio/tailwind';
import { useState } from 'react';
import { FRAME_PREFIX, FRAME_WIDTH, useStudio, type Located } from '../store.js';
import { cx, Row, Section } from '../ui.js';

type Style = Partial<Record<PropertyKey, StyleValue>>;
type Setter = (key: PropertyKey, value: string | null) => void;

/**
 * Style controls for the selected element. They show what its classes mean at the active
 * frame's width, and each change is written as the smallest class edit at that frame's
 * breakpoint: Phone edits the base, Tablet writes `md:`, Desktop writes `lg:`.
 */
export function StyleSections({ found }: { found: Located }) {
  const run = useStudio((s) => s.run);
  const breakpoint = useStudio((s) => s.breakpoint);
  const classes = found.node.classes ?? [];
  const prefix = FRAME_PREFIX[breakpoint];
  const style = readStyle(classes, FRAME_WIDTH[breakpoint]);

  const set: Setter = (key, value) => {
    const change = planChange(classes, key, value, prefix);
    if (change.add.length + change.remove.length > 0) void run({ kind: 'setClasses', ...change });
  };
  const props = { style, set, scope: prefix ?? 'base' };
  const display = style.display?.value;

  return (
    <>
      <Section title="Layout">
        <Select k="display" {...props} />
        {display === 'flex' && (
          <>
            <Select k="direction" {...props} />
            <Select k="align" {...props} />
            <Select k="justify" {...props} />
            <Select k="wrap" {...props} />
          </>
        )}
        {(display === 'flex' || display === 'grid') && <Select k="gap" {...props} />}
      </Section>
      <Section title="Spacing">
        <Select k="padding" {...props} />
        <Select k="paddingX" {...props} />
        <Select k="paddingY" {...props} />
      </Section>
      <Section title="Size">
        <Select k="width" {...props} />
        <Select k="height" {...props} />
        <Select k="maxWidth" {...props} />
      </Section>
      <Section title="Typography">
        <Select k="fontSize" {...props} />
        <Select k="fontWeight" {...props} />
        <Select k="textAlign" {...props} />
        <Colour k="textColour" {...props} />
      </Section>
      <Section title="Appearance">
        <Colour k="fill" {...props} />
        <Select k="radius" {...props} />
      </Section>
    </>
  );
}

type ControlProps = { k: PropertyKey; style: Style; set: Setter; scope: string };

/** Says where a value comes from when it is not set at the breakpoint being edited. */
function Origin({ current, scope }: { current: StyleValue | undefined; scope: string }) {
  if (!current || current.from === scope) return null;
  return (
    <span className="shrink-0 self-center text-[11px] text-fg-3" title={`Set by ${current.token}`}>
      from {current.from}
    </span>
  );
}

function Select({ k, style, set, scope }: ControlProps) {
  const property = PROPERTIES[k];
  const current = style[k];
  const options = property.options ?? [];
  // A value outside the suggested scale (an arbitrary one, say) is still shown.
  const extra = current && !options.includes(current.value) ? [current.value] : [];
  const inherited = !!current && current.from !== scope;
  return (
    <Row label={property.label}>
      <select
        aria-label={property.label}
        value={current?.value ?? ''}
        onChange={(e) => set(k, e.target.value === '' ? null : e.target.value)}
        className={cx(
          'h-7 min-w-0 flex-1 rounded-control bg-control px-1.5 outline-none focus:outline focus:outline-accent',
          current ? (inherited ? 'text-fg-2' : 'text-fg') : 'text-fg-3',
        )}
      >
        <option value="">—</option>
        {[...extra, ...options].map((value) => (
          <option key={value} value={value}>
            {value}
          </option>
        ))}
      </select>
      <Origin current={current} scope={scope} />
    </Row>
  );
}

/** A colour as a Tailwind token: `blue-600`, `white/80`, `[#0af]`. Commits on Enter. */
function Colour({ k, style, set, scope }: ControlProps) {
  const property = PROPERTIES[k];
  const current = style[k];
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? current?.value ?? '';
  const valid = (text: string) => text === '' || property.read(property.write(text)) !== null;
  return (
    <Row label={property.label}>
      <input
        aria-label={property.label}
        placeholder="e.g. blue-600"
        value={value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key !== 'Enter') return;
          const text = value.trim();
          if (!valid(text)) return useStudio.getState().say(`“${text}” is not a Tailwind colour`);
          set(k, text === '' ? null : text);
          setDraft(null);
        }}
        className={cx(
          'h-7 min-w-0 flex-1 select-text rounded-control bg-control px-2 font-mono text-[11px] outline-none placeholder:text-fg-3 focus:outline focus:outline-accent',
          draft !== null && !valid(draft.trim()) ? 'text-warn' : 'text-fg',
        )}
      />
      <Origin current={current} scope={scope} />
    </Row>
  );
}
