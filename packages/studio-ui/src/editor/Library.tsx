import { LIBRARY_CATEGORIES } from '@openstudio/core';
import { LIBRARY } from '@openstudio/ui';
import { useState } from 'react';
import { useStudio } from '../store.js';
import { PREVIEWS } from './previews.js';

/**
 * The Library tab of the Insert menu (task L.5): every OpenStudio UI library component, drawn
 * live from the same source file that is copied into the project. Hovering a card plays it
 * again; clicking adds it inside the selection.
 *
 * The thumbnails run in the studio window with the studio's own Motion. They are a picture of
 * the component, not the project's page; once added, the canvas shows the real thing.
 */

export function LibraryList({ onPick }: { onPick: () => void }) {
  const selection = useStudio((s) => s.selection);
  const run = useStudio((s) => s.run);
  // Grouped by category, in the library's order; the list scrolls inside the menu.
  const groups = LIBRARY_CATEGORIES.map((category) => ({
    category,
    entries: LIBRARY.filter((e) => e.category === category),
  })).filter((g) => g.entries.length > 0);
  return (
    <div className="-mr-1 flex max-h-[min(70vh,640px)] flex-col gap-2 overflow-y-auto pr-1">
      {groups.map(({ category, entries }) => (
        <section key={category} aria-label={CATEGORY_LABEL[category]}>
          <h3 className="px-1 pb-1 text-[11px] tracking-[0.08em] text-fg-3 uppercase">
            {CATEGORY_LABEL[category]}
          </h3>
          <div className="grid grid-cols-2 gap-1.5">
            {entries.map((entry) => (
              <button
                key={entry.id}
                type="button"
                disabled={!selection}
                aria-label={`Add ${entry.name}`}
                title={entry.description}
                onClick={() => {
                  onPick();
                  void run({ kind: 'addFromLibrary', id: entry.id });
                }}
                className="group flex flex-col gap-1 rounded-control p-1 text-left text-fg-2 enabled:hover:bg-control enabled:hover:text-fg disabled:opacity-40"
              >
                <Thumbnail id={entry.id} />
                <span className="truncate px-0.5">{entry.name}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

const CATEGORY_LABEL: Record<(typeof LIBRARY_CATEGORIES)[number], string> = {
  block: 'Blocks',
  text: 'Text',
  section: 'Sections',
  card: 'Cards',
  button: 'Buttons',
  media: 'Media',
  background: 'Backgrounds',
  loader: 'Loaders',
};

/** A live, scaled-down render of the component. It replays each time the pointer enters. */
function Thumbnail({ id }: { id: string }) {
  const [play, setPlay] = useState(0);
  const preview = PREVIEWS[id];
  return (
    <div
      data-library-thumbnail={id}
      onPointerEnter={() => setPlay((n) => n + 1)}
      className="relative h-20 w-full overflow-hidden rounded-control bg-zinc-950"
    >
      {/* Drawn at twice the size and scaled down, in a sans-serif like most sites use. */}
      <div
        key={play}
        className="absolute inset-0 flex w-[200%] origin-top-left scale-50 items-center justify-center p-4 h-[200%]"
        style={{ fontFamily: 'ui-sans-serif, system-ui, sans-serif' }}
      >
        {preview?.()}
      </div>
    </div>
  );
}
