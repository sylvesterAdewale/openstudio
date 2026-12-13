import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Animation, EditOp, NodeRef } from '@openstudio/core';
import { allNodes, parseSource, type NextNode } from '@openstudio/next';
import { LIBRARY } from '@openstudio/ui';
import * as prettier from 'prettier';
import { afterEach, describe, expect, it } from 'vitest';
import { Project } from '../src/index.js';

/**
 * Found by CI 2026-12-13, then widened on Raphael's request: code the studio writes must pass
 * the project's own formatter. Every kind of edit is made on every element of these pages, in
 * projects of different styles, and Prettier is asked about each result.
 */

const PAGES = {
  // Text beside expressions and elements, in and out of one line.
  mixed: `import Link from 'next/link';
import { Card } from '../components/Card';

const items = ['a', 'b'];

export default function Page() {
  const count = 1;
  return (
    <main className="flex flex-col gap-4 p-6">
      <button className="rounded border px-3 py-1" type="button">
        Clicked {count} times
      </button>
      <p>
        Some text with <strong>bold words</strong> and a <Link href="/about">link</Link>, then more.
      </p>
      <p>Short {count}</p>
      <Card title="One" />
      <Card title="Two">Inside</Card>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      {count > 0 && <em>Shown</em>}
      <img src="/a.png" alt="" />
      <div />
    </main>
  );
}
`,
  // No imports, and a root that fits on the return line.
  small: `export default function Page() {
  return <h1 className="text-4xl">Hello</h1>;
}
`,
};
const FILES = {
  'components/Card.tsx': `import type { ReactNode } from 'react';

export function Card({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded border p-4">
      {title}
      {children}
    </div>
  );
}
`,
  'app/layout.tsx': `import type { ReactNode } from 'react';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-full bg-white text-black antialiased">{children}</body>
    </html>
  );
}
`,
};

/** The styles: what the files are written in, and the config the project has, if any. */
const STYLES: Record<string, { options: prettier.Options; config?: string; crlf?: boolean }> = {
  'Prettier defaults, no config': { options: {} },
  'single quotes, no config': { options: { singleQuote: true } },
  'single quotes, width 100': {
    options: { singleQuote: true, printWidth: 100 },
    config: '{ "singleQuote": true, "printWidth": 100 }',
  },
  'tabs, no semicolons': {
    options: { useTabs: true, semi: false },
    config: '{ "useTabs": true, "semi": false }',
  },
  'Windows line ends': { options: {}, config: '{}', crlf: true },
};

const tween = { type: 'tween', duration: 0.6, ease: 'easeOut' } as const;
const long =
  'A much longer piece of text that will not fit on one line in any of these styles, at all';
const ANIMATIONS: Animation[] = [
  { trigger: 'appear', from: { opacity: 0, y: 24 }, to: { opacity: 1, y: 0 }, transition: tween },
  {
    trigger: 'inView',
    from: { opacity: 0 },
    to: { opacity: 1 },
    transition: tween,
    stagger: { each: 0.1 },
  } as Animation,
  { trigger: 'hover', to: { scale: 1.05 }, transition: tween },
  { trigger: 'scroll', from: { y: 40 }, to: { y: -40 } } as Animation,
];

let root = '';
afterEach(() => rm(root, { recursive: true, force: true }));
const read = (file: string) => readFile(path.join(root, file), 'utf8');

async function start(style: (typeof STYLES)[string], page: string): Promise<Project> {
  root = await mkdtemp(path.join(os.tmpdir(), 'openstudio-style-'));
  const put = async (file: string, text: string) => {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), text);
  };
  for (const [file, code] of Object.entries({ ...FILES, 'app/page.tsx': page })) {
    const text = await prettier.format(code, { ...style.options, parser: 'typescript' });
    await put(file, style.crlf ? text.replaceAll('\n', '\r\n') : text);
  }
  if (style.config) await put('.prettierrc', style.config);
  for (const [name, version] of [
    ['motion', '14.14.0'],
    ['clsx', '2.1.1'],
    ['tailwind-merge', '3.7.0'],
  ]) {
    await put(`node_modules/${name}/package.json`, JSON.stringify({ name, version }));
  }
  const project = new Project(root);
  await project.scan();
  return project;
}

/** Files that the project's formatter would change. */
async function unclean(options: prettier.Options): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    const full = path.join(entry.parentPath, entry.name);
    if (!/\.tsx?$/.test(entry.name) || full.includes('node_modules')) continue;
    const code = await readFile(full, 'utf8');
    const clean = await prettier.format(code, {
      ...options,
      parser: 'typescript',
      endOfLine: 'auto',
    });
    if (clean !== code) out.push(`${path.relative(root, full)}\n${code}`);
  }
  return out;
}

/** Every edit the studio can make on one element. */
function editsOn(node: NextNode, ref: NodeRef): EditOp[] {
  const target = ref;
  const last = node.slots.length;
  const box = { tag: 'div', classes: ['p-2'], text: 'New' };
  const ops = [
    { kind: 'insert', parent: ref, index: 0, node: box },
    { kind: 'insert', parent: ref, index: last, node: { ...box, text: long } },
    { kind: 'addComponent', parent: ref, index: last, file: 'components/Card.tsx', export: 'Card' },
    { kind: 'remove', target },
    { kind: 'duplicate', target },
    { kind: 'setText', target, text: long },
    { kind: 'setText', target, text: 'x' },
    {
      kind: 'setClasses',
      target,
      add: [
        'mx-auto',
        'max-w-5xl',
        'items-center',
        'justify-center',
        'tracking-tight',
        'shadow-lg',
      ],
      remove: [],
    },
    { kind: 'setProp', target, name: 'title', value: long },
    { kind: 'setProp', target, name: 'data-note', value: `it's` },
    { kind: 'removeProp', target, name: 'title' },
    { kind: 'wrap', targets: [target], with: { tag: 'div', classes: ['flex', 'gap-2'] } },
    { kind: 'extractComponent', target, name: 'Extracted' },
    ...ANIMATIONS.map((animation) => ({ kind: 'setAnimation', target, animation })),
    { kind: 'setAnimation', target, animation: ANIMATIONS[0], layer: true },
  ];
  return ops as EditOp[];
}

describe('every edit leaves a clean file clean', () => {
  for (const [name, style] of Object.entries(STYLES)) {
    for (const [pageName, page] of Object.entries(PAGES)) {
      it(`${name}: ${pageName}`, { timeout: 120_000 }, async () => {
        let project = await start(style, page);
        const original = await read('app/page.tsx');
        const tree = parseSource('app/page.tsx', original);
        const nodes = [...allNodes(tree)];
        expect(await unclean(style.options)).toEqual([]);
        const done: Record<string, number> = {};
        const bad: string[] = [];

        for (const node of nodes) {
          const ref: NodeRef = {
            fileId: tree.fileId,
            start: node.range.start,
            jsxPath: node.jsxPath,
            contentHash: tree.contentHash,
          };
          const ops = editsOn(node, ref);
          const sibling = nodes.find((n) => n.children.includes(node));
          if (sibling) {
            const parent = { ...ref, start: sibling.range.start, jsxPath: sibling.jsxPath };
            ops.push({ kind: 'move', target: ref, parent, index: 0 });
          }
          for (const op of ops) {
            const reply = await project.applyOp('1', op);
            const what = `${op.kind} on <${node.name}>`;
            if (reply.type === 'rejected') continue;
            done[op.kind] = (done[op.kind] ?? 0) + 1;
            for (const file of await unclean(style.options)) bad.push(`${what}: ${file}`);
            // The selection still points at real elements after the file was formatted.
            const after = parseSource('app/page.tsx', await read('app/page.tsx'));
            const starts = new Set([...allNodes(after)].map((n) => n.range.start));
            for (const { to } of reply.remapped) {
              if (to.fileId === after.fileId && !starts.has(to.start)) bad.push(`${what}: lost`);
            }
            // Undo is exact, and the next edit starts from the same page.
            while ((await project.undo('u')).type === 'applied');
            if ((await read('app/page.tsx')) !== original) bad.push(`${what}: undo`);
            if (op.kind === 'extractComponent' || bad.length > 0) {
              await rm(root, { recursive: true, force: true });
              project = await start(style, page);
            }
          }
        }
        expect(bad.slice(0, 3)).toEqual([]);
        // The sweep is worth nothing if the edits were refused.
        expect(Object.keys(done).length).toBeGreaterThanOrEqual(pageName === 'mixed' ? 12 : 8);
      });
    }

    it(`${name}: the library, new pages and presets`, { timeout: 120_000 }, async () => {
      const project = await start(style, PAGES.mixed);
      const bad: string[] = [];
      const check = async (what: string) => {
        for (const file of await unclean(style.options)) bad.push(`${what}: ${file}`);
      };
      for (const entry of LIBRARY) {
        const tree = parseSource('app/page.tsx', await read('app/page.tsx'));
        const main = [...allNodes(tree)].find((n) => n.name === 'main')!;
        const reply = await project.applyOp('1', {
          kind: 'addFromLibrary',
          parent: {
            fileId: tree.fileId,
            start: main.range.start,
            jsxPath: main.jsxPath,
            contentHash: tree.contentHash,
          },
          index: main.slots.length,
          id: entry.id,
        });
        expect(reply.type === 'rejected' && reply.message, entry.id).toBe(false);
      }
      await check('library');
      await project.applyOp('2', { kind: 'createRoute', path: '/a/long-new-page', layout: true });
      await check('createRoute');
      expect((await project.savePreset('3', 'Mine', ANIMATIONS[0]!)).type).toBe('applied');
      expect((await project.savePreset('4', 'Mine too', ANIMATIONS[2]!)).type).toBe('applied');
      await check('presets');
      expect(bad.slice(0, 3)).toEqual([]);
    });
  }
});

describe('a file that was not clean', () => {
  it('keeps its own layout everywhere but the edit', async () => {
    const project = await start({ options: {} }, PAGES.mixed);
    const messy = `export default function Page() {
    return <main>
        <h1   className='a'>Hi</h1>
        <p>Body</p>
    </main>
}
`;
    await writeFile(path.join(root, 'app/page.tsx'), messy);
    await project.onDiskChange('app/page.tsx');
    const tree = parseSource('app/page.tsx', messy);
    const p = [...allNodes(tree)].find((n) => n.name === 'p')!;
    const target = {
      fileId: tree.fileId,
      start: p.range.start,
      jsxPath: p.jsxPath,
      contentHash: tree.contentHash,
    };
    expect((await project.applyOp('1', { kind: 'setText', target, text: 'New' })).type).toBe(
      'applied',
    );
    expect(await read('app/page.tsx')).toBe(messy.replace('Body', 'New'));
  });
});
