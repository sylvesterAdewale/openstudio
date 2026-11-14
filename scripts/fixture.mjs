// Gives a check script its own throwaway copy of examples/fixture-next.
//
// The checks start dev servers, run builds and edit source files. Doing that in the real
// example app would collide with a `pnpm dev` session (Next allows one dev server per
// folder, and a build deletes `.next` under it) and would rewrite files someone may be
// editing in the studio. The copy lives in .tmp-check/, which git ignores.
import { cpSync, existsSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(repo, 'examples', 'fixture-next');

/** Copies the example app to `.tmp-check/<name>` and returns that folder. */
export function prepareFixture(name) {
  const target = path.join(repo, '.tmp-check', name);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  cpSync(source, target, {
    recursive: true,
    filter: (file) => {
      const base = path.basename(file);
      return base !== 'node_modules' && base !== '.next' && base !== 'next-env.d.ts';
    },
  });
  // Dependencies are shared with the real app through a link, not copied.
  const modules = path.join(source, 'node_modules');
  if (!existsSync(modules))
    throw new Error('Run `pnpm install` first: the example app has no node_modules');
  symlinkSync(modules, path.join(target, 'node_modules'), 'junction');
  return target;
}
