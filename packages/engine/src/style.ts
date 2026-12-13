import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Options } from 'prettier';
import { hashContent } from '@openstudio/next';

/**
 * Keeping code in the project's style (found by CI 2026-12-13).
 *
 * The rule: a file that is clean to the project's formatter before an edit is clean after it,
 * whatever the edit was. A clean file is a fixed point of the formatter, so formatting it
 * again only moves what the edit touched. A file that was not clean is never reformatted:
 * its layout is the owner's, and an edit must not rewrite it (ADR-001).
 */

type Prettier = Pick<typeof import('prettier'), 'format' | 'resolveConfig' | 'resolveConfigFile'>;

const loaded = new Map<string, Promise<Prettier>>();

/** The project's own Prettier, so the result is what its CI expects; ours if it has none. */
function prettierFor(root: string): Promise<Prettier> {
  let found = loaded.get(root);
  if (!found) {
    found = (async () => {
      try {
        const entry = createRequire(path.join(root, 'package.json')).resolve('prettier');
        const module = (await import(pathToFileURL(entry).href)) as Partial<Prettier> & {
          default?: Prettier;
        };
        const own = module.default?.format ? module.default : module;
        if (own.format && own.resolveConfig && own.resolveConfigFile) return own as Prettier;
      } catch {
        // Not installed there.
      }
      return import('prettier');
    })();
    loaded.set(root, found);
  }
  return found;
}

/** Plugins are named in the config as seen from the project, not from this package. */
function located(root: string, plugins: Options['plugins']): Options['plugins'] {
  const resolve = createRequire(path.join(root, 'package.json')).resolve;
  return plugins?.map((plugin) => {
    if (typeof plugin !== 'string' || path.isAbsolute(plugin)) return plugin;
    try {
      return resolve(plugin);
    } catch {
      return plugin;
    }
  });
}

/** What a project with no Prettier config writes, read from its own code. */
function habits(sample: string, fallback: string): Options {
  const bare = (text: string) => text.replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  // A file with no import says nothing about quotes or semicolons: the project's layout does.
  const code = /^import\b/m.test(bare(sample))
    ? bare(sample)
    : `${bare(sample)}\n${bare(fallback)}`;
  const quote = /\bfrom\s*(['"])/.exec(code)?.[1] ?? /^\s*(?:import\s*)?(['"])/m.exec(code)?.[1];
  const imports = code.match(/^import\b.*$/gm) ?? [];
  return {
    ...(quote === "'" ? { singleQuote: true } : {}),
    ...(imports.length > 0 && imports.every((l) => /['"]\s*$/.test(l)) ? { semi: false } : {}),
    ...(/^\t/m.test(code) ? { useTabs: true } : {}),
  };
}

type Config = { config: Options; configured: boolean };
const configs = new Map<string, { at: number; found: Promise<Config> }>();

/**
 * The file's Prettier config. Looking it up walks the folders above and takes longer than
 * formatting, so it is kept for a few seconds: long enough for a burst of edits, short
 * enough that a config changed while the studio is open is soon followed.
 */
function configOf(prettier: Prettier, filepath: string): Promise<Config> {
  const known = configs.get(filepath);
  if (known && performance.now() - known.at < 5000) return known.found;
  const found = Promise.all([
    prettier.resolveConfig(filepath, { editorconfig: true, useCache: false }),
    prettier.resolveConfigFile(filepath),
  ]).then(([config, file]) => ({ config: config ?? {}, configured: file !== null }));
  configs.set(filepath, { at: performance.now(), found });
  return found;
}

/** The options a file is formatted with, and whether they come from a Prettier config. */
export async function styleOf(
  root: string,
  file: string,
  sample = '',
  fallback = '',
): Promise<{ options: Options; configured: boolean }> {
  const filepath = path.join(root, file);
  try {
    const prettier = await prettierFor(root);
    const { config, configured } = await configOf(prettier, filepath);
    const options: Options = {
      ...(configured ? {} : habits(sample, fallback)),
      ...config,
      filepath,
    };
    if (options.plugins) options.plugins = located(root, options.plugins)!;
    return { options, configured };
  } catch {
    return { options: { ...habits(sample, fallback), filepath }, configured: false };
  }
}

async function format(root: string, code: string, options: Options): Promise<string | undefined> {
  const prettier = await prettierFor(root);
  // A plugin that cannot be loaded here (it sorts classes or imports, mostly) is left out.
  for (const attempt of options.plugins?.length
    ? [options, { ...options, plugins: [] }]
    : [options]) {
    try {
      return await prettier.format(code, attempt);
    } catch {
      // Tried without plugins next, then given up on.
    }
  }
  return undefined;
}

/** A new file in the project's style. `sample` is code of the project's own to go by. */
export async function formatNew(
  root: string,
  file: string,
  source: string,
  sample = '',
): Promise<string> {
  const { options } = await styleOf(root, file, sample);
  // Unformatted is still correct code.
  return (await format(root, source, options)) ?? source;
}

/** Contents known to be clean, with the options they are clean under. One entry per file. */
const clean = new Map<string, string>();
const keyOf = (code: string, options: Options) => `${hashContent(code)} ${JSON.stringify(options)}`;

/** `after`, formatted if `before` was clean and left as it is if not. */
export async function keepClean(
  root: string,
  file: string,
  before: string,
  after: string,
  sample = '',
): Promise<string> {
  if (before === after) return after;
  const { options, configured } = await styleOf(root, file, before, sample);
  // Line ends belong to the checkout (Git rewrites them on Windows), not to the style.
  options.endOfLine = 'auto';
  // Without a config the line width is unknown: the first common one the file is clean at.
  const widths = configured || options.printWidth ? [options.printWidth] : [80, 100, 120];
  const id = path.join(root, file);
  for (const printWidth of widths) {
    const tried: Options = printWidth ? { ...options, printWidth } : options;
    const known = clean.get(id) === keyOf(before, tried);
    if (!known && (await format(root, before, tried)) !== before) continue;
    const result = await format(root, after, tried);
    if (result === undefined) return after;
    clean.set(id, keyOf(result, tried));
    return result;
  }
  return after;
}
