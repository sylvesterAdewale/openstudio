import { LayoutGrid, Minus, Monitor, Play, Plus, Smartphone, Tablet, Type } from 'lucide-react';
import { PROJECT, ROUTES } from '../mock/project.js';
import { useStudio, type Breakpoint } from '../store.js';
import { IconButton, Logo, Pill } from '../ui.js';

const BREAKPOINTS: { id: Breakpoint; label: string; icon: typeof Monitor }[] = [
  { id: 'desktop', label: 'Desktop · 1440', icon: Monitor },
  { id: 'tablet', label: 'Tablet · 768', icon: Tablet },
  { id: 'phone', label: 'Phone · 390', icon: Smartphone },
];

export function TopBar() {
  const route = useStudio((s) => s.route);
  const closeRoute = useStudio((s) => s.closeRoute);
  const breakpoint = useStudio((s) => s.breakpoint);
  const setBreakpoint = useStudio((s) => s.setBreakpoint);
  const zoom = useStudio((s) => s.zoom);
  const setZoom = useStudio((s) => s.setZoom);
  const page = ROUTES.find((r) => r.path === route);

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
        <ToolButton icon={<Plus size={15} />} label="Insert" />
        <ToolButton icon={<LayoutGrid size={15} />} label="Layout" />
        <ToolButton icon={<Type size={15} />} label="Text" />
      </div>

      <div className="flex items-center gap-1.5">
        <span className="text-fg-2">{PROJECT.name}</span>
        <span className="text-fg-3">/</span>
        <span className="font-semibold">{page?.name ?? route}</span>
        <Pill tone="warn">Sample data</Pill>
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
          <IconButton label="Zoom out" onClick={() => setZoom(zoom - 0.1)}>
            <Minus size={13} />
          </IconButton>
          <button
            type="button"
            title="Reset zoom"
            onClick={() => setZoom(0.5)}
            className="w-10 text-center tabular-nums text-fg"
          >
            {Math.round(zoom * 100)}%
          </button>
          <IconButton label="Zoom in" onClick={() => setZoom(zoom + 0.1)}>
            <Plus size={13} />
          </IconButton>
        </div>
        <button
          type="button"
          disabled
          title="Preview needs the engine (Phase 1)"
          className="flex h-7 items-center gap-1.5 rounded-control bg-accent px-3 font-semibold text-white disabled:opacity-40"
        >
          <Play size={11} fill="currentColor" />
          Preview
        </button>
      </div>
    </header>
  );
}

/** Insert tools arrive with drag and drop in Phase 1; shown now so the layout is settled. */
function ToolButton({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <button
      type="button"
      disabled
      title={`${label} (Phase 1)`}
      className="flex h-8 items-center gap-1.5 rounded-control px-2 font-medium text-fg-3"
    >
      {icon}
      {label}
    </button>
  );
}
