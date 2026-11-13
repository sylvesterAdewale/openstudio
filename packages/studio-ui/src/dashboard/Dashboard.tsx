import { Component, File, Plus, Search, Settings, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { PROJECT, ROUTES, countNodes, type MockRoute } from '../mock/project.js';
import { useStudio } from '../store.js';
import { cx, Logo, Pill } from '../ui.js';

/** Project home: a sidebar and a grid of the project's routes. Pick one to open the editor. */
export function Dashboard() {
  return (
    <div className="grid h-full grid-cols-[240px_1fr] bg-panel">
      <aside className="flex flex-col border-r border-line p-3">
        <div className="flex h-9 items-center gap-2.5 px-2">
          <Logo />
          <div className="min-w-0">
            <div className="truncate font-semibold">{PROJECT.name}</div>
          </div>
        </div>

        <label className="mt-3 flex h-8 items-center gap-2 rounded-control bg-control px-2.5 text-fg-3 focus-within:outline focus-within:outline-accent">
          <Search size={14} />
          <input
            placeholder="Search…"
            aria-label="Search"
            className="w-full bg-transparent text-fg outline-none placeholder:text-fg-3"
          />
        </label>

        <nav className="mt-3 flex flex-col gap-0.5">
          <NavItem icon={<File size={14} />} label="Pages" count={ROUTES.length} active />
          <NavItem icon={<Component size={14} />} label="Components" />
          <NavItem icon={<Sparkles size={14} />} label="Presets" />
          <NavItem icon={<Settings size={14} />} label="Settings" />
        </nav>

        <div className="mt-auto flex flex-col gap-2 rounded-card bg-control/60 p-3">
          <div className="flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-warn" />
            <span className="font-medium">Engine not connected</span>
          </div>
          <p className="text-fg-2">Showing a sample project. Edits are not written to disk yet.</p>
        </div>
      </aside>

      <main className="overflow-y-auto">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between bg-panel/90 px-8 backdrop-blur">
          <div className="flex items-baseline gap-3">
            <h1 className="text-[15px] font-semibold">Pages</h1>
            <span className="text-fg-3">{PROJECT.stack}</span>
          </div>
          <button
            type="button"
            disabled
            title="Creating pages needs the engine (Phase 1)"
            className="flex h-8 items-center gap-1.5 rounded-control bg-accent px-3 font-semibold text-white disabled:opacity-40"
          >
            <Plus size={14} strokeWidth={2.5} />
            New page
          </button>
        </header>

        <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-x-5 gap-y-7 px-8 pb-10 pt-2">
          {ROUTES.map((route) => (
            <RouteCard key={route.path} route={route} />
          ))}
        </div>
      </main>
    </div>
  );
}

function NavItem({
  icon,
  label,
  count,
  active,
}: {
  icon: ReactNode;
  label: string;
  count?: number;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      disabled={!active}
      title={active ? undefined : 'Not built yet'}
      className={cx(
        'flex h-8 items-center gap-2.5 rounded-control px-2.5 text-left font-medium',
        active ? 'bg-control text-fg' : 'text-fg-3',
      )}
    >
      {icon}
      <span className="flex-1">{label}</span>
      {count !== undefined && <span className="text-fg-3 tabular-nums">{count}</span>}
    </button>
  );
}

function RouteCard({ route }: { route: MockRoute }) {
  const openRoute = useStudio((s) => s.openRoute);
  return (
    <button
      type="button"
      onClick={() => openRoute(route.path)}
      className="group flex flex-col gap-2.5 rounded-card text-left"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-card bg-control ring-1 ring-line transition group-hover:ring-fg-3 group-focus-visible:ring-accent">
        <Thumbnail />
      </div>
      <div className="flex items-start justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <div className="truncate font-semibold">{route.name}</div>
          <div className="truncate font-mono text-[11px] text-fg-3">{route.file}</div>
        </div>
        <Pill>{route.path}</Pill>
      </div>
      <span className="sr-only">{countNodes()} layers</span>
    </button>
  );
}

/** A neutral wireframe, not a screenshot: real thumbnails need the running app. */
function Thumbnail() {
  return (
    <div className="absolute inset-x-6 top-5 flex h-full flex-col gap-2 rounded-t-lg bg-white/[0.06] p-3">
      <div className="flex items-center justify-between">
        <div className="h-1.5 w-8 rounded-full bg-white/25" />
        <div className="h-1.5 w-14 rounded-full bg-white/10" />
      </div>
      <div className="mt-3 h-2.5 w-3/4 self-center rounded-full bg-white/25" />
      <div className="h-1.5 w-1/2 self-center rounded-full bg-white/10" />
      <div className="mt-1 h-3 w-12 self-center rounded-full bg-accent/70" />
      <div className="mt-3 grid grid-cols-3 gap-1.5">
        <div className="h-10 rounded bg-white/[0.07]" />
        <div className="h-10 rounded bg-white/[0.07]" />
        <div className="h-10 rounded bg-white/[0.07]" />
      </div>
    </div>
  );
}
