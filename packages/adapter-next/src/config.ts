import { reject, type Rejection, type Splice } from '@openstudio/core';
import type * as t from '@babel/types';
import { childNodes, parseTsx, type AnyNode } from './ast.js';

/**
 * Wires the dev-only loader into a project's `next.config` (tasks 3.2 and 3.3).
 *
 * The config is wrapped in a small helper written into the same file:
 * `export default withOpenStudio(nextConfig)`. The helper hands the config back untouched
 * unless `openstudio dev` started the app, so a production build needs nothing from
 * OpenStudio. It is wrapped at run time rather than edited in place, so whatever the config
 * already has under `turbopack` and `webpack` is kept, spreads and variables included.
 *
 * Nothing is guessed: a shape that cannot be followed to the config object is refused, and
 * the caller prints `configSnippet` for the user to paste.
 */

export const LOADER = '@openstudio/next/loader';
const HELPER = 'withOpenStudio';

const COMMENT = `OpenStudio: tags elements in dev so the studio can find them in your code. It does
 * nothing unless \`openstudio dev\` starts the app.`;

const body = `{
  if (process.env.OPENSTUDIO !== '1') return config;
  const loader = '${LOADER}';
  return {
    ...config,
    turbopack: {
      ...config.turbopack,
      rules: {
        ...config.turbopack?.rules,
        '*.tsx': { loaders: [loader] },
        '*.jsx': { loaders: [loader] },
      },
    },
    webpack(webpackConfig, context) {
      webpackConfig.module.rules.unshift({
        test: /\\.[jt]sx$/,
        exclude: /node_modules/,
        enforce: 'pre',
        use: [{ loader }],
      });
      return config.webpack ? config.webpack(webpackConfig, context) : webpackConfig;
    },
  };
};
`;

const isTypeScript = (file: string) => /\.m?ts$/.test(file);

/** The helper's source. `type` is how the file names Next's config type, for TypeScript. */
export function configHelper(type?: string): string {
  return type
    ? `/**\n * ${COMMENT}\n */\nconst ${HELPER} = (config: ${type}): ${type} => ${body}`
    : `/**\n * ${COMMENT}\n *\n * @type {(config: import('next').NextConfig) => import('next').NextConfig}\n */\nconst ${HELPER} = (config) => ${body}`;
}

/** What to paste by hand when a config cannot be patched. */
export function configSnippet(file: string): string {
  const type = isTypeScript(file) ? "import('next').NextConfig" : undefined;
  return `${configHelper(type)}\n// Then wrap your config object where it is exported or passed to a plugin:\n//   ${HELPER}(nextConfig)\n`;
}

/** A `next.config` for a project that has none. */
export function newConfig(typescript: boolean): { file: string; code: string } {
  return typescript
    ? {
        file: 'next.config.ts',
        code: `import type { NextConfig } from 'next';\n\n${configHelper('NextConfig')}\nconst nextConfig: NextConfig = {};\n\nexport default ${HELPER}(nextConfig);\n`,
      }
    : {
        file: 'next.config.mjs',
        code: `${configHelper()}\n/** @type {import('next').NextConfig} */\nconst nextConfig = {};\n\nexport default ${HELPER}(nextConfig);\n`,
      };
}

/**
 * The splices that wire the loader into `code`; none when it is wired already. `format`
 * gives the helper the project's own style, since it is the only new block of code.
 */
export async function patchConfig(
  file: string,
  code: string,
  format: (source: string) => Promise<string> = async (s) => s,
): Promise<Splice[] | Rejection> {
  if (code.includes(LOADER)) return [];
  const unsupported = (why: string) => reject('unsupported', `${file}: ${why}`);

  let program: t.Program;
  try {
    const parsed = parseTsx(code);
    if (parsed.errors?.length) return reject('would-not-parse', `${file} has a syntax error`);
    program = parsed.program;
  } catch {
    return reject('would-not-parse', `${file} has a syntax error`);
  }

  const scope = topLevel(program);
  if (scope.has(HELPER)) return unsupported(`it already has something called ${HELPER}`);
  if (hasLoaderForJsx(program)) {
    return unsupported('it already has a Turbopack rule for .tsx or .jsx files');
  }

  const exported = exportedConfig(program);
  if (!exported) return unsupported('its exported config could not be found');
  const target = findConfig(exported, scope, assignedNames(program));
  if (typeof target === 'string') return unsupported(target);

  // The helper goes right above the statement that uses it, and above that one's comments.
  const statement = program.body.find((s) => s.start! <= target.start! && s.end! >= target.end!)!;
  const comments = statement.leadingComments ?? [];
  let at = statement.start!;
  for (const comment of [...comments].reverse()) {
    // Only comments that touch the statement belong to it; a file header stays on top.
    if (/\n\s*\n/.test(code.slice(comment.end!, at))) break;
    at = comment.start!;
  }
  const eol = code.includes('\r\n') ? '\r\n' : '\n';
  const helper = await format(configHelper(isTypeScript(file) ? typeName(program) : undefined));
  return [
    { start: at, end: at, text: helper.trimEnd().replace(/\r?\n/g, eol) + eol + eol },
    { start: target.start!, end: target.start!, text: `${HELPER}(` },
    { start: target.end!, end: target.end!, text: ')' },
  ];
}

/** `export default X`, or `module.exports = X`. */
function exportedConfig(program: t.Program): AnyNode | undefined {
  for (const s of program.body) {
    if (s.type === 'ExportDefaultDeclaration') return s.declaration;
    if (s.type !== 'ExpressionStatement' || s.expression.type !== 'AssignmentExpression') continue;
    const { left, right } = s.expression;
    if (
      left.type === 'MemberExpression' &&
      left.object.type === 'Identifier' &&
      left.object.name === 'module' &&
      left.property.type === 'Identifier' &&
      left.property.name === 'exports'
    ) {
      return right;
    }
  }
  return undefined;
}

/** Top-level names, with the value a variable starts with (`null` for anything else). */
function topLevel(program: t.Program): Map<string, AnyNode | null> {
  const out = new Map<string, AnyNode | null>();
  for (const s of program.body) {
    if (s.type === 'ImportDeclaration') for (const i of s.specifiers) out.set(i.local.name, null);
    else if (s.type === 'FunctionDeclaration' && s.id) out.set(s.id.name, null);
    else if (s.type === 'VariableDeclaration') {
      for (const d of s.declarations) {
        if (d.id.type === 'Identifier') out.set(d.id.name, d.init ?? null);
      }
    }
  }
  return out;
}

/** Variables given another value later: what they hold where they are used is not certain. */
function assignedNames(program: t.Program): Set<string> {
  const out = new Set<string>();
  const walk = (node: AnyNode): void => {
    if (node.type === 'AssignmentExpression' && node.left.type === 'Identifier') {
      out.add(node.left.name);
    }
    childNodes(node).forEach(walk);
  };
  walk(program);
  return out;
}

/**
 * Follows an exported expression to the config object, and returns the expression to wrap:
 * the object itself, or the variable where it is used. Through a plugin, `withX(config)`,
 * it follows the first argument, so plugins still run on top. A string says why it stopped.
 */
function findConfig(
  node: AnyNode,
  scope: Map<string, AnyNode | null>,
  assigned: Set<string>,
  seen = new Set<string>(),
): AnyNode | string {
  switch (node.type) {
    case 'ObjectExpression':
      return node;
    case 'TSSatisfiesExpression':
    case 'TSAsExpression':
    case 'ParenthesizedExpression':
      return findConfig(node.expression, scope, assigned, seen);
    case 'CallExpression': {
      const first = node.arguments[0];
      return first
        ? findConfig(first, scope, assigned, seen)
        : 'its config is built by a function call';
    }
    case 'Identifier': {
      if (assigned.has(node.name)) return `"${node.name}" is changed after it is declared`;
      const value = scope.get(node.name);
      if (!value || seen.has(node.name)) return `"${node.name}" is not an object in this file`;
      seen.add(node.name);
      const inner = findConfig(value, scope, assigned, seen);
      if (typeof inner === 'string') return inner;
      // A plain object is wrapped where it is used; one inside a plugin call, inside it.
      return isPlainObject(value) ? node : inner;
    }
    case 'ArrowFunctionExpression':
    case 'FunctionExpression':
    case 'FunctionDeclaration':
      return 'its config is a function';
    default:
      return 'its config is not a plain object';
  }
}

function isPlainObject(node: AnyNode): boolean {
  if (node.type === 'TSSatisfiesExpression' || node.type === 'TSAsExpression') {
    return isPlainObject(node.expression);
  }
  return node.type === 'ObjectExpression';
}

/** A rule for `.tsx` or `.jsx` would be replaced by ours: that needs a person to decide. */
function hasLoaderForJsx(program: t.Program): boolean {
  let found = false;
  const walk = (node: AnyNode): void => {
    if (
      node.type === 'ObjectProperty' &&
      node.key.type === 'StringLiteral' &&
      /^\*\.(tsx|jsx|\{[^}]*[jt]sx[^}]*\})$/.test(node.key.value)
    ) {
      found = true;
    }
    if (!found) childNodes(node).forEach(walk);
  };
  walk(program);
  return found;
}

/** The name this file already imports Next's config type by, or the type written inline. */
function typeName(program: t.Program): string {
  for (const s of program.body) {
    if (s.type !== 'ImportDeclaration' || s.source.value !== 'next') continue;
    for (const i of s.specifiers) {
      if (
        i.type === 'ImportSpecifier' &&
        i.imported.type === 'Identifier' &&
        i.imported.name === 'NextConfig'
      ) {
        return i.local.name;
      }
    }
  }
  return "import('next').NextConfig";
}
