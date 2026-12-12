'use client';

import { useState, type ReactNode } from 'react';

/**
 * One card on the features page: the component's name, what it does, and the component
 * itself, live. Replay mounts it again, so an entrance plays once more.
 */
export function Demo({
  name,
  note,
  wide = false,
  tall = false,
  children,
}: {
  name: string;
  note: string;
  wide?: boolean;
  tall?: boolean;
  children: ReactNode;
}) {
  const [run, setRun] = useState(0);
  return (
    <article
      className={`flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white ${wide ? 'md:col-span-2' : ''}`}
    >
      <header className="flex items-start justify-between gap-4 border-b border-zinc-100 px-5 py-3">
        <div>
          <h3 className="text-sm font-semibold">{name}</h3>
          <p className="text-xs text-zinc-500">{note}</p>
        </div>
        <button
          type="button"
          onClick={() => setRun((n) => n + 1)}
          className="shrink-0 rounded-full border border-zinc-200 px-3 py-1 text-xs text-zinc-600 hover:bg-zinc-50"
        >
          Replay
        </button>
      </header>
      <div
        key={run}
        className={`flex flex-1 items-center justify-center p-8 ${tall ? 'h-[28rem] items-start overflow-y-auto' : 'min-h-64'}`}
      >
        {children}
      </div>
    </article>
  );
}
