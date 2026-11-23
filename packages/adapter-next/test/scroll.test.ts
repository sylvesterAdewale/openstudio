import { applySplices, isRejection, type Animation, type NodeRef } from '@openstudio/core';
import { describe, expect, it } from 'vitest';
import {
  applyOp,
  findByPath,
  parseSource,
  readAnimations,
  type NextNode,
  type NextSourceTree,
} from '../src/index.js';

const refOf = (tree: NextSourceTree, node: NextNode): NodeRef => ({
  fileId: tree.fileId,
  start: node.range.start,
  jsxPath: node.jsxPath,
  contentHash: tree.contentHash,
});
const OURS = "import { ScrollEffect } from '../components/openstudio/ScrollEffect';\n";
const file = (jsx: string, head = OURS) =>
  `${head}\nexport default function Page() {\n  return (\n    <main>\n      ${jsx}\n    </main>\n  );\n}\n`;
const wrapped = (props: string, inner = '<section>A</section>') =>
  `<ScrollEffect ${props}>\n        ${inner}\n      </ScrollEffect>`;
const PLAIN = `from={{ y: 40 }} to={{ y: -40 }} offset={['start end', 'end start']} range={[0, 1]}`;
const parallax: Animation = {
  trigger: 'scroll',
  from: { y: 40 },
  to: { y: -40 },
  scroll: { offset: ['start end', 'end start'], range: [0, 1] },
};

const at = (code: string, path: number[]) => {
  const tree = parseSource('app/page.tsx', code);
  return { tree, node: findByPath(tree, path)! };
};
const set = (code: string, path: number[], animation: Animation | null, trigger?: 'scroll') => {
  const { tree, node } = at(code, path);
  return applyOp(tree, {
    kind: 'setAnimation',
    target: refOf(tree, node),
    animation,
    ...(trigger ? { trigger } : {}),
  });
};

describe('reading a scroll effect', () => {
  it('reads the wrapper’s literal props as the element’s scroll effect', () => {
    const { tree, node } = at(file(wrapped(PLAIN)), [0, 0, 0, 0]);
    expect(readAnimations(tree, node)).toEqual({ effects: [parallax], custom: false });
  });

  it('keeps the element’s own effects beside it', () => {
    const code = file(
      wrapped(PLAIN, '<motion.section whileHover={{ scale: 1.1 }}>A</motion.section>'),
      OURS + "import { motion } from 'motion/react';\n",
    );
    const { tree, node } = at(code, [0, 0, 0, 0]);
    expect(readAnimations(tree, node).effects.map((e) => e.trigger)).toEqual(['hover', 'scroll']);
  });

  it('is custom when a prop is computed, and is then never rewritten', () => {
    const code = file(wrapped(`from={{ y: start }} to={{ y: -40 }}`));
    const { tree, node } = at(code, [0, 0, 0, 0]);
    expect(readAnimations(tree, node)).toEqual({ effects: [], custom: true });
    expect(isRejection(set(code, [0, 0, 0, 0], parallax))).toBe(true);
  });

  it('a ScrollEffect that is not OpenStudio’s is just a component', () => {
    const code = file(wrapped(PLAIN), "import { ScrollEffect } from 'some-library';\n");
    const { tree, node } = at(code, [0, 0, 0, 0]);
    expect(readAnimations(tree, node)).toEqual({ effects: [], custom: false });
  });
});

describe('writing a scroll effect', () => {
  it('imports relatively when the file uses no @/ alias', () => {
    const code = file('<section>A</section>', '');
    const splices = set(code, [0, 0, 0], parallax);
    if (isRejection(splices)) throw new Error(splices.message);
    // No imports to copy a quote style from: the adapter's default quotes are used.
    expect(applySplices(code, splices).code).toMatch(
      /import \{ ScrollEffect \} from (['"])\.\.\/components\/openstudio\/ScrollEffect\1;/,
    );
  });

  it('a file with no imports gets the quote the project prefers (found by dogfood)', () => {
    // Dogfood built a page with no imports; the project's Prettier wants single quotes, and
    // the new import came out with double quotes.
    const code = file('<section>A</section>', '');
    for (const [animation, line] of [
      [parallax, "import { ScrollEffect } from '../components/openstudio/ScrollEffect';"],
      [
        { trigger: 'hover', to: { scale: 1.1 } } as Animation,
        "import * as motion from 'motion/react-client';",
      ],
    ] as const) {
      const tree = parseSource('app/page.tsx', code);
      tree.preferredQuote = "'";
      const node = findByPath(tree, [0, 0, 0])!;
      const splices = applyOp(tree, { kind: 'setAnimation', target: refOf(tree, node), animation });
      if (isRejection(splices)) throw new Error(splices.message);
      expect(applySplices(code, splices).code).toContain(line);
    }
  });

  it('removing one of two keeps the import for the other', () => {
    const code = file(`${wrapped(PLAIN)}\n      ${wrapped(PLAIN, '<p>B</p>')}`);
    const splices = set(code, [0, 0, 0, 0], null, 'scroll');
    if (isRejection(splices)) throw new Error(splices.message);
    const after = applySplices(code, splices).code;
    expect(after).toContain(OURS.trim());
    expect(after.match(/<ScrollEffect/g)).toHaveLength(1);
    expect(after).toContain('      <section>A</section>\n');
  });

  it('works on a component instance, which cannot carry Motion props itself', () => {
    const code = file('<Card />', OURS + "import { Card } from './card';\n");
    const splices = set(code, [0, 0, 0], parallax);
    if (isRejection(splices)) throw new Error(splices.message);
    const after = applySplices(code, splices).code;
    const { tree, node } = at(after, [0, 0, 0, 0]);
    expect(node.name).toBe('Card');
    expect(readAnimations(tree, node).effects).toEqual([parallax]);
  });
});
