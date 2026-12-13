import type { LockReason } from '@openstudio/core';
import { Lock, X } from 'lucide-react';
import type { SourceExcerpt } from '@openstudio/engine';
import { useEffect, useState } from 'react';
import { api } from '../engine.js';
import {
  effectKey,
  FRAME_PREFIX,
  FRAME_WIDTH,
  locate,
  useStudio,
  type InspectorTab,
  type Located,
} from '../store.js';
import { cx, Section } from '../ui.js';
import { EffectsSection } from './Effects.js';
import { PropsSection } from './Props.js';
import { planAdd } from '@openstudio/tailwind';
import { StyleSections } from './Style.js';

const LOCK_COPY: Record<LockReason, string> = {
  root: 'Root element of this component. Style and animate it freely; it cannot be removed or moved. To take it off a page, remove the component where it is used.',
  map: 'Rendered by .map(). Style and animate it once for every item; siblings come from data.',
  conditional: 'Inside a conditional. It can be styled and animated, but not moved.',
  expression: 'Lives inside an expression. It can be styled and animated, but not moved.',
  spread: 'Has spread props. Props written before the spread cannot be edited here.',
  'dynamic-class': 'className is computed in code, so its classes cannot be edited here.',
  'external-component': 'Defined in another package. It can be moved and animated as a whole.',
  'syntax-error': 'This file has a syntax error. Fix it in your editor to continue.',
};

const TABS: { id: InspectorTab; label: string }[] = [
  { id: 'design', label: 'Design' },
  { id: 'animate', label: 'Animate' },
  { id: 'code', label: 'Code' },
];

export function Inspector() {
  const selection = useStudio((s) => s.selection);
  const files = useStudio((s) => s.files);
  const tab = useStudio((s) => s.inspectorTab);
  const setTab = useStudio((s) => s.setInspectorTab);
  const found = selection ? locate(files, selection.id) : undefined;

  return (
    <aside className="flex min-h-0 flex-col rounded-card bg-panel">
      <div className="flex h-11 shrink-0 items-center gap-5 px-3.5">
        <div role="tablist" aria-label="Inspector" className="flex h-full items-center gap-5">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cx(
                'relative h-full transition-colors',
                tab === t.id ? 'text-fg' : 'text-fg-2 hover:text-fg',
              )}
            >
              {t.label}
              {tab === t.id && (
                <span className="absolute inset-x-0 bottom-2 h-px bg-accent" aria-hidden="true" />
              )}
            </button>
          ))}
        </div>
        {found && (
          <h2
            className="ml-auto min-w-0 truncate text-fg-3"
            title={`${found.node.name || 'Fragment'} · ${found.file.file}`}
          >
            {found.node.name || 'Fragment'}
          </h2>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-3">
        {selection && found ? (
          <NodeInspector
            key={effectKey(selection)}
            found={found}
            stableKey={effectKey(selection)}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-1 px-8 text-center">
            <p className="text-fg">Nothing selected</p>
            <p className="text-fg-3">
              Click an element on the canvas or in Layers to see its properties.
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}

function NodeInspector({ found, stableKey }: { found: Located; stableKey: string }) {
  const { node, file } = found;
  const run = useStudio((s) => s.run);
  const tab = useStudio((s) => s.inspectorTab);
  const { editability } = node;
  // Clicked inside a component: the copy of it on this page, whose props are edited here.
  const owner = useStudio((s) => s.selection?.owner);
  const ownerFile = useStudio((s) =>
    owner ? s.files.find((f) => f.file === owner.file) : undefined,
  );

  if (tab === 'animate') {
    return node.animationLocked ? (
      <Section title="Effects">
        <p className="text-fg-3">
          This element has hand-written animation code. OpenStudio will not rewrite it; edit it in
          your code editor.
        </p>
      </Section>
    ) : (
      <EffectsSection
        nodeId={stableKey}
        inStagger={node.inStagger}
        component={node.kind === 'component' && !node.name.startsWith('motion.')}
        {...(found.parent ? { parentId: found.parent.id } : {})}
      />
    );
  }

  if (tab === 'code') {
    return <CodeSection id={node.id} version={file.contentHash} />;
  }

  return (
    <>
      {owner && ownerFile && node.kind !== 'component' && (
        <PropsSection id={owner.id} version={ownerFile.contentHash} owner={owner} />
      )}

      {editability.reason && (
        <div className="mx-3.5 mb-1 flex gap-2 rounded-control bg-warn/[0.07] px-3 py-2.5 text-fg-2">
          <Lock size={12} className="mt-0.5 shrink-0 text-warn" />
          <p>{LOCK_COPY[editability.reason]}</p>
        </div>
      )}

      {node.kind === 'component' && <PropsSection id={node.id} version={file.contentHash} />}

      {editability.text && <TextSection />}

      {node.classes !== null && editability.classes && <StyleSections found={found} />}
      <ClassesSection found={found} />

      {editability.structure && (
        <Section title="Element">
          <button
            type="button"
            onClick={() =>
              void run({
                kind: 'wrap',
                with: { tag: 'div', classes: ['flex', 'flex-col', 'gap-4'] },
              })
            }
            className="h-7 rounded-control bg-control px-2 text-left font-medium text-fg-2 hover:bg-control-hover hover:text-fg"
          >
            Wrap in stack
          </button>
          <button
            type="button"
            onClick={() => void run({ kind: 'duplicate' })}
            className="h-7 rounded-control bg-control px-2 text-left font-medium text-fg-2 hover:bg-control-hover hover:text-fg"
          >
            Duplicate
          </button>
          <button
            type="button"
            onClick={() => void run({ kind: 'remove' })}
            className="h-7 rounded-control bg-control px-2 text-left font-medium text-fg-2 hover:bg-control-hover hover:text-fg"
          >
            Delete element
          </button>
          <MakeComponent tag={node.name} />
        </Section>
      )}
    </>
  );
}

/**
 * "Make component" (task C.5): moves the element into components/<Name>.tsx and leaves
 * <Name /> in its place, to be used on any page from Insert > Components.
 */
function MakeComponent({ tag }: { tag: string }) {
  const run = useStudio((s) => s.run);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  // Whatever is typed becomes a component name: "site footer" -> SiteFooter.
  const pascal = name
    .replace(/[^A-Za-z0-9]+(.)?/g, (_, c: string | undefined) => (c ? c.toUpperCase() : ''))
    .replace(/^[^A-Za-z]+/, '')
    .replace(/^./, (c) => c.toUpperCase());
  const make = () => {
    if (!pascal) return;
    setNaming(false);
    setName('');
    void run({ kind: 'extractComponent', name: pascal });
  };
  if (!naming) {
    return (
      <button
        type="button"
        onClick={() => setNaming(true)}
        className="h-7 rounded-control bg-control px-2 text-left font-medium text-fg-2 hover:bg-control-hover hover:text-fg"
        title={`Move this ${tag} into a component of its own, to reuse it on any page`}
      >
        Make component
      </button>
    );
  }
  return (
    <form
      className="flex gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        make();
      }}
    >
      <input
        autoFocus
        aria-label="Component name"
        placeholder="SiteFooter"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && setNaming(false)}
        className="h-7 min-w-0 flex-1 rounded-control bg-control px-2 text-fg outline-none focus:outline focus:outline-accent"
      />
      <button
        type="submit"
        disabled={!pascal}
        className="h-7 shrink-0 rounded-control bg-accent px-2.5 font-medium text-on-accent disabled:opacity-40"
      >
        Make {pascal || ''}
      </button>
    </form>
  );
}

/** Edits the element's text. The current text is read from the page, not from source. */
function TextSection() {
  const run = useStudio((s) => s.run);
  const id = useStudio((s) => s.selection?.id);
  const current = () => {
    for (const frame of Array.from(document.querySelectorAll('iframe'))) {
      const el = frame.contentDocument?.querySelector(`[data-os="${id}"]`);
      if (el) return el.textContent?.trim() ?? '';
    }
    return '';
  };
  return (
    <Section title="Text">
      <CommitInput
        label="Text"
        placeholder="Text"
        initial={current}
        keepValue
        onCommit={(text) => void run({ kind: 'setText', text })}
      />
    </Section>
  );
}

/** A filled input that commits on Enter. */
function CommitInput({
  label,
  placeholder,
  onCommit,
  initial,
  keepValue,
  mono,
}: {
  label: string;
  placeholder: string;
  onCommit(value: string): void;
  initial?: () => string;
  keepValue?: boolean;
  mono?: boolean;
}) {
  const [value, setValue] = useState(initial ?? '');
  return (
    <input
      aria-label={label}
      placeholder={placeholder}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key !== 'Enter') return;
        onCommit(value);
        if (!keepValue) setValue('');
      }}
      className={`h-7 w-full select-text rounded-control bg-control px-2 text-fg outline-none placeholder:text-fg-3 focus:outline focus:outline-accent ${mono ? 'font-mono text-[11px]' : ''}`}
    />
  );
}

/** Tailwind's default breakpoints: the width at which each prefix starts to apply. */
const MIN_WIDTH: Record<string, number> = { sm: 640, md: 768, lg: 1024, xl: 1280, '2xl': 1536 };
const FRAME_NAME = { phone: 'Phone', tablet: 'Tablet', desktop: 'Desktop' } as const;

/** The breakpoint prefix a token already carries, if any. */
function breakpointOf(token: string): string | undefined {
  return token.split(':').find((part) => part in MIN_WIDTH);
}

/**
 * Classes as written in source. Editing follows the active frame: Phone edits the base
 * classes, Tablet writes `md:`, Desktop writes `lg:`. Classes that do not apply at the
 * active frame's width are dimmed.
 */
function ClassesSection({ found }: { found: Located }) {
  const { node } = found;
  const run = useStudio((s) => s.run);
  const breakpoint = useStudio((s) => s.breakpoint);
  const prefix = FRAME_PREFIX[breakpoint];
  const applies = (token: string) => {
    const own = breakpointOf(token);
    return own === undefined || MIN_WIDTH[own]! <= FRAME_WIDTH[breakpoint];
  };

  if (node.classes === null || !node.editability.classes) {
    return (
      <Section title="Classes">
        <p className="text-fg-3">{LOCK_COPY['dynamic-class']}</p>
      </Section>
    );
  }
  return (
    <Section title="All classes">
      {node.classes.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {node.classes.map((token, i) => (
            <li
              key={`${token}-${i}`}
              title={
                applies(token) ? undefined : `Does not apply at ${FRAME_NAME[breakpoint]} width`
              }
              className={cx(
                'flex h-6 items-center gap-0.5 rounded-[6px] bg-control pl-1.5 font-mono text-[11px]',
                applies(token) ? 'text-fg-2' : 'text-fg-3 opacity-60',
              )}
            >
              {token}
              <button
                type="button"
                aria-label={`Remove ${token}`}
                onClick={() => void run({ kind: 'setClasses', add: [], remove: [token] })}
                className="grid size-5 place-items-center rounded-[4px] text-fg-3 hover:bg-control-hover hover:text-fg"
              >
                <X size={10} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <CommitInput
        label="Add classes"
        placeholder={prefix ? `Add classes at ${prefix}:…` : 'Add classes…'}
        mono
        onCommit={(value) => {
          // Typed classes go to the active frame's breakpoint; a class typed with its own
          // breakpoint is kept as typed. One op, so one undo takes the whole entry back.
          const typed = value.split(/\s+/).filter(Boolean);
          const full = typed.map((t) =>
            prefix && breakpointOf(t) === undefined ? `${prefix}:${t}` : t,
          );
          const change = planAdd(node.classes ?? [], full);
          if (change.add.length + change.remove.length > 0)
            void run({ kind: 'setClasses', ...change });
        }}
      />
      <p className="text-fg-3">
        {prefix
          ? `${FRAME_NAME[breakpoint]} frame: new classes are written with ${prefix}: and apply from ${MIN_WIDTH[prefix]}px up. Switch to Phone to edit the base.`
          : 'Phone frame: new classes are the base and apply at every width unless a larger breakpoint overrides them.'}
      </p>
      {node.editability.classesPartial && (
        <p className="text-fg-3">
          Part of this class list is computed in code, so these classes may be overridden by props.
        </p>
      )}
    </Section>
  );
}

/** The exact source lines of the selection, so the file and line are never a guess. */
function CodeSection({ id, version }: { id: string; version: string }) {
  const [source, setSource] = useState<SourceExcerpt | null>(null);
  useEffect(() => {
    let current = true;
    api
      .source(id)
      .then((next) => current && setSource(next))
      .catch(() => current && setSource(null));
    return () => {
      current = false;
    };
  }, [id, version]);
  if (!source) return null;
  // Show the code flush left: drop the indentation every line shares.
  const indent = Math.min(
    ...source.lines.filter((l) => l.trim() !== '').map((l) => /^\s*/.exec(l)![0].length),
  );
  return (
    <Section title="Code">
      <p className="select-text truncate font-mono text-[11px] text-fg-3" title={source.file}>
        {source.file}:{source.startLine}
        {source.endLine > source.startLine ? `-${source.endLine}` : ''}
      </p>
      <pre
        data-code
        className="max-h-56 select-text overflow-auto rounded-control bg-control p-2 font-mono text-[11px] leading-relaxed text-fg-2"
      >
        {source.lines.map((l) => l.slice(Number.isFinite(indent) ? indent : 0)).join('\n')}
        {source.truncated ? '\n…' : ''}
      </pre>
    </Section>
  );
}
