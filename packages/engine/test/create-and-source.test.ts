import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { Project } from '../src/index.js';

const PAGE = [
  'export default function Page() {',
  '  return (',
  '    <main>',
  '      <h1>Hello</h1>',
  '      <section className="grid">',
  '        <p>Body</p>',
  '      </section>',
  '    </main>',
  '  );',
  '}',
  '',
].join('\n');

let root: string;
let project: Project;
const disk = (file: string) => readFile(path.join(root, file), 'utf8');

beforeEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = await mkdtemp(path.join(os.tmpdir(), 'openstudio-routes-'));
  await mkdir(path.join(root, 'app'), { recursive: true });
  await writeFile(path.join(root, 'app/page.tsx'), PAGE);
  project = new Project(root);
  await project.scan();
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe('createRoute', () => {
  it('writes a page that follows Next.js conventions and lists it as a route', async () => {
    const reply = await project.applyOp('1', { kind: 'createRoute', path: '/pricing' });
    expect(reply.type).toBe('applied');
    expect(await disk('app/pricing/page.tsx')).toBe(
      [
        'export default function PricingPage() {',
        '  return (',
        '    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6">',
        '      <h1 className="text-4xl font-semibold">Pricing</h1>',
        '    </main>',
        '  );',
        '}',
        '',
      ].join('\n'),
    );
    expect(project.routes().map((r) => r.path)).toEqual(['/', '/pricing']);
    // Its own write is not an outside edit.
    expect(await project.onDiskChange('app/pricing/page.tsx')).toBeNull();
  });

  it('creates nested pages and an optional layout', async () => {
    const reply = await project.applyOp('1', {
      kind: 'createRoute',
      path: '/blog/release-notes',
      layout: true,
    });
    expect(reply.type).toBe('applied');
    expect(await disk('app/blog/release-notes/page.tsx')).toContain('function ReleaseNotesPage()');
    expect(await disk('app/blog/release-notes/page.tsx')).toContain('>Release Notes</h1>');
    expect(await disk('app/blog/release-notes/layout.tsx')).toContain('ReleaseNotesLayout');
    const route = project.routes().find((r) => r.path === '/blog/release-notes')!;
    expect(route.layouts).toEqual(['app/blog/release-notes/layout.tsx']);
  });

  it('never overwrites an existing page, and refuses unsafe paths', async () => {
    await project.applyOp('1', { kind: 'createRoute', path: '/pricing' });
    await writeFile(path.join(root, 'app/pricing/page.tsx'), '// mine\n');
    expect(await project.applyOp('2', { kind: 'createRoute', path: '/pricing' })).toMatchObject({
      type: 'rejected',
    });
    expect(await disk('app/pricing/page.tsx')).toBe('// mine\n');

    for (const bad of [
      '/',
      '/../etc',
      '/Has Space',
      '/UPPER',
      '/a/../../b',
      '/node_modules/x/..',
    ]) {
      expect(await project.applyOp('3', { kind: 'createRoute', path: bad }), bad).toMatchObject({
        type: 'rejected',
      });
    }
  });
});

describe('sourceOf', () => {
  it('returns the exact lines of a node with 1-based line numbers', async () => {
    const outline = (await project.outline('/'))![0]!;
    const main = outline.components[0]!.roots[0]!;
    const section = main.children[1]!;
    expect(await project.sourceOf(section.id)).toEqual({
      file: 'app/page.tsx',
      startLine: 5,
      endLine: 7,
      lines: ['      <section className="grid">', '        <p>Body</p>', '      </section>'],
      truncated: false,
    });
    expect((await project.sourceOf(main.children[0]!.id))?.lines).toEqual(['      <h1>Hello</h1>']);
    expect(await project.sourceOf('nope:1')).toBeUndefined();
    expect(await project.sourceOf(`${outline.fileId}:99999`)).toBeUndefined();
  });
});
