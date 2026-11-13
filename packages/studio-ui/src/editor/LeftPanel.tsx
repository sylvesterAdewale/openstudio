import { ChevronDown, ChevronRight, File, Lock } from 'lucide-react';
import { useState } from 'react';
import { PAGE, ROUTES, type MockNode } from '../mock/project.js';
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
        {tab === 'layers' && <LayerRow node={PAGE} depth={0} />}
        {tab === 'assets' && (
          <p className="px-2 py-3 text-fg-3">
            Drop an image to add it to <span className="font-mono">public/</span>. Arrives after
            V1's must-haves.
          </p>
        )}
      </div>
    </aside>
  );
}

function Pages() {
  const route = useStudio((s) => s.route);
  const openRoute = useStudio((s) => s.openRoute);
  return (
    <ul className="flex flex-col gap-0.5">
      {ROUTES.map((r) => (
        <li key={r.path}>
          <button
            type="button"
            onClick={() => openRoute(r.path)}
            className={cx(
              'flex h-8 w-full items-center gap-2 rounded-control px-2 text-left',
              r.path === route ? 'bg-accent-soft text-fg' : 'text-fg-2 hover:bg-control',
            )}
          >
            <File size={13} className="shrink-0" />
            <span className="flex-1 truncate font-medium">{r.name}</span>
            <span className="truncate font-mono text-[11px] text-fg-3">{r.path}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function LayerRow({ node, depth }: { node: MockNode; depth: number }) {
  const selected = useStudio((s) => s.selectedId === node.id);
  const hasEffects = useStudio((s) => (s.effects[node.id]?.length ?? 0) > 0);
  const select = useStudio((s) => s.select);
  const [open, setOpen] = useState(true);
  const children = node.children ?? [];
  const Chevron = open ? ChevronDown : ChevronRight;

  return (
    <div
      role="treeitem"
      aria-selected={selected}
      aria-expanded={children.length ? open : undefined}
    >
      <div
        className={cx(
          'group flex h-7 items-center rounded-control pr-2',
          selected ? 'bg-accent text-white' : 'text-fg-2 hover:bg-control hover:text-fg',
        )}
        style={{ paddingLeft: 4 + depth * 14 }}
      >
        <button
          type="button"
          aria-label={open ? 'Collapse' : 'Expand'}
          onClick={() => setOpen(!open)}
          className={cx('grid size-5 shrink-0 place-items-center', !children.length && 'invisible')}
        >
          <Chevron size={12} />
        </button>
        <button
          type="button"
          onClick={() => select(node.id)}
          className="flex h-full min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span className="truncate font-medium">{node.name}</span>
          <span
            className={cx(
              'truncate font-mono text-[11px]',
              selected ? 'text-white/60' : 'text-fg-3',
            )}
          >
            {node.tag}
            {node.repeat ? ` ×${node.repeat}` : ''}
          </span>
        </button>
        {hasEffects && (
          <span
            title="Has effects"
            className={cx('size-1.5 shrink-0 rounded-full', selected ? 'bg-white' : 'bg-accent')}
          />
        )}
        {node.locked && (
          <Lock size={11} className="ml-1.5 shrink-0 opacity-70" aria-label="Structure locked" />
        )}
      </div>
      {open && children.length > 0 && (
        <div role="group">
          {children.map((child) => (
            <LayerRow key={child.id} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}
