import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * The npm packages a library component needs, checked against what the project has
 * installed (task L.12). A component added without them would leave a page that does not
 * build, so the add is refused with the command that fixes it.
 */

export type Missing = { name: string; need: string; have?: string };

/**
 * The installed version of a package as the project's bundler finds it: in node_modules
 * of the project folder or a folder above it. Not through Node's resolver, which also
 * looks in NODE_PATH (pnpm sets it for the processes it runs) where the bundler does not.
 */
function installedVersion(root: string, name: string): string | undefined {
  for (let dir = path.resolve(root); ; dir = path.dirname(dir)) {
    const manifest = path.join(dir, 'node_modules', name, 'package.json');
    if (existsSync(manifest)) {
      try {
        const version = (JSON.parse(readFileSync(manifest, 'utf8')) as { version?: unknown })
          .version;
        return typeof version === 'string' ? version : undefined;
      } catch {
        return undefined;
      }
    }
    if (path.dirname(dir) === dir) return undefined;
  }
}

/** `a >= b` for x.y.z versions; anything after the numbers (a prerelease tag) is ignored. */
export function atLeast(a: string, b: string): boolean {
  const parse = (v: string) => (v.match(/^(\d+)\.(\d+)\.(\d+)/) ?? []).slice(1).map(Number);
  const [x, y] = [parse(a), parse(b)];
  for (let i = 0; i < 3; i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  }
  return true;
}

export function missingPackages(root: string, packages: Record<string, string>): Missing[] {
  return Object.entries(packages).flatMap(([name, need]) => {
    const have = installedVersion(root, name);
    if (have && atLeast(have, need)) return [];
    return [{ name, need, ...(have ? { have } : {}) }];
  });
}

/** The install command in the project's own package manager, from its lockfile. */
export function installCommand(root: string, names: string[]): string {
  const list = names.join(' ');
  if (existsSync(path.join(root, 'pnpm-lock.yaml'))) return `pnpm add ${list}`;
  if (existsSync(path.join(root, 'yarn.lock'))) return `yarn add ${list}`;
  if (existsSync(path.join(root, 'bun.lockb')) || existsSync(path.join(root, 'bun.lock'))) {
    return `bun add ${list}`;
  }
  return `npm install ${list}`;
}
