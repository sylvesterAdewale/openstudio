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

/**
 * Values "set per use" (task L.3): a library component's Motion code may use its own props
 * (with literal defaults) where a number would be. They read as their defaults, the studio
 * learns which values they are, and edits keep the prop names.
 */

const refOf = (tree: NextSourceTree, node: NextNode): NodeRef => ({
  fileId: tree.fileId,
  start: node.range.start,
  jsxPath: node.jsxPath,
  contentHash: tree.contentHash,
});
const HEAD = "'use client';\nimport { motion, stagger } from 'motion/react';\n";
const component = (params: string, jsx: string) =>
  `${HEAD}export function Reveal(${params}) {\n  return (\n    ${jsx}\n  );\n}\n`;

const readAt = (code: string, path: number[]) => {
  const tree = parseSource('components/ui/reveal.tsx', code);
  return readAnimations(tree, findByPath(tree, path)!);
};
const set = (code: string, path: number[], animation: Animation | null) => {
  const tree = parseSource('components/ui/reveal.tsx', code);
  const splices = applyOp(tree, {
    kind: 'setAnimation',
    target: refOf(tree, findByPath(tree, path)!),
    animation,
  });
  if (isRejection(splices)) throw new Error(splices.message);
  return applySplices(code, splices).code;
};

const fade = (delay: string) =>
  `<motion.p initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'tween', duration: 0.5, ${delay}, ease: 'easeOut' }}>Hi</motion.p>`;

describe('values set per use', () => {
  it('reads a prop used as a value as its default, and says which value it is', () => {
    const code = component('{ delay = 0.2 }: { delay?: number }', fade('delay'));
    expect(readAt(code, [0, 0])).toEqual({
      effects: [
        {
          trigger: 'appear',
          from: { opacity: 0, y: 24 },
          to: { opacity: 1, y: 0 },
          transition: { type: 'tween', duration: 0.5, delay: 0.2, ease: 'easeOut' },
        },
      ],
      custom: false,
      bound: { 'transition.delay': 'delay' },
      perUse: { 'appear.transition.delay': 'delay' },
    });
  });

  it('keeps the prop name when another value is edited', () => {
    const code = component('{ delay = 0.2 }', fade('delay'));
    const effect = readAt(code, [0, 0]).effects[0]!;
    const next = set(code, [0, 0], {
      ...effect,
      transition: { type: 'tween', duration: 0.8, delay: 0.2, ease: 'easeOut' },
    } as Animation);
    expect(next).toContain(`transition={{ type: "tween", duration: 0.8, delay, ease: "easeOut" }}`);
    expect(readAt(next, [0, 0]).perUse).toEqual({ 'appear.transition.delay': 'delay' });
  });

  it('keeps a prop whose default is zero, which a literal zero would not be written for', () => {
    const code = component('{ wait = 0 }', fade('delay: wait'));
    const effect = readAt(code, [0, 0]).effects[0]!;
    const next = set(code, [0, 0], { ...effect, to: { opacity: 1, y: 4 } } as Animation);
    expect(next).toContain('delay: wait');
  });

  it('reads a negated number prop, and keeps the minus sign when another value is edited', () => {
    const code = component(
      '{ lift = 6 }',
      `<motion.div whileHover={{ y: -lift, transition: { type: 'spring', duration: 0.3, bounce: 0 } }}>Hi</motion.div>`,
    );
    const read = readAt(code, [0, 0]);
    expect(read.effects[0]).toMatchObject({ trigger: 'hover', to: { y: -6 } });
    expect(read.perUse).toEqual({ 'hover.to.y': '-lift' });
    const next = set(code, [0, 0], {
      ...read.effects[0]!,
      transition: { type: 'spring', duration: 0.5, bounce: 0 },
    } as Animation);
    expect(next).toContain('whileHover={{ y: -lift, transition: { type: "spring", duration: 0.5');
    // Only a number prop can be negated.
    const text = component(
      "{ word = 'a' }",
      `<motion.div whileHover={{ y: -word }}>Hi</motion.div>`,
    );
    expect(readAt(text, [0, 0]).custom).toBe(true);
  });

  it('binds keyframe values and gesture values too', () => {
    const code = component(
      '{ rise = 24, lift = -4 }',
      `<motion.div initial={{ opacity: 0, y: rise }} animate={{ opacity: 1, y: 0 }} whileHover={{ y: lift }} transition={{ type: 'tween', duration: 0.5, ease: 'easeOut' }}>Hi</motion.div>`,
    );
    expect(readAt(code, [0, 0]).perUse).toEqual({
      'appear.from.y': 'rise',
      'hover.to.y': 'lift',
    });
  });

  it('binds the stagger interval and the children states', () => {
    const code = component(
      '{ each = 0.08, blur = "blur(8px)" }',
      `<motion.p initial="hidden" animate="visible" variants={{ visible: { transition: { delayChildren: stagger(each) } } }}><motion.span variants={{ hidden: { opacity: 0, filter: blur }, visible: { opacity: 1, filter: 'blur(0px)', transitionEnd: { filter: 'none' }, transition: { type: 'tween', duration: 0.4, ease: 'easeOut' } } }}>A</motion.span></motion.p>`,
    );
    const read = readAt(code, [0, 0]);
    expect(read.custom).toBe(false);
    expect(read.effects[0]).toMatchObject({
      stagger: { each: 0.08 },
      from: { filter: 'blur(8px)' },
    });
    expect(read.perUse).toEqual({ 'appear.stagger.each': 'each', 'appear.from.filter': 'blur' });

    // Staggering from the last child keeps both names: on the parent and on its child.
    const next = set(code, [0, 0], {
      ...read.effects[0]!,
      stagger: { each: 0.08, from: 'last' },
    } as Animation);
    expect(next).toContain('delayChildren: stagger(each, { from: "last" })');
    expect(next).toContain('hidden: { opacity: 0, filter: blur }');
  });

  it('is custom when a name is declared again inside the component', () => {
    const code = component(
      '{ delay = 0.2, items = [] }: { delay?: number; items?: number[] }',
      `<ul>{items.map((delay) => <motion.li key={delay} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ type: 'tween', duration: 0.5, delay, ease: 'easeOut' }}>A</motion.li>)}</ul>`,
    );
    expect(readAt(code, [0, 0, 0, 0]).custom).toBe(true);
  });

  it('is custom when a prop stands for a whole state, or has no literal default', () => {
    const whole = component(
      '{ start = { opacity: 0 } }',
      `<motion.p initial={start} animate={{ opacity: 1 }} transition={{ type: 'tween', duration: 0.5, ease: 'easeOut' }}>Hi</motion.p>`,
    );
    expect(readAt(whole, [0, 0]).custom).toBe(true);
    const computed = component('{ delay = Math.random() }', fade('delay'));
    expect(readAt(computed, [0, 0]).custom).toBe(true);
  });

  it('reads plain literals exactly as before: nothing bound', () => {
    const code = component('{ delay = 0.2 }', fade('delay: 0.3'));
    const read = readAt(code, [0, 0]);
    expect(read.bound).toBeUndefined();
    expect(read.perUse).toBeUndefined();
  });
});
