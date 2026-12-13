import type * as t from '@babel/types';
import type { Editability, LockReason, Range, SourceNode, SourceTree } from '@openstudio/core';
import {
  childNodes,
  isFunction,
  isHostName,
  isJsx,
  jsxName,
  parseTsx,
  type AnyNode,
} from './ast.js';
import { fileIdFor, hashContent } from './hash.js';
import { literal } from './literal.js';

export type NextAttribute = {
  /** `null` for a spread (`{...props}`). */
  name: string | null;
  range: Range;
  value?: { range: Range; kind: 'string' | 'expression' };
  /** A spread later in the tag may override this attribute, so it is not safe to edit. */
  beforeSpread: boolean;
};

/** A meaningful child position: whitespace-only text and comments are not slots. */
export type Slot = { range: Range; kind: 'element' | 'fragment' | 'text' | 'expression' };

export type NextNode = Omit<SourceNode, 'children'> & {
  children: NextNode[];
  attributes: NextAttribute[];
  slots: Slot[];
  selfClosing: boolean;
  /** Where a new attribute goes when the tag has none: right after the tag name. */
  attrInsertPos: number;
  /** Between the opening and closing tags. Absent when self-closing. */
  innerRange?: Range;
  /**
   * Contents of the string literals that make up `className`, e.g. one range for
   * `className="a b"`, one per argument for `cn("a", "b")`. Empty when there is no
   * `className`; `null` when it is computed and cannot be edited. For
   * `cn("a", className)` only the literal arguments are listed.
   */
  classSegments: Range[] | null;
};

export type NextComponent = {
  name: string;
  range: Range;
  roots: NextNode[];
  /**
   * The props destructured in the signature with a literal default
   * (`{ delay = 0.2 }`), by name. Motion code may use them as values "set per use"
   * (task L.3). A name declared again inside the component is left out.
   */
  propDefaults: Map<string, unknown>;
  /**
   * Every prop destructured in the signature, by the name it has inside the component
   * (`{ title: heading }` is `heading` -> `title`). Names declared again are left out too.
   */
  propNames: Map<string, string>;
};

export type NextSourceTree = Omit<SourceTree, 'components'> & {
  components: NextComponent[];
  code: string;
  /** Local names bound by import declarations. */
  imports: Set<string>;
  /** End of the last import declaration, or of the directives, or 0. */
  importInsertPos: number;
  hasImports: boolean;
  /**
   * The quote the project's formatter prefers, set by the engine from its Prettier config.
   * New imports copy the file's own imports; this is only for a file that has none.
   */
  preferredQuote?: "'" | '"';
  /** Local name -> where it was imported from. `imported` is `default`, `*` or a name. */
  importMap: Map<string, { source: string; imported: string }>;
  /** Exported name (or `default`) -> local name. */
  exportMap: Map<string, string>;
};

const CLASS_HELPERS = new Set(['cn', 'clsx', 'twMerge', 'cx', 'classNames']);

const range = (node: AnyNode): Range => ({ start: node.start!, end: node.end! });

type Placement = { structure: boolean; reason?: LockReason };

export function parseSource(relativePath: string, code: string): NextSourceTree {
  const tree: NextSourceTree = {
    path: relativePath.replaceAll('\\', '/'),
    fileId: fileIdFor(relativePath),
    contentHash: hashContent(code),
    isClient: false,
    components: [],
    code,
    imports: new Set(),
    importInsertPos: 0,
    hasImports: false,
    importMap: new Map(),
    exportMap: new Map(),
  };

  let file: t.File;
  try {
    const parsed = parseTsx(code);
    const first = parsed.errors?.[0];
    if (first) {
      tree.syntaxError = String((first as { message?: string }).message ?? first);
      return tree;
    }
    file = parsed;
  } catch (error) {
    tree.syntaxError = error instanceof Error ? error.message : String(error);
    return tree;
  }

  const program = file.program;
  tree.isClient = program.directives.some((d) => d.value.value === 'use client');
  const lastDirective = program.directives.at(-1);
  if (lastDirective) tree.importInsertPos = lastDirective.end!;
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration') continue;
    tree.hasImports = true;
    tree.importInsertPos = statement.end!;
    for (const spec of statement.specifiers) {
      tree.imports.add(spec.local.name);
      const imported =
        spec.type === 'ImportDefaultSpecifier'
          ? 'default'
          : spec.type === 'ImportNamespaceSpecifier'
            ? '*'
            : spec.imported.type === 'Identifier'
              ? spec.imported.name
              : spec.imported.value;
      tree.importMap.set(spec.local.name, { source: statement.source.value, imported });
    }
  }
  for (const statement of program.body) {
    if (statement.type === 'ExportDefaultDeclaration') {
      const d = statement.declaration;
      const local = d.type === 'Identifier' ? d.name : 'id' in d && d.id ? d.id.name : 'default';
      tree.exportMap.set('default', local);
    } else if (statement.type === 'ExportNamedDeclaration') {
      const d = statement.declaration;
      if (d && 'id' in d && d.id?.type === 'Identifier') tree.exportMap.set(d.id.name, d.id.name);
      if (d?.type === 'VariableDeclaration') {
        for (const v of d.declarations) {
          if (v.id.type === 'Identifier') tree.exportMap.set(v.id.name, v.id.name);
        }
      }
      if (!statement.source) {
        for (const spec of statement.specifiers) {
          if (spec.type !== 'ExportSpecifier') continue;
          const exported =
            spec.exported.type === 'Identifier' ? spec.exported.name : spec.exported.value;
          tree.exportMap.set(
            exported,
            spec.local.type === 'Identifier' ? spec.local.name : spec.local.value,
          );
        }
      }
    }
  }

  const moduleRoots: (t.JSXElement | t.JSXFragment)[] = [];

  const visit = (node: AnyNode, hint: string | undefined): void => {
    if (isJsx(node)) {
      moduleRoots.push(node);
      return;
    }
    if (isFunction(node)) {
      const roots: (t.JSXElement | t.JSXFragment)[] = [];
      for (const child of childNodes(node)) collectJsx(child, undefined, roots, []);
      if (roots.length > 0) {
        const own = 'id' in node && node.id ? node.id.name : undefined;
        const key = 'key' in node && node.key.type === 'Identifier' ? node.key.name : undefined;
        addComponent(own ?? hint ?? key ?? 'default', range(node), roots, signatureProps(node));
      }
      return;
    }
    let next = hint;
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier') next = node.id.name;
    else if (node.type === 'ExportDefaultDeclaration') next = 'default';
    else if (node.type === 'ClassDeclaration' && node.id) next = node.id.name;
    for (const child of childNodes(node)) visit(child, next);
  };

  const addComponent = (
    name: string,
    componentRange: Range,
    roots: (t.JSXElement | t.JSXFragment)[],
    props: SignatureProps = { defaults: new Map(), names: new Map() },
  ) => {
    const index = tree.components.length;
    tree.components.push({
      name,
      range: componentRange,
      propDefaults: props.defaults,
      propNames: props.names,
      roots: roots.map((root, i) =>
        buildNode(root, [index, i], { structure: false, reason: 'root' }, code),
      ),
    });
  };

  visit(program, undefined);
  if (moduleRoots.length > 0) addComponent('(module)', range(program), moduleRoots);

  return tree;
}

type SignatureProps = { defaults: Map<string, unknown>; names: Map<string, string> };

/** `function X({ a = 1, b })`: the destructured props, and the literal defaults among them. */
function signatureProps(fn: AnyNode): SignatureProps {
  const defaults = new Map<string, unknown>();
  const names = new Map<string, string>();
  const out = { defaults, names };
  if (!('params' in fn) || !Array.isArray(fn.params)) return out;
  const first = fn.params[0] as AnyNode | undefined;
  if (first?.type !== 'ObjectPattern') return out;
  for (const prop of first.properties) {
    if (prop.type !== 'ObjectProperty' || prop.computed) continue;
    const local = prop.value.type === 'AssignmentPattern' ? prop.value.left : prop.value;
    if (local.type === 'Identifier' && prop.key.type === 'Identifier') {
      names.set(local.name, prop.key.name);
    }
    if (prop.value.type !== 'AssignmentPattern' || prop.value.left.type !== 'Identifier') continue;
    try {
      defaults.set(prop.value.left.name, literal(prop.value.right));
    } catch {
      // A computed default is not a value the studio can show.
    }
  }
  // A name bound again inside the component may not mean the prop where it is used.
  const seen = new Set<string>();
  const bind = (node: AnyNode | null | undefined): void => {
    if (!node) return;
    if (node.type === 'Identifier') seen.add(node.name);
    else if (node.type === 'ObjectPattern') {
      for (const p of node.properties) bind(p.type === 'RestElement' ? p.argument : p.value);
    } else if (node.type === 'ArrayPattern') node.elements.forEach((el) => bind(el));
    else if (node.type === 'AssignmentPattern') bind(node.left);
    else if (node.type === 'RestElement') bind(node.argument);
  };
  const walk = (node: AnyNode): void => {
    if (node.type === 'VariableDeclarator') bind(node.id);
    else if (node.type === 'CatchClause') bind(node.param);
    else if (node !== fn && isFunction(node)) {
      if ('params' in node) node.params.forEach((p) => bind(p as AnyNode));
      if ('id' in node && node.id) bind(node.id);
    }
    for (const child of childNodes(node)) walk(child);
  };
  if ('body' in fn && fn.body) walk(fn.body as AnyNode);
  for (const name of seen) {
    defaults.delete(name);
    names.delete(name);
  }
  return out;
}

/**
 * Collects the outermost JSX under `node`, and for each the reason its position among its
 * siblings is fixed: `.map()` wins over a conditional, which wins over a plain expression.
 */
function collectJsx(
  node: AnyNode,
  reason: LockReason | undefined,
  out: (t.JSXElement | t.JSXFragment)[],
  reasons: LockReason[],
): void {
  if (isJsx(node)) {
    out.push(node);
    reasons.push(reason ?? 'expression');
    return;
  }
  let next = reason;
  if (next !== 'map') {
    if (
      node.type === 'CallExpression' &&
      node.callee.type === 'MemberExpression' &&
      node.callee.property.type === 'Identifier' &&
      node.callee.property.name === 'map'
    ) {
      next = 'map';
    } else if (node.type === 'ConditionalExpression' || node.type === 'LogicalExpression') {
      next = 'conditional';
    }
  }
  for (const child of childNodes(node)) collectJsx(child, next, out, reasons);
}

function buildNode(
  el: t.JSXElement | t.JSXFragment,
  jsxPath: number[],
  placement: Placement,
  code: string,
): NextNode {
  const isFragment = el.type === 'JSXFragment';
  const opening = isFragment ? el.openingFragment : el.openingElement;
  const closing = isFragment ? el.closingFragment : el.closingElement;
  const name = isFragment ? '' : jsxName(el.openingElement.name);
  const nameRange = isFragment
    ? { start: el.start! + 1, end: el.start! + 1 }
    : range(el.openingElement.name);

  // --- attributes ---
  const attributes: NextAttribute[] = [];
  const attrJsx: (t.JSXElement | t.JSXFragment)[] = [];
  let classSegments: Range[] | null = [];
  let classesPartial = false;
  if (!isFragment) {
    const raw = el.openingElement.attributes;
    const lastSpread = raw.findLastIndex((a) => a.type === 'JSXSpreadAttribute');
    raw.forEach((attr, i) => {
      const beforeSpread = i < lastSpread;
      if (attr.type === 'JSXSpreadAttribute') {
        attributes.push({ name: null, range: range(attr), beforeSpread });
        collectJsx(attr.argument, undefined, attrJsx, []);
        return;
      }
      const attrName =
        attr.name.type === 'JSXIdentifier'
          ? attr.name.name
          : `${attr.name.namespace.name}:${attr.name.name.name}`;
      const entry: NextAttribute = { name: attrName, range: range(attr), beforeSpread };
      if (attr.value) {
        entry.value = {
          range: range(attr.value),
          kind: attr.value.type === 'StringLiteral' ? 'string' : 'expression',
        };
        if (attr.value.type !== 'StringLiteral') collectJsx(attr.value, undefined, attrJsx, []);
      }
      attributes.push(entry);
      if (attrName === 'className') {
        const read = readClassSegments(attr.value, code);
        classSegments = read ? read.segments : null;
        // A later {...spread} may carry its own className and win, exactly like a computed
        // cn() argument: the edit is valid, it just may not be the last word.
        classesPartial = read !== null && (read.partial || beforeSpread);
      }
    });
  }

  // --- children ---
  const slots: Slot[] = [];
  const children: NextNode[] = [];
  let plainChildren = 0;
  let onlyText = true;
  for (const child of el.children) {
    if (child.type === 'JSXText') {
      const text = child.value;
      if (text.trim() === '') continue;
      const lead = text.length - text.trimStart().length;
      const trail = text.length - text.trimEnd().length;
      slots.push({ kind: 'text', range: { start: child.start! + lead, end: child.end! - trail } });
      plainChildren++;
      continue;
    }
    onlyText = false;
    if (child.type === 'JSXExpressionContainer' && child.expression.type === 'JSXEmptyExpression') {
      continue; // a comment: {/* … */}
    }
    const index = slots.length;
    if (isJsx(child)) {
      slots.push({
        kind: child.type === 'JSXFragment' ? 'fragment' : 'element',
        range: range(child),
      });
      children.push(buildNode(child, [...jsxPath, index], { structure: true }, code));
      continue;
    }
    slots.push({ kind: 'expression', range: range(child) });
    const found: (t.JSXElement | t.JSXFragment)[] = [];
    const reasons: LockReason[] = [];
    collectJsx(child, undefined, found, reasons);
    found.forEach((jsx, k) => {
      children.push(
        buildNode(jsx, [...jsxPath, index, k], { structure: false, reason: reasons[k]! }, code),
      );
    });
  }
  // JSX passed through props sits after the real children in the path.
  attrJsx.forEach((jsx, k) => {
    children.push(
      buildNode(
        jsx,
        [...jsxPath, slots.length, k],
        { structure: false, reason: 'expression' },
        code,
      ),
    );
  });

  const selfClosing = !isFragment && el.openingElement.selfClosing;
  const hasSpread = attributes.some((a) => a.name === null);
  const editability: Editability = {
    structure: placement.structure,
    props: !isFragment,
    classes: !isFragment && classSegments !== null,
    text: !isFragment && !selfClosing && onlyText && plainChildren <= 1,
  };
  if (classesPartial) editability.classesPartial = true;
  const reason =
    placement.reason ??
    (classSegments === null ? 'dynamic-class' : hasSpread ? 'spread' : undefined);
  if (reason) editability.reason = reason;

  const typeArgs = isFragment
    ? undefined
    : ((el.openingElement as { typeArguments?: AnyNode; typeParameters?: AnyNode }).typeArguments ??
      (el.openingElement as { typeParameters?: AnyNode }).typeParameters);

  const node: NextNode = {
    name,
    kind: isFragment ? 'fragment' : isHostName(name) ? 'host' : 'component',
    range: range(el),
    openingNameRange: nameRange,
    jsxPath,
    editability,
    children,
    attributes,
    slots,
    selfClosing,
    attrInsertPos: typeArgs?.end ?? nameRange.end,
    classSegments,
  };
  if (closing) {
    node.innerRange = { start: opening.end!, end: closing.start! };
    if (!isFragment && el.closingElement) node.closingNameRange = range(el.closingElement.name);
  }
  return node;
}

/**
 * See `NextNode.classSegments`. `partial` means a class helper also has arguments that are
 * not string literals (`cn("p-4", className)`): the literals are editable, the rest is left
 * alone and may override them. No literal at all returns `null`.
 */
function readClassSegments(
  value: t.JSXAttribute['value'],
  code: string,
): { segments: Range[]; partial: boolean } | null {
  if (!value) return null;
  const literal = (node: AnyNode): Range | null => {
    let inner: Range | null = null;
    if (node.type === 'StringLiteral') inner = { start: node.start! + 1, end: node.end! - 1 };
    else if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
      inner = { start: node.start! + 1, end: node.end! - 1 };
    }
    // Escapes and entities would make the raw text differ from the class list.
    if (inner && /[\\&]/.test(code.slice(inner.start, inner.end))) return null;
    return inner;
  };

  if (value.type === 'StringLiteral') {
    const one = literal(value);
    return one ? { segments: [one], partial: false } : null;
  }
  if (value.type !== 'JSXExpressionContainer') return null;
  const expr = value.expression;
  const direct = literal(expr);
  if (direct) return { segments: [direct], partial: false };
  if (
    expr.type === 'CallExpression' &&
    expr.callee.type === 'Identifier' &&
    CLASS_HELPERS.has(expr.callee.name) &&
    expr.arguments.length > 0
  ) {
    const all = expr.arguments.map(literal);
    const segments = all.filter((s): s is Range => s !== null);
    if (segments.length === 0) return null;
    return { segments, partial: segments.length < all.length };
  }
  return null;
}

// --- lookups ---

export function* allNodes(tree: NextSourceTree): Generator<NextNode> {
  function* walk(node: NextNode): Generator<NextNode> {
    yield node;
    for (const child of node.children) yield* walk(child);
  }
  for (const component of tree.components) for (const root of component.roots) yield* walk(root);
}

export function findByStart(tree: NextSourceTree, start: number): NextNode | undefined {
  for (const node of allNodes(tree)) if (node.range.start === start) return node;
  return undefined;
}

export function findByPath(tree: NextSourceTree, jsxPath: readonly number[]): NextNode | undefined {
  const key = jsxPath.join('.');
  for (const node of allNodes(tree)) if (node.jsxPath.join('.') === key) return node;
  return undefined;
}

/** The node whose direct child slot holds `node`, if it is a structural child. */
export function findParent(tree: NextSourceTree, node: NextNode): NextNode | undefined {
  for (const candidate of allNodes(tree)) if (candidate.children.includes(node)) return candidate;
  return undefined;
}
