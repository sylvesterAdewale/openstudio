// Gives a check script its own throwaway copy of the reference app, scripts/check-app.
//
// The checks start dev servers, run builds and edit source files. Doing that in the real
// example app would collide with a `pnpm dev` session (Next allows one dev server per
// folder, and a build deletes `.next` under it) and would rewrite files someone may be
// editing in the studio. The copy lives in .tmp-check/, which git ignores.
//
// The reference app is a frozen copy of the example app as the checks expect it. It is not
// examples/fixture-next itself: that is the app people try the studio on, and they edit and
// even commit it (2026-11-22). The checks must never depend on those edits. It reuses the
// example app's installed packages. The copy is made from the committed reference (plus
// anything staged), never from unstaged work.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixture = 'scripts/check-app';
const source = path.join(repo, fixture);
/** Where the installed packages are: the example app's, shared through a link. */
const installed = path.join(repo, 'examples/fixture-next/node_modules');

const git = (args, options = {}) =>
  execFileSync('git', args, { cwd: repo, maxBuffer: 64 * 1024 * 1024, ...options });

/** Copies the example app to `.tmp-check/<name>` and returns that folder. */
export function prepareFixture(name) {
  const target = path.join(repo, '.tmp-check', name);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });

  let tracked;
  try {
    // The index: committed files plus anything staged, never unstaged or untracked work.
    tracked = git(['ls-files', '-z', '--', fixture], { encoding: 'utf8' })
      .split('\0')
      .filter(Boolean);
  } catch {
    tracked = undefined; // not a git checkout (a tarball, say): fall back to a plain copy
  }
  if (tracked && tracked.length > 0) {
    for (const file of tracked) {
      const to = path.join(target, path.relative(fixture, file));
      mkdirSync(path.dirname(to), { recursive: true });
      writeFileSync(to, git(['show', `:${file}`]));
    }
  } else {
    cpSync(source, target, {
      recursive: true,
      filter: (file) => !['node_modules', '.next', 'next-env.d.ts'].includes(path.basename(file)),
    });
  }

  // Dependencies are shared with the real app through a link, not copied.
  const modules = installed;
  if (!existsSync(modules)) {
    throw new Error('Run `pnpm install` first: the example app has no node_modules');
  }
  symlinkSync(modules, path.join(target, 'node_modules'), 'junction');
  return target;
}
