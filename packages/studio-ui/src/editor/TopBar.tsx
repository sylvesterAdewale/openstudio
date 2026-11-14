import { Minus, Monitor, Plus, Redo2, Smartphone, Tablet, Undo2 } from 'lucide-react';
import { fit, zoomAt } from '../canvas/coords.js';
import { useStudio, type Breakpoint } from '../store.js';
import { IconButton, Logo, Pill } from '../ui.js';

const BREAKPOINTS: { id: Breakpoint; label: string; icon: typeof Monitor }[] = [
  { id: 'desktop', label: 'Desktop · 1440', icon: Monitor },
  { id: 'tablet', label: 'Tablet · 768', icon: Tablet },
  { id: 'phone', label: 'Phone · 390', icon: Smartphone },
];

export function TopBar() {
  const route = useStudio((s) => s.route);
  const status = useStudio((s) => s.status);
  const closeRoute = useStudio((s) => s.closeRoute);
  const breakpoint = useStudio((s) => s.breakpoint);
  const setBreakpoint = useStudio((s) => s.setBreakpoint);
  const view = useStudio((s) => s.view);
  const setView = useStudio((s) => s.setView);
  const undo = useStudio((s) => s.undo);
  const redo = useStudio((s) => s.redo);

  /** Zoom buttons zoom around the middle of the canvas. */
  const zoomBy = (factor: number) => {
    const canvas = document.querySelector('[data-canvas]')?.getBoundingClientRect();
    setView(
      zoomAt(view, { x: (canvas?.width ?? 800) / 2, y: (canvas?.height ?? 600) / 2 }, factor),
    );
  };
  const zoomToFit = () => {
    const canvas = document.querySelector('[data-canvas]')?.getBoundingClientRect();
    if (canvas) setView(fit({ x: 0, y: 0, width: 2838, height: 900 }, canvas));
  };

  return (
    <header className="grid grid-cols-[1fr_auto_1fr] items-center border-b border-line px-2">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={closeRoute}
          title="Back to pages"
          aria-label="Back to pages"
          className="grid size-8 place-items-center rounded-control hover:bg-control"
        >
          <Logo />
        </button>
        <span className="mx-1 h-4 w-px bg-line" />
        <IconButton label="Undo (Ctrl+Z)" onClick={() => void undo()}>
          <Undo2 size={15} />
        </IconButton>
        <IconButton label="Redo (Ctrl+Shift+Z)" onClick={() => void redo()}>
          <Redo2 size={15} />
        </IconButton>
      </div>

      <div className="flex items-center gap-2">
        <span className="font-mono font-semibold">{route}</span>
        {status !== 'connected' && <Pill tone="warn">Engine {status}</Pill>}
      </div>

      <div className="flex items-center justify-end gap-2">
        <div className="flex items-center gap-0.5">
          {BREAKPOINTS.map(({ id, label, icon: Icon }) => (
            <IconButton
              key={id}
              label={label}
              active={breakpoint === id}
              onClick={() => setBreakpoint(id)}
            >
              <Icon size={15} />
            </IconButton>
          ))}
        </div>
        <div className="flex h-7 items-center rounded-control bg-control">
          <IconButton label="Zoom out" onClick={() => zoomBy(1 / 1.25)}>
            <Minus size={13} />
          </IconButton>
          <button
            type="button"
            title="Zoom to fit"
            onClick={zoomToFit}
            className="w-10 text-center tabular-nums text-fg"
          >
            {Math.round(view.zoom * 100)}%
          </button>
          <IconButton label="Zoom in" onClick={() => zoomBy(1.25)}>
            <Plus size={13} />
          </IconButton>
        </div>
      </div>
    </header>
  );
}
