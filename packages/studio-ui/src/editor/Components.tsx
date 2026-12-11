import type { ProjectComponent } from '@openstudio/core';
import { Component } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../engine.js';
import { useStudio } from '../store.js';

/**
 * The Components tab of the Insert menu (task C.4): the project's own components, from its
 * components/ folder, shadcn/ui and other installed ones included, grouped by folder.
 * Clicking one adds it inside the selection, with its import. Read each time the tab opens,
 * so a component made a moment ago is there.
 */
export function ComponentList({ onPick }: { onPick: () => void }) {
  const selection = useStudio((s) => s.selection);
  const run = useStudio((s) => s.run);
  const [components, setComponents] = useState<ProjectComponent[] | null>(null);
  useEffect(() => {
    let live = true;
    api.components().then(
      (list) => live && setComponents(list),
      () => live && setComponents([]),
    );
    return () => {
      live = false;
    };
  }, []);

  if (components === null) return <p className="px-2 py-1 text-fg-3">Loading…</p>;
  if (components.length === 0) {
    return (
      <p className="px-2 py-1 text-fg-3">
        No components yet. Select an element and use Make component, or add one from Library.
      </p>
    );
  }
  const folders = new Map<string, ProjectComponent[]>();
  for (const c of components) {
    const folder = c.file.slice(0, c.file.lastIndexOf('/'));
    folders.set(folder, [...(folders.get(folder) ?? []), c]);
  }
  return (
    <div className="-mr-1 flex max-h-[min(70vh,640px)] flex-col gap-2 overflow-y-auto pr-1">
      {[...folders].map(([folder, list]) => (
        <section key={folder} aria-label={folder}>
          <h3 className="px-1 pb-1 text-[11px] tracking-[0.08em] text-fg-3">{folder}/</h3>
          {list.map((c) => (
            <button
              key={`${c.file}#${c.export}`}
              type="button"
              disabled={!selection || c.blocked !== undefined}
              aria-label={`Add ${c.name}`}
              title={
                c.blocked
                  ? `Needs its "${c.blocked}" prop, which can only be set in code`
                  : `${c.file}`
              }
              onClick={() => {
                onPick();
                void run({ kind: 'addComponent', file: c.file, export: c.export });
              }}
              className="flex h-8 w-full items-center gap-2 rounded-control px-2 text-left text-fg-2 enabled:hover:bg-control enabled:hover:text-fg disabled:opacity-40"
            >
              <Component size={12} className="shrink-0 text-fg-3" />
              <span className="truncate">{c.name}</span>
              <span className="ml-auto truncate text-fg-3">
                {c.blocked ? `needs ${c.blocked}` : c.file.split('/').at(-1)}
              </span>
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}
