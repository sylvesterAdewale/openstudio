import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PACKAGE_MANAGERS = ['npm', 'pnpm', 'yarn', 'bun'] as const;
export type PackageManager = (typeof PACKAGE_MANAGERS)[number];

const TEMPLATE = fileURLToPath(new URL('../template', import.meta.url));
/** Template files that hold `{{name}}` or `{{openstudio}}`. */
const WITH_PLACEHOLDERS = ['package.json', 'app/layout.tsx'];

/** The package manager this was started with: each one names itself in the user agent. */
export function packageManager(userAgent = process.env.npm_config_user_agent): PackageManager {
  const name = userAgent?.split('/')[0];
  return PACKAGE_MANAGERS.find((manager) => manager === name) ?? 'npm';
}

/** A folder name as a valid npm package name. */
export function packageName(folder: string): string {
  const name = folder
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[._-]+|[._-]+$/g, '');
  return name || 'my-site';
}

/** Why a site cannot be created in `dir`, or `undefined` when it can. */
export async function whyNot(dir: string): Promise<string | undefined> {
  if (!existsSync(dir)) return undefined;
  try {
    const taken = (await readdir(dir)).filter((name) => name !== '.git' && name !== '.DS_Store');
    return taken.length > 0 ? `${dir} is not empty (it has ${taken[0]})` : undefined;
  } catch {
    return `${dir} is a file`;
  }
}

/** Copies the template into `dir` and fills in the site's name and the OpenStudio version. */
export async function scaffold(dir: string, version: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  await cp(TEMPLATE, dir, { recursive: true });
  // npm leaves a file called .gitignore out of a published package.
  await rename(path.join(dir, '_gitignore'), path.join(dir, '.gitignore'));
  const name = packageName(path.basename(dir));
  for (const file of WITH_PLACEHOLDERS) {
    const full = path.join(dir, file);
    const text = await readFile(full, 'utf8');
    await writeFile(full, text.replaceAll('{{name}}', name).replaceAll('{{openstudio}}', version));
  }
}

/**
 * Makes the first commit, so the first visual edit is already a diff to review. Returns what
 * the user should know when it was not made.
 */
export function firstCommit(dir: string): string | undefined {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, stdio: 'pipe' });
  try {
    git('--version');
  } catch {
    return 'Git is not installed, so the site has no first commit.';
  }
  try {
    git('rev-parse', '--is-inside-work-tree');
    if (!existsSync(path.join(dir, '.git'))) {
      return 'This folder is inside a Git repository already, so nothing was committed.';
    }
  } catch {
    git('init');
  }
  try {
    git('add', '-A');
    git('commit', '-m', 'Start the site with OpenStudio');
    return undefined;
  } catch {
    return 'Git could not make the first commit. Set your name and email in Git, then commit.';
  }
}
