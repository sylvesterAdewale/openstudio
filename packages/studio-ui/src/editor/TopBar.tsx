import { useStudio, type Breakpoint } from '../store.js';
import { cx } from '../ui.js';
import { CommitButton } from './Commit.js';

const BREAKPOINTS: { id: Breakpoint; label: string; width: number }[] = [
  { id: 'desktop', label: 'Desktop', width: 1440 },
  { id: 'tablet', label: 'Tablet', width: 768 },
  { id: 'phone', label: 'Phone', width: 390 },
];

/** Window dots and file path; the frame switch; live status, Preview and Commit. */
export function TopBar() {
  const route = useStudio((s) => s.route);
  const routes = useStudio((s) => s.routes);
  const status = useStudio((s) => s.status);
  const project = useStudio((s) => s.projectName);
  const closeRoute = useStudio((s) => s.closeRoute);
  const breakpoint = useStudio((s) => s.breakpoint);
  const setBreakpoint = useStudio((s) => s.setBreakpoint);
  const file = routes.find((r) => r.path === route)?.file ?? '';
  const crumbs = [project, ...file.split('/')].filter(Boolean);

  return (
    <header className="grid grid-cols-[1fr_auto_1fr] items-center border-b border-line px-5">
      <div className="flex min-w-0 items-center gap-5">
        <button
          type="button"
          onClick={closeRoute}
          title="All pages"
          aria-label="All pages"
          className="group flex gap-2 py-2"
        >
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="size-2.5 rounded-full bg-control-active transition-colors group-hover:bg-fg-3"
            />
          ))}
        </button>
        <span className="truncate text-fg-2" title={file}>
          {crumbs.join(' / ')}
        </span>
      </div>

      <div
        role="radiogroup"
        aria-label="Frame"
        className="flex rounded-card border border-line bg-panel p-1"
      >
        {BREAKPOINTS.map((b) => (
          <button
            key={b.id}
            type="button"
            role="radio"
            aria-checked={breakpoint === b.id}
            title={`${b.label} · ${b.width}px`}
            onClick={() => setBreakpoint(b.id)}
            className={cx(
              'h-6 rounded-control px-3 transition-colors',
              breakpoint === b.id ? 'bg-control-active text-fg' : 'text-fg-2 hover:text-fg',
            )}
          >
            {b.label}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-end gap-3">
        {status === 'connected' ? (
          <span className="flex items-center gap-2 text-accent">
            <span className="size-1.5 rounded-full bg-accent" />
            Live · {location.host}
          </span>
        ) : (
          <span className="flex items-center gap-2 text-warn" role="status">
            <span className="size-1.5 rounded-full bg-warn" />
            Engine {status}
          </span>
        )}
        <button
          type="button"
          disabled={route === null}
          onClick={() => route && window.open(route, '_blank', 'noopener')}
          title="Open this page in a new tab, as it runs"
          className="h-7 rounded-control border border-line bg-control px-2.5 text-fg hover:bg-control-hover"
        >
          Preview
        </button>
        <CommitButton />
      </div>
    </header>
  );
}
