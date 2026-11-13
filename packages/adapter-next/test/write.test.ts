import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashContent } from '../src/index.js';
import { commitSplices, resolveWritable } from '../src/write.js';

const SRC = 'export default function Page() {\n  return <p className="a">Hi</p>;\n}\n';
let root: string;
const file = path.join('app', 'page.tsx');
const reset = () => writeFile(path.join(root, file), SRC);
const onDisk = () => readFile(path.join(root, file), 'utf8');

beforeAll(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'openstudio-write-'));
  await mkdir(path.join(root, 'app'));
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe('commitSplices', () => {
  it('writes the edit, reports the new hash, and undoes byte for byte', async () => {
    await reset();
    const at = SRC.indexOf('Hi');
    const done = await commitSplices(root, file, hashContent(SRC), [
      { start: at, end: at + 2, text: 'Hello' },
    ]);
    if ('rejected' in done) throw new Error(done.message);
    expect(await onDisk()).toBe(SRC.replace('Hi', 'Hello'));
    expect(done.contentHash).toBe(hashContent(await onDisk()));

    const undone = await commitSplices(root, file, done.contentHash, done.inverse);
    expect('rejected' in undone).toBe(false);
    expect(await onDisk()).toBe(SRC);
    // No temp files left behind.
    expect(await readdir(path.join(root, 'app'))).toEqual(['page.tsx']);
  });

  it('refuses when the file changed on disk, and leaves it alone', async () => {
    await reset();
    const edited = SRC.replace('Hi', 'Edited in VS Code');
    await writeFile(path.join(root, file), edited);
    const result = await commitSplices(root, file, hashContent(SRC), [
      { start: 0, end: 0, text: '// x\n' },
    ]);
    expect(result).toMatchObject({ rejected: true, reason: 'stale-target' });
    expect(await onDisk()).toBe(edited);
  });

  it('never writes a result that does not parse', async () => {
    await reset();
    const at = SRC.indexOf('</p>');
    const result = await commitSplices(root, file, hashContent(SRC), [
      { start: at, end: at + 4, text: '' },
    ]);
    expect(result).toMatchObject({ rejected: true, reason: 'would-not-parse' });
    expect(await onDisk()).toBe(SRC);
  });
});

describe('resolveWritable', () => {
  it('refuses paths outside the root, node_modules and .git', () => {
    const base = path.resolve('project');
    expect(resolveWritable(base, 'app/page.tsx')).toBe(path.join(base, 'app', 'page.tsx'));
    for (const bad of [
      '../other/page.tsx',
      'app/../../x.tsx',
      'node_modules/pkg/index.tsx',
      'app/node_modules/x.tsx',
      '.git/config',
      path.resolve('elsewhere', 'x.tsx'),
      '',
    ]) {
      expect(resolveWritable(base, bad), bad).toMatchObject({
        rejected: true,
        reason: 'outside-root',
      });
    }
  });
});
