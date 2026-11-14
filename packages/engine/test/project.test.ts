import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { NodeRef } from '@openstudio/core';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { isSourceFile, Project, type OutlineNode } from '../src/index.js';

const PAGE = `export default function Page() {
  return (
    <main className="flex">
      <h1 className="text-4xl">Hello</h1>
      <p>Body</p>
    </main>
  );
}
`;
const FILES: Record<string, string> = {
  'app/layout.tsx':
    'export default function L({ children }) {\n  return <html><body>{children}</body></html>;\n}\n',
  'app/page.tsx': PAGE,
  'app/(marketing)/pricing/page.tsx':
    'export default function P() {\n  return <div>Pricing</div>;\n}\n',
  'app/(marketing)/layout.tsx':
    'export default function M({ children }) {\n  return <section>{children}</section>;\n}\n',
  'app/blog/[slug]/page.tsx': 'export default function B() {\n  return <article />;\n}\n',
  'app/@modal/page.tsx': 'export default function X() {\n  return <i />;\n}\n',
  'node_modules/pkg/index.tsx': 'export const X = () => <b />;\n',
  '.next/server/page.tsx': 'export const Y = () => <b />;\n',
};

let root: string;
let project: Project;
const disk = (file: string) => readFile(path.join(root, file), 'utf8');

async function refTo(file: string, name: string): Promise<NodeRef> {
  const route = project.routes().find((r) => r.file === file)!;
  const outline = (await project.outline(route.path))!.find((f) => f.file === file)!;
  const find = (nodes: OutlineNode[]): OutlineNode | undefined =>
    nodes.flatMap((n) => (n.name === name ? [n] : [find(n.children)].filter((x) => !!x)))[0];
  const node = find(outline.components.flatMap((c) => c.roots))!;
  return {
    fileId: outline.fileId,
    start: Number(node.id.split(':')[1]),
    jsxPath: node.jsxPath,
    contentHash: outline.contentHash,
  };
}

beforeEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = await mkdtemp(path.join(os.tmpdir(), 'openstudio-engine-'));
  for (const [file, code] of Object.entries(FILES)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), code);
  }
  project = new Project(root);
  await project.scan();
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe('Project', () => {
  it('scans source files and skips node_modules and dot folders', () => {
    expect(project.files()).toEqual([
      'app/(marketing)/layout.tsx',
      'app/(marketing)/pricing/page.tsx',
      'app/@modal/page.tsx',
      'app/blog/[slug]/page.tsx',
      'app/layout.tsx',
      'app/page.tsx',
    ]);
    expect(isSourceFile('app/page.tsx')).toBe(true);
    expect(isSourceFile('app/globals.css')).toBe(false);
    expect(isSourceFile('node_modules/x/a.tsx')).toBe(false);
    expect(isSourceFile('.next/a.tsx')).toBe(false);
  });

  it('lists routes with layout chains, route groups and params', () => {
    expect(project.routes()).toEqual([
      { path: '/', file: 'app/page.tsx', layouts: ['app/layout.tsx'], params: [] },
      {
        path: '/blog/[slug]',
        file: 'app/blog/[slug]/page.tsx',
        layouts: ['app/layout.tsx'],
        params: ['slug'],
      },
      {
        path: '/pricing',
        file: 'app/(marketing)/pricing/page.tsx',
        layouts: ['app/layout.tsx', 'app/(marketing)/layout.tsx'],
        params: [],
      },
    ]);
  });

  it('returns the outline for a route: layouts first, then the page', async () => {
    const outline = (await project.outline('/pricing'))!;
    expect(outline.map((f) => f.file)).toEqual([
      'app/layout.tsx',
      'app/(marketing)/layout.tsx',
      'app/(marketing)/pricing/page.tsx',
    ]);
    expect(outline[0]!.components[0]!.roots[0]).toMatchObject({ name: 'html', kind: 'host' });
    expect(await project.outline('/nope')).toBeUndefined();
  });

  it('applies an op, re-maps the ref, then undoes and redoes byte for byte', async () => {
    const h1 = await refTo('app/page.tsx', 'h1');
    const applied = await project.applyOp('1', {
      kind: 'setClasses',
      target: await refTo('app/page.tsx', 'main'),
      add: ['gap-4'],
      remove: [],
    });
    expect(applied).toMatchObject({ type: 'applied', id: '1' });
    const edited = PAGE.replace('"flex"', '"flex gap-4"');
    expect(await disk('app/page.tsx')).toBe(edited);

    // The h1 moved by 6 characters; a stale ref to it still lands through its path.
    const second = await project.applyOp('2', { kind: 'setText', target: h1, text: 'Hi' });
    expect(second.type).toBe('applied');
    if (second.type === 'applied') expect(second.remapped[0]!.to.start).toBe(h1.start + 6);
    expect(await disk('app/page.tsx')).toBe(edited.replace('Hello', 'Hi'));

    expect((await project.undo('3')).type).toBe('applied');
    expect(await disk('app/page.tsx')).toBe(edited);
    expect((await project.undo('4')).type).toBe('applied');
    expect(await disk('app/page.tsx')).toBe(PAGE);
    expect(await project.undo('5')).toMatchObject({ type: 'rejected', message: 'Nothing to undo' });

    expect((await project.redo('6')).type).toBe('applied');
    expect(await disk('app/page.tsx')).toBe(edited);
  });

  it('refuses to undo over an outside edit, and keeps the step', async () => {
    await project.applyOp('1', {
      kind: 'setText',
      target: await refTo('app/page.tsx', 'p'),
      text: 'Changed',
    });
    const outside = (await disk('app/page.tsx')).replace('Hello', 'Edited in VS Code');
    await writeFile(path.join(root, 'app/page.tsx'), outside);

    expect(await project.undo('2')).toMatchObject({
      type: 'rejected',
      message: 'This file changed outside OpenStudio',
    });
    expect(await disk('app/page.tsx')).toBe(outside);

    // Putting the file back makes the same undo step valid again.
    await writeFile(path.join(root, 'app/page.tsx'), outside.replace('Edited in VS Code', 'Hello'));
    expect((await project.undo('3')).type).toBe('applied');
    expect(await disk('app/page.tsx')).toBe(PAGE);
  });

  it('tells its own writes from outside edits', async () => {
    await project.applyOp('1', {
      kind: 'setText',
      target: await refTo('app/page.tsx', 'p'),
      text: 'Mine',
    });
    expect(await project.onDiskChange('app/page.tsx')).toBeNull();

    await writeFile(path.join(root, 'app/page.tsx'), PAGE.replace('Body', 'Theirs'));
    const change = await project.onDiskChange('app/page.tsx');
    expect(change).toMatchObject({ fileId: expect.any(String), contentHash: expect.any(String) });
    // The same notification twice is not a second change.
    expect(await project.onDiskChange('app/page.tsx')).toBeNull();
    expect(await project.onDiskChange('app/globals.css')).toBeNull();
  });

  it('formats inserted JSX with the project Prettier config', async () => {
    await writeFile(path.join(root, '.prettierrc'), JSON.stringify({ printWidth: 40 }));
    const reply = await project.applyOp('1', {
      kind: 'insert',
      parent: await refTo('app/page.tsx', 'main'),
      index: 2,
      node: {
        tag: 'a',
        classes: ['text-sm', 'text-zinc-500', 'underline'],
        props: { href: '/pricing' },
        text: 'See pricing',
      },
    });
    expect(reply.type).toBe('applied');
    expect(await disk('app/page.tsx')).toBe(
      PAGE.replace(
        '      <p>Body</p>\n',
        [
          '      <p>Body</p>',
          '      <a',
          '        className="text-sm text-zinc-500 underline"',
          '        href="/pricing"',
          '      >',
          '        See pricing',
          '      </a>',
          '',
        ].join('\n'),
      ),
    );
    expect((await project.undo('2')).type).toBe('applied');
    expect(await disk('app/page.tsx')).toBe(PAGE);
  });

  it('reports where a moved node ended up', async () => {
    const reply = await project.applyOp('1', {
      kind: 'move',
      target: await refTo('app/page.tsx', 'p'),
      parent: await refTo('app/page.tsx', 'main'),
      index: 0,
    });
    const code = await disk('app/page.tsx');
    expect(code.indexOf('<p>')).toBeLessThan(code.indexOf('<h1'));
    if (reply.type !== 'applied') throw new Error(reply.message);
    const moved = reply.remapped.find((r) => r.from.jsxPath.join('.') === '0.0.1');
    expect(moved?.to.start).toBe(code.indexOf('<p>'));
    expect(moved?.to.jsxPath).toEqual([0, 0, 0]);
  });

  it('rejects ops on locked nodes and unknown files without writing', async () => {
    const main = await refTo('app/page.tsx', 'main');
    expect(await project.applyOp('1', { kind: 'remove', target: main })).toMatchObject({
      type: 'rejected',
      reason: 'locked',
    });
    expect(
      await project.applyOp('2', { kind: 'remove', target: { ...main, fileId: 'nope' } }),
    ).toMatchObject({ type: 'rejected', reason: 'stale-target' });
    expect(await disk('app/page.tsx')).toBe(PAGE);
  });
});
