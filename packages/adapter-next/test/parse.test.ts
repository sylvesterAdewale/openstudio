import { isRejection, type EditOp, type NodeRef } from '@openstudio/core';
import { describe, expect, it } from 'vitest';
import {
  allNodes,
  applyOp,
  fileIdFor,
  findByPath,
  hashContent,
  parseSource,
  type NextNode,
  type NextSourceTree,
} from '../src/index.js';

const SRC = `"use client";
import { cn } from "@/lib/utils";

const items = ["a", "b"];

export default function Page({ open, ...rest }: Props) {
  return (
    <main className="flex">
      {/* a comment */}
      <ul>
        {items.map((item) => (
          <li key={item} className="p-2">{item}</li>
        ))}
      </ul>
      {open && <Dialog title="Hi" />}
      {open ? <span>yes</span> : <span>no</span>}
      <div className={cn("a", open && "b")} />
      <div className={cn("a b", "c")} />
      <a {...rest} href="/x">link</a>
      <Card icon={<Icon />} />
      <>
        <b>bold</b>
      </>
    </main>
  );
}

export const Small = memo(function Small() {
  return <small>hi</small>;
});
`;

const tree = parseSource('app/page.tsx', SRC);
const at = (...p: number[]) => {
  const node = findByPath(tree, p);
  if (!node) throw new Error(`no node at ${p.join('.')}`);
  return node;
};
const refOf = (t: NextSourceTree, node: NextNode): NodeRef => ({
  fileId: t.fileId,
  start: node.range.start,
  jsxPath: node.jsxPath,
  contentHash: t.contentHash,
});

describe('parseSource', () => {
  it('reads file-level facts', () => {
    expect(tree.syntaxError).toBeUndefined();
    expect(tree.isClient).toBe(true);
    expect(tree.fileId).toBe(fileIdFor('app\\page.tsx'));
    expect(tree.contentHash).toBe(hashContent(SRC));
    expect(tree.imports.has('cn')).toBe(true);
    expect(tree.components.map((c) => c.name)).toEqual(['Page', 'Small']);
  });

  it('records exact ranges', () => {
    for (const node of allNodes(tree)) {
      const text = SRC.slice(node.range.start, node.range.end);
      expect(text.startsWith(node.kind === 'fragment' ? '<>' : `<${node.name}`)).toBe(true);
      expect(SRC.slice(node.openingNameRange.start, node.openingNameRange.end)).toBe(node.name);
      if (node.closingNameRange) {
        expect(SRC.slice(node.closingNameRange.start, node.closingNameRange.end)).toBe(node.name);
      }
    }
  });

  it('classifies hosts, components and fragments', () => {
    expect(at(0, 0).kind).toBe('host');
    expect(at(0, 0, 1, 0).name).toBe('Dialog');
    expect(at(0, 0, 1, 0).kind).toBe('component');
    expect(at(0, 0, 7).kind).toBe('fragment');
    expect(at(0, 0, 7, 0).name).toBe('b');
  });

  it('applies the editability rules', () => {
    // root: cannot be removed or moved
    expect(at(0, 0).editability).toMatchObject({ structure: false, reason: 'root', props: true });
    expect(at(1, 0).editability.reason).toBe('root');
    // plain child
    expect(at(0, 0, 0).editability).toMatchObject({ structure: true, props: true, classes: true });
    // .map() callback: siblings are data, but classes and props apply to every item
    const li = at(0, 0, 0, 0, 0);
    expect(li.name).toBe('li');
    expect(li.editability).toMatchObject({
      structure: false,
      classes: true,
      props: true,
      reason: 'map',
    });
    // && and ternary
    expect(at(0, 0, 1, 0).editability).toMatchObject({ structure: false, reason: 'conditional' });
    expect(at(0, 0, 2, 0).editability.reason).toBe('conditional');
    expect(at(0, 0, 2, 1).name).toBe('span');
    // cn() with a non-literal argument vs. literals only
    // cn("a", open && "b"): the literal is editable, and flagged as possibly overridden
    expect(at(0, 0, 3).editability).toMatchObject({ classes: true, classesPartial: true });
    expect(at(0, 0, 3).classSegments).toHaveLength(1);
    expect(at(0, 0, 4).editability.classesPartial).toBeUndefined();
    expect(at(0, 0, 4).editability.classes).toBe(true);
    expect(at(0, 0, 4).classSegments).toHaveLength(2);
    // spread props
    expect(at(0, 0, 5).editability).toMatchObject({ structure: true, reason: 'spread' });
    // JSX passed as a prop
    expect(at(0, 0, 6, 0, 0).name).toBe('Icon');
    expect(at(0, 0, 6, 0, 0).editability).toMatchObject({ structure: false, reason: 'expression' });
    // text
    expect(at(0, 0, 5).editability.text).toBe(true);
    expect(at(0, 0).editability.text).toBe(false);
  });

  it('keeps jsxPath stable across reformatting and comments', () => {
    const paths = (code: string) =>
      [...allNodes(parseSource('app/page.tsx', code))].map(
        (n) => `${n.name}@${n.jsxPath.join('.')}`,
      );
    const reformatted = SRC.replace(/\n {6}/g, '\n\n\t\t\t').replace('{/* a comment */}', '');
    expect(reformatted).not.toBe(SRC);
    expect(paths(reformatted)).toEqual(paths(SRC));
  });

  it('locks a file with a syntax error instead of throwing', () => {
    const broken = parseSource('app/page.tsx', 'export default function P() { return <div> }');
    expect(broken.syntaxError).toBeTruthy();
    expect(broken.components).toEqual([]);
    const op: EditOp = {
      kind: 'remove',
      target: { fileId: broken.fileId, start: 0, jsxPath: [0, 0], contentHash: broken.contentHash },
    };
    expect(applyOp(broken, op)).toMatchObject({ rejected: true, reason: 'locked' });
  });
});

describe('applyOp rejections', () => {
  it('refuses to remove or move a .map() item, a conditional branch or a root', () => {
    for (const node of [at(0, 0, 0, 0, 0), at(0, 0, 1, 0), at(0, 0)]) {
      expect(applyOp(tree, { kind: 'remove', target: refOf(tree, node) })).toMatchObject({
        rejected: true,
        reason: 'locked',
      });
    }
    expect(
      applyOp(tree, {
        kind: 'move',
        target: refOf(tree, at(0, 0, 0, 0, 0)),
        parent: refOf(tree, at(0, 0)),
        index: 0,
      }),
    ).toMatchObject({ rejected: true, reason: 'locked' });
  });

  it('refuses class edits on a computed className and prop edits before a spread', () => {
    expect(
      applyOp(tree, {
        kind: 'setClasses',
        target: refOf(tree, at(0, 0, 3)),
        add: ['p-4'],
        remove: [],
      }),
    ).toEqual([expect.objectContaining({ text: 'a p-4' })]);

    // No literal argument at all: nothing safe to edit.
    const computed = parseSource('c.tsx', 'const C = (p) => <i className={cn(p.a, styles.b)} />;');
    const i = findByPath(computed, [0, 0])!;
    expect(i.editability.classes).toBe(false);
    expect(
      applyOp(computed, {
        kind: 'setClasses',
        target: refOf(computed, i),
        add: ['p-4'],
        remove: [],
      }),
    ).toMatchObject({ rejected: true, reason: 'locked' });

    const spreadLast = parseSource('a.tsx', 'const A = (p) => <a href="/x" {...p}>x</a>;');
    const a = findByPath(spreadLast, [0, 0])!;
    expect(
      applyOp(spreadLast, {
        kind: 'setProp',
        target: refOf(spreadLast, a),
        name: 'href',
        value: '/y',
      }),
    ).toMatchObject({ rejected: true, reason: 'locked' });
    // A new prop goes after the spread, where it cannot be overridden.
    const added = applyOp(spreadLast, {
      kind: 'setProp',
      target: refOf(spreadLast, a),
      name: 'target',
      value: '_blank',
    });
    expect(added).toEqual([expect.objectContaining({ text: ' target="_blank"' })]);
  });

  it('still edits classes on a .map() item', () => {
    const splices = applyOp(tree, {
      kind: 'setClasses',
      target: refOf(tree, at(0, 0, 0, 0, 0)),
      add: ['p-4'],
      remove: ['p-2'],
    });
    expect(isRejection(splices)).toBe(false);
    expect(splices).toEqual([expect.objectContaining({ text: 'p-4' })]);
  });

  it('re-finds a stale ref by path, and rejects when the path is gone', () => {
    const p = at(0, 0, 0);
    const stale = { ...refOf(tree, p), contentHash: 'old', start: 3 };
    expect(isRejection(applyOp(tree, { kind: 'remove', target: stale }))).toBe(false);
    expect(
      applyOp(tree, { kind: 'remove', target: { ...stale, jsxPath: [0, 0, 99] } }),
    ).toMatchObject({ rejected: true, reason: 'stale-target' });
    expect(
      applyOp(tree, { kind: 'remove', target: { ...refOf(tree, p), fileId: 'other' } }),
    ).toMatchObject({ rejected: true, reason: 'stale-target' });
  });

  it('refuses to move an element into another component', () => {
    expect(
      applyOp(tree, {
        kind: 'move',
        target: refOf(tree, at(0, 0, 0)),
        parent: refOf(tree, at(1, 0)),
        index: 0,
      }),
    ).toMatchObject({ rejected: true, reason: 'unsupported' });
  });

  it('refuses to move an element inside itself, and across files', () => {
    expect(
      applyOp(tree, {
        kind: 'move',
        target: refOf(tree, at(0, 0, 0)),
        parent: refOf(tree, at(0, 0, 0)),
        index: 0,
      }),
    ).toMatchObject({ rejected: true, reason: 'unsupported' });
    expect(
      applyOp(tree, {
        kind: 'move',
        target: refOf(tree, at(0, 0, 0)),
        parent: { ...refOf(tree, at(0, 0)), fileId: 'other' },
        index: 0,
      }),
    ).toMatchObject({ rejected: true, reason: 'cross-file' });
  });
});
