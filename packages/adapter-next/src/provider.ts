import { reject, type Rejection, type Splice } from '@openstudio/core';
import { allNodes, type NextNode, type NextSourceTree } from './parse.js';
import { scrollImport } from './scroll.js';

/**
 * Reduced motion (task 2.23, decided 2026-11-23): the root layout wraps `{children}` in a
 * small client component, `components/openstudio/motion-provider.tsx`, that renders Motion's
 * `<MotionConfig reducedMotion="user">`. Visitors whose OS asks for less motion then get it.
 */

export const PROVIDER_COMPONENT = 'MotionProvider';
export const PROVIDER_FILE = 'components/openstudio/motion-provider.tsx';
const OURS = /(^|\/)openstudio\/motion-provider(\.[jt]sx?)?$/;

const eolOf = (code: string) => (code.includes('\r\n') ? '\r\n' : '\n');

/** OpenStudio's MotionProvider in this file, if there is one. */
export function findProvider(tree: NextSourceTree): NextNode | undefined {
  const bound = tree.importMap.get(PROVIDER_COMPONENT);
  if (!bound || !OURS.test(bound.source)) return undefined;
  return [...allNodes(tree)].find((n) => n.name === PROVIDER_COMPONENT);
}

/** The `{children}` the layout renders its pages through. */
function childrenSlot(tree: NextSourceTree) {
  for (const node of allNodes(tree)) {
    for (const slot of node.slots) {
      if (slot.kind !== 'expression') continue;
      if (/^\{\s*children\s*\}$/.test(tree.code.slice(slot.range.start, slot.range.end))) {
        return slot.range;
      }
    }
  }
  return undefined;
}

/** True when this file animates something: it imports Motion or the shared ScrollEffect. */
export function usesMotion(tree: NextSourceTree): boolean {
  return [...tree.importMap.values()].some(
    (i) =>
      /^(motion\/react|motion\/react-client|framer-motion)$/.test(i.source) ||
      /(^|\/)openstudio\/ScrollEffect(\.tsx?)?$/.test(i.source),
  );
}

/**
 * Wraps the layout's `{children}` in MotionProvider and imports it. With a `printWidth`, a
 * line that would get longer than that is broken the way Prettier breaks it.
 */
export function addProvider(
  tree: NextSourceTree,
  providerFile: string,
  printWidth = Infinity,
): Splice[] | Rejection {
  if (findProvider(tree)) return [];
  const slot = childrenSlot(tree);
  if (!slot) {
    return reject(
      'unsupported',
      `${tree.path} does not render {children}, so it cannot be wrapped`,
    );
  }
  const { code } = tree;
  const eol = eolOf(code);
  const quote = /^import[^'"\n]*'/m.test(code)
    ? "'"
    : tree.hasImports
      ? '"'
      : (tree.preferredQuote ?? '"');
  const semi = tree.hasImports && code[tree.importInsertPos - 1] !== ';' ? '' : ';';
  const from = scrollImport(tree, providerFile);
  const line = `import { ${PROVIDER_COMPONENT} } from ${quote}${from}${quote}${semi}`;
  const pos = tree.importInsertPos;
  let wrapped = `<${PROVIDER_COMPONENT}>${code.slice(slot.start, slot.end)}</${PROVIDER_COMPONENT}>`;
  const lineStart = code.lastIndexOf('\n', slot.start - 1) + 1;
  const lineEnd = /\r?\n|$/.exec(code.slice(slot.end))!.index + slot.end;
  const before = code.slice(lineStart, slot.start);
  const after = code.slice(slot.end, lineEnd);
  const length = before.length + wrapped.length + after.length;
  // `<body …>{children}</body>` on one line: the only case where a break changes no spacing.
  const tag = /^([ \t]*)<(\w+)(?:\s.*)?>$/.exec(before);
  if (length > printWidth && tag && after === `</${tag[2]}>`) {
    const indent = tag[1]!;
    wrapped = `${eol}${indent}${indent.includes('\t') ? '\t' : '  '}${wrapped}${eol}${indent}`;
  }
  return [
    {
      start: pos,
      end: pos,
      text: pos === 0 ? line + eol + eol : eol + (tree.hasImports ? '' : eol) + line,
    },
    {
      start: slot.start,
      end: slot.end,
      text: wrapped,
    },
  ];
}

/** Puts `{children}` back as it was and drops the import. */
export function removeProvider(tree: NextSourceTree): Splice[] | Rejection {
  const provider = findProvider(tree);
  if (!provider) return [];
  const { code } = tree;
  const inner = provider.innerRange
    ? code.slice(provider.innerRange.start, provider.innerRange.end)
    : '';
  if (!/^\s*\{\s*children\s*\}\s*$/.test(inner)) {
    return reject('locked', 'MotionProvider wraps more than {children}. Edit the layout by hand');
  }
  const splices: Splice[] = [
    { start: provider.range.start, end: provider.range.end, text: inner.trim() },
  ];
  const found =
    /^import \{ MotionProvider \} from (["'])[^"'\n]*openstudio\/motion-provider\1;?[ \t]*\r?\n/m.exec(
      code,
    );
  if (found) {
    let end = found.index + found[0].length;
    const eol = eolOf(code);
    const blankAbove = found.index === 0 || code.slice(0, found.index).endsWith(eol + eol);
    if (blankAbove && code.startsWith(eol, end)) end += eol.length;
    splices.push({ start: found.index, end, text: '' });
  }
  return splices;
}
