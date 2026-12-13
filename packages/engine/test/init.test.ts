import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isRejection } from '@openstudio/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { planInit, writeChanges, type InitPlan } from '../src/index.js';

const LAYOUT = `import type { ReactNode } from 'react';
import './globals.css';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
`;
const CONFIG = `const nextConfig = {};\n\nexport default nextConfig;\n`;

let root: string;
const put = async (file: string, text: string) => {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true });
  await writeFile(path.join(root, file), text);
};
const read = (file: string) => readFile(path.join(root, file), 'utf8');
const installed = (name: string, version: string) =>
  put(`node_modules/${name}/package.json`, JSON.stringify({ name, version }));
const plan = async (): Promise<InitPlan> => {
  const result = await planInit(root);
  if (isRejection(result)) throw new Error(result.message);
  return result;
};
const refused = async () => {
  const result = await planInit(root);
  return isRejection(result) ? result : undefined;
};

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'openstudio-init-'));
  await put('package.json', '{}');
  await put('package-lock.json', '{}');
  await put('tsconfig.json', '{}');
  await put('next.config.mjs', CONFIG);
  await put('app/layout.tsx', LAYOUT);
  await installed('next', '16.4.6');
  await installed('tailwindcss', '4.3.5');
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe('planInit: what it refuses', () => {
  it.each([
    ['an old Next.js', () => installed('next', '14.2.3'), 'uses Next.js 14.2.3'],
    ['an old Tailwind', () => installed('tailwindcss', '2.2.0'), 'uses Tailwind 2.2.0'],
    [
      'no Tailwind',
      () => rm(path.join(root, 'node_modules/tailwindcss'), { recursive: true }),
      'not installed',
    ],
    [
      'no Next.js',
      () => rm(path.join(root, 'node_modules/next'), { recursive: true }),
      'not installed',
    ],
    [
      'the Pages Router',
      async () => {
        await rm(path.join(root, 'app'), { recursive: true });
        await put('pages/index.tsx', '');
      },
      'Pages Router',
    ],
    [
      'a root pages/ that hides src/app',
      async () => {
        await rm(path.join(root, 'app'), { recursive: true });
        await put('pages/index.tsx', '');
        await put('src/app/layout.tsx', LAYOUT);
      },
      'Pages Router',
    ],
    ['no package.json', () => rm(path.join(root, 'package.json')), 'No package.json'],
  ])('%s', async (_, change, why) => {
    await change();
    expect((await refused())?.message).toContain(why);
  });

  it('a config it cannot follow, with the snippet to paste', async () => {
    await put('next.config.mjs', 'export default async () => ({});\n');
    const result = await refused();
    expect(result?.message).toContain('is a function');
    expect(result?.snippet).toContain('@openstudio/next/loader');
  });
});

describe('planInit: what it changes', () => {
  it('wires the config, wraps the layout and adds the provider', async () => {
    const { changes, install, notes } = await plan();
    expect(changes.map((c) => [c.path, c.before === null])).toEqual([
      ['next.config.mjs', false],
      ['app/layout.tsx', false],
      ['components/openstudio/motion-provider.tsx', true],
    ]);
    expect(changes[1]!.after).toMatch(
      /<body>\n +<MotionProvider>\{children\}<\/MotionProvider>\n +<\/body>/,
    );
    expect(install).toEqual(['npm install motion', 'npm install -D openstudio @openstudio/next']);
    expect(notes).toEqual([]);
    // Planning only looks.
    expect(await read('next.config.mjs')).toBe(CONFIG);
  });

  it('has nothing left to do once applied', async () => {
    expect(await writeChanges(root, (await plan()).changes)).toBeUndefined();
    await installed('motion', '14.14.0');
    await installed('openstudio', '0.0.0');
    await installed('@openstudio/next', '0.0.0');
    const deps = { motion: '*', openstudio: '*', '@openstudio/next': '*' };
    await put('package.json', JSON.stringify({ dependencies: deps }));
    expect(await plan()).toEqual({ changes: [], install: [], notes: [] });
  });

  it('follows src/, plain JavaScript, and a monorepo lockfile above the app', async () => {
    const repo = root;
    await rm(path.join(repo, 'package-lock.json'));
    await put('pnpm-lock.yaml', '');
    root = path.join(repo, 'apps/web');
    await put('package.json', '{}');
    await put(
      'src/app/layout.jsx',
      LAYOUT.replace(/import type.*\n/, '').replace(/: \{ children: ReactNode \}/, ''),
    );
    const { changes, install } = await plan();
    root = repo;
    expect(changes.map((c) => c.path)).toEqual([
      'next.config.mjs',
      'src/app/layout.jsx',
      'src/components/openstudio/motion-provider.jsx',
    ]);
    expect(changes[1]!.after).toContain("'../components/openstudio/motion-provider'");
    expect(changes[2]!.after).not.toContain('ReactNode');
    expect(install[0]).toBe('pnpm add motion');
  });

  it('installs motion when it is only there because another package uses it', async () => {
    await installed('motion', '14.14.0');
    expect((await plan()).install).toContain('npm install motion');
    await put('package.json', JSON.stringify({ dependencies: { motion: '^14.0.0' } }));
    expect((await plan()).install).not.toContain('npm install motion');
  });

  it('follows the quotes of the config, and breaks a <body> line that gets too long', async () => {
    await put('next.config.mjs', CONFIG.replace('{}', '{ distDir: "out" }'));
    const body = '      <body className="min-h-full flex flex-col">{children}</body>';
    await put('app/layout.tsx', LAYOUT.replace('      <body>{children}</body>', body));
    const { changes } = await plan();
    expect(changes[0]!.after).toContain('const loader = "@openstudio/next/loader";');
    expect(changes[1]!.after).toContain(`      <body className="min-h-full flex flex-col">
        <MotionProvider>{children}</MotionProvider>
      </body>
`);
  });

  it('leaves a layout it cannot wrap alone, and says so', async () => {
    await put('app/layout.tsx', LAYOUT.replace('{children}</body>', '{wrap(children)}</body>'));
    const { changes, notes } = await plan();
    expect(changes.map((c) => c.path)).toEqual(['next.config.mjs']);
    expect(notes[0]).toContain('MotionConfig');
  });

  it('says when pages are .js files, which the studio does not edit', async () => {
    await put('app/about/page.js', '');
    expect((await plan()).notes[0]).toContain('.jsx');
  });
});

describe('writeChanges', () => {
  it('writes nothing when one file changed since the diff', async () => {
    const { changes } = await plan();
    await put('app/layout.tsx', `${LAYOUT}// edited\n`);
    expect((await writeChanges(root, changes))?.reason).toBe('stale-target');
    expect(await read('next.config.mjs')).toBe(CONFIG);
  });

  it('puts every file back when a later one cannot be written', async () => {
    const { changes } = await plan();
    // A file where the provider's folder should go.
    await put('components', 'in the way');
    await expect(writeChanges(root, changes)).rejects.toThrow();
    expect(await read('next.config.mjs')).toBe(CONFIG);
    expect(await read('app/layout.tsx')).toBe(LAYOUT);
    expect(existsSync(path.join(root, 'components/openstudio'))).toBe(false);
  });
});
