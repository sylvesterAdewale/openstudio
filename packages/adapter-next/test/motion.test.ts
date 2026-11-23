import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applySplices,
  BUILT_IN_PRESETS,
  isRejection,
  type Animation,
  type NodeRef,
} from '@openstudio/core';
import { motionTransition } from '@openstudio/core';
import { describe, expect, it } from 'vitest';
import {
  allNodes,
  applyOp,
  findByPath,
  motionProps,
  parseSource,
  readAnimations,
  type NextNode,
  type NextSourceTree,
} from '../src/index.js';

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const refOf = (tree: NextSourceTree, node: NextNode): NodeRef => ({
  fileId: tree.fileId,
  start: node.range.start,
  jsxPath: node.jsxPath,
  contentHash: tree.contentHash,
});
const page = (tag: string) => `export default function Page() {\n  return ${tag};\n}\n`;
const read = (tag: string) => {
  const tree = parseSource('app/page.tsx', page(tag));
  return readAnimations(tree, findByPath(tree, [0, 0])!);
};

describe('emit, read, emit', () => {
  const outputs = readdirSync(FIXTURES).filter((d) => d.startsWith('setAnimation-'));

  it.each(outputs)(
    '%s: what was written reads back, and writing it again changes nothing',
    (name) => {
      const code = readFileSync(path.join(FIXTURES, name, 'output.tsx'), 'utf8');
      const tree = parseSource('app/page.tsx', code);
      for (const node of allNodes(tree)) {
        const result = readAnimations(tree, node);
        expect(result.custom, `${name} <${node.name}>`).toBe(false);
        for (const animation of result.effects) {
          const splices = applyOp(tree, {
            kind: 'setAnimation',
            target: refOf(tree, node),
            animation,
          });
          expect(splices, `${name} <${node.name}> ${animation.trigger}`).toEqual([]);
        }
      }
    },
  );

  it('round-trips every built-in preset byte for byte', () => {
    for (const preset of BUILT_IN_PRESETS) {
      const start = parseSource('app/page.tsx', page('<div className="box" />'));
      const first = applyOp(start, {
        kind: 'setAnimation',
        target: refOf(start, findByPath(start, [0, 0])!),
        animation: preset.animation,
      });
      if (isRejection(first)) throw new Error(`${preset.id}: ${first.message}`);
      const once = applySplices(start.code, first).code;

      const tree = parseSource('app/page.tsx', once);
      expect(tree.syntaxError, preset.id).toBeUndefined();
      // A scroll preset wraps the element in ScrollEffect and leaves the div itself plain.
      const node = [...allNodes(tree)].find((n) => n.name === 'motion.div' || n.name === 'div')!;
      const back = readAnimations(tree, node);
      expect(back, preset.id).toEqual({ effects: [preset.animation], custom: false });

      // Removing it restores the original file exactly.
      const removed = applyOp(tree, {
        kind: 'setAnimation',
        target: refOf(tree, node),
        animation: null,
      });
      if (isRejection(removed)) throw new Error(removed.message);
      expect(applySplices(once, removed).code, preset.id).toBe(start.code);
    }
  });
});

describe('motionProps', () => {
  it('writes props, keyframe keys and transition keys in a fixed order', () => {
    const hover: Animation = {
      trigger: 'hover',
      to: { borderRadius: 8, opacity: 0.5, x: 1 },
      transition: { type: 'spring', bounce: 0, duration: 0.3 },
    };
    const entrance: Animation = {
      trigger: 'appear',
      to: { y: 0, opacity: 1 },
      from: { y: 10, opacity: 0 },
      transition: { type: 'tween', ease: 'linear', duration: 1 },
    };
    expect(motionProps([hover, entrance])).toEqual([
      ['initial', '{ opacity: 0, y: 10 }'],
      ['animate', '{ opacity: 1, y: 0 }'],
      [
        'whileHover',
        '{ opacity: 0.5, x: 1, borderRadius: 8, transition: { type: "spring", duration: 0.3, bounce: 0 } }',
      ],
      ['transition', '{ type: "tween", duration: 1, ease: "linear" }'],
    ]);
  });
});

describe('readAnimations', () => {
  it('reads hand-written Motion props made of literals', () => {
    expect(
      read(
        '<motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, ease: "easeOut" }} />',
      ),
    ).toEqual({
      custom: false,
      effects: [
        {
          trigger: 'appear',
          from: { opacity: 0, x: -20 },
          to: { opacity: 1, x: 0 },
          transition: { type: 'tween', duration: 0.4, ease: 'easeOut' },
        },
      ],
    });
    expect(
      read(
        '<motion.div animate={{ rotate: 360 }} transition={{ type: "tween", duration: 2, ease: "linear", repeat: Infinity }} />',
      ).effects[0],
    ).toMatchObject({
      trigger: 'loop',
      loop: { repeatType: 'loop' },
    });
  });

  it('treats anything it does not fully understand as custom, never guessing', () => {
    for (const tag of [
      '<motion.div animate={{ opacity: visible ? 1 : 0 }} transition={{ type: "spring", duration: 0.6, bounce: 0.2 }} />', // state
      '<motion.div animate={controls} />', // a variable
      '<motion.div style={{ x }} />', // a motion value
      '<motion.div variants={list} initial="hidden" animate="visible" />', // variants
      '<motion.div animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ type: "spring", duration: 0.6, bounce: 0.2 }} />',
      '<motion.div animate={{ wobble: 3 }} transition={{ type: "spring", duration: 0.6, bounce: 0.2 }} />', // unknown key
      '<motion.div animate={{ opacity: 1 }} transition={{ type: "inertia" }} />',
      '<motion.div animate={{ opacity: 1 }} transition={{ type: "spring", stiffness: 300, damping: 20 }} />',
      '<motion.div {...props} />',
      '<motion.div initial={{ opacity: 0 }} />', // an initial with nothing to animate to
    ]) {
      expect(read(tag), tag).toEqual({ effects: [], custom: true });
    }
  });

  it('has nothing to say about elements that are not motion elements', () => {
    expect(read('<div className="x" />')).toEqual({ effects: [], custom: false });
    expect(read('<motion.div className="x" />')).toEqual({ effects: [], custom: false });
  });
});

describe('setAnimation refusals', () => {
  const fade = BUILT_IN_PRESETS[0]!.animation;
  const apply = (tag: string, animation: Animation | null) => {
    const tree = parseSource('app/page.tsx', page(tag));
    return applyOp(tree, {
      kind: 'setAnimation',
      target: refOf(tree, findByPath(tree, [0, 0])!),
      animation,
    });
  };

  it('never rewrites hand-written animation code', () => {
    expect(apply('<motion.div animate={controls} />', fade)).toMatchObject({
      rejected: true,
      reason: 'locked',
    });
    expect(apply('<motion.div animate={controls} />', null)).toMatchObject({
      rejected: true,
      reason: 'locked',
    });
  });

  it('refuses an entrance and a loop on one element, and what is not built yet', () => {
    const loop = BUILT_IN_PRESETS.find((p) => p.id === 'float-loop')!.animation;
    expect(
      apply(
        '<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ type: "tween", duration: 0.5, ease: "easeOut" }} />',
        loop,
      ),
    ).toMatchObject({ rejected: true, reason: 'unsupported' });
    expect(apply('<Card />', fade)).toMatchObject({ rejected: true, reason: 'unsupported' });
    expect(apply('<div />', { ...fade, stagger: { each: 0.1 } })).toMatchObject({
      rejected: true,
      reason: 'unsupported',
    });
  });

  it('keeps the import while another element in the file still uses motion', () => {
    const code = `import * as motion from "motion/react-client";\n\n${page('<main><motion.h1 animate={{ opacity: 1 }} transition={{ type: "spring", duration: 0.6, bounce: 0.2 }}>A</motion.h1><motion.p animate={{ opacity: 1 }} transition={{ type: "spring", duration: 0.6, bounce: 0.2 }}>B</motion.p></main>')}`;
    const tree = parseSource('app/page.tsx', code);
    const h1 = [...allNodes(tree)].find((n) => n.name === 'motion.h1')!;
    const splices = applyOp(tree, {
      kind: 'setAnimation',
      target: refOf(tree, h1),
      animation: null,
    });
    if (isRejection(splices)) throw new Error(splices.message);
    const out = applySplices(code, splices).code;
    expect(out).toContain('import * as motion from "motion/react-client";');
    expect(out).toContain('<h1>A</h1><motion.p');
  });
});

describe('gestures without a transition', () => {
  // Decided 2026-11-16: common hand-written code like this must be editable, not "custom".
  it('reads, and writes back unchanged', () => {
    const tag = '<motion.button whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.95 }} />';
    const tree = parseSource('app/page.tsx', page(tag));
    const node = findByPath(tree, [0, 0])!;
    const back = readAnimations(tree, node);
    expect(back).toEqual({
      custom: false,
      effects: [
        { trigger: 'hover', to: { scale: 1.1 } },
        { trigger: 'press', to: { scale: 0.95 } },
      ],
    });
    for (const animation of back.effects) {
      expect(applyOp(tree, { kind: 'setAnimation', target: refOf(tree, node), animation })).toEqual(
        [],
      );
    }
  });

  it('is still required for entrances and loops', () => {
    expect(read('<motion.div animate={{ opacity: 1 }} />')).toEqual({ effects: [], custom: true });
  });
});

describe('preview and codegen agree', () => {
  it('the written transition is exactly the object the preview passes to Motion', () => {
    // Scroll effects have no timing: the scroll position drives them.
    for (const preset of BUILT_IN_PRESETS.filter((p) => p.animation.trigger !== 'scroll')) {
      // A gesture carries its transition inside its own prop; the rest write it at the top.
      const gesture = { hover: 'whileHover', press: 'whileTap' }[
        preset.animation.trigger as string
      ];
      const props = motionProps([preset.animation]);
      const evaluated = gesture
        ? new Function(`return (${props.find(([name]) => name === gesture)![1]});`)().transition
        : new Function(`return (${props.find(([name]) => name === 'transition')![1]});`)();
      expect(evaluated, preset.id).toEqual(motionTransition(preset.animation));
    }
    const hover: Animation = {
      trigger: 'hover',
      to: { scale: 1.1 },
      transition: { type: 'tween', duration: 0.2, delay: 0.1, ease: [0.3, 0, 0.2, 1] },
    };
    const written = motionProps([hover])[0]![1];
    expect(new Function(`return (${written});`)().transition).toEqual(motionTransition(hover));
  });
});
