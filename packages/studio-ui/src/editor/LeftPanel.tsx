import type { OutlineNode } from '@openstudio/engine';
import { ChevronDown, ChevronRight, File, Lock } from 'lucide-react';
import { useState } from 'react';
import { useStudio, type LeftTab } from '../store.js';
import { cx } from '../ui.js';

const TABS: { id: LeftTab; label: string }[] = [
  { id: 'pages', label: 'Pages' },
  { id: 'layers', label: 'Layers' },
  { id: 'assets', label: 'Assets' },
];

export function LeftPanel() {
  const tab = useStudio((s) => s.leftTab);
  const setTab = useStudio((s) => s.setLeftTab);

  return (
    <aside className="flex min-h-0 flex-col border-r border-line">
      <div
        role="tablist"
        className="flex h-11 shrink-0 items-center gap-4 border-b border-line px-4"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cx(
              'font-semibold transition-colors',
              tab === t.id ? 'text-fg' : 'text-fg-3 hover:text-fg-2',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {tab === 'pages' && <Pages />}
        {tab === 'layers' && <Layers />}
        {tab === 'assets' && <p className="px-2 py-3 text-fg-3">Assets are not built yet.</p>}
      </div>
    </aside>
  );
}

function Pages() {
  const routes = useStudio((s) => s.routes);
  const route = useStudio((s) => s.route);
  const openRoute = useStudio((s) => s.openRoute);
  return (
    <ul className="flex flex-col gap-0.5">
      {routes.map((r) => (
        <li key={r.path}>
          <button
            type="button"
            onClick={() => void openRoute(r.path)}
            title={r.file}
            className={cx(
              'flex h-8 w-full items-center gap-2 rounded-control px-2 text-left',
              r.path === route ? 'bg-accent-soft text-fg' : 'text-fg-2 hover:bg-control',
            )}
          >
            <File size={13} className="shrink-0" />
            <span className="truncate font-mono text-[11px]">{r.path}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** One group per source file: the route's layouts, its page, then files reached by clicking. */
function Layers() {
  const files = useStudio((s) => s.files);
  if (files.length === 0) return <p className="px-2 py-3 text-fg-3">Loading…</p>;
  return (
    <div className="flex flex-col gap-3">
      {files.map((file) => (
        <section key={file.fileId}>
          <h3 className="truncate px-2 pb-1 font-mono text-[11px] text-fg-3" title={file.file}>
            {file.file}
          </h3>
          {file.syntaxError ? (
            <p className="flex gap-1.5 px-2 py-1 text-warn">
              <Lock size={11} className="mt-0.5 shrink-0" />
              Syntax error. Fix it in your editor to continue.
            </p>
          ) : (
            file.components.flatMap((component) =>
              component.roots.map((root) => <LayerRow key={root.id} node={root} depth={0} />),
            )
          )}
        </section>
      ))}
    </div>
  );
}

function LayerRow({ node, depth }: { node: OutlineNode; depth: number }) {
  const selected = useStudio((s) => s.selection?.id === node.id);
  const hovered = useStudio((s) => s.hoverId === node.id);
  const [open, setOpen] = useState(true);
  const Chevron = open ? ChevronDown : ChevronRight;
  const locked = !node.editability.structure && node.kind !== 'fragment';

  return (
    <div role="treeitem" aria-selected={selected}>
      <div
        onPointerEnter={() => useStudio.getState().setHover(node.id)}
        onPointerLeave={() => useStudio.getState().setHover(null)}
        className={cx(
          'flex h-7 items-center rounded-control pr-2',
          selected
            ? 'bg-accent text-white'
            : hovered
              ? 'bg-control text-fg'
              : 'text-fg-2 hover:bg-control hover:text-fg',
        )}
        style={{ paddingLeft: 4 + depth * 14 }}
      >
        <button
          type="button"
          aria-label={open ? 'Collapse' : 'Expand'}
          onClick={() => setOpen(!open)}
          className={cx(
            'grid size-5 shrink-0 place-items-center',
            !node.children.length && 'invisible',
          )}
        >
          <Chevron size={12} />
        </button>
        <button
          type="button"
          onClick={() => void useStudio.getState().select(node.id)}
          className="flex h-full min-w-0 flex-1 items-center text-left"
        >
          <span className="truncate font-medium">{node.name || 'Fragment'}</span>
        </button>
        {locked && (
          <Lock
            size={11}
            className="ml-1.5 shrink-0 opacity-70"
            aria-label="Cannot be removed or moved"
          />
        )}
      </div>
      {open && node.children.length > 0 && (
        <div role="group">
          {node.children.map((child) => (
            <LayerRow key={child.id} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}
