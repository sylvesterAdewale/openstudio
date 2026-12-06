import type { OutlineFile, OutlineNode } from '@openstudio/engine';
import { describe, expect, it } from 'vitest';
import { reselect } from './selection.js';

const node = (id: string, name: string, jsxPath: number[], children: OutlineNode[] = []) =>
  ({
    id,
    name,
    kind: 'host',
    jsxPath,
    editability: { structure: true, props: true, classes: true, text: false },
    classes: [],
    slots: children.length,
    effects: [],
    animationLocked: false,
    inStagger: false,
    perUse: {},
    text: null,
    children,
  }) as OutlineNode;
const outline = (ids: [string, string]): OutlineFile[] => [
  {
    file: 'app/page.tsx',
    fileId: 'f',
    contentHash: 'h',
    components: [
      {
        name: 'Page',
        roots: [node(ids[0], 'main', [0, 0], [node(ids[1], 'h1', [0, 0, 0])])],
      },
    ],
  },
];

describe('reselect', () => {
  it('keeps a selection whose id still exists', () => {
    const files = outline(['f:10', 'f:20']);
    expect(reselect({ id: 'f:20', file: 'app/page.tsx', jsxPath: [0, 0, 0] }, files)).toEqual({
      id: 'f:20',
      file: 'app/page.tsx',
      jsxPath: [0, 0, 0],
    });
  });

  it('finds a selection by its path when an edit moved its id (found by dogfood)', () => {
    // An edit shifted every offset: the id the user clicked a moment ago points at nothing.
    const files = outline(['f:12', 'f:24']);
    expect(reselect({ id: 'f:20', file: 'app/page.tsx', jsxPath: [0, 0, 0] }, files)).toEqual({
      id: 'f:24',
      file: 'app/page.tsx',
      jsxPath: [0, 0, 0],
    });
  });
});
