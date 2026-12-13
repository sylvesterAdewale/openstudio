import { readFileSync } from 'node:fs';
import { LIBRARY } from './index.js';

/** The source of a library component, exactly as it is written into a project (Node only). */
export function componentSource(id: string): string {
  if (!LIBRARY.some((e) => e.id === id && !e.inline))
    throw new Error(`No library component "${id}"`);
  return readFileSync(new URL(`../components/${id}.tsx`, import.meta.url), 'utf8');
}

/**
 * The `cn()` helper library components import from '@/lib/utils' (task L.13): written into
 * a project's lib/utils.ts when it has none, as shadcn/ui does.
 */
export function utilsSource(): string {
  return readFileSync(new URL('../lib/utils.ts', import.meta.url), 'utf8');
}
