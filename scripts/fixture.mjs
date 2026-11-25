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
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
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
  const motion = process.env.OPENSTUDIO_MOTION;
  if (!motion) {
    symlinkSync(modules, path.join(target, 'node_modules'), 'junction');
    return target;
  }
  // The Motion version matrix (task 2.27): the same app, with another version of Motion.
  // Every other package is linked from the example app; Motion and its own packages come
  // from a separate install, so the example app and the lockfile are never touched.
  const other = installMotion(motion);
  const own = path.join(target, 'node_modules');
  mkdirSync(own);
  const replaced = new Set(readdirSync(other).filter((n) => !n.startsWith('.')));
  for (const name of readdirSync(modules)) {
    if (name.startsWith('.') || replaced.has(name)) continue;
    symlinkSync(path.join(modules, name), path.join(own, name), 'junction');
  }
  for (const name of replaced) {
    // React must stay the app's one copy; Motion's install brings no React of its own.
    if (name === 'react' || name === 'react-dom') continue;
    symlinkSync(path.join(other, name), path.join(own, name), 'junction');
  }
  // A scoped folder (@types, …) from both sides would need merging; Motion has none.
  return target;
}

/** Installs `motion@version` once into `.tmp-check/motion/<version>`; returns its node_modules. */
function installMotion(version) {
  // Windows needs a shell to run npm, so the version must be a plain version or tag.
  if (!/^[A-Za-z0-9.^~-]+$/.test(version)) {
    throw new Error(`OPENSTUDIO_MOTION must be a version like 12.0.0 or a tag, not "${version}"`);
  }
  const dir = path.join(repo, '.tmp-check', 'motion', version);
  const modules = path.join(dir, 'node_modules');
  if (!existsSync(path.join(modules, 'motion', 'package.json'))) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'package.json'), '{ "private": true }\n');
    const npm = (args, options = {}) =>
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, {
        cwd: dir,
        shell: process.platform === 'win32',
        ...options,
      });
    // Motion's own packages (framer-motion, motion-dom, motion-utils) depend on each other
    // with ^ ranges, so a plain install of an old motion pulls today's newest of the rest, a
    // mix no one ever ran (it breaks motion/react-client). Install as on release day: every
    // package as it was a few hours after this version was published.
    const published = /^\d+\.\d+\.\d+$/.test(version)
      ? JSON.parse(npm(['view', 'motion', 'time', '--json'], { encoding: 'utf8' }))[version]
      : undefined;
    const before = published
      ? ['--before', new Date(Date.parse(published) + 6 * 3600 * 1000).toISOString()]
      : [];
    npm(
      [
        'install',
        `motion@${version}`,
        ...before,
        '--no-save',
        '--no-package-lock',
        '--omit=peer',
        '--ignore-scripts',
      ],
      { stdio: 'inherit' },
    );
  }
  const installedVersion = JSON.parse(
    readFileSync(path.join(modules, 'motion', 'package.json'), 'utf8'),
  ).version;
  console.log(`Using motion@${installedVersion} (OPENSTUDIO_MOTION=${version})`);
  return modules;
}
