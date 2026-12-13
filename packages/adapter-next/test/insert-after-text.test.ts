import { applySplices, isRejection } from '@openstudio/core';
import { format } from 'prettier';
import { describe, expect, it } from 'vitest';
import { applyOp, findByPath, parseSource } from '../src/index.js';

/** Adds a `<div>` as the last child of the component's root element. */
const append = (code: string) => {
  const tree = parseSource('app/page.tsx', code);
  const parent = findByPath(tree, [0, 0])!;
  const splices = applyOp(tree, {
    kind: 'insert',
    parent: {
      fileId: tree.fileId,
      start: parent.range.start,
      jsxPath: parent.jsxPath,
      contentHash: tree.contentHash,
    },
    index: parent.slots.length,
    node: { tag: 'div', classes: ['p-2'], text: 'New' },
  });
  if (isRejection(splices)) throw new Error(splices.message);
  return applySplices(code, splices).code;
};
const component = (body: string) => `export function Counter() {\n  return (\n${body}\n  );\n}\n`;

// Found by CI 2026-12-13: a Header added to the example app's counter button was written as
// `Clicked {count} times<Header />`, which Prettier rejects.
describe('adding an element after text', () => {
  it('puts it on its own line when the text has lines of its own', async () => {
    const out = append(component('    <button>\n      Clicked {count} times\n    </button>'));
    expect(out).toBe(
      component(
        '    <button>\n      Clicked {count} times\n      <div className="p-2">New</div>\n    </button>',
      ),
    );
    expect(await format(out, { parser: 'babel-ts' })).toBe(out);
  });

  it('stays on the line when the whole element is on one', () => {
    const out = append(component('    <p>Clicked {count} times</p>'));
    expect(out).toContain('<p>Clicked {count} times<div className="p-2">New</div></p>');
  });
});
