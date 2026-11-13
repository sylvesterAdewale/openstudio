import type { Literal, NewNode } from '@openstudio/core';

/** Prints a value as a JS literal: `{ opacity: 0, y: 24 }`, `[0.2, 0, 0, 1]`, `"text"`. */
export function printLiteral(value: Literal): string {
  if (value === null) return 'null';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return `[${value.map(printLiteral).join(', ')}]`;
  const entries = Object.entries(value);
  if (entries.length === 0) return '{}';
  const body = entries
    .map(
      ([key, v]) =>
        `${/^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key)}: ${printLiteral(v)}`,
    )
    .join(', ');
  return `{ ${body} }`;
}

/** `name="value"` where a plain JSX string is safe, `name={…}` otherwise, bare `name` for true. */
export function printAttribute(name: string, value: Literal): string {
  if (value === true) return name;
  // JSX strings have no escapes and decode entities, so anything unusual goes in braces.
  if (typeof value === 'string' && !/["\\&\r\n]/.test(value)) return `${name}="${value}"`;
  return `${name}={${printLiteral(value)}}`;
}

const TEXT_ESCAPES: Record<string, string> = {
  '{': "{'{'}",
  '}': "{'}'}",
  '<': '&lt;',
  '>': '&gt;',
  '&': '&amp;',
};

/** Makes arbitrary text safe to place between JSX tags. */
export function escapeJsxText(text: string): string {
  return text.replace(/[{}<>&]/g, (ch) => TEXT_ESCAPES[ch]!);
}

/**
 * Prints new JSX. The first line carries no indent (the caller places it); later lines are
 * indented from `indent`, one `unit` per level.
 */
export function printNewNode(node: NewNode, indent: string, unit: string, eol: string): string {
  let attrs = '';
  if (node.classes && node.classes.length > 0) attrs += ` className="${node.classes.join(' ')}"`;
  for (const [name, value] of Object.entries(node.props ?? {})) {
    attrs += ` ${printAttribute(name, value)}`;
  }
  if (node.text !== undefined)
    return `<${node.tag}${attrs}>${escapeJsxText(node.text)}</${node.tag}>`;
  if (!node.children || node.children.length === 0) return `<${node.tag}${attrs} />`;
  const inner = indent + unit;
  const body = node.children.map((c) => inner + printNewNode(c, inner, unit, eol)).join(eol);
  return `<${node.tag}${attrs}>${eol}${body}${eol}${indent}</${node.tag}>`;
}

/** Every import a new node and its descendants need. */
export function collectImports(node: NewNode): NonNullable<NewNode['import']>[] {
  return [...(node.import ? [node.import] : []), ...(node.children ?? []).flatMap(collectImports)];
}
