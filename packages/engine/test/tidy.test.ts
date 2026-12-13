import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Animation, NodeRef } from '@openstudio/core';
import * as prettier from 'prettier';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { diffSplice } from '../src/format.js';
import { Project, type OutlineNode } from '../src/index.js';

/**
 * Regression: adding six classes to a <p> in the studio left a 125-character line, and
 * `pnpm format:check` failed on a file the studio had written. The dogfood landing page had
 * lines up to 123 characters.
 */
const PAGE = [
  'export default function Page() {',
  '  return (',
  '    <main>',
  '      <p className="text-sm">Body</p>',
  '      <section id="features" className="grid gap-4">',
  '        <h2>Title</h2>',
  '      </section>',
  '    </main>',
  '  );',
  '}',
  '',
].join('\n');

let root: string;
let project: Project;
const disk = () => readFile(path.join(root, 'app/page.tsx'), 'utf8');
const prettierAccepts = async () => {
  const code = await disk();
  return (await prettier.format(code, { parser: 'typescript' })) === code;
};

async function refTo(name: string): Promise<NodeRef> {
  const outline = (await project.outline('/'))![0]!;
  const all = (nodes: OutlineNode[]): OutlineNode[] =>
    nodes.flatMap((n) => [n, ...all(n.children)]);
  const node = all(outline.components.flatMap((c) => c.roots)).find((n) => n.name === name)!;
  return {
    fileId: outline.fileId,
    start: Number(node.id.split(':')[1]),
    jsxPath: node.jsxPath,
    contentHash: outline.contentHash,
  };
}

beforeEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = await mkdtemp(path.join(os.tmpdir(), 'openstudio-tidy-'));
  await mkdir(path.join(root, 'app'), { recursive: true });
  await writeFile(path.join(root, 'app/page.tsx'), PAGE);
  project = new Project(root);
  await project.scan();
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe('re-wrapping an edited element', () => {
  it('leaves an edit alone when the line still fits', async () => {
    await project.applyOp('1', {
      kind: 'setClasses',
      target: await refTo('p'),
      add: ['mt-2'],
      remove: [],
    });
    expect(await disk()).toBe(PAGE.replace('"text-sm"', '"text-sm mt-2"'));
  });

  it('re-wraps a text element that a class edit made too long, and undoes exactly', async () => {
    const add = [
      'text-zinc-500',
      'lg:p-4',
      'lg:max-w-full',
      'lg:h-40',
      'lg:w-1/2',
      'lg:px-2',
      'lg:block',
    ];
    const reply = await project.applyOp('1', {
      kind: 'setClasses',
      target: await refTo('p'),
      add,
      remove: [],
    });
    expect(reply.type).toBe('applied');
    expect(await disk()).toBe(
      PAGE.replace(
        '      <p className="text-sm">Body</p>',
        [
          '      <p className="text-sm text-zinc-500 lg:p-4 lg:max-w-full lg:h-40 lg:w-1/2 lg:px-2 lg:block">',
          '        Body',
          '      </p>',
        ].join('\n'),
      ),
    );
    expect(await prettierAccepts()).toBe(true);
    // The node is still where the reply says it is.
    if (reply.type === 'applied')
      expect((await disk()).slice(reply.remapped[0]!.to.start).startsWith('<p ')).toBe(true);

    expect((await project.undo('2')).type).toBe('applied');
    expect(await disk()).toBe(PAGE);
  });

  it('re-wraps long text set from the canvas', async () => {
    const text = 'Design and animate on the real app. Every change is a clean diff you can review.';
    await project.applyOp('1', { kind: 'setText', target: await refTo('p'), text });
    expect(await disk()).toBe(
      PAGE.replace(
        '      <p className="text-sm">Body</p>',
        // Prettier fills text to the line width. A line break between words in JSX text
        // renders as a single space, so the page reads the same.
        [
          '      <p className="text-sm">',
          '        Design and animate on the real app. Every change is a clean diff you can',
          '        review.',
          '      </p>',
        ].join('\n'),
      ),
    );
    expect(await prettierAccepts()).toBe(true);
  });

  it('re-wraps only the opening tag of an element that has children', async () => {
    const add = [
      'md:grid-cols-3',
      'px-6',
      'py-16',
      'mx-auto',
      'w-full',
      'max-w-5xl',
      'items-start',
    ];
    await project.applyOp('1', {
      kind: 'setClasses',
      target: await refTo('section'),
      add,
      remove: [],
    });
    expect(await disk()).toBe(
      PAGE.replace(
        '      <section id="features" className="grid gap-4">',
        [
          '      <section',
          '        id="features"',
          '        className="grid gap-4 md:grid-cols-3 px-6 py-16 mx-auto w-full max-w-5xl items-start"',
          '      >',
        ].join('\n'),
      ),
    );
    expect(await prettierAccepts()).toBe(true);
  });

  it("follows the project's own line width", async () => {
    await writeFile(path.join(root, '.prettierrc'), JSON.stringify({ printWidth: 120 }));
    const add = ['text-zinc-500', 'lg:p-4', 'lg:max-w-full', 'lg:h-40', 'lg:w-1/2'];
    await project.applyOp('1', { kind: 'setClasses', target: await refTo('p'), add, remove: [] });
    // 90 characters: over the default 80, inside this project's 120. Left on one line.
    expect(await disk()).toBe(PAGE.replace('"text-sm"', `"text-sm ${add.join(' ')}"`));
  });
});

describe('diffSplice', () => {
  it('finds the one changed region', () => {
    expect(diffSplice('abcdef', 'abXYef')).toEqual([{ start: 2, end: 4, text: 'XY' }]);
    expect(diffSplice('abc', 'abc')).toEqual([]);
    expect(diffSplice('abc', 'abXc')).toEqual([{ start: 2, end: 2, text: 'X' }]);
    expect(diffSplice('aaa', 'aa')).toEqual([{ start: 2, end: 3, text: '' }]);
  });
});

describe('animation edits', () => {
  const fadeUp = {
    trigger: 'inView',
    from: { opacity: 0, y: 24 },
    to: { opacity: 1, y: 0 },
    transition: { type: 'spring', duration: 0.6, bounce: 0.2 },
    viewport: { once: true, amount: 0.3 },
  } as const;

  it('writes Motion props one per line, and removing them restores the file exactly', async () => {
    const added = await project.applyOp('1', {
      kind: 'setAnimation',
      target: await refTo('section'),
      animation: fadeUp,
    });
    expect(added.type).toBe('applied');
    expect(await disk()).toBe(
      'import * as motion from "motion/react-client";\n\n' +
        PAGE.replace(
          '      <section id="features" className="grid gap-4">',
          [
            '      <motion.section',
            '        id="features"',
            '        className="grid gap-4"',
            '        initial={{ opacity: 0, y: 24 }}',
            '        whileInView={{ opacity: 1, y: 0 }}',
            '        viewport={{ once: true, amount: 0.3 }}',
            '        transition={{ type: "spring", duration: 0.6, bounce: 0.2 }}',
            '      >',
          ].join('\n'),
        ).replace('      </section>', '      </motion.section>'),
    );
    expect(await prettierAccepts()).toBe(true);
    // The reply points at the element under its new name.
    if (added.type === 'applied') {
      expect((await disk()).slice(added.remapped[0]!.to.start).startsWith('<motion.section')).toBe(
        true,
      );
    }

    const outline = (await project.outline('/'))![0]!;
    const section = outline.components[0]!.roots[0]!.children[1]!;
    expect(section).toMatchObject({
      name: 'motion.section',
      effects: [fadeUp],
      animationLocked: false,
    });

    const removed = await project.applyOp('2', {
      kind: 'setAnimation',
      target: await refTo('motion.section'),
      animation: null,
    });
    expect(removed.type).toBe('applied');
    expect(await disk()).toBe(PAGE);

    // And undo brings the animated version back, then away again.
    expect((await project.undo('3')).type).toBe('applied');
    expect(await disk()).toContain('<motion.section');
    expect((await project.undo('4')).type).toBe('applied');
    expect(await disk()).toBe(PAGE);
  });

  it('a scroll effect wraps the element in ScrollEffect, written once, and unwraps cleanly', async () => {
    const parallax: Animation = {
      trigger: 'scroll',
      from: { y: 40 },
      to: { y: -40 },
      scroll: { offset: ['start end', 'end start'], range: [0, 1] },
    };
    const added = await project.applyOp('1', {
      kind: 'setAnimation',
      target: await refTo('section'),
      animation: parallax,
    });
    expect(added.type).toBe('applied');
    const shared = await readFile(
      path.join(root, 'components/openstudio/ScrollEffect.tsx'),
      'utf8',
    );
    expect(shared).toMatch(/^['"]use client['"];/m);
    expect(await prettierAccepts()).toBe(true);
    const code = await disk();
    expect(code).toContain('import { ScrollEffect } from "../components/openstudio/ScrollEffect";');
    expect(code).toContain('<ScrollEffect\n');
    // The selection stays on the element, where the effect is edited, not on the wrapper.
    if (added.type !== 'applied') throw new Error('not applied');
    expect(code.slice(added.remapped[0]!.to.start).startsWith('<section')).toBe(true);

    const outline = (await project.outline('/'))![0]!;
    const all = (nodes: OutlineNode[]): OutlineNode[] =>
      nodes.flatMap((n) => [n, ...all(n.children)]);
    const section = all(outline.components[0]!.roots).find((n) => n.name === 'section')!;
    expect(section.effects).toEqual([parallax]);

    // Changing it rewrites the wrapper's props, and the wrapper's tag is laid out afresh.
    const edited = await project.applyOp('1b', {
      kind: 'setAnimation',
      target: await refTo('section'),
      animation: { ...parallax, scroll: { offset: ['start center', 'end start'], range: [0, 1] } },
    });
    expect(edited.type).toBe('applied');
    expect(await disk()).toContain('offset={["start center", "end start"]}');
    expect(await prettierAccepts()).toBe(true);

    const removed = await project.applyOp('2', {
      kind: 'setAnimation',
      target: await refTo('section'),
      animation: null,
      trigger: 'scroll',
    });
    expect(removed.type).toBe('applied');
    expect(await disk()).toBe(PAGE);
    // The shared file stays: other scroll effects may use it.
    expect(await readFile(path.join(root, 'components/openstudio/ScrollEffect.tsx'), 'utf8')).toBe(
      shared,
    );
  });

  describe('wrap in a motion layer', () => {
    const float = {
      trigger: 'loop',
      to: { y: -8 },
      transition: { type: 'tween', duration: 2, ease: 'easeInOut' },
      loop: { repeatType: 'mirror' },
    } as const;
    const outlineNodes = async () => {
      const outline = (await project.outline('/'))![0]!;
      const all = (nodes: OutlineNode[]): OutlineNode[] =>
        nodes.flatMap((n) => [n, ...all(n.children)]);
      return all(outline.components.flatMap((c) => c.roots));
    };

    it('an entrance on a looping element goes on a wrapper, in one undo step', async () => {
      await project.applyOp('1', {
        kind: 'setAnimation',
        target: await refTo('section'),
        animation: float,
      });
      const looping = await disk();
      const reply = await project.applyOp('2', {
        kind: 'setAnimation',
        target: await refTo('motion.section'),
        animation: fadeUp,
        layer: true,
      });
      expect(reply.type).toBe('applied');
      expect(await prettierAccepts()).toBe(true);
      const nodes = await outlineNodes();
      const wrapper = nodes.find((n) => n.name === 'motion.div')!;
      expect(wrapper.effects).toEqual([fadeUp]);
      expect(wrapper.children[0]).toMatchObject({ name: 'motion.section', effects: [float] });
      // The selection moves to where the new effect lives.
      if (reply.type === 'applied')
        expect(reply.remapped[0]!.to.start).toBe(Number(wrapper.id.split(':')[1]));

      expect((await project.undo('3')).type).toBe('applied');
      expect(await disk()).toBe(looping);
    });

    it('a loop on an element with an entrance moves the entrance to the wrapper', async () => {
      await project.applyOp('1', {
        kind: 'setAnimation',
        target: await refTo('section'),
        animation: fadeUp,
      });
      const reply = await project.applyOp('2', {
        kind: 'setAnimation',
        target: await refTo('motion.section'),
        animation: float,
        layer: true,
      });
      expect(reply.type).toBe('applied');
      expect(await prettierAccepts()).toBe(true);
      const nodes = await outlineNodes();
      const wrapper = nodes.find((n) => n.name === 'motion.div')!;
      expect(wrapper.effects).toEqual([fadeUp]);
      const section = wrapper.children[0]!;
      expect(section).toMatchObject({ name: 'motion.section', effects: [float] });
      if (reply.type === 'applied')
        expect(reply.remapped[0]!.to.start).toBe(Number(section.id.split(':')[1]));
    });

    it('a component instance is animated through a wrapper', async () => {
      await writeFile(
        path.join(root, 'app/page.tsx'),
        PAGE.replace('        <h2>Title</h2>', '        <Card />').replace(
          'export default',
          'function Card() {\n  return <div>Card</div>;\n}\n\nexport default',
        ),
      );
      await project.scan();
      const reply = await project.applyOp('1', {
        kind: 'setAnimation',
        target: await refTo('Card'),
        animation: fadeUp,
        layer: true,
      });
      expect(reply.type).toBe('applied');
      expect(await prettierAccepts()).toBe(true);
      expect(await disk()).toContain('>\n          <Card />\n        </motion.div>');
    });

    it('is refused when the effect fits on the element itself', async () => {
      const reply = await project.applyOp('1', {
        kind: 'setAnimation',
        target: await refTo('section'),
        animation: fadeUp,
        layer: true,
      });
      expect(reply).toMatchObject({
        type: 'rejected',
        message: 'This effect fits on the element itself; no motion layer is needed',
      });
    });
  });

  it('a stagger lays out children that have elements of their own (found by dogfood)', async () => {
    // Dogfood staggered three feature cards, each a div with a heading and a paragraph; the
    // cards' opening tags were left on one line far past the width.
    const card = (title: string) =>
      [
        '        <div className="flex flex-col gap-4 rounded-2xl bg-zinc-50 p-6">',
        `          <h2 className="text-2xl font-semibold">${title}</h2>`,
        '          <p className="text-sm text-zinc-500">Plain React.</p>',
        '        </div>',
      ].join('\n');
    const cards = PAGE.replace(
      '        <h2>Title</h2>',
      [card('Real code'), card('Local first'), card('Clean diffs')].join('\n'),
    );
    await writeFile(path.join(root, 'app/page.tsx'), cards);
    await project.scan();
    expect(await prettierAccepts()).toBe(true);
    // As dogfood did it: In view first, then stagger turned on as a second edit.
    await project.applyOp('1', {
      kind: 'setAnimation',
      target: await refTo('section'),
      animation: fadeUp,
    });
    const added = await project.applyOp('2', {
      kind: 'setAnimation',
      target: await refTo('motion.section'),
      animation: { ...fadeUp, stagger: { each: 0.1 } },
    });
    expect(added.type).toBe('applied');
    expect((await disk()).match(/<motion\.div\n/g)).toHaveLength(3);
    expect(await prettierAccepts()).toBe(true);
  });

  it('a stagger lays out the parent and every child, and removing it restores the file', async () => {
    const list = PAGE.replace(
      '        <h2>Title</h2>',
      ['        <h2>One</h2>', '        <h2>Two</h2>', '        <h2>Three</h2>'].join('\n'),
    );
    await writeFile(path.join(root, 'app/page.tsx'), list);
    await project.scan();
    const added = await project.applyOp('1', {
      kind: 'setAnimation',
      target: await refTo('section'),
      animation: { ...fadeUp, stagger: { each: 0.1 } },
    });
    expect(added).toMatchObject({ type: 'applied' });
    const code = await disk();
    expect(await prettierAccepts()).toBe(true);
    expect(code).toContain('variants={{ visible: { transition: { staggerChildren: 0.1 } } }}');
    expect(code.match(/<motion\.h2\n/g)).toHaveLength(3);

    const outline = (await project.outline('/'))![0]!;
    const section = outline.components[0]!.roots[0]!.children[1]!;
    expect(section.effects[0]).toEqual({ ...fadeUp, stagger: { each: 0.1 } });
    expect(section.children.map((c) => c.inStagger)).toEqual([true, true, true]);

    // One op, one undo step.
    expect((await project.undo('2')).type).toBe('applied');
    expect(await disk()).toBe(list);
    expect((await project.redo('3')).type).toBe('applied');
    const removed = await project.applyOp('4', {
      kind: 'setAnimation',
      target: await refTo('motion.section'),
      animation: null,
    });
    expect(removed.type).toBe('applied');
    expect(await disk()).toBe(list);
  });
});
