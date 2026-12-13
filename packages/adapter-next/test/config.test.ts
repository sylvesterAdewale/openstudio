import { applySplices, isRejection } from '@openstudio/core';
import { afterEach, describe, expect, it } from 'vitest';
import { configSnippet, newConfig, patchConfig } from '../src/index.js';

const patch = async (file: string, code: string) => {
  const splices = await patchConfig(file, code);
  if (isRejection(splices)) throw new Error(splices.message);
  return applySplices(code, splices).code;
};
const refusal = async (file: string, code: string) => {
  const splices = await patchConfig(file, code);
  return isRejection(splices) ? splices.message : 'patched';
};

/** Runs a patched CommonJS config, as Next would load it. */
type Config = Record<string, unknown> & {
  turbopack?: { rules?: Record<string, unknown>; root?: string };
  webpack?: (config: unknown, context: unknown) => unknown;
};
const load = (code: string): Config => {
  const module = { exports: {} as Config };
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  new Function('module', 'process', code)(module, process);
  return module.exports;
};

afterEach(() => {
  delete process.env.OPENSTUDIO;
});

describe('patchConfig: where the config is wrapped', () => {
  it.each([
    ['an exported object', 'export default { a: 1 };', 'export default withOpenStudio({ a: 1 });'],
    [
      'a variable',
      "/** @type {import('next').NextConfig} */\nconst nextConfig = {};\n\nexport default nextConfig;",
      'export default withOpenStudio(nextConfig);',
    ],
    [
      'nested plugins',
      'const c = {};\nexport default withA(withB(c));',
      'export default withA(withB(withOpenStudio(c)));',
    ],
    [
      'a curried plugin',
      'const withMDX = createMDX({ options: {} });\nconst c = {};\nexport default withMDX(c);',
      'export default withMDX(withOpenStudio(c));',
    ],
    [
      'a plugin with options after the config',
      'const c = {};\nexport default withSentryConfig(c, { silent: true });',
      'withSentryConfig(withOpenStudio(c), { silent: true })',
    ],
    [
      'a variable holding a plugin call',
      'const c = withA({ a: 1 });\nexport default c;',
      'const c = withA(withOpenStudio({ a: 1 }));',
    ],
    [
      'CommonJS',
      'const c = {};\nmodule.exports = withA(c);',
      'module.exports = withA(withOpenStudio(c));',
    ],
  ])('%s', async (_, code, expected) => {
    expect(await patch('next.config.mjs', code)).toContain(expected);
  });

  it('keeps everything else, and puts the helper above the statement and its comment', async () => {
    const code = `// Our config.\n\nconst path = require('path');\n\n// The export.\nmodule.exports = { a: 1 };\n`;
    const out = await patch('next.config.js', code);
    expect(out.startsWith("// Our config.\n\nconst path = require('path');\n\n/**")).toBe(true);
    expect(out.endsWith('\n\n// The export.\nmodule.exports = withOpenStudio({ a: 1 });\n')).toBe(
      true,
    );
  });

  it('types the helper in TypeScript with the name the file already imports', async () => {
    const typed = await patch(
      'next.config.ts',
      `import type { NextConfig } from 'next';\nconst c: NextConfig = {};\nexport default c;`,
    );
    expect(typed).toContain('(config: NextConfig): NextConfig =>');
    const bare = await patch('next.config.ts', `export default {} satisfies object;`);
    expect(bare).toContain("(config: import('next').NextConfig)");
    expect(bare).toContain('export default withOpenStudio({}) satisfies object;');
  });

  it('keeps Windows line ends, and changes nothing the second time', async () => {
    const out = await patch('next.config.mjs', 'const c = {};\r\n\r\nexport default c;\r\n');
    expect(out.replaceAll('\r\n', '')).not.toContain('\n');
    expect(await patchConfig('next.config.mjs', out)).toEqual([]);
  });
});

describe('patchConfig: what it does not guess', () => {
  it.each([
    ['a function', 'export default async () => ({});', 'is a function'],
    ['a named function', 'function c() {}\nexport default c;', 'not an object'],
    ['an imported config', "import c from './c.mjs';\nexport default c;", 'not an object'],
    ['a reassigned config', 'let c = {};\nc = withA(c);\nexport default c;', 'is changed'],
    ['a list of plugins', 'export default withPlugins([a], {});', 'not a plain object'],
    [
      'a rule of its own for .tsx',
      "export default { turbopack: { rules: { '*.tsx': { loaders: ['x'] } } } };",
      'already has a Turbopack rule',
    ],
    ['no export', 'const c = {};', 'could not be found'],
    ['a syntax error', 'export default {', 'syntax error'],
  ])('%s', async (_, code, why) => {
    expect(await refusal('next.config.mjs', code)).toContain(why);
  });

  it('has a snippet to paste instead', () => {
    expect(configSnippet('next.config.ts')).toContain('@openstudio/next/loader');
  });
});

describe('the patched config, run', () => {
  const code = `const c = {
  turbopack: { root: '/x', rules: { '*.svg': { loaders: ['svg'] } } },
  webpack(config, context) { config.ran = context.dev; return config; },
};
module.exports = c;`;

  it('is the very same object in a normal build', async () => {
    const before = load(code);
    const after = load(await patch('next.config.js', code));
    expect(JSON.stringify(after)).toBe(JSON.stringify(before));
    expect(String(after.webpack)).toBe(String(before.webpack));
  });

  it('adds the loader under openstudio dev and keeps what was there', async () => {
    const patched = await patch('next.config.js', code);
    process.env.OPENSTUDIO = '1';
    const config = load(patched);
    const ours = { loaders: ['@openstudio/next/loader'] };
    expect(config.turbopack).toEqual({
      root: '/x',
      rules: { '*.svg': { loaders: ['svg'] }, '*.tsx': ours, '*.jsx': ours },
    });
    const webpack = { module: { rules: [{ old: true }] } };
    expect(config.webpack!(webpack, { dev: true })).toMatchObject({
      ran: true,
      module: { rules: [{ enforce: 'pre' }, { old: true }] },
    });
  });

  it('works for a project that had no config', () => {
    const { file, code: fresh } = newConfig(false);
    expect(file).toBe('next.config.mjs');
    process.env.OPENSTUDIO = '1';
    expect(load(fresh.replace('export default', 'module.exports =')).turbopack).toBeDefined();
  });
});
