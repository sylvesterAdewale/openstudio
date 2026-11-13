import { Lock } from 'lucide-react';
import { pathTo, type MockNode } from '../mock/project.js';
import { useStudio } from '../store.js';
import { ReadOnlyField, Row, Section, Segmented } from '../ui.js';
import { EffectsSection } from './Effects.js';

const LOCK_COPY: Record<NonNullable<MockNode['locked']>, string> = {
  map: 'Rendered by .map(). Style and animate it once for every item; siblings come from data.',
  conditional: 'Inside a conditional. It can be styled and animated, but not moved.',
  root: 'Root element of this component. Style and animate it freely; it cannot be removed or moved. To take it off a page, remove the component where it is used.',
  expression: 'Lives inside an expression. It can be styled and animated, but not moved.',
  spread: 'Has spread props. Only props outside the spread can be edited.',
  'dynamic-class': 'className is computed in code, so classes are read-only.',
  'external-component': 'Defined in another package. It can be moved and animated as a whole.',
  'syntax-error': 'This file has a syntax error. Fix it in your editor to continue.',
};

export function Inspector() {
  const selectedId = useStudio((s) => s.selectedId);
  const node = selectedId ? pathTo(selectedId).at(-1) : undefined;

  return (
    <aside className="min-h-0 overflow-y-auto border-l border-line">
      {node ? <NodeInspector key={node.id} node={node} /> : <Empty />}
    </aside>
  );
}

function Empty() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-1 px-8 text-center">
      <p className="font-semibold">Nothing selected</p>
      <p className="text-fg-3">
        Click an element on the canvas or in Layers to see its properties.
      </p>
    </div>
  );
}

function NodeInspector({ node }: { node: MockNode }) {
  const tokens = (node.cls ?? '').split(/\s+/).filter(Boolean);
  const isStack = tokens.includes('flex') || tokens.includes('grid');
  /** Base-breakpoint token with this prefix, e.g. `gap-` finds `gap-6` and returns `6`. */
  const token = (prefix: string) =>
    tokens.find((t) => t.startsWith(prefix) && !t.includes(':'))?.slice(prefix.length);

  return (
    <>
      <header className="flex h-11 items-center justify-between border-b border-line px-4">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="truncate font-semibold">{node.name}</h2>
          <span className="truncate font-mono text-[11px] text-fg-3">{`<${node.tag}>`}</span>
        </div>
        {node.repeat && <span className="shrink-0 text-fg-2">Editing all {node.repeat}</span>}
      </header>

      {node.locked && (
        <div className="flex gap-2 border-b border-line bg-warn/[0.07] px-4 py-3 text-fg-2">
          <Lock size={12} className="mt-0.5 shrink-0 text-warn" />
          <p>{LOCK_COPY[node.locked]}</p>
        </div>
      )}

      <EffectsSection nodeId={node.id} />

      {isStack && (
        <Section title="Layout">
          <Row label="Type">
            <Segmented
              label="Layout type"
              value={tokens.includes('grid') ? 'grid' : 'stack'}
              options={[
                { value: 'stack', label: 'Stack' },
                { value: 'grid', label: 'Grid' },
              ]}
            />
          </Row>
          {tokens.includes('flex') && (
            <Row label="Direction">
              <Segmented
                label="Direction"
                value={tokens.includes('flex-col') ? 'col' : 'row'}
                options={[
                  { value: 'row', label: '→', title: 'Horizontal' },
                  { value: 'col', label: '↓', title: 'Vertical' },
                ]}
              />
            </Row>
          )}
          <Row label="Align">
            <ReadOnlyField value={token('items-')} />
            <ReadOnlyField value={token('justify-')} />
          </Row>
          <Row label="Gap">
            <ReadOnlyField value={token('gap-')} />
          </Row>
        </Section>
      )}

      <Section title="Spacing">
        <Row label="Padding">
          <ReadOnlyField value={token('p-') ?? token('px-')} placeholder="X" />
          <ReadOnlyField value={token('p-') ?? token('py-')} placeholder="Y" />
        </Row>
      </Section>

      <Section title="Styles">
        <Row label="Fill">
          <ReadOnlyField value={token('bg-')} />
        </Row>
        <Row label="Text">
          <ReadOnlyField value={tokens.find((t) => /^text-[a-z]+-\d+$/.test(t))?.slice(5)} />
        </Row>
        <Row label="Radius">
          <ReadOnlyField value={token('rounded-')} />
        </Row>
      </Section>

      <Section title="Classes">
        <p className="select-text break-words font-mono text-[11px] leading-relaxed text-fg-2">
          {node.cls ?? <span className="text-fg-3">No classes</span>}
        </p>
        <p className="text-fg-3">Style editing lands with the Tailwind writer in Phase 1.</p>
      </Section>
    </>
  );
}
