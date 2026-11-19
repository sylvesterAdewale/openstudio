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
const file = (jsx: string, head = '') =>
  `${head}export default function Page() {\n  return (\n    ${jsx}\n  );\n}\n`;
const CLIENT = "'use client';\nimport { motion, stagger } from 'motion/react';\n";
const SERVER = "import * as motion from 'motion/react-client';\n";

const stagger: Animation = {
  trigger: 'appear',
  from: { opacity: 0 },
  to: { opacity: 1 },
  transition: { type: 'tween', duration: 0.5, ease: 'easeOut' },
  stagger: { each: 0.1 },
};
const child = `variants={{ hidden: { opacity: 0 }, visible: { opacity: 1, transition: { type: 'tween', duration: 0.5, ease: 'easeOut' } } }}`;

const set = (code: string, path: number[], animation: Animation | null) => {
  const tree = parseSource('app/page.tsx', code);
  return applyOp(tree, {
    kind: 'setAnimation',
    target: refOf(tree, findByPath(tree, path)!),
    animation,
  });
};
const readAt = (code: string, path: number[]) => {
  const tree = parseSource('app/page.tsx', code);
  return readAnimations(tree, findByPath(tree, path)!);
};

describe('reading a stagger back', () => {
  it('reads hand-written staggerChildren, with an empty hidden state', () => {
    const code = file(
      `<motion.ul initial="hidden" whileInView="visible" variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.2 } } }}><motion.li ${child}>A</motion.li></motion.ul>`,
      SERVER,
    );
    expect(readAt(code, [0, 0]).effects[0]).toMatchObject({
      trigger: 'inView',
      stagger: { each: 0.2 },
      to: { opacity: 1 },
    });
    expect(readAt(code, [0, 0, 0])).toEqual({ effects: [], custom: false, inStagger: true });
  });

  it('is custom when the children disagree', () => {
    const code = file(
      `<motion.ul initial="hidden" animate="visible" variants={{ visible: { transition: { delayChildren: stagger(0.1) } } }}><motion.li ${child}>A</motion.li><motion.li variants={{ hidden: {}, visible: { scale: 2, transition: { type: 'spring', duration: 1, bounce: 0 } } }}>B</motion.li></motion.ul>`,
      CLIENT,
    );
    expect(readAt(code, [0, 0]).custom).toBe(true);
    expect(readAt(code, [0, 0, 0]).custom).toBe(true);
  });

  it('only trusts `stagger` imported from Motion, called with plain values', () => {
    const parent = (call: string, head: string) =>
      file(
        `<motion.ul initial="hidden" animate="visible" variants={{ visible: { transition: { delayChildren: ${call} } } }}><motion.li ${child}>A</motion.li></motion.ul>`,
        head,
      );
    const own =
      "'use client';\nimport { motion } from 'motion/react';\nimport { stagger } from './mine';\n";
    expect(readAt(parent('stagger(0.1)', own), [0, 0]).custom).toBe(true);
    expect(readAt(parent('stagger(gap)', CLIENT), [0, 0]).custom).toBe(true);
    expect(readAt(parent("stagger(0.1, { from: 'middle' })", CLIENT), [0, 0]).custom).toBe(true);
    expect(
      readAt(parent("stagger(0.1, { from: 'center' })", CLIENT), [0, 0]).effects[0],
    ).toMatchObject({ stagger: { each: 0.1, from: 'center' } });
  });

  it('a child with variants but no stagger parent is custom', () => {
    expect(
      readAt(file(`<div><motion.li ${child}>A</motion.li></div>`, CLIENT), [0, 0, 0]).custom,
    ).toBe(true);
  });
});

describe('writing a stagger', () => {
  it('refuses a component child, with what to do instead', () => {
    const result = set(file('<ul><li>A</li><Card /></ul>'), [0, 0], stagger);
    expect(isRejection(result) && result.message).toBe(
      '<Card> is a component. Wrap it in a stack so the stagger can animate the stack',
    );
  });

  it('refuses an element with no children', () => {
    expect(isRejection(set(file('<ul></ul>'), [0, 0], stagger))).toBe(true);
  });

  it('refuses staggering from the center in a Server Component file', () => {
    const result = set(file('<ul><li>A</li></ul>'), [0, 0], {
      ...stagger,
      stagger: { each: 0.1, from: 'center' },
    });
    expect(isRejection(result) && result.message).toContain('needs a client component');
  });

  it('refuses when a child has its own entrance', () => {
    const code = file(
      `<ul><motion.li initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ type: 'spring', duration: 0.3, bounce: 0 }}>A</motion.li></ul>`,
      SERVER,
    );
    expect(isRejection(set(code, [0, 0], stagger))).toBe(true);
  });

  it('a staggered child takes a hover but not an entrance, and keeps its variants', () => {
    const code = file(
      `<motion.ul initial="hidden" animate="visible" variants={{ visible: { transition: { delayChildren: stagger(0.1) } } }}><motion.li ${child}>A</motion.li></motion.ul>`,
      CLIENT,
    );
    const entrance = set(code, [0, 0, 0], { ...stagger, stagger: undefined } as Animation);
    expect(isRejection(entrance) && entrance.message).toContain("parent's stagger");

    const hover = set(code, [0, 0, 0], { trigger: 'hover', to: { scale: 1.05 } });
    if (isRejection(hover)) throw new Error(hover.message);
    const after = applySplices(code, hover).code;
    // Written in the adapter's quotes; the engine applies the project's Prettier config.
    expect(after).toContain(
      `<motion.li ${child.replaceAll("'", '"')} whileHover={{ scale: 1.05 }}>`,
    );
    expect(readAt(after, [0, 0, 0])).toMatchObject({ inStagger: true, custom: false });
  });

  it('changing the stagger timing rewrites the parent and every child, nothing else', () => {
    const code = file(
      `<motion.ul initial="hidden" animate="visible" variants={{ visible: { transition: { delayChildren: stagger(0.1) } } }}><motion.li ${child}>A</motion.li><motion.li ${child}>B</motion.li></motion.ul>`,
      CLIENT,
    );
    const splices = set(code, [0, 0], { ...stagger, to: { opacity: 0.8 }, stagger: { each: 0.2 } });
    if (isRejection(splices)) throw new Error(splices.message);
    const after = applySplices(code, splices).code;
    expect(after).toContain('stagger(0.2)');
    expect(after.match(/opacity: 0\.8/g)).toHaveLength(2);
    expect(after.split('\n').slice(0, 2)).toEqual(code.split('\n').slice(0, 2));
  });
});
