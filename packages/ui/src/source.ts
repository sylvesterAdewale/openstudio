import { readFileSync } from 'node:fs';
import { LIBRARY } from './index.js';

/** The source of a library component, exactly as it is written into a project (Node only). */
export function componentSource(id: string): string {
  if (!LIBRARY.some((e) => e.id === id)) throw new Error(`No library component "${id}"`);
  return readFileSync(new URL(`../components/${id}.tsx`, import.meta.url), 'utf8');
}
