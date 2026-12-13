import { parseExpression } from '@babel/parser';
import path from 'node:path';
import {
  AnimationSchema,
  reject,
  type Animation,
  type Literal,
  type Rejection,
  type Splice,
} from '@openstudio/core';
import { literal } from './literal.js';
import { findParent, type NextNode, type NextSourceTree } from './parse.js';
import { printLiteral } from './print.js';

/**
 * Scroll-linked effects (task 2.22, decided 2026-11-22): one shared client component,
 * `components/openstudio/ScrollEffect.tsx`, written once and never edited. Each scrolling
 * element is wrapped in it, and the effect's values are literal props in the page:
 *
 *   <ScrollEffect from={{ y: 40 }} to={{ y: -40 }} offset={['start end', 'end start']} range={[0, 1]}>
 *     <section>…</section>
 *   </ScrollEffect>
 *
 * So every edit is a splice in one file, read back with the literal evaluator.
 */

export const SCROLL_COMPONENT = 'ScrollEffect';
/** Where the shared component goes, relative to the project root. */
export const SCROLL_FILE = 'components/openstudio/ScrollEffect.tsx';
const PROPS = ['from', 'to', 'offset', 'range'] as const;

/** The ScrollEffect wrapping `node`, if `node` is its one child and it is OpenStudio's. */
export function scrollWrapperOf(tree: NextSourceTree, node: NextNode): NextNode | undefined {
  const parent = findParent(tree, node);
  if (!parent || parent.name !== SCROLL_COMPONENT) return undefined;
  const bound = tree.importMap.get(SCROLL_COMPONENT);
  if (!bound || !/(^|\/)openstudio\/ScrollEffect(\.tsx?)?$/.test(bound.source)) return undefined;
  if (parent.slots.length !== 1 || parent.children[0] !== node) return undefined;
  return parent;
}

/**
 * The scroll effect on `node`: `undefined` when it has none, `'custom'` when it is wrapped
 * in ScrollEffect with props the studio cannot read (then it is never rewritten).
 */
export function readScroll(tree: NextSourceTree, node: NextNode): Animation | 'custom' | undefined {
  const wrapper = scrollWrapperOf(tree, node);
  if (!wrapper) return undefined;
  try {
    const values: Record<string, unknown> = {};
    for (const attr of wrapper.attributes) {
      if (attr.name === null || !(PROPS as readonly string[]).includes(attr.name)) return 'custom';
      if (attr.value?.kind !== 'expression') return 'custom';
      const text = tree.code.slice(attr.value.range.start + 1, attr.value.range.end - 1);
      values[attr.name] = literal(parseExpression(text, { plugins: ['typescript', 'jsx'] }));
    }
    const parsed = AnimationSchema.safeParse({
      trigger: 'scroll',
      ...(values.from && Object.keys(values.from).length > 0 ? { from: values.from } : {}),
      to: values.to,
      scroll: {
        offset: values.offset ?? ['start end', 'end start'],
        range: values.range ?? [0, 1],
      },
    });
    return parsed.success ? parsed.data : 'custom';
  } catch {
    return 'custom';
  }
}

/** The wrapper's props, in writing order. */
function propsOf(animation: Animation): Record<(typeof PROPS)[number], Literal> {
  return {
    from: (animation.from ?? {}) as Literal,
    to: animation.to as Literal,
    offset: (animation.scroll?.offset ?? ['start end', 'end start']) as Literal,
    range: (animation.scroll?.range ?? [0, 1]) as Literal,
  };
}

/**
 * How a file imports a project file, in the file's own style: `@/components/…` when it
 * already imports through the `@/` alias, else a relative path. A file with no imports of
 * its own project files yet (a new page) follows the project: `projectUsesAlias`.
 */
export function scrollImport(
  tree: Pick<NextSourceTree, 'path' | 'importMap'>,
  scrollFile: string,
  projectUsesAlias = false,
): string {
  const bare = scrollFile.replace(/\.[jt]sx?$/, '');
  const sources = [...tree.importMap.values()].map((i) => i.source);
  const local = sources.filter((s) => s.startsWith('@/') || s.startsWith('.'));
  if (local.some((s) => s.startsWith('@/')) || (local.length === 0 && projectUsesAlias)) {
    return `@/${bare.replace(/^src\//, '')}`;
  }
  const rel = path.posix.relative(path.posix.dirname(tree.path), bare);
  return rel.startsWith('.') ? rel : `./${rel}`;
}

/** What a wrap op needs to put ScrollEffect around an element. */
export function scrollWrapper(tree: NextSourceTree, animation: Animation, scrollFile: string) {
  return {
    tag: SCROLL_COMPONENT,
    props: propsOf(animation),
    import: { name: SCROLL_COMPONENT, from: scrollImport(tree, scrollFile) },
  };
}

/** Rewrites the wrapper's props in place: the element and everything else stay as they are. */
export function rewriteScroll(
  tree: NextSourceTree,
  wrapper: NextNode,
  animation: Animation,
): Splice[] {
  const next = propsOf(animation);
  const splices: Splice[] = [];
  for (const name of PROPS) {
    const attr = wrapper.attributes.find((a) => a.name === name);
    const text = `{${printLiteral(next[name])}}`;
    if (attr?.value) {
      // Only a value that changed is rewritten; the rest keep their exact text.
      const current = tree.code.slice(attr.value.range.start + 1, attr.value.range.end - 1);
      let same = false;
      try {
        same =
          JSON.stringify(literal(parseExpression(current, { plugins: ['typescript', 'jsx'] }))) ===
          JSON.stringify(next[name]);
      } catch {
        same = false;
      }
      if (!same) splices.push({ start: attr.value.range.start, end: attr.value.range.end, text });
    } else {
      const at = wrapper.attributes.at(-1)?.range.end ?? wrapper.attrInsertPos;
      splices.push({ start: at, end: at, text: ` ${name}=${text}` });
    }
  }
  return splices;
}

/** Takes the wrapper away, puts the element back where it was, and drops an unused import. */
export function unwrapScroll(
  tree: NextSourceTree,
  wrapper: NextNode,
  node: NextNode,
): Splice[] | Rejection {
  const { code } = tree;
  const lineStart = (pos: number) => code.lastIndexOf('\n', pos - 1) + 1;
  const source = code.slice(node.range.start, node.range.end);
  const sameLine = lineStart(node.range.start) === lineStart(wrapper.range.start);
  const outer = code.slice(lineStart(wrapper.range.start), wrapper.range.start);
  const inner = code.slice(lineStart(node.range.start), node.range.start);
  if (!sameLine && inner.trim() !== '') {
    return reject(
      'unsupported',
      'The element shares a line with other code inside its scroll wrapper',
    );
  }
  // On its own line inside the wrapper, the element moves back out one level.
  const text = sameLine
    ? source
    : source
        .split('\n')
        .map((line, i) =>
          i > 0 && line.startsWith(inner) ? outer + line.slice(inner.length) : line,
        )
        .join('\n');
  const splices: Splice[] = [{ start: wrapper.range.start, end: wrapper.range.end, text }];

  const uses = (code.match(/<ScrollEffect[\s>]/g) ?? []).length;
  if (uses === 1) {
    const found =
      /^import \{ ScrollEffect \} from (["'])[^"'\n]*openstudio\/ScrollEffect\1;?[ \t]*\r?\n/m.exec(
        code,
      );
    if (found) {
      let end = found.index + found[0].length;
      // With a blank line on both sides (or the top of the file above), take one with it.
      const eol = code.includes('\r\n') ? '\r\n' : '\n';
      const blankAbove = found.index === 0 || code.slice(0, found.index).endsWith(eol + eol);
      if (blankAbove && code.startsWith(eol, end)) end += eol.length;
      splices.push({ start: found.index, end, text: '' });
    }
  }
  return splices;
}
