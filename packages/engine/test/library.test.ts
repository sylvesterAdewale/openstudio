import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { NodeRef } from '@openstudio/core';
import { findByPath, parseSource } from '@openstudio/next';
import { componentSource } from '@openstudio/ui/source';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { Project } from '../src/index.js';

/** Adding a component from the OpenStudio UI library (task L.4). */

let root: string;
let project: Project;
const read = (file: string) => readFile(path.join(root, file), 'utf8');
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

const mainRef = async (): Promise<NodeRef> => {
  const tree = parseSource('app/page.tsx', await read('app/page.tsx'));
  const main = findByPath(tree, [0, 0])!;
  return {
    fileId: tree.fileId,
    start: main.range.start,
    jsxPath: main.jsxPath,
    contentHash: tree.contentHash,
  };
};
const add = async (id = 'text-reveal') =>
  project.applyOp('1', { kind: 'addFromLibrary', parent: await mainRef(), index: 0, id });

beforeEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = await mkdtemp(path.join(os.tmpdir(), 'openstudio-library-'));
  await mkdir(path.join(root, 'app'), { recursive: true });
  await writeFile(path.join(root, 'app/page.tsx'), PAGE);
  await writeFile(
    path.join(root, '.prettierrc.json'),
    '{ "singleQuote": true, "printWidth": 100 }\n',
  );
  await installed('motion', '14.14.0');
  await installed('clsx', '2.1.1');
  await installed('tailwind-merge', '3.7.0');
  project = new Project(root);
  await project.scan();
});
afterAll(() => rm(root, { recursive: true, force: true }));

/** The library file as copied into a project with no @/ alias: cn imported relatively. */
const copiedWithoutAlias = () =>
  componentSource('text-reveal').replace("from '@/lib/utils'", "from '../../lib/utils'");

/** A package as the project would find it installed: its package.json is enough. */
async function installed(name: string, version: string) {
  await mkdir(path.join(root, 'node_modules', name), { recursive: true });
  await writeFile(
    path.join(root, 'node_modules', name, 'package.json'),
    JSON.stringify({ name, version }),
  );
}

describe('a component inside itself', () => {
  it('is refused: adding a library component inside its own file', async () => {
    // Found by Raphael 2026-12-12: clicking a block on the canvas selects an element in its
    // own file, and adding the same block there made the file import itself.
    await add();
    const file = 'components/ui/text-reveal.tsx';
    const before = await read(file);
    const tree = parseSource(file, before);
    const inside = findByPath(tree, [0, 0])!;
    const reply = await project.applyOp('2', {
      kind: 'addFromLibrary',
      parent: {
        fileId: tree.fileId,
        start: inside.range.start,
        jsxPath: inside.jsxPath,
        contentHash: tree.contentHash,
      },
      index: 0,
      id: 'text-reveal',
    });
    expect(reply.type === 'rejected' && reply.message).toBe(
      'Text reveal cannot be placed inside itself. Select an element on the page, outside it',
    );
    expect(await read(file)).toBe(before);
  });
});

describe('imports left behind', () => {
  // Found by Raphael 2026-12-12: after deleting every <Hero /> from his page, its import
  // stayed, and adding the library's Hero was refused as "already imports a different Hero".
  const withImport = (body: string) =>
    PAGE.replace(
      "import Link from 'next/link';",
      "import Link from 'next/link';\nimport { TextReveal } from '../components/TextReveal';",
    ).replace('<h1>Hi</h1>', body);
  const restart = async (page: string) => {
    await writeFile(path.join(root, 'app/page.tsx'), page);
    project = new Project(root);
    await project.scan();
  };
  const elementRef = async (jsxPath: number[]): Promise<NodeRef> => {
    const tree = parseSource('app/page.tsx', await read('app/page.tsx'));
    const node = findByPath(tree, jsxPath)!;
    return { fileId: tree.fileId, start: node.range.start, jsxPath, contentHash: tree.contentHash };
  };

  it('go with the element: deleting a component drops its import once unused', async () => {
    expect((await add()).type).toBe('applied');
    expect(await read('app/page.tsx')).toContain('TextReveal');
    const reply = await project.applyOp('2', {
      kind: 'remove',
      target: await elementRef([0, 0, 0]),
    });
    expect(reply.type).toBe('applied');
    expect(await read('app/page.tsx')).not.toContain('TextReveal');
  });

  it('stay while the component is still used elsewhere in the file', async () => {
    await restart(withImport('<h1>Hi</h1>\n      <TextReveal />\n      <TextReveal />'));
    const reply = await project.applyOp('2', {
      kind: 'remove',
      target: await elementRef([0, 0, 1]),
    });
    expect(reply.type).toBe('applied');
    const page = await read('app/page.tsx');
    expect(page).toContain("import { TextReveal } from '../components/TextReveal';");
    expect(page.match(/<TextReveal \/>/g)).toHaveLength(1);
  });

  it('are replaced when adding a component of the same name, as one undo step', async () => {
    const page = withImport('<h1>Hi</h1>');
    await restart(page);
    expect((await add()).type).toBe('applied');
    const after = await read('app/page.tsx');
    expect(after).not.toContain("'../components/TextReveal'");
    expect(after).toContain("import { TextReveal } from '../components/ui/text-reveal';");
    expect(after).toContain('<TextReveal />');
    expect((await project.undo('3')).type).toBe('applied');
    expect(await read('app/page.tsx')).toBe(page);
  });

  it('block nothing, but a component still in use does', async () => {
    const page = withImport('<TextReveal />');
    await restart(page);
    const reply = await add();
    expect(reply.type === 'rejected' && reply.message).toBe(
      'This page already uses a different TextReveal, from "../components/TextReveal". Remove it from the page first',
    );
    expect(await read('app/page.tsx')).toBe(page);
  });
});

describe('built-in blocks (C.6)', () => {
  it('are written into the page itself: no file, no import, nothing to install', async () => {
    await rm(path.join(root, 'node_modules'), { recursive: true });
    const layout =
      'import type { ReactNode } from \'react\';\n\nexport default function RootLayout({ children }: { children: ReactNode }) {\n  return (\n    <html lang="en">\n      <body>{children}</body>\n    </html>\n  );\n}\n';
    await writeFile(path.join(root, 'app/layout.tsx'), layout);
    project = new Project(root);
    await project.scan();
    expect((await add('navbar')).type).toBe('applied');
    expect(await read('app/layout.tsx')).toBe(layout);
    const page = await read('app/page.tsx');
    expect(page).toContain('<nav');
    expect(page).toMatch(/>\s*Acme\s*<\/a>/);
    expect(page).not.toContain('Navbar');
    expect(existsSync(path.join(root, 'components'))).toBe(false);
    expect(existsSync(path.join(root, 'lib'))).toBe(false);
    expect((await project.undo('2')).type).toBe('applied');
    expect(await read('app/page.tsx')).toBe(PAGE);
  });
});

describe('reduced motion with the first library component (L.14)', () => {
  it('brings the reduced-motion provider, as its own undo step before the insert', async () => {
    const layout =
      'import type { ReactNode } from \'react\';\n\nexport default function RootLayout({ children }: { children: ReactNode }) {\n  return (\n    <html lang="en">\n      <body>{children}</body>\n    </html>\n  );\n}\n';
    await writeFile(path.join(root, 'app/layout.tsx'), layout);
    project = new Project(root);
    await project.scan();
    const reply = await add();
    expect(reply.type === 'applied' && reply.notice).toMatch(/reduced-motion/);
    expect(await read('components/openstudio/motion-provider.tsx')).toContain(
      'reducedMotion="user"',
    );
    expect(await read('app/layout.tsx')).toContain('<MotionProvider>{children}</MotionProvider>');
    // One undo takes the component back; the provider stays until a second undo.
    await project.undo('2');
    expect(await read('app/page.tsx')).toBe(PAGE);
    expect(await read('app/layout.tsx')).toContain('MotionProvider');
    await project.undo('3');
    expect(await read('app/layout.tsx')).toBe(layout);
  });
});

describe('the packages a component needs (L.12)', () => {
  it('refuses when motion is missing, and says how to install it', async () => {
    await rm(path.join(root, 'node_modules/motion'), { recursive: true });
    const reply = await add();
    expect(reply.type === 'rejected' && reply.message).toBe(
      'Text reveal needs motion 12.34.5 or later. Run: npm install motion',
    );
    expect(await read('app/page.tsx')).toBe(PAGE);
    expect(existsSync(path.join(root, 'components/ui/text-reveal.tsx'))).toBe(false);
  });

  it('names a version that is too old, in the project’s own package manager', async () => {
    await installed('motion', '11.18.2');
    await writeFile(path.join(root, 'pnpm-lock.yaml'), '');
    const reply = await add();
    expect(reply.type === 'rejected' && reply.message).toBe(
      'Text reveal needs motion 12.34.5 or later (this project has 11.18.2). Run: pnpm add motion@latest',
    );
  });

  it('copies the file with its header naming the library id and version', async () => {
    await add();
    expect((await read('components/ui/text-reveal.tsx')).split('\n')[0]).toBe(
      '// OpenStudio UI library: text-reveal v1. Yours to edit; OpenStudio never overwrites this file.',
    );
  });
});

describe('adding from the library', () => {
  it('writes the component into components/ui/, imports it and inserts it, as one undo step', async () => {
    const reply = await add();
    expect(reply.type).toBe('applied');
    expect(await read('components/ui/text-reveal.tsx')).toBe(copiedWithoutAlias());
    expect(await read('app/page.tsx')).toBe(
      PAGE.replace(
        "'next/link';\n",
        "'next/link';\nimport { TextReveal } from '../components/ui/text-reveal';\n",
      ).replace('      <h1>', '      <TextReveal />\n      <h1>'),
    );
    // Undo takes back the insert and the import; the shared file stays.
    expect((await project.undo('2')).type).toBe('applied');
    expect(await read('app/page.tsx')).toBe(PAGE);
    expect(await read('components/ui/text-reveal.tsx')).toBe(copiedWithoutAlias());
  });

  it('formats the file with the project config', async () => {
    await writeFile(path.join(root, '.prettierrc.json'), '{ "singleQuote": false }\n');
    project = new Project(root);
    await project.scan();
    await add();
    const written = await read('components/ui/text-reveal.tsx');
    expect(written).toContain('import { motion, stagger } from "motion/react";');
    expect(parseSource('components/ui/text-reveal.tsx', written).syntaxError).toBeUndefined();
  });

  it("keeps a file that is already there and exports the component, with the user's changes", async () => {
    const own = componentSource('text-reveal').replace(
      "text = 'Build something people love'",
      "text = 'Mine'",
    );
    await mkdir(path.join(root, 'components/ui'), { recursive: true });
    await writeFile(path.join(root, 'components/ui/text-reveal.tsx'), own);
    expect((await add()).type).toBe('applied');
    expect(await read('components/ui/text-reveal.tsx')).toBe(own);
  });

  it('never overwrites a different file of the same name', async () => {
    const other = 'export function Something() { return null; }\n';
    await mkdir(path.join(root, 'components/ui'), { recursive: true });
    await writeFile(path.join(root, 'components/ui/text-reveal.tsx'), other);
    const reply = await add();
    expect(reply).toMatchObject({ type: 'rejected' });
    expect(reply.type === 'rejected' && reply.message).toMatch(/already exists/);
    expect(await read('components/ui/text-reveal.tsx')).toBe(other);
    expect(await read('app/page.tsx')).toBe(PAGE);
  });

  it('on a page with no imports of its own yet, follows the project: @/ if other files use it', async () => {
    // Found by the library dogfood: a new page got '../../components/ui/…' in a project
    // that imports through '@/' everywhere.
    await mkdir(path.join(root, 'app/about'), { recursive: true });
    await writeFile(
      path.join(root, 'app/layout.tsx'),
      "import { Nav } from '@/components/Nav';\n\nexport default function Layout({ children }: { children: React.ReactNode }) {\n  return <html><body><Nav />{children}</body></html>;\n}\n",
    );
    await writeFile(
      path.join(root, 'app/about/page.tsx'),
      'export default function About() {\n  return (\n    <main className="p-8">\n      <h1>About</h1>\n    </main>\n  );\n}\n',
    );
    project = new Project(root);
    await project.scan();
    await project.outline('/'); // the engine reads the project's files as the studio opens them
    const tree = parseSource('app/about/page.tsx', await read('app/about/page.tsx'));
    const main = findByPath(tree, [0, 0])!;
    const parent = {
      fileId: tree.fileId,
      start: main.range.start,
      jsxPath: main.jsxPath,
      contentHash: tree.contentHash,
    };
    const reply = await project.applyOp('1', {
      kind: 'addFromLibrary',
      parent,
      index: 0,
      id: 'text-reveal',
    });
    expect(reply.type).toBe('applied');
    expect(await read('app/about/page.tsx')).toContain(
      "import { TextReveal } from '@/components/ui/text-reveal';",
    );
  });

  it('uses the @/ alias when the page does, and src/ when the app is there', async () => {
    await rm(path.join(root, 'app'), { recursive: true });
    await mkdir(path.join(root, 'src/app'), { recursive: true });
    await writeFile(
      path.join(root, 'src/app/page.tsx'),
      PAGE.replace("'next/link'", "'@/lib/link'"),
    );
    project = new Project(root);
    await project.scan();
    const tree = parseSource('src/app/page.tsx', await read('src/app/page.tsx'));
    const main = findByPath(tree, [0, 0])!;
    const parent = {
      fileId: tree.fileId,
      start: main.range.start,
      jsxPath: main.jsxPath,
      contentHash: tree.contentHash,
    };
    expect(
      (await project.applyOp('1', { kind: 'addFromLibrary', parent, index: 0, id: 'text-reveal' }))
        .type,
    ).toBe('applied');
    expect(await read('src/app/page.tsx')).toContain(
      "import { TextReveal } from '@/components/ui/text-reveal';",
    );
    expect(await read('src/components/ui/text-reveal.tsx')).toBe(componentSource('text-reveal'));
  });

  it('refuses an unknown component, and a page that imports another of the same name', async () => {
    expect((await add('nope')).type).toBe('rejected');
    await writeFile(
      path.join(root, 'app/page.tsx'),
      PAGE.replace(
        "import Link from 'next/link';",
        "import { TextReveal } from 'elsewhere';",
      ).replace('<h1>Hi</h1>', '<TextReveal />'),
    );
    project = new Project(root);
    await project.scan();
    const reply = await add();
    expect(reply.type === 'rejected' && reply.message).toMatch(/different TextReveal/);
  });
});

describe('props of an instance (L.6)', () => {
  const instance = async () => {
    const tree = parseSource('app/page.tsx', await read('app/page.tsx'));
    const node = findByPath(tree, [0, 0, 0])!;
    expect(node.name).toBe('TextReveal');
    const ref = {
      fileId: tree.fileId,
      start: node.range.start,
      jsxPath: node.jsxPath,
      contentHash: tree.contentHash,
    };
    return { id: `${tree.fileId}:${node.range.start}`, ref };
  };

  it('reads the props from the component file, with what this instance passes', async () => {
    await add();
    const { id, ref } = await instance();
    const before = await project.propsOf(id);
    expect(before?.file).toBe('components/ui/text-reveal.tsx');
    expect(before?.props.map((p) => [p.spec.name, p.set])).toEqual([
      ['text', false],
      ['by', false],
      ['each', false],
      ['rise', false],
      ['duration', false],
    ]);

    await project.applyOp('2', { kind: 'setProp', target: ref, name: 'each', value: 0.2 });
    const after = await project.propsOf((await instance()).id);
    expect(after?.props.find((p) => p.spec.name === 'each')).toMatchObject({
      set: true,
      value: 0.2,
      computed: false,
    });
    expect(await read('app/page.tsx')).toContain('<TextReveal each={0.2} />');

    const again = await instance();
    await project.applyOp('3', { kind: 'removeProp', target: again.ref, name: 'each' });
    expect(await read('app/page.tsx')).toContain('<TextReveal />');
  });

  it('shows a prop written as code as computed', async () => {
    await add();
    const page = (await read('app/page.tsx')).replace(
      '<TextReveal />',
      '<TextReveal text={title} />',
    );
    await writeFile(path.join(root, 'app/page.tsx'), page);
    project = new Project(root);
    await project.scan();
    const props = await project.propsOf((await instance()).id);
    expect(props?.props.find((p) => p.spec.name === 'text')).toMatchObject({
      set: true,
      computed: true,
    });
  });

  it('is nothing for an element that is not a component', async () => {
    const tree = parseSource('app/page.tsx', await read('app/page.tsx'));
    const main = findByPath(tree, [0, 0])!;
    expect(await project.propsOf(`${tree.fileId}:${main.range.start}`)).toBeUndefined();
  });
});

describe('ScrollEffect for library components', () => {
  it('the copy in the library package, which its components import, is the file the engine writes', async () => {
    const { SCROLL_EFFECT_SOURCE } = await import('../src/scroll-file.js');
    const copy = await readFile(
      path.join(import.meta.dirname, '../../ui/openstudio/ScrollEffect.tsx'),
      'utf8',
    );
    expect(copy).toBe(SCROLL_EFFECT_SOURCE);
  });

  it('adding a component that needs it writes ScrollEffect first', async () => {
    const reply = await add('parallax-image');
    expect(reply.type).toBe('applied');
    expect(await read('components/openstudio/ScrollEffect.tsx')).toContain(
      'export function ScrollEffect',
    );
    expect(await read('components/ui/parallax-image.tsx')).toContain(
      "import { ScrollEffect } from '../openstudio/ScrollEffect';",
    );
  });
});

describe('cn() and lib/utils (L.13)', () => {
  it('writes lib/utils.ts with cn() once, and imports it relatively without an @/ alias', async () => {
    await add();
    expect(await read('lib/utils.ts')).toContain('export function cn(');
    expect(await read('components/ui/text-reveal.tsx')).toContain(
      "import { cn } from '../../lib/utils';",
    );
  });

  it("keeps a project's own lib/utils.ts that exports cn, as a shadcn/ui project has", async () => {
    const own = "export function cn(...a: string[]) {\n  return a.join(' ');\n}\n";
    await mkdir(path.join(root, 'lib'), { recursive: true });
    await writeFile(path.join(root, 'lib/utils.ts'), own);
    expect((await add()).type).toBe('applied');
    expect(await read('lib/utils.ts')).toBe(own);
  });

  it('never touches a lib/utils.ts without cn: the add is refused', async () => {
    const other = 'export const answer = 42;\n';
    await mkdir(path.join(root, 'lib'), { recursive: true });
    await writeFile(path.join(root, 'lib/utils.ts'), other);
    const reply = await add();
    expect(reply.type === 'rejected' && reply.message).toMatch(/lib\/utils\.ts has no cn\(\)/);
    expect(await read('lib/utils.ts')).toBe(other);
    expect(await read('app/page.tsx')).toBe(PAGE);
  });

  it('keeps @/lib/utils when tsconfig.json has the @/ alias', async () => {
    await writeFile(
      path.join(root, 'tsconfig.json'),
      JSON.stringify({ compilerOptions: { paths: { '@/*': ['./*'] } } }),
    );
    project = new Project(root);
    await project.scan();
    await add();
    expect(await read('components/ui/text-reveal.tsx')).toBe(componentSource('text-reveal'));
  });
});
