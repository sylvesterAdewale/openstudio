import { applySplices, isRejection } from '@openstudio/core';
import {
  allNodes,
  applyOp,
  describeProps,
  parseSource,
  readAnimations,
  printNewNode,
} from '@openstudio/next';
import { describe, expect, it } from 'vitest';
import { BLOCKS, LIBRARY } from '../src/index.js';
import { componentSource } from '../src/source.js';

/**
 * Every library component must be fully editable in the studio (Phase 2.5 exit gate): it
 * parses, imports nothing from OpenStudio, and every animated element in it reads back as
 * effects the studio can edit, never as custom code.
 */
const COMPONENTS = LIBRARY.filter((e) => !e.inline);
describe.each(COMPONENTS.map((e) => [e.id, e] as const))('%s', (id, entry) => {
  const source = componentSource(id);
  const tree = parseSource(`components/ui/${id}.tsx`, source);

  it('parses, imports nothing from OpenStudio, and is a client file when it animates', () => {
    expect(tree.syntaxError).toBeUndefined();
    expect(tree.isClient).toBe(true);
    expect(source).not.toMatch(/@openstudio\//);
    expect(tree.exportMap.get(entry.export)).toBe(entry.export);
  });

  it('exports its props type and merges className with its base classes through cn()', () => {
    expect(source).toContain(`export type ${entry.export}Props = {`);
    expect(source).toContain("import { cn } from '@/lib/utils';");
    // Prettier may wrap a long call over lines, with a trailing comma.
    expect(source).toMatch(/cn\([^;]*?\bclassName,?\s*\)/);
  });

  it('starts with a header naming its id and version', () => {
    expect(source.split('\n')[0]).toBe(
      `// OpenStudio UI library: ${id} v${entry.version}. Yours to edit; OpenStudio never overwrites this file.`,
    );
  });

  it('reads back as editable effects, never custom code', () => {
    // Animated: a motion element, or an element a ScrollEffect wraps.
    const animated = [...allNodes(tree)].filter(
      (n) => n.name.startsWith('motion.') || readAnimations(tree, n).effects.length > 0,
    );
    expect(animated.length).toBeGreaterThan(0);
    for (const node of animated) {
      const read = readAnimations(tree, node);
      expect(read.custom, `<${node.name}> at ${JSON.stringify(node.jsxPath)}`).toBe(false);
      expect(read.effects.length > 0 || read.inStagger, node.name).toBeTruthy();
    }
  });

  it('writes back byte for byte: setting each effect to what was read changes nothing', () => {
    for (const node of [...allNodes(tree)]) {
      const read = readAnimations(tree, node);
      for (const effect of read.effects) {
        const ref = {
          fileId: tree.fileId,
          start: node.range.start,
          jsxPath: node.jsxPath,
          contentHash: tree.contentHash,
        };
        const splices = applyOp(tree, { kind: 'setAnimation', target: ref, animation: effect });
        const where = `<${node.name}> ${effect.trigger}`;
        if (isRejection(splices)) throw new Error(`${where}: ${splices.message}`);
        expect(applySplices(source, splices).code, where).toBe(source);
      }
    }
  });

  it('describes at least one editable prop, each with a default', () => {
    const props = describeProps(source, entry.export);
    expect(props.length).toBeGreaterThan(0);
    for (const p of props) expect(p.default, p.name).toBeDefined();
  });

  it('inserts the component it describes', () => {
    expect(entry.node.tag).toBe(entry.export);
  });
});

// Found by Raphael 2026-12-13: a block's text could not be edited on the canvas. Blocks are
// now markup in the page, where every element must be editable.
describe.each(BLOCKS.map((b) => [b.id, b] as const))('block %s', (_, block) => {
  const code = `export default function Page() {
  return (
    <main>
      ${printNewNode(block.node, '      ', '  ', '\n')}
    </main>
  );
}
`;
  const tree = parseSource('app/page.tsx', code);
  const nodes = [...allNodes(tree)].filter((n) => n.name !== 'main');

  it('is plain markup: no component, no import, every element movable and stylable', () => {
    expect(tree.syntaxError).toBeUndefined();
    expect(nodes.length).toBeGreaterThan(0);
    for (const n of nodes) {
      expect(n.kind, n.name).toBe('host');
      expect(n.editability, n.name).toMatchObject({ structure: true, classes: true });
    }
  });

  it('has all its text in elements of their own, so each is typed over on the canvas', () => {
    for (const n of nodes) {
      if (n.slots.some((s) => s.kind === 'text')) expect(n.editability.text, n.name).toBe(true);
    }
  });

  it('never styles an element from its parent, where the Design tab would not show it', () => {
    expect(code).not.toContain('[&');
  });
});

describe('Text reveal', () => {
  it('sets its timing per use', () => {
    const tree = parseSource('components/ui/text-reveal.tsx', componentSource('text-reveal'));
    // The stagger parent: the span inside the <p> (the <p> holds the screen-reader text too).
    const p = [...allNodes(tree)].find((n) =>
      readAnimations(tree, n).effects.some((e) => e.stagger),
    )!;
    expect(readAnimations(tree, p).perUse).toEqual({
      'inView.stagger.each': 'each',
      'inView.from.y': 'rise',
      'inView.transition.duration': 'duration',
    });
    expect(describeProps(componentSource('text-reveal'), 'TextReveal').map((p) => p.name)).toEqual([
      'text',
      'by',
      'each',
      'rise',
      'duration',
    ]);
  });
});

describe('cn()', () => {
  it('lets a passed class win over a clashing base class, and keeps the rest', async () => {
    const { cn } = await import('../lib/utils.js');
    expect(cn('rounded-full size-8 bg-zinc-900', 'size-12')).toBe(
      'rounded-full bg-zinc-900 size-12',
    );
    expect(cn('p-6', undefined, false && 'hidden')).toBe('p-6');
  });
});
