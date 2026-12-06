import type * as t from '@babel/types';
import {
  PresetSchema,
  reject,
  type Literal,
  type Preset,
  type Rejection,
  type Splice,
} from '@openstudio/core';
import { parseTsx, type AnyNode } from './ast.js';
import { literal, NotLiteral } from './literal.js';
import { printLiteral } from './print.js';

/**
 * The project's `openstudio/presets.ts` (task 2.20): a plain exported array of presets.
 * It is read with the literal evaluator and never executed, so the file cannot run code in
 * the engine. Entries that are not plain data, or not valid presets, are skipped with a reason.
 */
export type PresetFile = {
  presets: Preset[];
  /** Why entries were skipped, or why the file could not be read. */
  problems: string[];
  /** The array new presets are added to; absent when the file has none OpenStudio can find. */
  array?: t.ArrayExpression;
};

export const PRESETS_HEADER = [
  '// Animation presets for OpenStudio, shown in the Effects panel.',
  '// Plain data only: OpenStudio reads this file and never runs it.',
].join('\n');

function unwrap(node: AnyNode | null | undefined): AnyNode | null | undefined {
  while (
    node &&
    (node.type === 'TSAsExpression' ||
      node.type === 'TSSatisfiesExpression' ||
      node.type === 'ParenthesizedExpression')
  ) {
    node = node.expression;
  }
  return node;
}

/** `export const presets = [...]` or `export default [...]`, with `as const` / `satisfies` allowed. */
function findArray(program: t.Program): t.ArrayExpression | undefined {
  for (const statement of program.body) {
    let init: AnyNode | null | undefined;
    if (statement.type === 'ExportDefaultDeclaration') init = statement.declaration;
    if (
      statement.type === 'ExportNamedDeclaration' &&
      statement.declaration?.type === 'VariableDeclaration'
    ) {
      const decl = statement.declaration.declarations.find(
        (d) => d.id.type === 'Identifier' && d.id.name === 'presets',
      );
      init = decl?.init;
    }
    const found = unwrap(init);
    if (found?.type === 'ArrayExpression') return found;
  }
  return undefined;
}

export function readPresets(code: string): PresetFile {
  let ast: ReturnType<typeof parseTsx> | undefined;
  try {
    ast = parseTsx(code);
  } catch {
    ast = undefined;
  }
  if (!ast || ast.errors?.length) {
    return { presets: [], problems: [`openstudio/presets.ts has a syntax error`] };
  }
  const array = findArray(ast.program);
  if (!array) {
    return {
      presets: [],
      problems: ['openstudio/presets.ts has no `export const presets = [...]` array'],
    };
  }
  const presets: Preset[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  array.elements.forEach((element, i) => {
    let value: unknown;
    try {
      if (!element || element.type === 'SpreadElement') throw new NotLiteral();
      value = literal(element);
    } catch (error) {
      if (!(error instanceof NotLiteral)) throw error;
      problems.push(`Preset ${i + 1} is not plain data, so it was skipped`);
      return;
    }
    const parsed = PresetSchema.safeParse(value);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      problems.push(
        `Preset ${i + 1} was skipped: ${issue?.path.join('.') || 'value'}: ${issue?.message}`,
      );
      return;
    }
    if (seen.has(parsed.data.id)) {
      problems.push(`Preset ${i + 1} was skipped: the id "${parsed.data.id}" is used twice`);
      return;
    }
    seen.add(parsed.data.id);
    presets.push(parsed.data as Preset);
  });
  return { presets, problems, array };
}

/** The preset as source text, before the engine formats it with the project's Prettier. */
export function printPreset(preset: Preset): string {
  return printLiteral(preset as unknown as Literal);
}

/** A new presets file holding one preset, `printed` as the engine formatted it. */
export function newPresetsFile(printed: string): string {
  return `${PRESETS_HEADER}\nexport const presets = [\n${indent(printed, '  ')},\n];\n`;
}

/**
 * One splice that adds a preset at the end of the array. Nothing else in the file changes,
 * so hand-written entries, comments and formatting stay exactly as they were.
 */
export function addPresetSplice(
  code: string,
  file: PresetFile,
  preset: Preset,
  printed: string,
): Splice | Rejection {
  const { array } = file;
  if (!array) return reject('unsupported', file.problems[0] ?? 'No presets array found');
  if (file.presets.some((p) => p.id === preset.id)) {
    return reject('unsupported', `A preset called "${preset.name}" already exists`);
  }
  const last = array.elements.at(-1);
  if (!last) {
    const at = array.end! - 1;
    return { start: at, end: at, text: `\n${indent(printed, '  ')},\n` };
  }
  const lineStart = code.lastIndexOf('\n', last.start!) + 1;
  const pad = /^[ \t]*/.exec(code.slice(lineStart))![0] || '  ';
  const between = code.slice(last.end!, array.end! - 1);
  const comma = between.indexOf(',');
  if (comma >= 0) {
    const at = last.end! + comma + 1;
    return { start: at, end: at, text: `\n${indent(printed, pad)},` };
  }
  return { start: last.end!, end: last.end!, text: `,\n${indent(printed, pad)}` };
}

function indent(text: string, pad: string): string {
  return text
    .split('\n')
    .map((line) => (line ? pad + line : line))
    .join('\n');
}
