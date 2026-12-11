import type { NewNode } from '@openstudio/core';
import type { OutlineNode } from '@openstudio/engine';
import { ChevronRight, ChevronsDownUp, ChevronsUpDown, Lock, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { locate, useStudio } from '../store.js';
import { cx, Segmented } from '../ui.js';
import { ComponentList } from './Components.js';
import { LibraryList } from './Library.js';

/** What Insert can add. Plain elements with Tailwind classes, nothing custom. */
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

/** Layers of the open page, then the project's pages, in one panel (design mockup). */
export function LeftPanel() {
  return (
    <aside className="flex min-h-0 flex-col overflow-y-auto rounded-card bg-panel py-3">
      <Heading
        action={
          <div className="flex items-center gap-0.5">
            <CollapseAll />
            <InsertMenu />
          </div>
        }
      >
        Layers
      </Heading>
      <Layers />
      <div className="mt-5">
        <Heading>Pages</Heading>
        <Pages />
      </div>
    </aside>
  );
}

function Heading({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex h-7 shrink-0 items-center justify-between pr-2 pl-3.5">
      <h2 className="text-[11px] tracking-[0.08em] text-fg-2 uppercase">{children}</h2>
      {action}
    </div>
  );
}

/**
 * Adds a new element, or a component from the OpenStudio UI library, as the last child of
 * whatever is selected.
 */
function InsertMenu() {
  const selection = useStudio((s) => s.selection);
  const run = useStudio((s) => s.run);
  const [tab, setTab] = useState<'elements' | 'components' | 'library'>('elements');
  // Where the menu opens: beside the panel, which scrolls and so would clip it.
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const open = at !== null;
  const setOpen = (next: boolean) => setAt(next ? at : null);
  const menu = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  // It closes on a press outside it, on Escape, and on a click into the canvas: that one
  // lands in the page frame, which the studio window only sees as losing focus.
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menu.current?.contains(target) || toggle.current?.contains(target)) return;
      setAt(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAt(null);
    };
    const blur = () => setAt(null);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('blur', blur);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('blur', blur);
    };
  }, [open]);
  return (
    <div className="relative">
      <button
        ref={toggle}
        type="button"
        aria-label="Insert"
        aria-expanded={open}
        title={
          selection ? 'Insert inside the selected element' : 'Select an element to insert into'
        }
        onClick={(event) => {
          const panel = event.currentTarget.closest('aside')!.getBoundingClientRect();
          const button = event.currentTarget.getBoundingClientRect();
          setAt(open ? null : { top: button.top, left: panel.right + 8 });
        }}
        className="grid size-6 place-items-center rounded-control text-fg-2 hover:bg-control hover:text-fg"
      >
        <Plus size={13} />
      </button>
      {at &&
        createPortal(
          <div
            ref={menu}
            role="group"
            aria-label="Insert"
            style={{ top: at.top, left: at.left }}
            className="fixed z-30 flex w-72 flex-col gap-0.5 rounded-card border border-line bg-panel p-1.5 shadow-2xl shadow-black/60"
          >
            <div className="mb-1 flex">
              <Segmented
                label="Insert from"
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'elements', label: 'Elements' },
                  { value: 'components', label: 'Components' },
                  { value: 'library', label: 'Library' },
                ]}
              />
            </div>
            {tab === 'components' && <ComponentList onPick={() => setOpen(false)} />}
            {tab === 'library' && <LibraryList onPick={() => setOpen(false)} />}
            {tab === 'elements' &&
              INSERTS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  disabled={!selection}
                  onClick={() => {
                    setOpen(false);
                    void run({ kind: 'insert', node: item.node });
                  }}
                  className="flex h-7 items-center rounded-control px-2 text-left text-fg-2 enabled:hover:bg-control enabled:hover:text-fg disabled:opacity-40"
                >
                  {item.label}
                </button>
              ))}
            <p className="px-2 pt-1 pb-1 text-fg-3">
              {selection ? 'Adds inside the selection, at the end.' : 'Select an element first.'}
            </p>
          </div>,
          document.body,
        )}
    </div>
  );
}

function Pages() {
  const routes = useStudio((s) => s.routes);
  const route = useStudio((s) => s.route);
  const openRoute = useStudio((s) => s.openRoute);
  return (
    <ul className="flex flex-col px-2">
      {routes.map((r) => (
        <li key={r.path}>
          <button
            type="button"
            onClick={() => void openRoute(r.path)}
            title={r.file}
            className={cx(
              'flex h-8 w-full items-center rounded-control px-2 text-left',
              r.path === route ? 'bg-selected text-fg' : 'text-fg-2 hover:bg-control hover:text-fg',
            )}
          >
            <span className="truncate">{r.path}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** One group per source file: the route's layouts, its page, then files reached by clicking. */
function Layers() {
  const files = useStudio((s) => s.files);
  if (files.length === 0) return <p className="px-3.5 py-2 text-fg-3">Loading…</p>;
  return (
    <div className="flex flex-col gap-2 px-2">
      {files.map((file) => (
        <section key={file.fileId}>
          <h3 className="flex h-8 items-center truncate px-2 text-fg" title={file.file}>
            {file.file.split('/').at(-1)}
          </h3>
          {file.syntaxError ? (
            <p className="flex gap-1.5 px-2 py-1 text-warn">
              <Lock size={11} className="mt-0.5 shrink-0" />
              Syntax error. Fix it in your editor to continue.
            </p>
          ) : (
            file.components.flatMap((component) =>
              component.roots.map((root) => (
                <LayerRow key={root.id} file={file.file} node={root} parent={null} depth={1} />
              )),
            )
          )}
        </section>
      ))}
    </div>
  );
}

/** `<Card />` for a component, `h1  Launch faster` for an element with text. */
function layerLabel(node: OutlineNode): ReactNode {
  if (node.kind === 'fragment') return '<>';
  if (node.kind === 'component') return `<${node.name} />`;
  return (
    <>
      {node.name.replace(/^motion\./, '')}
      {node.text && <span className="ml-2.5">{node.text}</span>}
    </>
  );
}

/** How many times a `.map()` item renders on the page, read from the frame. */
function renderedCount(id: string): number {
  const frame = document.querySelector<HTMLIFrameElement>('iframe[data-frame]');
  return frame?.contentDocument?.querySelectorAll(`[data-os="${id}"]`).length ?? 0;
}

type DropZone = 'before' | 'after' | 'inside';
/** The row being dragged. Module state, because drag events cannot read their own payload. */
let dragging: string | null = null;

/** Where a row is: its file and its place in it, which edits elsewhere do not move. */
function layerKey(file: string, node: OutlineNode): string {
  return `${file}#${node.jsxPath.join('.')}`;
}

/**
 * Collapses every row below the top level of each file, so a long page shows as its
 * sections; pressed again, it opens them all.
 */
function CollapseAll() {
  const files = useStudio((s) => s.files);
  const anyCollapsed = useStudio((s) => s.collapsed.size > 0);
  const parents = () => {
    const keys: string[] = [];
    const walk = (file: string, node: OutlineNode, depth: number) => {
      if (node.children.length === 0) return;
      if (depth > 1) keys.push(layerKey(file, node));
      for (const child of node.children) walk(file, child, depth + 1);
    };
    for (const f of files)
      for (const c of f.components) for (const r of c.roots) walk(f.file, r, 1);
    return keys;
  };
  return (
    <button
      type="button"
      aria-label={anyCollapsed ? 'Expand all layers' : 'Collapse all layers'}
      title={anyCollapsed ? 'Expand all' : 'Collapse to sections'}
      onClick={() => useStudio.getState().setCollapsed(anyCollapsed ? [] : parents())}
      className="grid size-6 place-items-center rounded-control text-fg-2 hover:bg-control hover:text-fg"
    >
      {anyCollapsed ? <ChevronsUpDown size={13} /> : <ChevronsDownUp size={13} />}
    </button>
  );
}

/** True if `id` is `ancestor` itself or somewhere inside it. */
function isWithin(ancestor: OutlineNode, id: string): boolean {
  return ancestor.id === id || ancestor.children.some((child) => isWithin(child, id));
}

function LayerRow({
  file,
  node,
  parent,
  depth,
}: {
  file: string;
  node: OutlineNode;
  parent: OutlineNode | null;
  depth: number;
}) {
  const selected = useStudio((s) => s.selection?.id === node.id);
  // Collapsed rows hide their children (task C.2), except a row holding the selection,
  // which opens so the selection is never out of sight.
  const key = layerKey(file, node);
  const collapsed = useStudio((s) => s.collapsed.has(key));
  const holdsSelection = useStudio(
    (s) => s.selection !== null && s.selection.id !== node.id && isWithin(node, s.selection.id),
  );
  const hasChildren = node.children.length > 0;
  const open = !collapsed || holdsSelection;
  const hovered = useStudio((s) => s.hoverId === node.id);
  const [zone, setZone] = useState<DropZone | null>(null);
  const movable = node.editability.structure;
  const copies = node.editability.reason === 'map' ? renderedCount(node.id) : 0;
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
    <div role="treeitem" aria-selected={selected} aria-expanded={hasChildren ? open : undefined}>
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
          'relative flex h-8 items-center rounded-control pr-2',
          selected
            ? 'bg-selected text-fg'
            : hovered
              ? 'bg-control text-fg'
              : 'text-fg-2 hover:bg-control hover:text-fg',
          zone === 'inside' && 'ring-1 ring-accent ring-inset',
        )}
        style={{ paddingLeft: 8 + depth * 14 }}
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
        {hasChildren && (
          <button
            type="button"
            aria-label={`${open ? 'Collapse' : 'Expand'} ${node.name || 'Fragment'}`}
            onClick={() => useStudio.getState().toggleCollapsed(key)}
            className="absolute grid size-4 place-items-center rounded-control text-fg-3 hover:text-fg"
            style={{ left: depth * 14 - 8 }}
          >
            <ChevronRight size={11} className={cx('transition-transform', open && 'rotate-90')} />
          </button>
        )}
        <button
          type="button"
          data-layer={node.name}
          onClick={() => void useStudio.getState().select(node.id)}
          className="flex h-full min-w-0 flex-1 items-center text-left"
        >
          <span className="truncate whitespace-pre">{layerLabel(node)}</span>
          {copies > 1 && <span className="ml-1.5 shrink-0">× {copies}</span>}
        </button>
        {locked && (
          <Lock
            size={11}
            className="ml-1.5 shrink-0 text-fg-3"
            aria-label="Cannot be removed or moved"
          />
        )}
      </div>
      {hasChildren && open && (
        <div role="group">
          {node.children.map((child) => (
            <LayerRow key={child.id} file={file} node={child} parent={node} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}
