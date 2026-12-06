import { readFileSync } from 'node:fs';
import { LibraryEntrySchema, type LibraryEntry } from '@openstudio/core';

/**
 * The OpenStudio UI library (Phase 2.5). Each component is a plain source file in
 * `components/`, copied as it is into a project's `components/ui/`. This package is used by
 * the engine only; a project never imports it, and the files import nothing from OpenStudio.
 */
export const LIBRARY: readonly LibraryEntry[] = [
  {
    id: 'text-reveal',
    name: 'Text reveal',
    export: 'TextReveal',
    description: 'Words or letters rise and fade in one after another.',
    category: 'text',
    node: { tag: 'TextReveal' },
  },
].map((entry) => LibraryEntrySchema.parse(entry));

/** The source of a library component, exactly as it is written into a project. */
export function componentSource(id: string): string {
  if (!LIBRARY.some((e) => e.id === id)) throw new Error(`No library component "${id}"`);
  return readFileSync(new URL(`../components/${id}.tsx`, import.meta.url), 'utf8');
}
