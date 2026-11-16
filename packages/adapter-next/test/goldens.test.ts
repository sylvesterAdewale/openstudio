import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applySplices, EditOpSchema, isRejection, type NodeRef } from '@openstudio/core';
import { describe, expect, it } from 'vitest';
import { applyOp, findByPath, parseSource, type NextSourceTree } from '../src/index.js';

/**
 * Golden runner: fixtures/<case>/{input.tsx, op.json, output.tsx}. Refs in op.json give
 * only `jsxPath`; the runner fills in the rest from the parsed input. The result must match
 * output.tsx byte for byte, parse cleanly, and undo back to the input.
 */
const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const read = (name: string, file: string) => readFileSync(path.join(FIXTURES, name, file), 'utf8');

function resolveRefs(value: unknown, tree: NextSourceTree): unknown {
  if (Array.isArray(value)) return value.map((v) => resolveRefs(v, tree));
  if (typeof value !== 'object' || value === null) return value;
  const record = value as Record<string, unknown>;
  if (Array.isArray(record.jsxPath) && Object.keys(record).length === 1) {
    const node = findByPath(tree, record.jsxPath as number[]);
    if (!node) throw new Error(`No node at jsxPath ${JSON.stringify(record.jsxPath)}`);
    return {
      fileId: tree.fileId,
      start: node.range.start,
      jsxPath: node.jsxPath,
      contentHash: tree.contentHash,
    } satisfies NodeRef;
  }
  return Object.fromEntries(Object.entries(record).map(([k, v]) => [k, resolveRefs(v, tree)]));
}

const cases = readdirSync(FIXTURES, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

describe('op goldens', () => {
  it('has at least 5 goldens for every implemented op', () => {
    for (const kind of [
      'setText',
      'setClasses',
      'setProp',
      'remove',
      'duplicate',
      'wrap',
      'setAnimation',
      'insert',
      'move',
    ]) {
      const count = cases.filter((c) => c.startsWith(`${kind}-`)).length;
      expect(count, kind).toBeGreaterThanOrEqual(5);
    }
  });

  it.each(cases)('%s', (name) => {
    const input = read(name, 'input.tsx');
    const tree = parseSource('app/page.tsx', input);
    expect(tree.syntaxError).toBeUndefined();

    const op = EditOpSchema.parse(resolveRefs(JSON.parse(read(name, 'op.json')), tree));
    const splices = applyOp(tree, op);
    if (isRejection(splices)) throw new Error(`Rejected: ${splices.message}`);

    const { code, inverse } = applySplices(input, splices);
    expect(code).toBe(read(name, 'output.tsx'));
    // The safety net the engine applies before any write.
    expect(parseSource('app/page.tsx', code).syntaxError).toBeUndefined();
    // Undo restores the file byte for byte.
    expect(applySplices(code, inverse).code).toBe(input);
  });
});
