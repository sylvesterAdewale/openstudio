import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Animation } from '@openstudio/core';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { Project } from '../src/index.js';

const rise: Animation = {
  trigger: 'inView',
  from: { opacity: 0, y: 12 },
  to: { opacity: 1, y: 0 },
  transition: { type: 'spring', duration: 0.8, bounce: 0.1 },
  viewport: { once: true, amount: 0.3 },
};

let root: string;
let project: Project;
const presetsFile = () => readFile(path.join(root, 'openstudio/presets.ts'), 'utf8');

beforeEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = await mkdtemp(path.join(os.tmpdir(), 'openstudio-presets-'));
  await mkdir(path.join(root, 'app'), { recursive: true });
  await writeFile(path.join(root, 'app/page.tsx'), 'export default () => <main />;\n');
  await writeFile(path.join(root, '.prettierrc.json'), '{ "singleQuote": true }\n');
  project = new Project(root);
  await project.scan();
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe('user presets', () => {
  it('has none until the file exists', async () => {
    expect(await project.presets()).toEqual({ presets: [], problems: [] });
  });

  it('creates openstudio/presets.ts, formatted with the project config', async () => {
    const reply = await project.savePreset('1', 'Soft rise', rise);
    expect(reply.type).toBe('applied');
    expect(await presetsFile()).toBe(
      [
        '// Animation presets for OpenStudio, shown in the Effects panel.',
        '// Plain data only: OpenStudio reads this file and never runs it.',
        'export const presets = [',
        '  {',
        "    id: 'soft-rise',",
        "    name: 'Soft rise',",
        '    animation: {',
        "      trigger: 'inView',",
        '      from: { opacity: 0, y: 12 },',
        '      to: { opacity: 1, y: 0 },',
        "      transition: { type: 'spring', duration: 0.8, bounce: 0.1 },",
        '      viewport: { once: true, amount: 0.3 },',
        '    },',
        '  },',
        '];',
        '',
      ].join('\n'),
    );
    expect((await project.presets()).presets).toEqual([
      { id: 'soft-rise', name: 'Soft rise', animation: rise },
    ]);
  });

  it('adds to an existing file without touching what is there', async () => {
    await mkdir(path.join(root, 'openstudio'));
    const mine =
      "export const presets = [\n  // keep me\n  {id:'grow',name:'Grow',animation:{trigger:'hover',to:{scale:1.1}}},\n];\n";
    await writeFile(path.join(root, 'openstudio/presets.ts'), mine);
    expect((await project.savePreset('1', 'Soft rise', rise)).type).toBe('applied');
    const after = await presetsFile();
    expect(after.startsWith(mine.slice(0, mine.lastIndexOf('];')))).toBe(true);
    expect((await project.presets()).presets.map((p) => p.id)).toEqual(['grow', 'soft-rise']);
  });

  it('refuses a name that is taken or empty, and never runs the file', async () => {
    await project.savePreset('1', 'Soft rise', rise);
    const again = await project.savePreset('2', 'soft rise', rise);
    expect(again).toMatchObject({
      type: 'rejected',
      message: 'A preset called "soft rise" already exists',
    });
    expect((await project.savePreset('3', '!!!', rise)).type).toBe('rejected');
    expect(await project.savePreset('4', 'Fade up', rise)).toMatchObject({
      type: 'rejected',
      message: '"Fade up" is a built-in preset; choose another name',
    });

    await writeFile(
      path.join(root, 'openstudio/presets.ts'),
      "globalThis.ran = true;\nexport const presets = [{ id: 'x', name: 'X', animation: make() }];\n",
    );
    const read = await project.presets();
    expect(read.presets).toEqual([]);
    expect(read.problems).toEqual(['Preset 1 is not plain data, so it was skipped']);
    expect((globalThis as { ran?: boolean }).ran).toBeUndefined();
  });
});
