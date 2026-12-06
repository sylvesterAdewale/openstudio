import { LibraryEntrySchema, type LibraryEntry } from '@openstudio/core';

/**
 * The OpenStudio UI library (Phase 2.5). Each component is a plain source file in
 * `components/`, copied as it is into a project's `components/ui/`. This package is used by
 * the engine and the studio (for live thumbnails); a project never imports it, and the files import nothing from OpenStudio.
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
