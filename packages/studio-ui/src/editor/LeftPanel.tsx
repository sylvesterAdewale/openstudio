import type { NewNode } from '@openstudio/core';
import type { OutlineNode } from '@openstudio/engine';
import { ChevronDown, ChevronRight, File, Lock } from 'lucide-react';
import { useState, type DragEvent } from 'react';
import { locate, useStudio, type LeftTab } from '../store.js';
import { cx } from '../ui.js';

const TABS: { id: LeftTab; label: string }[] = [
  { id: 'pages', label: 'Pages' },
  { id: 'layers', label: 'Layers' },
  { id: 'assets', label: 'Assets' },
];

/** What the Insert strip can add. Plain elements with Tailwind classes, nothing custom. */
const INSERTS: { label: string; node: NewNode }[] = [
  { label: 'Section', node: { tag: 'section', classes: ['px-6', 'py-16'] } },
  { label: 'Stack', node: { tag: 'div', classes: ['flex', 'flex-col', 'gap-4'] } },
  {
    label: 'Heading',
    node: { tag: 'h2', classes: ['text-2xl', 'font-semibold'], text: 'Heading' },
  },
  { label: 'Text', node: { tag: 'p', text: 'Text' } },
  {
    label: 'Button',
    node: {
      tag: 'button',
      classes: ['rounded-full', 'bg-zinc-900', 'px-5', 'py-2', 'text-white'],
      props: { type: 'button' },
      text: 'Button',
    },
  },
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

      {tab === 'layers' && <InsertStrip />}
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {tab === 'pages' && <Pages />}
        {tab === 'layers' && <Layers />}
        {tab === 'assets' && <p className="px-2 py-3 text-fg-3">Assets are not built yet.</p>}
      </div>
    </aside>
  );
}

/** Adds a new element as the last child of whatever is selected. */
function InsertStrip() {
  const selection = useStudio((s) => s.selection);
  const run = useStudio((s) => s.run);
  return (
    <div className="shrink-0 border-b border-line px-2 py-2">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Insert">
        {INSERTS.map((item) => (
          <button
            key={item.label}
            type="button"
            disabled={!selection}
            onClick={() => void run({ kind: 'insert', node: item.node })}
            className="h-6 rounded-[6px] bg-control px-2 font-medium text-fg-2 enabled:hover:bg-control-hover enabled:hover:text-fg disabled:opacity-40"
          >
            {item.label}
          </button>
        ))}
      </div>
      <p className="px-0.5 pt-1.5 text-fg-3">
        {selection
          ? 'Adds inside the selected element, at the end.'
          : 'Select an element to insert into.'}
      </p>
    </div>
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
              component.roots.map((root) => (
                <LayerRow key={root.id} node={root} parent={null} depth={0} />
              )),
            )
          )}
        </section>
      ))}
    </div>
  );
}

type DropZone = 'before' | 'after' | 'inside';
/** The row being dragged. Module state, because drag events cannot read their own payload. */
let dragging: string | null = null;

/** True if `id` is `ancestor` itself or somewhere inside it. */
function isWithin(ancestor: OutlineNode, id: string): boolean {
  return ancestor.id === id || ancestor.children.some((child) => isWithin(child, id));
}

function LayerRow({
  node,
  parent,
  depth,
}: {
  node: OutlineNode;
  parent: OutlineNode | null;
  depth: number;
}) {
  const selected = useStudio((s) => s.selection?.id === node.id);
  const hovered = useStudio((s) => s.hoverId === node.id);
  const [open, setOpen] = useState(true);
  const [zone, setZone] = useState<DropZone | null>(null);
  const Chevron = open ? ChevronDown : ChevronRight;
  const movable = node.editability.structure;
  const locked = !movable && node.kind !== 'fragment';

  /** Where a drop on this row would land, or `null` if it is not allowed. */
  const zoneAt = (event: DragEvent): DropZone | null => {
    const { files } = useStudio.getState();
    const dragged = dragging ? locate(files, dragging) : undefined;
    // Never into itself or its own descendants.
    if (!dragged || isWithin(dragged.node, node.id)) return null;
    const box = event.currentTarget.getBoundingClientRect();
    const y = (event.clientY - box.top) / box.height;
    // Before and after need this row to be an ordinary child of a real parent.
    const siblingOk = movable && parent !== null;
    if (siblingOk && y < 0.3) return 'before';
    if (siblingOk && y > 0.7) return 'after';
    return node.kind === 'component' && node.slots === 0 ? null : 'inside';
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    const where = zoneAt(event);
    setZone(null);
    const state = useStudio.getState();
    const dragged = dragging ? locate(state.files, dragging) : undefined;
    dragging = null;
    if (!where || !dragged) return;

    if (where === 'inside') {
      // Indexes count the parent's other children, so leave the dragged node out.
      const already = dragged.parent?.id === node.id ? 1 : 0;
      return void state.move(dragged.node.id, node.id, node.slots - already);
    }
    // The last step of a child's path is its position among the parent's children.
    const slot = node.jsxPath.at(-1)!;
    const draggedSlot = dragged.parent?.id === parent!.id ? dragged.node.jsxPath.at(-1)! : Infinity;
    const base = draggedSlot < slot ? slot - 1 : slot;
    void state.move(dragged.node.id, parent!.id, where === 'before' ? base : base + 1);
  };

  return (
    <div role="treeitem" aria-selected={selected}>
      <div
        draggable={movable}
        onDragStart={(event) => {
          dragging = node.id;
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', node.name);
        }}
        onDragEnd={() => {
          dragging = null;
          setZone(null);
        }}
        onDragOver={(event) => {
          const next = zoneAt(event);
          if (next) event.preventDefault();
          if (next !== zone) setZone(next);
        }}
        onDragLeave={() => setZone(null)}
        onDrop={onDrop}
        onPointerEnter={() => useStudio.getState().setHover(node.id)}
        onPointerLeave={() => useStudio.getState().setHover(null)}
        className={cx(
          'relative flex h-7 items-center rounded-control pr-2',
          selected
            ? 'bg-accent text-white'
            : hovered
              ? 'bg-control text-fg'
              : 'text-fg-2 hover:bg-control hover:text-fg',
          zone === 'inside' && 'ring-2 ring-inset ring-accent',
        )}
        style={{ paddingLeft: 4 + depth * 14 }}
      >
        {(zone === 'before' || zone === 'after') && (
          <span
            data-drop-line={zone}
            className={cx(
              'pointer-events-none absolute right-1 h-0.5 rounded-full bg-accent',
              zone === 'before' ? '-top-px' : '-bottom-px',
            )}
            style={{ left: 8 + depth * 14 }}
          />
        )}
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
            <LayerRow key={child.id} node={child} parent={node} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}
