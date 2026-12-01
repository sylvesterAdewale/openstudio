import path from 'node:path';
import { applySplices, mapOffset, type Splice } from '@openstudio/core';
import { findByStart, parseSource, type NextNode } from '@openstudio/next';

/**
 * Keeping edited code inside the project's line width.
 *
 * An edit splices only the characters it changes, so adding classes or longer text can
 * leave a line that the project's formatter would reject. After such an edit the engine
 * re-wraps the edited element, and only that element, with Prettier and the project's own
 * config. Code that already fits is never touched.
 */

/** One splice that turns `before` into `after`: everything between their common ends. */
export function diffSplice(before: string, after: string): Splice[] {
  if (before === after) return [];
  let start = 0;
  const max = Math.min(before.length, after.length);
  while (start < max && before[start] === after[start]) start++;
  let tail = 0;
  while (
    tail < max - start &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) {
    tail++;
  }
  return [{ start, end: before.length - tail, text: after.slice(start, after.length - tail) }];
}

/** Formats JSX as Prettier would at a given width; returns its lines with no indent. */
async function formatJsx(
  source: string,
  filePath: string,
  width: (printWidth: number, tabWidth: number) => number,
): Promise<string[] | undefined> {
  const prettier = await import('prettier');
  const config = (await prettier.resolveConfig(filePath)) ?? {};
  const tabWidth = config.tabWidth ?? 2;
  const formatted = await prettier.format(`<>\n${source}\n</>;\n`, {
    ...config,
    parser: 'babel-ts',
    // The fragment wrapper indents the content by one level; allow for it.
    printWidth: width(config.printWidth ?? 80, tabWidth) + tabWidth,
  });
  const lines = formatted.trimEnd().split(/\r?\n/);
  const first = lines[0]?.trim();
  const last = lines.at(-1)?.trim();
  if ((first !== '<>' && first !== ';<>') || (last !== '</>;' && last !== '</>')) return undefined;
  const inner = lines.slice(1, -1);
  const indent = /^[ \t]*/.exec(inner[0] ?? '')![0];
  if (inner.length === 0 || !inner.every((l) => l === '' || l.startsWith(indent))) return undefined;
  return inner.map((l) => l.slice(indent.length));
}

/**
 * The splice that re-wraps `node` in `code`, or `undefined` if it already fits or cannot be
 * re-wrapped safely.
 *
 * An element with no child elements (text, or self-closing) is formatted whole. An element
 * that has child elements gets only its opening tag re-wrapped; its children are not ours
 * to reformat.
 */
async function rewrap(
  root: string,
  file: string,
  code: string,
  node: NextNode,
  always: boolean,
): Promise<Splice | undefined> {
  const lineStart = code.lastIndexOf('\n', node.range.start - 1) + 1;
  const indent = code.slice(lineStart, node.range.start);
  if (indent.trim() !== '') return undefined; // shares its line with other code: leave it

  const whole = node.children.length === 0;
  const end = whole ? node.range.end : node.innerRange?.start;
  if (end === undefined) return undefined;
  if (whole) {
    const nl = code.indexOf('\n', end);
    if (code.slice(end, nl === -1 ? code.length : nl).trim() !== '') return undefined;
  }
  const region = code.slice(node.range.start, end);

  let columns = 0;
  let limit = 80;
  const source = whole ? region : `${region}{null}</${node.name}>`;
  const lines = await formatJsx(source, path.join(root, file), (printWidth, tabWidth) => {
    limit = printWidth;
    columns = indent.replaceAll('\t', ' '.repeat(tabWidth)).length;
    return printWidth - columns;
  });
  if (!lines) return undefined;

  const tooLong = (indent + region)
    .split('\n')
    .some((line) => line.replace(/\r$/, '').length > limit);
  if (!tooLong && !always) return undefined;

  let text = lines.join('\n');
  if (!whole) {
    const at = text.indexOf('{null}');
    if (at === -1) return undefined;
    text = text.slice(0, at).trimEnd();
    if (!text.endsWith('>')) return undefined;
  }
  const eol = code.includes('\r\n') ? '\r\n' : '\n';
  const placed = text
    .split('\n')
    .map((line, i) => (i > 0 && line !== '' ? indent + line : line))
    .join(eol);
  return placed === region ? undefined : { start: node.range.start, end, text: placed };
}

/**
 * Like `tidy`, for an edit that rewrote several elements (an effect and the children its
 * stagger animates): each element at `nodeStarts` (offsets in `code`) gets its tag laid out
 * afresh. It works on the edited text itself, last element first so the earlier ones do not
 * move, and returns one splice for the whole change. Laying out one element at a time against
 * the original text lost the later elements once an earlier one grew (found by dogfood).
 */
export async function tidyMany(
  root: string,
  file: string,
  code: string,
  splices: Splice[],
  nodeStarts: number[],
): Promise<Splice[]> {
  try {
    let edited = applySplices(code, splices).code;
    const positions = [...new Set(nodeStarts.map((s) => mapOffset(s, splices)))].sort(
      (a, b) => b - a,
    );
    for (const at of positions) {
      const tree = parseSource(file, edited);
      if (tree.syntaxError) return splices;
      const node = findByStart(tree, at);
      if (!node) continue;
      const extra = await rewrap(root, file, edited, node, true);
      if (extra) edited = applySplices(edited, [extra]).code;
    }
    if (parseSource(file, edited).syntaxError) return splices;
    return diffSplice(code, edited);
  } catch {
    return splices;
  }
}

/**
 * Given the splices of an edit to the node at `nodeStart`, returns splices that also
 * re-wrap that node if the edit left it too long. On any doubt the original splices come
 * back unchanged: tidying must never be the reason an edit fails.
 */
export async function tidy(
  root: string,
  file: string,
  code: string,
  splices: Splice[],
  nodeStart: number,
  /** Format the element even if it fits: used when its props were rewritten wholesale. */
  always = false,
): Promise<Splice[]> {
  try {
    const edited = applySplices(code, splices).code;
    const tree = parseSource(file, edited);
    const node = tree.syntaxError ? undefined : findByStart(tree, mapOffset(nodeStart, splices));
    if (!node) return splices;
    const extra = await rewrap(root, file, edited, node, always);
    if (!extra) return splices;
    const final = applySplices(edited, [extra]).code;
    if (parseSource(file, final).syntaxError) return splices;

    // Express the result against the original text: the op's splices that fall outside the
    // re-wrapped region stay as they are (an added import above, a renamed closing tag
    // below); everything inside it becomes one splice that starts at the element.
    const sorted = [...splices].sort((a, b) => a.start - b.start);
    const before: Splice[] = [];
    const after: Splice[] = [];
    let shift = 0; // edited offset minus original offset, for text before the region's end
    for (const s of sorted) {
      if (s.start + shift >= extra.end) {
        after.push(s);
        continue;
      }
      if (s.start < nodeStart) before.push(s);
      shift += s.text.length - (s.end - s.start);
    }
    const region = { start: nodeStart, end: extra.end - shift, text: extra.text };
    // An edit that replaces the whole element (a wrap) reaches past the re-wrapped region,
    // so the pieces above no longer line up. Then the result is one splice from the diff.
    const pieces = [...before, region, ...after];
    const ordered = [...pieces].sort((a, b) => a.start - b.start);
    const consistent =
      region.end >= region.start &&
      ordered.every((s, i) => i === 0 || s.start >= ordered[i - 1]!.end) &&
      applySplices(code, pieces).code === final;
    return consistent ? pieces : diffSplice(code, final);
  } catch {
    return splices;
  }
}
