import type { Route } from '@openstudio/core';
import { File, Plus } from 'lucide-react';
import { useState } from 'react';
import { useStudio } from '../store.js';
import { Logo, Pill } from '../ui.js';

const STATUS_COPY = {
  offline: {
    title: 'Engine not connected',
    body: 'This page was opened without the engine. In the OpenStudio repo, run “pnpm dev” and open the link it prints.',
  },
  connecting: { title: 'Connecting…', body: 'Waiting for the engine.' },
  connected: { title: 'Connected', body: 'Edits are written straight to your files.' },
  disconnected: {
    title: 'Engine stopped',
    body: 'Start “openstudio dev” again and open the new link.',
  },
} as const;

/** Project home: a sidebar and a grid of the project's routes. Pick one to open the editor. */
export function Dashboard() {
  const status = useStudio((s) => s.status);
  const routes = useStudio((s) => s.routes);
  const copy = STATUS_COPY[status];
  const notice = useStudio((s) => s.notice);

  return (
    <div className="grid h-full grid-cols-[240px_1fr] bg-panel">
      <aside className="flex flex-col border-r border-line p-3">
        <div className="flex h-9 items-center gap-2.5 px-2">
          <Logo />
          <span className="truncate font-semibold">OpenStudio</span>
        </div>
        <nav className="mt-3 flex flex-col gap-0.5">
          <div className="flex h-8 items-center gap-2.5 rounded-control bg-control px-2.5 font-medium">
            <File size={14} />
            <span className="flex-1">Pages</span>
            <span className="text-fg-3 tabular-nums">{routes.length}</span>
          </div>
        </nav>
        <div className="mt-auto flex flex-col gap-2 rounded-card bg-control/60 p-3">
          <div className="flex items-center gap-2">
            <span
              className={`size-1.5 rounded-full ${status === 'connected' ? 'bg-emerald-400' : 'bg-warn'}`}
            />
            <span className="font-medium">{copy.title}</span>
          </div>
          <p className="text-fg-2">{copy.body}</p>
        </div>
      </aside>

      <main className="overflow-y-auto">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between bg-panel/90 px-8 backdrop-blur">
          <h1 className="text-[15px] font-semibold">Pages</h1>
          {status === 'connected' && <NewPage />}
        </header>
        {routes.length === 0 ? (
          <p className="px-8 text-fg-3">
            {status === 'connected' ? 'No pages found under app/.' : copy.body}
          </p>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-x-5 gap-y-7 px-8 pb-10 pt-2">
            {routes.map((route) => (
              <RouteCard key={route.path} route={route} />
            ))}
          </div>
        )}
      </main>
      {/* Messages from the engine, such as why a page could not be created. */}
      {notice && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 max-w-[60%] -translate-x-1/2 rounded-control bg-panel px-3 py-2 font-medium shadow-lg ring-1 ring-warn/40"
        >
          {notice}
        </div>
      )}
    </div>
  );
}

function RouteCard({ route }: { route: Route }) {
  const openRoute = useStudio((s) => s.openRoute);
  const dynamic = route.params.length > 0;
  return (
    <button
      type="button"
      onClick={() => void openRoute(route.path)}
      className="group flex flex-col gap-2.5 rounded-card text-left"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-card bg-white ring-1 ring-line transition group-hover:ring-fg-3 group-focus-visible:ring-accent">
        {dynamic ? (
          <div className="grid h-full place-items-center bg-control text-fg-3">Dynamic route</div>
        ) : (
          // A live, non-interactive miniature of the page itself.
          <iframe
            title={`${route.path} preview`}
            src={route.path}
            tabIndex={-1}
            loading="lazy"
            className="pointer-events-none h-[900px] w-[1440px] origin-top-left border-0"
            style={{ transform: 'scale(0.1875)' }}
          />
        )}
      </div>
      <div className="flex items-start justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <div className="truncate font-mono font-semibold">{route.path}</div>
          <div className="truncate font-mono text-[11px] text-fg-3">{route.file}</div>
        </div>
        {dynamic && <Pill>{route.params.join(', ')}</Pill>}
      </div>
    </button>
  );
}

/** Asks for a path, creates `app/<path>/page.tsx` and opens it. */
function NewPage() {
  const createPage = useStudio((s) => s.createPage);
  const [path, setPath] = useState<string | null>(null);
  if (path === null) {
    return (
      <button
        type="button"
        onClick={() => setPath('')}
        className="flex h-8 items-center gap-1.5 rounded-control bg-accent px-3 font-semibold text-on-accent"
      >
        <Plus size={14} strokeWidth={2.5} />
        New page
      </button>
    );
  }
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (path.trim() !== '') void createPage(path).then((ok) => ok && setPath(null));
      }}
    >
      <input
        autoFocus
        aria-label="New page path"
        placeholder="/pricing"
        value={path}
        onChange={(e) => setPath(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && setPath(null)}
        className="h-8 w-48 select-text rounded-control bg-control px-2.5 font-mono text-fg outline-none placeholder:text-fg-3 focus:outline focus:outline-accent"
      />
      <button
        type="submit"
        className="h-8 rounded-control bg-accent px-3 font-semibold text-on-accent"
      >
        Create
      </button>
    </form>
  );
}
