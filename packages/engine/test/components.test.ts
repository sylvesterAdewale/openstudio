import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { NodeRef } from '@openstudio/core';
import { findByPath, parseSource } from '@openstudio/next';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { Project } from '../src/index.js';

/** The project's own components, listed and inserted from the Insert menu (task C.4). */

let root: string;
let project: Project;
const read = (file: string) => readFile(path.join(root, file), 'utf8');
const write = async (file: string, code: string) => {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true });
  await writeFile(path.join(root, file), code);
};
const PAGE = [
  "import Link from 'next/link';",
  '',
  'export default function Page() {',
  '  return (',
  '    <main className="p-8">',
  '      <h1>Hi</h1>',
  '    </main>',
  '  );',
  '}',
  '',
].join('\n');

const mainRef = async (file = 'app/page.tsx'): Promise<NodeRef> => {
  const tree = parseSource(file, await read(file));
  const main = findByPath(tree, [0, 0])!;
  return {
    fileId: tree.fileId,
    start: main.range.start,
    jsxPath: main.jsxPath,
    contentHash: tree.contentHash,
  };
};
const add = async (file: string, exported: string) =>
  project.applyOp('1', {
    kind: 'addComponent',
    parent: await mainRef(),
    index: 0,
    file,
    export: exported,
  });

beforeEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = await mkdtemp(path.join(os.tmpdir(), 'openstudio-components-'));
  await write('app/page.tsx', PAGE);
  await write('.prettierrc.json', '{ "singleQuote": true }\n');
  await write(
    'components/site-footer.tsx',
    'export function SiteFooter() {\n  return <footer className="p-8">Made with care</footer>;\n}\n',
  );
  await write(
    'components/Card.tsx',
    'export default function Card({ title, featured = false }: { title: string; featured?: boolean }) {\n  return <div>{title}</div>;\n}\n',
  );
  await write(
    'components/ui/shell.tsx',
    "import type { ReactNode } from 'react';\n\nexport function Shell({ children }: { children: ReactNode }) {\n  return <div>{children}</div>;\n}\n\nexport const helper = 1;\n",
  );
  await write(
    'components/openstudio/ScrollEffect.tsx',
    'export function ScrollEffect() {\n  return null;\n}\n',
  );
  project = new Project(root);
  await project.scan();
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe("the project's own components (C.4)", () => {
  it('lists the components under components/, with what blocks an insert; not OpenStudio’s', async () => {
    expect(await project.projectComponents()).toEqual([
      { name: 'Card', export: 'default', file: 'components/Card.tsx' },
      { name: 'SiteFooter', export: 'SiteFooter', file: 'components/site-footer.tsx' },
      { name: 'Shell', export: 'Shell', file: 'components/ui/shell.tsx', blocked: 'children' },
    ]);
  });

  it('inserts a named export with its import, as one undo step', async () => {
    expect((await add('components/site-footer.tsx', 'SiteFooter')).type).toBe('applied');
    expect(await read('app/page.tsx')).toBe(
      PAGE.replace(
        "'next/link';\n",
        "'next/link';\nimport { SiteFooter } from '../components/site-footer';\n",
      ).replace('      <h1>', '      <SiteFooter />\n      <h1>'),
    );
    await project.undo('2');
    expect(await read('app/page.tsx')).toBe(PAGE);
  });

  it('inserts a default export, with a placeholder for each required prop', async () => {
    expect((await add('components/Card.tsx', 'default')).type).toBe('applied');
    const page = await read('app/page.tsx');
    expect(page).toContain("import Card from '../components/Card';");
    expect(page).toContain('<Card title="title" />');
  });

  it('refuses one whose required props only code can give', async () => {
    const reply = await add('components/ui/shell.tsx', 'Shell');
    expect(reply.type === 'rejected' && reply.message).toBe(
      'Shell needs its "children" prop, which can only be set in code',
    );
    expect(await read('app/page.tsx')).toBe(PAGE);
  });

  it('refuses a component inside itself', async () => {
    const tree = parseSource(
      'components/site-footer.tsx',
      await read('components/site-footer.tsx'),
    );
    const footer = findByPath(tree, [0, 0])!;
    const reply = await project.applyOp('1', {
      kind: 'addComponent',
      parent: {
        fileId: tree.fileId,
        start: footer.range.start,
        jsxPath: footer.jsxPath,
        contentHash: tree.contentHash,
      },
      index: 0,
      file: 'components/site-footer.tsx',
      export: 'SiteFooter',
    });
    expect(reply.type === 'rejected' && reply.message).toBe(
      'SiteFooter cannot be placed inside itself',
    );
  });
});

describe('Make component (C.5)', () => {
  const SOURCE = [
    "import Link from 'next/link';",
    "import { Counter } from '../components/Counter';",
    '',
    'export default function Page() {',
    '  return (',
    '    <main className="p-8">',
    '      <h1>',
    '        <Link href="/">Home</Link>',
    '      </h1>',
    '      <footer className="border-t p-8">',
    '        <Counter />',
    '        <Link href="/about">About</Link>',
    '      </footer>',
    '    </main>',
    '  );',
    '}',
    '',
  ].join('\n');
  const footerRef = async (): Promise<NodeRef> => {
    const tree = parseSource('app/page.tsx', await read('app/page.tsx'));
    const footer = findByPath(tree, [0, 0, 1])!;
    expect(footer.name).toBe('footer');
    return {
      fileId: tree.fileId,
      start: footer.range.start,
      jsxPath: footer.jsxPath,
      contentHash: tree.contentHash,
    };
  };

  beforeEach(async () => {
    await write(
      'components/Counter.tsx',
      'export function Counter() {\n  return <span>0</span>;\n}\n',
    );
    await write('app/page.tsx', SOURCE);
    project = new Project(root);
    await project.scan();
  });

  it('moves the element into components/<Name>.tsx with the imports it uses', async () => {
    const reply = await project.applyOp('1', {
      kind: 'extractComponent',
      target: await footerRef(),
      name: 'Banner',
    });
    expect(reply.type).toBe('applied');
    expect(await read('components/Banner.tsx')).toBe(
      [
        "import Link from 'next/link';",
        "import { Counter } from './Counter';",
        '',
        'export function Banner() {',
        '  return (',
        '    <footer className="border-t p-8">',
        '      <Counter />',
        '      <Link href="/about">About</Link>',
        '    </footer>',
        '  );',
        '}',
        '',
      ].join('\n'),
    );
    // The page keeps Link (its h1 still uses it) and drops Counter, used only in the footer.
    expect(await read('app/page.tsx')).toBe(
      SOURCE.replace(
        "import { Counter } from '../components/Counter';\n",
        "import { Banner } from '../components/Banner';\n",
      ).replace(
        '      <footer className="border-t p-8">\n        <Counter />\n        <Link href="/about">About</Link>\n      </footer>',
        '      <Banner />',
      ),
    );
    // One undo puts the page back; the new file stays, as library files do.
    await project.undo('2');
    expect(await read('app/page.tsx')).toBe(SOURCE);
    expect(await read('components/Banner.tsx')).toContain('export function Banner()');
  });

  it('then lists it with the other components, ready for any page', async () => {
    await project.applyOp('1', {
      kind: 'extractComponent',
      target: await footerRef(),
      name: 'Banner',
    });
    expect((await project.projectComponents()).map((c) => c.name)).toContain('Banner');
  });

  it('refuses a name already taken, by a file or in the page', async () => {
    await write('components/Banner.tsx', 'export const x = 1;\n');
    const taken = await project.applyOp('1', {
      kind: 'extractComponent',
      target: await footerRef(),
      name: 'Banner',
    });
    expect(taken.type === 'rejected' && taken.message).toBe(
      'components/Banner.tsx already exists. Choose another name',
    );
    const inPage = await project.applyOp('1', {
      kind: 'extractComponent',
      target: await footerRef(),
      name: 'Link',
    });
    expect(inPage.type === 'rejected' && inPage.message).toMatch(/already has a Link/);
    expect(await read('app/page.tsx')).toBe(SOURCE);
  });
});
