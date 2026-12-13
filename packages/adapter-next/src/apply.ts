import {
  isRejection,
  reject,
  type EditOp,
  type NewNode,
  type NodeRef,
  type Rejection,
  type Splice,
} from '@openstudio/core';
import {
  findByPath,
  findByStart,
  findParent,
  type NextNode,
  type NextSourceTree,
} from './parse.js';
import { setAnimation } from './motion.js';
import {
  readScroll,
  rewriteScroll,
  SCROLL_FILE,
  scrollWrapper,
  scrollWrapperOf,
  unwrapScroll,
} from './scroll.js';

/**
 * Adds, changes or removes a scroll effect (task 2.22): the element is wrapped in the
 * shared ScrollEffect component, whose props hold the effect's values.
 */
function setScroll(
  tree: NextSourceTree,
  node: NextNode,
  animation: import('@openstudio/core').Animation | null,
  scrollFile: string,
): Splice[] | Rejection {
  if (readScroll(tree, node) === 'custom') {
    return reject(
      'locked',
      'This scroll wrapper has hand-written props. Edit it in your code editor',
    );
  }
  const wrapper = scrollWrapperOf(tree, node);
  if (animation === null) return wrapper ? unwrapScroll(tree, wrapper, node) : [];
  if (wrapper) return rewriteScroll(tree, wrapper, animation);
  return wrap(tree, [node], scrollWrapper(tree, animation, scrollFile));
}
import { collectImports, escapeJsxText, printAttribute, printNewNode } from './print.js';

/** Compiles one edit op to text splices against `tree.code`, or says why it cannot. */
export type ApplyOptions = {
  /**
   * For `insert`: the new JSX already formatted by the caller (the engine runs Prettier
   * with the project's config), at zero indent with \n line ends. Without it the built-in
   * printer is used.
   */
  snippet?: string | undefined;
  /** Where the shared ScrollEffect component lives, relative to the project root. */
  scrollFile?: string | undefined;
};

export function applyOp(
  tree: NextSourceTree,
  op: EditOp,
  options: ApplyOptions = {},
): Splice[] | Rejection {
  if (tree.syntaxError) return reject('locked', `File has a syntax error: ${tree.syntaxError}`);
  switch (op.kind) {
    case 'setText':
      return withTarget(tree, op.target, (node) => setText(tree, node, op.text));
    case 'setClasses': {
      const prefix = (op.breakpoint ? `${op.breakpoint}:` : '') + (op.state ? `${op.state}:` : '');
      return withTarget(tree, op.target, (node) =>
        setClasses(
          tree,
          node,
          op.add.map((c) => prefix + c),
          op.remove.map((c) => prefix + c),
        ),
      );
    }
    case 'setProp':
      return withTarget(tree, op.target, (node) => setProp(tree, node, op.name, op.value));
    case 'removeProp':
      return withTarget(tree, op.target, (node) => removeProp(tree, node, op.name));
    case 'remove':
      return withTarget(tree, op.target, (node) => remove(tree, node));
    case 'duplicate':
      return withTarget(tree, op.target, (node) => duplicate(tree, node));
    case 'setAnimation':
      return withTarget(tree, op.target, (node) => {
        const scroll =
          op.animation?.trigger === 'scroll' ||
          (op.animation === null && op.trigger === 'scroll') ||
          // "Remove all" on an element whose only effect is its scroll wrapper.
          (op.animation === null &&
            op.trigger === undefined &&
            scrollWrapperOf(tree, node) !== undefined &&
            !node.name.startsWith('motion.'));
        return scroll
          ? setScroll(tree, node, op.animation, options.scrollFile ?? SCROLL_FILE)
          : setAnimation(tree, node, op.animation, op.trigger);
      });
    case 'wrap': {
      const nodes: NextNode[] = [];
      for (const ref of op.targets) {
        const found = withTarget(tree, ref, (node) => {
          nodes.push(node);
          return [];
        });
        if (isRejection(found)) return found;
      }
      return wrap(tree, nodes, op.with);
    }
    case 'insert':
      return withTarget(tree, op.parent, (parent) =>
        insert(tree, parent, op.index, op.node, options.snippet),
      );
    case 'move':
      if (op.target.fileId !== op.parent.fileId) {
        return reject('cross-file', 'Moving between files is not supported yet');
      }
      return withTarget(tree, op.target, (node) =>
        withTarget(tree, op.parent, (parent) => move(tree, node, parent, op.index)),
      );
    default:
      return reject('unsupported', `The "${op.kind}" op is not implemented yet`);
  }
}

/**
 * Finds the node a ref points at. A ref computed against this exact content is matched by
 * offset; a stale one is re-found by its path, and rejected if the path is gone.
 */
function withTarget(
  tree: NextSourceTree,
  ref: NodeRef,
  fn: (node: NextNode) => Splice[] | Rejection,
): Splice[] | Rejection {
  if (ref.fileId !== tree.fileId) return reject('stale-target', 'The ref points at another file');
  const exact = ref.contentHash === tree.contentHash ? findByStart(tree, ref.start) : undefined;
  const node = exact ?? findByPath(tree, ref.jsxPath);
  if (!node) return reject('stale-target', 'File changed, select again');
  return fn(node);
}

// --- text helpers ---

const eolOf = (code: string) => (code.includes('\r\n') ? '\r\n' : '\n');
const lineStart = (code: string, pos: number) => code.lastIndexOf('\n', pos - 1) + 1;
const indentAt = (code: string, pos: number) =>
  /^[ \t]*/.exec(code.slice(lineStart(code, pos)))![0];
/** Only whitespace sits between the start of the line and `pos`. */
const startsLine = (code: string, pos: number) =>
  code.slice(lineStart(code, pos), pos).trim() === '';
/** Offset just past the newline that ends `pos`'s line, or -1 if other text follows `pos`. */
function lineEndAfter(code: string, pos: number): number {
  const nl = code.indexOf('\n', pos);
  const end = nl === -1 ? code.length : nl + 1;
  return code.slice(pos, end).trim() === '' ? end : -1;
}

function indentUnit(code: string): string {
  let smallest = Infinity;
  for (const line of code.split('\n')) {
    if (line.startsWith('\t')) return '\t';
    const width = /^ */.exec(line)![0].length;
    if (width > 0 && width < smallest && line.trim() !== '') smallest = width;
  }
  return ' '.repeat(Number.isFinite(smallest) ? smallest : 2);
}

/** Shifts every line after the first from `from` indentation to `to`. */
function reindent(text: string, from: string, to: string): string {
  if (from === to || text.includes('`')) return text; // never touch template literal contents
  return text
    .split('\n')
    .map((line, i) => (i > 0 && line.startsWith(from) ? to + line.slice(from.length) : line))
    .join('\n');
}

// --- ops ---

function setText(tree: NextSourceTree, node: NextNode, text: string): Splice[] | Rejection {
  if (!node.editability.text || !node.innerRange) {
    return reject('locked', 'Only elements whose content is plain text can be edited inline');
  }
  const slot = node.slots[0];
  // Replace just the words, keeping the whitespace around them as the developer wrote it.
  const target = slot ? slot.range : node.innerRange;
  const next = escapeJsxText(text);
  if (tree.code.slice(target.start, target.end) === next) return [];
  return [{ ...target, text: next }];
}

function setClasses(
  tree: NextSourceTree,
  node: NextNode,
  add: string[],
  remove: string[],
): Splice[] | Rejection {
  const segments = node.classSegments;
  if (!node.editability.classes || segments === null) {
    return reject('locked', 'className is computed in code, so its classes cannot be edited');
  }
  const removing = new Set(remove);
  const present = new Set(
    segments.flatMap((s) => tree.code.slice(s.start, s.end).split(/\s+/).filter(Boolean)),
  );
  // A class that is already there (and staying) keeps its place; it is not added again.
  const adding = [...new Set(add)].filter((c) => !present.has(c) || removing.has(c));
  const addingSet = new Set(adding);

  if (segments.length === 0) {
    if (adding.length === 0) return [];
    return insertAttribute(tree, node, `className="${adding.join(' ')}"`);
  }

  const splices: Splice[] = [];
  segments.forEach((segment, i) => {
    const raw = tree.code.slice(segment.start, segment.end);
    const lead = /^\s*/.exec(raw)![0];
    const trail = raw.trim() === '' ? '' : /\s*$/.exec(raw)![0];
    // Survivors keep their order and the separators between them.
    let body = '';
    for (const match of raw.matchAll(/(\s*)(\S+)/g)) {
      const token = match[2]!;
      if (removing.has(token) && !addingSet.has(token)) continue;
      if (removing.has(token) && addingSet.has(token)) addingSet.delete(token); // net no-op
      body += (body === '' ? '' : match[1] || ' ') + token;
    }
    if (i === segments.length - 1) {
      for (const token of adding) {
        if (!addingSet.has(token)) continue;
        body += (body === '' ? '' : ' ') + token;
      }
    }
    const next = lead + body + trail;
    if (next !== raw) splices.push({ ...segment, text: next });
  });
  return splices;
}

function setProp(
  tree: NextSourceTree,
  node: NextNode,
  name: string,
  value: Parameters<typeof printAttribute>[1],
): Splice[] | Rejection {
  if (!node.editability.props) return reject('locked', 'Fragments have no props');
  const text = printAttribute(name, value);
  const existing = node.attributes.find((a) => a.name === name);
  if (!existing) return insertAttribute(tree, node, text);
  if (existing.beforeSpread) {
    return reject('locked', `A spread after "${name}" may override it, so it is not edited here`);
  }
  if (tree.code.slice(existing.range.start, existing.range.end) === text) return [];
  return [{ ...existing.range, text }];
}

/**
 * Removes a prop, with the whitespace in front of it, so the component falls back to its
 * default (task L.6). Removing a prop that is not there changes nothing.
 */
function removeProp(tree: NextSourceTree, node: NextNode, name: string): Splice[] | Rejection {
  if (!node.editability.props) return reject('locked', 'Fragments have no props');
  const index = node.attributes.findIndex((a) => a.name === name);
  const attr = node.attributes[index];
  if (!attr) return [];
  if (attr.beforeSpread) {
    return reject('locked', `A spread after "${name}" may override it, so it is not edited here`);
  }
  const previous = node.attributes[index - 1];
  return [
    { start: previous ? previous.range.end : node.attrInsertPos, end: attr.range.end, text: '' },
  ];
}

/** Adds an attribute after the last one, on its own line if that is how the tag is laid out. */
function insertAttribute(tree: NextSourceTree, node: NextNode, attr: string): Splice[] {
  const last = node.attributes.at(-1);
  if (!last) return [{ start: node.attrInsertPos, end: node.attrInsertPos, text: ` ${attr}` }];
  const ownLine = startsLine(tree.code, last.range.start);
  const lead = ownLine ? eolOf(tree.code) + indentAt(tree.code, last.range.start) : ' ';
  return [{ start: last.range.end, end: last.range.end, text: lead + attr }];
}

/** The range to delete so that removing `node` leaves no blank line behind. */
function removalRange(tree: NextSourceTree, node: NextNode): { start: number; end: number } {
  const { code } = tree;
  const end = lineEndAfter(code, node.range.end);
  if (startsLine(code, node.range.start) && end !== -1) {
    return { start: lineStart(code, node.range.start), end };
  }
  return node.range;
}

function remove(tree: NextSourceTree, node: NextNode): Splice[] | Rejection {
  if (!node.editability.structure) return reject('locked', lockMessage(node, 'removed'));
  const parent = findParent(tree, node);
  // Removing an only child collapses the parent to <div></div> rather than leaving a gap.
  if (parent?.innerRange && parent.slots.length === 1) return [{ ...parent.innerRange, text: '' }];
  return [{ ...removalRange(tree, node), text: '' }];
}

/**
 * Puts a new element around one node, or around several neighbouring siblings. A
 * component's root can be wrapped; an element produced by `.map()` or a conditional
 * cannot, because its `key` and its place in the expression belong to that element.
 */
function wrap(tree: NextSourceTree, nodes: NextNode[], wrapper: NewNode): Splice[] | Rejection {
  if (wrapper.text !== undefined || (wrapper.children?.length ?? 0) > 0) {
    return reject('unsupported', 'A wrapper cannot have content of its own');
  }
  const sorted = [...nodes].sort((a, b) => a.range.start - b.range.start);
  const first = sorted[0]!;
  const last = sorted.at(-1)!;
  for (const node of sorted) {
    const reason = node.editability.reason;
    if (!node.editability.structure && reason !== 'root') {
      return reject('locked', lockMessage(node, 'wrapped'));
    }
  }
  if (sorted.length > 1) {
    const parent = findParent(tree, first);
    const slots = parent?.slots.map((s) => s.range.start) ?? [];
    const positions = sorted.map((n) => slots.indexOf(n.range.start));
    const together =
      parent !== undefined &&
      sorted.every((n) => n.editability.structure && findParent(tree, n) === parent) &&
      positions.every((p, i) => p !== -1 && (i === 0 || p === positions[i - 1]! + 1));
    if (!together) {
      return reject(
        'unsupported',
        'Only elements that sit next to each other can be wrapped together',
      );
    }
  }

  const { code } = tree;
  const eol = eolOf(code);
  const inner = code.slice(first.range.start, last.range.end);
  // printNewNode gives "<div … />" for an empty element; the opening tag is that minus " />".
  const open = printNewNode(wrapper, '', '', eol).replace(/ \/>$/, '>');
  const close = `</${wrapper.tag}>`;
  let text: string;
  if (startsLine(code, first.range.start)) {
    const indent = indentAt(code, first.range.start);
    const deeper = indent + indentUnit(code);
    text = `${open}${eol}${deeper}${reindent(inner, indent, deeper)}${eol}${indent}${close}`;
  } else {
    text = open + inner + close;
  }
  return [{ start: first.range.start, end: last.range.end, text }, ...importSplices(tree, wrapper)];
}

/** The copy goes right after the original: on its own line if the original has one. */
function duplicate(tree: NextSourceTree, node: NextNode): Splice[] | Rejection {
  if (!node.editability.structure) return reject('locked', lockMessage(node, 'duplicated'));
  const { code } = tree;
  const source = code.slice(node.range.start, node.range.end);
  const ownLine = startsLine(code, node.range.start);
  const text = ownLine ? eolOf(code) + indentAt(code, node.range.start) + source : source;
  return [{ start: node.range.end, end: node.range.end, text }];
}

function lockMessage(node: NextNode, verb: string): string {
  switch (node.editability.reason) {
    case 'map':
      return `This element is rendered by .map(), so it cannot be ${verb} on its own`;
    case 'root':
      return `This is the component's root element, so it cannot be ${verb}. Remove the component where it is used instead`;
    case 'conditional':
      return `This element is inside a conditional, so it cannot be ${verb}`;
    default:
      return `This element's position is fixed by code, so it cannot be ${verb}`;
  }
}

function insert(
  tree: NextSourceTree,
  parent: NextNode,
  index: number,
  node: NewNode,
  snippet: string | undefined,
): Splice[] | Rejection {
  if (index > parent.slots.length) {
    return reject(
      'stale-target',
      `Index ${index} is past the parent's ${parent.slots.length} children`,
    );
  }
  const unit = indentUnit(tree.code);
  const eol = eolOf(tree.code);
  const placed = placeChild(
    tree,
    parent,
    parent.slots.map((s) => s.range),
    index,
    (indent) =>
      snippet === undefined
        ? printNewNode(node, indent, unit, eol)
        : snippet
            .split('\n')
            .map((line, i) => (i > 0 && line !== '' ? indent + line : line))
            .join(eol),
  );
  return [...placed, ...importSplices(tree, node)];
}

/**
 * Splices that put `print(indent)` at `index` among `siblings` (the parent's meaningful
 * children, minus anything being moved away).
 */
function placeChild(
  tree: NextSourceTree,
  parent: NextNode,
  siblings: { start: number; end: number }[],
  index: number,
  print: (indent: string) => string,
): Splice[] {
  const { code } = tree;
  const eol = eolOf(code);
  const parentIndent = indentAt(code, parent.range.start);

  if (siblings.length === 0) {
    const childIndent = parentIndent + indentUnit(code);
    const block = `${eol}${childIndent}${print(childIndent)}${eol}${parentIndent}`;
    if (parent.innerRange) return [{ ...parent.innerRange, text: block }];
    // <div /> becomes <div>…</div>
    const slash = code.lastIndexOf('/', parent.range.end - 1);
    const start = slash - /\s*$/.exec(code.slice(0, slash))![0].length;
    return [{ start, end: parent.range.end, text: `>${block}</${parent.name}>` }];
  }

  const before = siblings[index];
  if (before) {
    if (!startsLine(code, before.start)) {
      return [{ start: before.start, end: before.start, text: print(parentIndent) }];
    }
    const indent = indentAt(code, before.start);
    return [{ start: before.start, end: before.start, text: print(indent) + eol + indent }];
  }
  const last = siblings[siblings.length - 1]!;
  // After text such as `Clicked {count} times`, a new line is only free of meaning when the
  // text has its lines to itself; inside `<p>text</p>` the new element stays on the line.
  const ownLines =
    !!parent.innerRange &&
    lineStart(code, last.start) > parent.innerRange.start &&
    lineEndAfter(code, last.end) !== -1;
  if (!startsLine(code, last.start) && !ownLines) {
    return [{ start: last.end, end: last.end, text: print(parentIndent) }];
  }
  const indent = indentAt(code, last.start);
  return [{ start: last.end, end: last.end, text: eol + indent + print(indent) }];
}

function importSplices(tree: NextSourceTree, node: NewNode): Splice[] {
  const { code } = tree;
  const eol = eolOf(code);
  // The file's own imports decide; a file with none follows the project's formatter.
  const quote = /^import[^'"\n]*'/m.test(code)
    ? "'"
    : tree.hasImports
      ? '"'
      : (tree.preferredQuote ?? '"');
  // Follow the file's own style: no semicolon only if its last import has none.
  const semi = tree.hasImports && code[tree.importInsertPos - 1] !== ';' ? '' : ';';
  const lines: string[] = [];
  const seen = new Set(tree.imports);
  for (const imp of collectImports(node)) {
    if (seen.has(imp.name)) continue;
    seen.add(imp.name);
    const what = imp.default ? imp.name : `{ ${imp.name} }`;
    lines.push(`import ${what} from ${quote}${imp.from}${quote}${semi}`);
  }
  if (lines.length === 0) return [];
  const pos = tree.importInsertPos;
  const text =
    pos === 0 ? lines.join(eol) + eol + eol : eol + (tree.hasImports ? '' : eol) + lines.join(eol);
  return [{ start: pos, end: pos, text }];
}

function move(
  tree: NextSourceTree,
  node: NextNode,
  parent: NextNode,
  index: number,
): Splice[] | Rejection {
  if (!node.editability.structure) return reject('locked', lockMessage(node, 'moved'));
  if (parent.range.start >= node.range.start && parent.range.end <= node.range.end) {
    return reject('unsupported', 'An element cannot be moved inside itself');
  }
  // jsxPath starts with the component's index. Another component has other props and
  // variables in scope, so moved code could reference names that do not exist there and
  // still parse.
  if (parent.jsxPath[0] !== node.jsxPath[0]) {
    return reject('unsupported', 'Moving an element into another component is not supported yet');
  }
  const { code } = tree;
  const oldParent = findParent(tree, node);
  const sameParent = oldParent === parent;
  const siblings = parent.slots
    .map((s) => s.range)
    .filter((r) => !(sameParent && r.start === node.range.start));
  if (index > siblings.length) {
    return reject(
      'stale-target',
      `Index ${index} is past the parent's ${siblings.length} other children`,
    );
  }
  if (sameParent && parent.slots.findIndex((s) => s.range.start === node.range.start) === index) {
    return []; // already there
  }

  const source = code.slice(node.range.start, node.range.end);
  const from = indentAt(code, node.range.start);
  const placed = placeChild(tree, parent, siblings, index, (indent) =>
    reindent(source, from, indent),
  );
  const leavesEmpty = !sameParent && oldParent?.innerRange && oldParent.slots.length === 1;
  const removed = leavesEmpty ? oldParent.innerRange! : removalRange(tree, node);
  return [{ ...removed, text: '' }, ...placed];
}
