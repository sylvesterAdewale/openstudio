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
export function installedVersion(root: string, name: string): string | undefined {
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

/**
 * Whether the project asks for a package itself, in its package.json or in one above it (a
 * monorepo's). Installed is not enough: npm also puts other packages' dependencies in the top
 * node_modules, and those go away when the package that brought them does.
 */
function declared(root: string, name: string): boolean {
  let manifests = 0;
  for (let dir = path.resolve(root); ; dir = path.dirname(dir)) {
    try {
      const manifest = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')) as Record<
        string,
        Record<string, string> | undefined
      >;
      manifests++;
      const groups = ['dependencies', 'devDependencies', 'optionalDependencies'];
      if (groups.some((group) => manifest[group]?.[name] !== undefined)) return true;
    } catch {
      // No readable package.json in this folder.
    }
    if (existsSync(path.join(dir, '.git')) || path.dirname(dir) === dir) return manifests === 0;
  }
}

export function missingPackages(root: string, packages: Record<string, string>): Missing[] {
  return Object.entries(packages).flatMap(([name, need]) => {
    const have = installedVersion(root, name);
    const own = declared(root, name);
    if (have && own && atLeast(have, need)) return [];
    return [{ name, need, ...(have && own ? { have } : {}) }];
  });
}

const LOCKFILES = [
  ['pnpm-lock.yaml', 'pnpm add'],
  ['yarn.lock', 'yarn add'],
  ['bun.lockb', 'bun add'],
  ['bun.lock', 'bun add'],
  ['package-lock.json', 'npm install'],
] as const;

/**
 * The install command in the project's own package manager, from its lockfile. An app inside
 * a monorepo has its lockfile in a folder above, so the nearest one counts.
 */
export function installCommand(root: string, names: string[], dev = false): string {
  const list = names.join(' ');
  for (let dir = path.resolve(root); ; dir = path.dirname(dir)) {
    const found = LOCKFILES.find(([file]) => existsSync(path.join(dir, file)));
    if (found) return `${found[1]}${dev ? ' -D' : ''} ${list}`;
    // A repository's top folder is as far as a project goes.
    if (existsSync(path.join(dir, '.git')) || path.dirname(dir) === dir) {
      return `npm install${dev ? ' -D' : ''} ${list}`;
    }
  }
}
