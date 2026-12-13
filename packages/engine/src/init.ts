import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Options } from 'prettier';
import {
  applySplices,
  isRejection,
  MOTION_MIN_VERSION,
  reject,
  type FileChange,
  type Rejection,
} from '@openstudio/core';
import {
  addProvider,
  configSnippet,
  newConfig,
  parseSource,
  patchConfig,
  PROVIDER_FILE,
  renameWithRetry,
  resolveWritable,
} from '@openstudio/next';
import { atLeast, installCommand, installedVersion, missingPackages } from './packages.js';
import { MOTION_PROVIDER_SOURCE, MOTION_PROVIDER_SOURCE_JS } from './provider-file.js';

/**
 * `openstudio init` (tasks 3.2 to 3.5): works out what to change in an existing app, as whole
 * file changes the CLI shows as a diff. Nothing is written until `writeChanges`.
 */

/** `turbopack` became a top-level key of next.config in this version. */
export const NEXT_MIN_VERSION = '15.3.0';
/** The newest major OpenStudio is tested with. A newer one gets a note, not a refusal. */
const NEXT_TESTED_MAJOR = 16;

export type InitPlan = {
  changes: FileChange[];
  /** Commands that install what is missing. They run before any file is written. */
  install: string[];
  /** Things the user should know: what was skipped, and what to do about it. */
  notes: string[];
};
/** `snippet` is what to paste when the config could not be patched. */
export type InitRefused = Rejection & { snippet?: string };

export async function planInit(root: string): Promise<InitPlan | InitRefused> {
  const unsupported = (message: string) => reject('unsupported', message);
  const has = (file: string) => existsSync(path.join(root, file));
  const notes: string[] = [];

  if (!has('package.json')) {
    return unsupported(`No package.json in ${root}. Run this from your project folder.`);
  }
  const next = installedVersion(root, 'next');
  if (!next) {
    return unsupported(
      'Next.js is not installed here. Run this in a Next.js project, after installing its packages.',
    );
  }
  if (!atLeast(next, NEXT_MIN_VERSION)) {
    return unsupported(
      `This project uses Next.js ${next}. OpenStudio needs ${NEXT_MIN_VERSION} or newer.`,
    );
  }
  if (Number.parseInt(next, 10) > NEXT_TESTED_MAJOR) {
    notes.push(`OpenStudio has not been tested with Next.js ${next} yet.`);
  }
  // As Next does: a root app/ or pages/ wins, and src/ is then ignored.
  const base = has('app') || has('pages') ? '' : 'src/';
  if (!has(`${base}app`)) {
    return unsupported(
      has(`${base}pages`)
        ? 'This project uses the Pages Router. OpenStudio works with the App Router (an app/ folder).'
        : 'No app/ folder found. OpenStudio works with the Next.js App Router.',
    );
  }
  const tailwind = installedVersion(root, 'tailwindcss');
  if (!tailwind || !atLeast(tailwind, '3.0.0')) {
    return unsupported(
      tailwind
        ? `This project uses Tailwind ${tailwind}. OpenStudio needs version 3 or 4.`
        : 'Tailwind CSS is not installed here. OpenStudio writes Tailwind classes, so it needs version 3 or 4.',
    );
  }

  if (hasJsPage(path.join(root, base, 'app'))) {
    notes.push(
      'Some pages are .js files. OpenStudio edits .tsx and .jsx files only, so rename those pages to .jsx to edit them.',
    );
  }

  const typescript = has('tsconfig.json');
  const changes: FileChange[] = [];

  const config = await configChange(root, typescript);
  if (isRejection(config)) return config;
  if (config) changes.push(config);

  const layout = [`${base}app/layout.tsx`, `${base}app/layout.jsx`, `${base}app/layout.js`].find(
    has,
  );
  const provider = layout
    ? await layoutChanges(root, layout, base, typescript)
    : reject('unsupported', `There is no ${base}app/layout file`);
  if (isRejection(provider)) {
    notes.push(
      `${provider.message}. Animations will play for visitors who ask for reduced motion, unless you wrap the app in Motion's <MotionConfig reducedMotion="user">.`,
    );
  } else changes.push(...provider);

  const names = (packages: Record<string, string>) =>
    missingPackages(root, packages).map((p) => p.name);
  const runtime = names({ motion: MOTION_MIN_VERSION });
  const dev = names({ openstudio: '0.0.0', '@openstudio/next': '0.0.0' });
  return {
    changes,
    install: [
      ...(runtime.length ? [installCommand(root, runtime)] : []),
      ...(dev.length ? [installCommand(root, dev, true)] : []),
    ],
    notes,
  };
}

/** Whether any page or layout is a plain `.js` file, which the studio does not read. */
function hasJsPage(dir: string): boolean {
  return readdirSync(dir, { withFileTypes: true }).some((entry) =>
    entry.isDirectory()
      ? hasJsPage(path.join(dir, entry.name))
      : entry.name === 'page.js' || entry.name === 'layout.js',
  );
}

async function configChange(
  root: string,
  typescript: boolean,
): Promise<FileChange | undefined | InitRefused> {
  const names = ['next.config.js', 'next.config.mjs', 'next.config.ts', 'next.config.mts'];
  const file = names.find((name) => existsSync(path.join(root, name)));
  if (!file) {
    const fresh = newConfig(typescript);
    return {
      path: fresh.file,
      before: null,
      after: await format(root, fresh.file, fresh.code, ''),
    };
  }
  const before = await readFile(path.join(root, file), 'utf8');
  const splices = await patchConfig(file, before, (source) => format(root, file, source, before));
  if (isRejection(splices)) return { ...splices, snippet: configSnippet(file) };
  if (splices.length === 0) return undefined;
  return { path: file, before, after: applySplices(before, splices).code };
}

async function layoutChanges(
  root: string,
  layout: string,
  base: string,
  typescript: boolean,
): Promise<FileChange[] | Rejection> {
  const before = await readFile(path.join(root, layout), 'utf8');
  const tree = parseSource(layout, before);
  if (tree.syntaxError) return reject('would-not-parse', `${layout} has a syntax error`);
  const providerFile = `${base}${typescript ? PROVIDER_FILE : PROVIDER_FILE.replace(/\.tsx$/, '.jsx')}`;
  const { printWidth } = await styleOf(root, layout, before);
  const splices = addProvider(tree, providerFile, printWidth ?? 80);
  if (isRejection(splices)) return splices;
  if (splices.length === 0) return [];
  const changes: FileChange[] = [
    { path: layout, before, after: applySplices(before, splices).code },
  ];
  if (!existsSync(path.join(root, providerFile))) {
    const source = typescript ? MOTION_PROVIDER_SOURCE : MOTION_PROVIDER_SOURCE_JS;
    changes.push({ path: providerFile, before: null, after: source });
  }
  return changes;
}

/** The project's Prettier options; without any, the quotes the file already uses. */
async function styleOf(root: string, file: string, code: string): Promise<Options> {
  try {
    const prettier = await import('prettier');
    const config = await prettier.resolveConfig(path.join(root, file));
    if (config) return config;
  } catch {
    // An unreadable config is the project's to fix; the defaults still give working code.
  }
  return { singleQuote: (/['"]/.exec(code.replace(/\/\*[^]*?\*\//g, ''))?.[0] ?? "'") === "'" };
}

/** New code in the project's own style. Unformatted code still works, so errors are ignored. */
async function format(root: string, file: string, source: string, around: string) {
  try {
    const prettier = await import('prettier');
    const config = await styleOf(root, file, around);
    // The project's own plugins (sorting classes or imports) have nothing to do here.
    const filepath = path.join(root, file);
    return await prettier.format(source, { ...config, plugins: [], filepath });
  } catch {
    return source;
  }
}

/**
 * Writes every change or none. Each file must still be what the diff was made from, and
 * must parse afterwards; if a write fails, the files already written are put back.
 */
export async function writeChanges(
  root: string,
  changes: readonly FileChange[],
): Promise<Rejection | undefined> {
  const files: { full: string; before: string | null; after: string }[] = [];
  for (const { path: file, before, after } of changes) {
    const full = resolveWritable(root, file);
    if (typeof full !== 'string') return full;
    if (after === null) return reject('unsupported', `${file} would be deleted`);
    const current = existsSync(full) ? await readFile(full, 'utf8') : null;
    if (current !== before) {
      return reject('stale-target', `${file} changed in the meantime. Run the command again`);
    }
    const error = parseSource(file, after).syntaxError;
    if (error) return reject('would-not-parse', `The change would break ${file}: ${error}`);
    files.push({ full, before, after });
  }

  const written: typeof files = [];
  const madeDirs: string[] = [];
  try {
    for (const file of files) {
      const made = await mkdir(path.dirname(file.full), { recursive: true });
      if (made) madeDirs.push(made);
      await replace(file.full, file.after);
      written.push(file);
    }
  } catch (cause) {
    for (const { full, before } of written) {
      if (before === null) await rm(full, { force: true });
      else await replace(full, before);
    }
    // Only folders this call created, and only once nothing else is in them.
    for (const dir of madeDirs) if (isEmpty(dir)) await rm(dir, { recursive: true, force: true });
    throw cause;
  }
  return undefined;
}

/** True when a folder holds nothing but empty folders. */
function isEmpty(dir: string): boolean {
  return (
    existsSync(dir) &&
    readdirSync(dir, { withFileTypes: true }).every(
      (entry) => entry.isDirectory() && isEmpty(path.join(dir, entry.name)),
    )
  );
}

async function replace(full: string, code: string): Promise<void> {
  const temp = `${full}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    await writeFile(temp, code, 'utf8');
    await renameWithRetry(temp, full);
  } catch (cause) {
    await rm(temp, { force: true });
    throw cause;
  }
}
