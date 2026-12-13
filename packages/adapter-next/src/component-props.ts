import { parseExpression } from '@babel/parser';
import type * as t from '@babel/types';
import { PropSpecSchema, type PropSpec } from '@openstudio/core';
import { parseTsx, type AnyNode } from './ast.js';
import { literal } from './literal.js';
import type { NextNode, NextSourceTree } from './parse.js';

/**
 * Reads a component's editable props from its signature (decided 2026-12-06): the default
 * from the destructuring (`{ each = 0.08 }`), the kind from the TypeScript type, and the
 * label, hint, range and format from the member's doc comment:
 *
 *   /**
 *    * Seconds between one piece and the next.
 *    * @min 0 @max 1 @step 0.01
 *    *\/
 *   each?: number;
 *
 * Nothing is executed. A prop of a kind the panel cannot edit (a function, `ReactNode`, an
 * object) is left out, and so are `className`, `children`, `style`, `key` and `ref`.
 */

const NOT_EDITED = new Set(['className', 'children', 'style', 'key', 'ref']);

export function describeProps(code: string, exportName: string): PropSpec[] {
  const file = parseTsx(code);
  if (file.errors?.length) return [];
  const fn = findComponent(file.program, exportName);
  const param = fn?.params[0];
  if (!param || param.type !== 'ObjectPattern') return [];

  const defaults = new Map<string, unknown>();
  for (const prop of param.properties) {
    if (prop.type !== 'ObjectProperty' || prop.computed || prop.key.type !== 'Identifier') continue;
    if (prop.value.type !== 'AssignmentPattern') continue;
    try {
      defaults.set(prop.key.name, literal(prop.value.right));
    } catch {
      // A computed default is not shown.
    }
  }

  const annotation = param.typeAnnotation;
  const members =
    annotation?.type === 'TSTypeAnnotation'
      ? membersOf(annotation.typeAnnotation, file.program)
      : [];
  const out: PropSpec[] = [];
  for (const member of members) {
    if (member.type !== 'TSPropertySignature' || member.key.type !== 'Identifier') continue;
    const name = member.key.name;
    if (NOT_EDITED.has(name) || !member.typeAnnotation) continue;
    const doc = readDoc(member);
    const base = {
      name,
      label: doc.tags.label ?? labelOf(name),
      ...(doc.text ? { hint: doc.text } : {}),
    };
    const fallback = defaults.get(name);
    const spec = specOf(member.typeAnnotation.typeAnnotation, base, fallback, doc.tags);
    if (!spec) continue;
    const parsed = PropSpecSchema.safeParse(spec);
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}

/**
 * The props a component cannot be used without (not optional, no default), each with a
 * placeholder an insert can write so the page still type-checks: its own name for text,
 * 0, false, the first choice. A required prop no literal can stand in for (children, a
 * function, an object) is returned as `blocked`, with its name (task C.4).
 */
export function requiredProps(
  code: string,
  exportName: string,
): { name: string; value: string | number | boolean }[] | { blocked: string } {
  const file = parseTsx(code);
  if (file.errors?.length) return [];
  const fn = findComponent(file.program, exportName);
  const param = fn?.params[0];
  if (!param) return [];
  const withDefault = new Set<string>();
  if (param.type === 'ObjectPattern') {
    for (const prop of param.properties) {
      if (prop.type === 'ObjectProperty' && prop.key.type === 'Identifier') {
        if (prop.value.type === 'AssignmentPattern') withDefault.add(prop.key.name);
      }
    }
  }
  const annotation =
    param.type === 'ObjectPattern' || param.type === 'Identifier' ? param.typeAnnotation : null;
  if (annotation?.type !== 'TSTypeAnnotation') return [];
  const out: { name: string; value: string | number | boolean }[] = [];
  for (const member of membersOf(annotation.typeAnnotation, file.program)) {
    if (member.type !== 'TSPropertySignature' || member.key.type !== 'Identifier') continue;
    const name = member.key.name;
    if (member.optional || withDefault.has(name) || name === 'key' || name === 'ref') continue;
    const type = member.typeAnnotation?.typeAnnotation;
    const spec = type
      ? (specOf(type, { name, label: name }, undefined, {}) as PropSpec | undefined)
      : undefined;
    if (!spec || name === 'children') return { blocked: name };
    const value =
      spec.kind === 'text'
        ? name
        : spec.kind === 'number'
          ? 0
          : spec.kind === 'boolean'
            ? false
            : spec.options[0]!;
    out.push({ name, value });
  }
  return out;
}

type Fn = t.FunctionDeclaration | t.ArrowFunctionExpression | t.FunctionExpression;

/** The function behind an exported name: a declaration, or a `const` holding one. */
function findComponent(program: t.Program, exportName: string): Fn | undefined {
  const local = new Map<string, Fn>();
  let exported: string | undefined;
  for (const statement of program.body) {
    const declaration =
      statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportDefaultDeclaration'
        ? statement.declaration
        : statement;
    if (!declaration) continue;
    if (declaration.type === 'FunctionDeclaration' && declaration.id) {
      local.set(declaration.id.name, declaration);
    } else if (declaration.type === 'VariableDeclaration') {
      for (const d of declaration.declarations) {
        const init = d.init;
        if (
          d.id.type === 'Identifier' &&
          (init?.type === 'ArrowFunctionExpression' || init?.type === 'FunctionExpression')
        ) {
          local.set(d.id.name, init);
        }
      }
    }
    if (statement.type === 'ExportDefaultDeclaration' && exportName === 'default') {
      const d = statement.declaration;
      if (d.type === 'FunctionDeclaration' || d.type === 'ArrowFunctionExpression') return d;
      if (d.type === 'Identifier') exported = d.name;
    }
  }
  return local.get(exported ?? exportName);
}

/** The members of an inline object type, or of a `type` or `interface` in the same file. */
function membersOf(type: t.TSType, program: t.Program): t.TSTypeElement[] {
  if (type.type === 'TSTypeLiteral') return type.members;
  if (type.type !== 'TSTypeReference' || type.typeName.type !== 'Identifier') return [];
  const name = type.typeName.name;
  for (const statement of program.body) {
    const d = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (d?.type === 'TSTypeAliasDeclaration' && d.id.name === name) {
      return d.typeAnnotation.type === 'TSTypeLiteral' ? d.typeAnnotation.members : [];
    }
    if (d?.type === 'TSInterfaceDeclaration' && d.id.name === name) return d.body.body;
  }
  return [];
}

type Tags = Partial<Record<'min' | 'max' | 'step' | 'kind' | 'label', string>>;

/** The doc comment just above a member: its text, and its `@tag value` pairs. */
function readDoc(member: AnyNode): { text: string; tags: Tags } {
  const comment = member.leadingComments?.at(-1);
  if (!comment || comment.type !== 'CommentBlock' || !comment.value.startsWith('*')) {
    return { text: '', tags: {} };
  }
  const body = comment.value
    .split('\n')
    .map((line) => line.replace(/^\s*\*+\s?/, '').trim())
    .join(' ');
  const tags: Tags = {};
  const text = body
    .replace(/@(min|max|step|kind|label)\s+([^@]+)/g, (_, tag: keyof Tags, value: string) => {
      tags[tag] = value.trim();
      return '';
    })
    .replace(/\s+/g, ' ')
    .trim();
  return { text, tags };
}

/** `fillColour` -> `Fill colour`. */
function labelOf(name: string): string {
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const numberTag = (value: string | undefined) => {
  const n = value === undefined ? NaN : Number(value);
  return Number.isFinite(n) ? n : undefined;
};

function specOf(
  type: t.TSType,
  base: { name: string; label: string; hint?: string },
  fallback: unknown,
  tags: Tags,
): unknown {
  // `T | undefined` is the same prop, optional.
  const parts = (type.type === 'TSUnionType' ? type.types : [type]).filter(
    (p) => p.type !== 'TSUndefinedKeyword',
  );
  const has = (value: unknown) => (value === undefined ? {} : { default: value });
  if (parts.length === 1 && parts[0]!.type === 'TSStringKeyword') {
    const format = ['long', 'colour', 'image'].includes(tags.kind ?? '') ? tags.kind : 'short';
    return { kind: 'text', ...base, format, ...has(fallback) };
  }
  if (parts.length === 1 && parts[0]!.type === 'TSNumberKeyword') {
    const range = Object.fromEntries(
      (['min', 'max', 'step'] as const).flatMap((k) => {
        const n = numberTag(tags[k]);
        return n === undefined ? [] : [[k, n]];
      }),
    );
    return { kind: 'number', ...base, ...range, ...has(fallback) };
  }
  if (parts.length === 1 && parts[0]!.type === 'TSBooleanKeyword') {
    return { kind: 'boolean', ...base, ...has(fallback) };
  }
  const options = parts.map((p) =>
    p.type === 'TSLiteralType' && p.literal.type === 'StringLiteral' ? p.literal.value : null,
  );
  if (options.length > 0 && options.every((o) => o !== null)) {
    return { kind: 'choice', ...base, options, ...has(fallback) };
  }
  return undefined;
}

/**
 * The prop an element's whole text comes from: `title` for `<h1>{title}</h1>`. The text is
 * then edited where the component is used, not here. Nothing for text mixed with anything
 * else, or for a name that is not a prop of the component (a `.map()` parameter).
 */
export function textPropOf(tree: NextSourceTree, node: NextNode): string | undefined {
  const slot = node.slots[0];
  if (node.kind !== 'host' || node.slots.length !== 1 || slot?.kind !== 'expression') return;
  const name = tree.code.slice(slot.range.start + 1, slot.range.end - 1).trim();
  return tree.components[node.jsxPath[0]!]?.propNames.get(name);
}

/**
 * What an instance passes for one prop: nothing (the default applies), a literal the studio
 * can show and rewrite, or code it cannot (`computed`), which includes a prop a later spread
 * may override.
 */
export function attributeValue(
  tree: NextSourceTree,
  node: NextNode,
  name: string,
):
  { set: false } | { set: true; value: string | number | boolean } | { set: true; computed: true } {
  const attr = node.attributes.find((a) => a.name === name);
  if (!attr) return { set: false };
  if (attr.beforeSpread) return { set: true, computed: true };
  if (!attr.value) return { set: true, value: true };
  const text = tree.code.slice(attr.value.range.start + 1, attr.value.range.end - 1);
  if (attr.value.kind === 'string') return { set: true, value: text };
  try {
    const value = literal(parseExpression(text, { plugins: ['typescript', 'jsx'] }));
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      return { set: true, value };
    }
  } catch {
    // Not a literal.
  }
  return { set: true, computed: true };
}
