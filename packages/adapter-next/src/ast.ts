import { parse, type ParseResult } from '@babel/parser';
import type * as t from '@babel/types';

export type AnyNode = t.Node;

export function parseTsx(code: string): ParseResult<t.File> {
  return parse(code, {
    sourceType: 'module',
    plugins: ['typescript', 'jsx'],
    ranges: true,
    errorRecovery: true,
  });
}

const SKIP_KEYS = new Set([
  'type',
  'start',
  'end',
  'loc',
  'range',
  'extra',
  'leadingComments',
  'trailingComments',
  'innerComments',
  'tokens',
  'errors',
  'comments',
]);

/** Direct AST children of a node, in source order. */
export function childNodes(node: AnyNode): AnyNode[] {
  const out: AnyNode[] = [];
  for (const key of Object.keys(node)) {
    if (SKIP_KEYS.has(key)) continue;
    const value = (node as unknown as Record<string, unknown>)[key];
    if (Array.isArray(value)) {
      for (const item of value) if (isNode(item)) out.push(item);
    } else if (isNode(value)) {
      out.push(value);
    }
  }
  return out.sort((a, b) => a.start! - b.start!);
}

function isNode(value: unknown): value is AnyNode {
  return typeof value === 'object' && value !== null && typeof (value as AnyNode).type === 'string';
}

export function isFunction(
  node: AnyNode,
): node is
  | t.FunctionDeclaration
  | t.FunctionExpression
  | t.ArrowFunctionExpression
  | t.ClassMethod
  | t.ObjectMethod {
  return (
    node.type === 'FunctionDeclaration' ||
    node.type === 'FunctionExpression' ||
    node.type === 'ArrowFunctionExpression' ||
    node.type === 'ClassMethod' ||
    node.type === 'ObjectMethod'
  );
}

export function isJsx(node: AnyNode): node is t.JSXElement | t.JSXFragment {
  return node.type === 'JSXElement' || node.type === 'JSXFragment';
}

/** `div`, `motion.section`, `Tabs.Root`, `svg:rect`. */
export function jsxName(name: t.JSXOpeningElement['name']): string {
  switch (name.type) {
    case 'JSXIdentifier':
      return name.name;
    case 'JSXMemberExpression':
      return `${jsxName(name.object)}.${name.property.name}`;
    case 'JSXNamespacedName':
      return `${name.namespace.name}:${name.name.name}`;
  }
}

/** Host elements render a DOM node directly. `motion.div` counts: Motion forwards attributes. */
export function isHostName(name: string): boolean {
  return /^[a-z]/.test(name) ? !name.includes('.') || name.startsWith('motion.') : false;
}

export function isFragmentName(name: string): boolean {
  return name === 'Fragment' || name === 'React.Fragment';
}
