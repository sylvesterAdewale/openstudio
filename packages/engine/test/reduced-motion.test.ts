import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Animation, NodeRef } from '@openstudio/core';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { Project, type OutlineNode } from '../src/index.js';
import { injectReducedMotion } from '../src/proxy.js';

const LAYOUT = `export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
`;
const PAGE = `export default function Page() {
  return (
    <main>
      <h1>Hello</h1>
      <p>Body</p>
    </main>
  );
}
`;
const fade: Animation = {
  trigger: 'appear',
  from: { opacity: 0 },
  to: { opacity: 1 },
  transition: { type: 'tween', duration: 0.5, ease: 'easeOut' },
};

let root: string;
let project: Project;
const read = (file: string) => readFile(path.join(root, file), 'utf8');

async function refTo(name: string): Promise<NodeRef> {
  const outline = (await project.outline('/'))!.find((f) => f.file === 'app/page.tsx')!;
  const all = (nodes: OutlineNode[]): OutlineNode[] =>
    nodes.flatMap((n) => [n, ...all(n.children)]);
  const node = all(outline.components.flatMap((c) => c.roots)).find((n) => n.name === name)!;
  return {
    fileId: outline.fileId,
    start: Number(node.id.split(':')[1]),
    jsxPath: node.jsxPath,
    contentHash: outline.contentHash,
  };
}

beforeEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = await mkdtemp(path.join(os.tmpdir(), 'openstudio-reduced-'));
  await mkdir(path.join(root, 'app'), { recursive: true });
  await writeFile(path.join(root, 'app/layout.tsx'), LAYOUT);
  await writeFile(path.join(root, 'app/page.tsx'), PAGE);
  project = new Project(root);
  await project.scan();
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe('reduced motion', () => {
  it('the first animation adds the provider to the root layout, and says so', async () => {
    expect(await project.reducedMotion()).toEqual({ layout: 'app/layout.tsx', on: false });
    const reply = await project.applyOp('1', {
      kind: 'setAnimation',
      target: await refTo('h1'),
      animation: fade,
    });
    expect(reply).toMatchObject({
      type: 'applied',
      notice: expect.stringContaining('app/layout.tsx'),
    });
    expect(await read('app/layout.tsx')).toMatch(
      /<body>\n +<MotionProvider>\{children\}<\/MotionProvider>\n +<\/body>/,
    );
    expect(await read('components/openstudio/motion-provider.tsx')).toContain(
      'reducedMotion="user"',
    );
    expect(await project.reducedMotion()).toEqual({ layout: 'app/layout.tsx', on: true });

    // One undo takes back only the animation; the next takes back the provider.
    await project.undo('2');
    expect(await read('app/page.tsx')).toBe(PAGE);
    expect(await read('app/layout.tsx')).toContain('<MotionProvider>');
    await project.undo('3');
    expect(await read('app/layout.tsx')).toBe(LAYOUT);
  });

  it('turned off, it stays off when more effects are added', async () => {
    await project.applyOp('1', {
      kind: 'setAnimation',
      target: await refTo('h1'),
      animation: fade,
    });
    expect((await project.setReducedMotion('2', false)).type).toBe('applied');
    expect(await read('app/layout.tsx')).toBe(LAYOUT);
    const reply = await project.applyOp('3', {
      kind: 'setAnimation',
      target: await refTo('p'),
      animation: fade,
    });
    expect(reply).not.toHaveProperty('notice');
    expect(await read('app/layout.tsx')).toBe(LAYOUT);
  });

  it('the preview script goes first in <head>, before any of the app’s', () => {
    const page = injectReducedMotion(
      '<!DOCTYPE html><html><head><meta charset="utf-8"><script src="/app.js"></script></head></html>',
    );
    expect(page.indexOf('prefers-reduced-motion')).toBeLessThan(page.indexOf('/app.js'));
    expect(page.startsWith('<!DOCTYPE html><html><head><script>')).toBe(true);
  });
});
