import { applySplices, isRejection, type Preset } from '@openstudio/core';
import { describe, expect, it } from 'vitest';
import { addPresetSplice, newPresetsFile, printPreset, readPresets } from '../src/index.js';

const soft: Preset = {
  id: 'soft-rise',
  name: 'Soft rise',
  animation: {
    trigger: 'inView',
    from: { opacity: 0, y: 12 },
    to: { opacity: 1, y: 0 },
    transition: { type: 'spring', duration: 0.8, bounce: 0.1 },
    viewport: { once: true, amount: 0.3 },
  },
};

const entry = (id: string) =>
  `{ id: '${id}', name: '${id}', animation: { trigger: 'hover', to: { scale: 1.1 } } }`;

const add = (code: string, preset: Preset) => {
  const file = readPresets(code);
  const splice = addPresetSplice(code, file, preset, printPreset(preset));
  if (isRejection(splice)) throw new Error(splice.message);
  return applySplices(code, [splice]).code;
};

describe('readPresets', () => {
  it('reads plain data, with `as const` and `satisfies` allowed', () => {
    const code = `export const presets = [\n  ${entry('grow')},\n] as const satisfies unknown;\n`;
    const { presets, problems } = readPresets(code);
    expect(problems).toEqual([]);
    expect(presets.map((p) => p.id)).toEqual(['grow']);
  });

  it('reads `export default [...]`', () => {
    expect(readPresets(`export default [${entry('a')}];`).presets).toHaveLength(1);
  });

  it('never runs code: calls, identifiers and spreads are skipped with a reason', () => {
    const code = [
      'const base = { scale: 2 };',
      'export const presets = [',
      `  ${entry('ok')},`,
      "  { id: 'call', name: 'Call', animation: makeAnimation() },",
      "  { id: 'ref', name: 'Ref', animation: { trigger: 'hover', to: base } },",
      '  ...more,',
      '];',
    ].join('\n');
    const { presets, problems } = readPresets(code);
    expect(presets.map((p) => p.id)).toEqual(['ok']);
    expect(problems).toEqual([
      'Preset 2 is not plain data, so it was skipped',
      'Preset 3 is not plain data, so it was skipped',
      'Preset 4 is not plain data, so it was skipped',
    ]);
  });

  it('skips entries that are not valid presets, and repeated ids', () => {
    const code = `export const presets = [${entry('a')}, ${entry('a')}, { id: 'Bad Id', name: 'x', animation: {} }];`;
    const { presets, problems } = readPresets(code);
    expect(presets).toHaveLength(1);
    expect(problems[0]).toContain('"a" is used twice');
    expect(problems[1]).toMatch(/^Preset 3 was skipped: id:/);
  });

  it('says why a file without the array cannot be used', () => {
    expect(readPresets('export const other = [];').problems[0]).toContain(
      'no `export const presets',
    );
    expect(readPresets('export const presets = [').problems[0]).toContain('syntax error');
  });
});

describe('adding a preset', () => {
  it('a new file reads back the preset it was made with', () => {
    const code = newPresetsFile(printPreset(soft));
    expect(readPresets(code)).toMatchObject({ presets: [soft], problems: [] });
  });

  it('adds after a trailing comma, keeping everything else byte for byte', () => {
    const before = `// mine\nexport const presets = [\n  // grows\n  ${entry('grow')},\n];\n`;
    const after = add(before, soft);
    expect(after.startsWith(before.slice(0, before.lastIndexOf('];')))).toBe(true);
    expect(readPresets(after).presets.map((p) => p.id)).toEqual(['grow', 'soft-rise']);
  });

  it('adds where the last entry has no trailing comma', () => {
    const after = add(`export const presets = [\n  ${entry('grow')}\n];\n`, soft);
    expect(readPresets(after).presets.map((p) => p.id)).toEqual(['grow', 'soft-rise']);
  });

  it('adds to an empty array', () => {
    const after = add('export const presets = [];\n', soft);
    expect(readPresets(after).presets).toEqual([soft]);
  });

  it('refuses a preset whose name is already taken', () => {
    const code = newPresetsFile(printPreset(soft));
    const result = addPresetSplice(code, readPresets(code), soft, printPreset(soft));
    expect(isRejection(result) && result.message).toBe(
      'A preset called "Soft rise" already exists',
    );
  });
});
