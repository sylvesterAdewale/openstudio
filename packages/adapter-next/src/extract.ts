import { parseExpression } from '@babel/parser';
import type * as t from '@babel/types';
import { reject, type Rejection } from '@openstudio/core';
import type { NextNode, NextSourceTree } from './parse.js';

/**
 * "Make component" (task C.5): what an element's markup needs to live in a file of its own.
 *
 * The markup may use the page's imports (they are copied to the new file) and globals. It
 * may not use anything else the page defines, such as a variable, a prop or a `.map()` item:
 * moved as it is, that would no longer exist. Those are named, and the move is refused.
 */

/** An import the markup uses, to be repeated in the new file. */
export type Carried = { local: string; imported: string; source: string };

/** Names the browser or JavaScript provides; markup may use them anywhere. */
const GLOBALS = new Set([
  'undefined',
  'NaN',
  'Infinity',
  'Math',
  'JSON',
  'Date',
  'Number',
  'String',
  'Boolean',
  'Array',
  'Object',
  'console',
  'window',
  'document',
  'navigator',
  'encodeURIComponent',
  'decodeURIComponent',
]);

export function extractPlan(
  tree: NextSourceTree,
  node: NextNode,
): { jsx: string; carried: Carried[] } | Rejection {
  if (node.kind === 'fragment') return reject('locked', 'A fragment cannot become a component');
  const reason = node.editability.reason;
  if (reason === 'map' || reason === 'conditional' || reason === 'expression') {
    return reject(
      'unsupported',
      'This element is made by code around it (a list or a condition), so it cannot be moved as it is. Make the element that holds it a component instead',
    );
  }
  const jsx = tree.code.slice(node.range.start, node.range.end);
  let expr: t.Expression;
  try {
    expr = parseExpression(jsx, { plugins: ['typescript', 'jsx'] });
  } catch {
    return reject('unsupported', 'This element could not be read on its own');
  }

  // Every name the markup refers to, and every name it declares for itself (the parameters
  // of a handler written inline, say).
  const used = new Set<string>();
  const declared = new Set<string>();
  const bind = (n: t.Node | null | undefined): void => {
    if (!n) return;
    if (n.type === 'Identifier') declared.add(n.name);
    else if (n.type === 'ObjectPattern') {
      for (const p of n.properties) bind(p.type === 'RestElement' ? p.argument : p.value);
    } else if (n.type === 'ArrayPattern') n.elements.forEach((e) => bind(e));
    else if (n.type === 'AssignmentPattern') bind(n.left);
    else if (n.type === 'RestElement') bind(n.argument);
  };
  const walk = (n: unknown, parent: t.Node | null, key: string): void => {
    if (Array.isArray(n)) return n.forEach((child) => walk(child, parent, key));
    if (!n || typeof n !== 'object' || typeof (n as t.Node).type !== 'string') return;
    const node_ = n as t.Node;
    switch (node_.type) {
      case 'Identifier': {
        const p = parent;
        const isPropertyName =
          (p?.type === 'MemberExpression' && key === 'property' && !p.computed) ||
          (p?.type === 'OptionalMemberExpression' && key === 'property' && !p.computed) ||
          ((p?.type === 'ObjectProperty' || p?.type === 'ObjectMethod') &&
            key === 'key' &&
            !p.computed);
        if (!isPropertyName) used.add(node_.name);
        return;
      }
      case 'JSXOpeningElement':
      case 'JSXClosingElement': {
        // <Card>, <motion.section>: the leftmost name is a reference; <div> is not.
        let name: t.Node = node_.name;
        while (name.type === 'JSXMemberExpression') name = name.object;
        if (name.type === 'JSXIdentifier' && /^[A-Z]/.test(name.name)) used.add(name.name);
        if (name.type === 'JSXIdentifier' && node_.name.type === 'JSXMemberExpression') {
          used.add(name.name);
        }
        if (node_.type === 'JSXOpeningElement') walk(node_.attributes, node_, 'attributes');
        return;
      }
      case 'JSXAttribute':
        return walk(node_.value, node_, 'value');
      case 'ArrowFunctionExpression':
      case 'FunctionExpression':
        node_.params.forEach((p) => bind(p));
        break;
      case 'VariableDeclarator':
        bind(node_.id);
        break;
      case 'CatchClause':
        bind(node_.param);
        break;
    }
    for (const [k, v] of Object.entries(node_)) {
      if (
        [
          'type',
          'start',
          'end',
          'loc',
          'range',
          'extra',
          'leadingComments',
          'trailingComments',
          'innerComments',
        ].includes(k)
      )
        continue;
      walk(v, node_, k);
    }
  };
  walk(expr, null, '');

  // Carried in the order the page imports them, so the new file reads like the page.
  const carried: Carried[] = [];
  for (const [local, bound] of tree.importMap) {
    if (used.has(local) && !declared.has(local)) {
      carried.push({ local, imported: bound.imported, source: bound.source });
    }
  }
  const free = [...used].filter(
    (name) => !declared.has(name) && !GLOBALS.has(name) && !tree.importMap.has(name),
  );
  if (free.length > 0) {
    return reject(
      'unsupported',
      `This element uses ${free.map((f) => `"${f}"`).join(', ')} from this page, which would not exist in a file of its own. Make it a component in your code editor`,
    );
  }
  return { jsx, carried };
}
