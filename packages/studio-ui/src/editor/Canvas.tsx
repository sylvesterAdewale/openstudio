import { ChevronRight } from 'lucide-react';
import { PAGE, pathTo, type MockNode } from '../mock/project.js';
import { useStudio, type Breakpoint } from '../store.js';
import { cx } from '../ui.js';

/** Frame widths. In the real studio they come from the project's Tailwind config. */
const FRAMES: { id: Breakpoint; label: string; width: number }[] = [
  { id: 'desktop', label: 'Desktop', width: 1440 },
  { id: 'tablet', label: 'Tablet', width: 768 },
  { id: 'phone', label: 'Phone', width: 390 },
];

/**
 * Shell canvas. It renders the sample page as plain elements at each breakpoint width so
 * selection, layers and the inspector can be wired up. Phase 1 replaces the frame contents
 * with same-origin iframes of the running app and moves outlines into an overlay layer.
 */
export function Canvas() {
  const zoom = useStudio((s) => s.zoom);
  const setZoom = useStudio((s) => s.setZoom);
  const breakpoint = useStudio((s) => s.breakpoint);
  const setBreakpoint = useStudio((s) => s.setBreakpoint);
  const select = useStudio((s) => s.select);

  return (
    <div className="relative min-h-0 min-w-0 bg-canvas">
      <div
        className="h-full overflow-auto"
        onClick={() => select(null)}
        onWheel={(e) => {
          if (!e.ctrlKey && !e.metaKey) return;
          setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
        }}
      >
        <div className="flex w-max items-start gap-24 p-24" style={{ zoom }}>
          {FRAMES.map((frame) => (
            <div key={frame.id} style={{ width: frame.width }}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setBreakpoint(frame.id);
                }}
                // Counter-scale the label so it stays readable at any zoom.
                style={{ zoom: 1 / zoom }}
                className={cx(
                  'mb-2 flex items-center gap-2 font-medium',
                  breakpoint === frame.id ? 'text-accent' : 'text-fg-3 hover:text-fg-2',
                )}
              >
                {frame.label}
                <span className="tabular-nums opacity-70">{frame.width}</span>
              </button>
              <div
                className={cx(
                  '@container overflow-hidden bg-white shadow-2xl shadow-black/40',
                  breakpoint === frame.id && 'ring-accent/50 ring-2',
                )}
                onClick={() => setBreakpoint(frame.id)}
              >
                <RenderNode node={PAGE} />
              </div>
            </div>
          ))}
        </div>
      </div>
      <Breadcrumbs />
    </div>
  );
}

function RenderNode({ node }: { node: MockNode }) {
  const selected = useStudio((s) => s.selectedId === node.id);
  const select = useStudio((s) => s.select);
  const copies = Array.from({ length: node.repeat ?? 1 }, (_, i) => i);

  return copies.map((i) => (
    <div
      key={i}
      data-id={node.id}
      onClick={(e) => {
        e.stopPropagation();
        select(node.id);
      }}
      className={cx(
        node.cls,
        'cursor-default',
        selected
          ? 'outline-accent outline-2 -outline-offset-2'
          : // Outline only the innermost hovered element.
            '[&:hover:not(:has(:hover))]:outline-accent/60 [&:hover:not(:has(:hover))]:outline-1 [&:hover:not(:has(:hover))]:-outline-offset-1',
      )}
    >
      {node.text}
      {node.children?.map((child) => (
        <RenderNode key={child.id} node={child} />
      ))}
    </div>
  ));
}

function Breadcrumbs() {
  const selectedId = useStudio((s) => s.selectedId);
  const select = useStudio((s) => s.select);
  const path = selectedId ? pathTo(selectedId) : [];
  if (path.length === 0) return null;

  return (
    <nav
      aria-label="Selection path"
      className="absolute bottom-3 left-3 flex h-8 max-w-[calc(100%-24px)] items-center gap-0.5 overflow-hidden rounded-control bg-panel/95 px-1.5 shadow-lg ring-1 ring-line"
    >
      {path.map((node, i) => (
        <span key={node.id} className="flex shrink-0 items-center gap-0.5">
          {i > 0 && <ChevronRight size={11} className="text-fg-3" />}
          <button
            type="button"
            onClick={() => select(node.id)}
            className={cx(
              'h-6 rounded-[6px] px-1.5 font-medium hover:bg-control',
              i === path.length - 1 ? 'text-fg' : 'text-fg-2',
            )}
          >
            {node.name}
          </button>
        </span>
      ))}
    </nav>
  );
}
