import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applySplices,
  isRejection,
  type EditOp,
  type NodeRef,
  type Splice,
} from '@openstudio/core';
import { describe, expect, it } from 'vitest';
import {
  allNodes,
  applyOp,
  findParent,
  instrument,
  parseSource,
  type NextNode,
  type NextSourceTree,
} from '../src/index.js';

/**
 * Corpus tests: 50 real-world files (see corpus/SOURCES.md). Rather than sampling, every
 * op is tried on every element of every file.
 */
const CORPUS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'corpus');
const files = readdirSync(CORPUS, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .flatMap((d) =>
    readdirSync(path.join(CORPUS, d.name))
      .filter((f) => f.endsWith('.tsx'))
      .map((f) => `${d.name}/${f}`),
  );
const load = (file: string) => readFileSync(path.join(CORPUS, file), 'utf8');

const refOf = (tree: NextSourceTree, node: NextNode): NodeRef => ({
  fileId: tree.fileId,
  start: node.range.start,
  jsxPath: node.jsxPath,
  contentHash: tree.contentHash,
});

/** Applies an op and checks the invariants every accepted edit must hold. */
function run(tree: NextSourceTree, op: EditOp, within: NextNode | undefined, label: string) {
  const result = applyOp(tree, op);
  if (isRejection(result)) return 'rejected' as const;
  const splices: Splice[] = result;
  const { code, inverse } = applySplices(tree.code, splices);
  // 1. The result is still valid code.
  expect(parseSource(tree.path, code).syntaxError, label).toBeUndefined();
  // 2. Undo restores the file byte for byte.
  expect(applySplices(code, inverse).code === tree.code, `${label}: undo`).toBe(true);
  // 3. Nothing outside the edited node (or its parent, for structural ops) is touched.
  if (within) {
    for (const s of splices) {
      const inside = s.start >= within.range.start && s.end <= within.range.end;
      expect(inside, `${label}: splice ${s.start}..${s.end} leaves the node`).toBe(true);
    }
  }
  return splices.length === 0 ? ('noop' as const) : ('applied' as const);
}

describe('corpus', () => {
  it('has 50 files', () => {
    expect(files.length).toBe(50);
  });

  it.each(files)('%s parses with exact ranges and instruments reversibly', (file) => {
    const code = load(file);
    const tree = parseSource(file, code);
    expect(tree.syntaxError).toBeUndefined();

    // Round trip: with no edits the writer produces the same bytes.
    expect(applySplices(code, []).code === code).toBe(true);

    for (const node of allNodes(tree)) {
      const text = code.slice(node.range.start, node.range.end);
      expect(text.startsWith(node.kind === 'fragment' ? '<>' : `<${node.name}`)).toBe(true);
      expect(text.endsWith('>')).toBe(true);
      if (node.closingNameRange) {
        expect(code.slice(node.closingNameRange.start, node.closingNameRange.end)).toBe(node.name);
      }
      for (const segment of node.classSegments ?? []) {
        expect(segment.start).toBeGreaterThanOrEqual(node.range.start);
        expect(segment.end).toBeLessThanOrEqual(node.range.end);
      }
    }

    const tagged = instrument(code, 'f', file);
    expect(tagged).not.toBeNull();
    expect(parseSource(file, tagged!.code).syntaxError).toBeUndefined();
    expect(tagged!.code.replace(/ data-os(?:-inst)?="f:\d+"/g, '') === code).toBe(true);
    const elements = [...allNodes(tree)].filter((n) => n.kind !== 'fragment').length;
    expect(tagged!.count).toBeLessThanOrEqual(elements);
  });

  it.each(files)('%s: every op on every element stays valid and undoes exactly', (file) => {
    const tree = parseSource(file, load(file));
    for (const node of allNodes(tree)) {
      const target = refOf(tree, node);
      const at = `${file} <${node.name}> @${node.range.start}`;
      const parent = findParent(tree, node);

      // A setClasses that changes nothing writes nothing.
      const noop = run(
        tree,
        { kind: 'setClasses', target, add: [], remove: [] },
        node,
        `${at} noop`,
      );
      expect(noop === 'noop' || noop === 'rejected', `${at}: no-op setClasses`).toBe(true);

      const added = run(
        tree,
        { kind: 'setClasses', target, add: ['os-probe'], remove: [], breakpoint: 'md' },
        node,
        `${at} setClasses`,
      );
      if (node.editability.classes) expect(added, `${at}: setClasses`).toBe('applied');
      else expect(added, `${at}: locked classes`).toBe('rejected');

      run(tree, { kind: 'setProp', target, name: 'data-probe', value: 'x' }, node, `${at} setProp`);
      run(
        tree,
        { kind: 'setProp', target, name: 'data-probe', value: { a: [1, 'two'], 'b-c': null } },
        node,
        `${at} setProp object`,
      );

      const texted = run(
        tree,
        { kind: 'setText', target, text: 'a < b {c} & d' },
        node,
        `${at} setText`,
      );
      if (!node.editability.text) expect(texted, `${at}: locked text`).toBe('rejected');

      run(
        tree,
        {
          kind: 'insert',
          parent: target,
          index: 0,
          node: { tag: 'div', classes: ['p-4'], children: [{ tag: 'span', text: 'x' }] },
        },
        node,
        `${at} insert first`,
      );
      run(
        tree,
        { kind: 'insert', parent: target, index: node.slots.length, node: { tag: 'hr' } },
        node,
        `${at} insert last`,
      );

      const removed = run(tree, { kind: 'remove', target }, parent, `${at} remove`);
      if (!node.editability.structure) expect(removed, `${at}: locked remove`).toBe('rejected');

      const copied = run(tree, { kind: 'duplicate', target }, parent, `${at} duplicate`);
      if (!node.editability.structure) expect(copied, `${at}: locked duplicate`).toBe('rejected');

      if (parent && node.editability.structure) {
        const last = parent.slots.length - 1;
        for (const index of [0, last]) {
          run(
            tree,
            { kind: 'move', target, parent: refOf(tree, parent), index },
            parent,
            `${at} move to ${index}`,
          );
        }
      }
    }
  });
});
