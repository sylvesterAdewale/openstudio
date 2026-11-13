import MagicString, { type SourceMap } from 'magic-string';
import { childNodes, isFragmentName, isHostName, jsxName, parseTsx, type AnyNode } from './ast.js';

export type Instrumented = { code: string; map: SourceMap; count: number };

/**
 * Tags every JSX element with where it came from, so a click in the browser can be traced
 * to source: `data-os="<fileId>:<start>"` on host elements and `data-os-inst` on component
 * instances. `start` is the element's offset in the ORIGINAL source, which is what the
 * source tree uses. Dev only; production builds never run this.
 *
 * Returns `null` when the file cannot be parsed, so the build carries on untouched.
 */
export function instrument(
  code: string,
  fileId: string,
  filename = 'file.tsx',
): Instrumented | null {
  let program: AnyNode;
  try {
    const parsed = parseTsx(code);
    if (parsed.errors && parsed.errors.length > 0) return null;
    program = parsed.program;
  } catch {
    return null;
  }

  const out = new MagicString(code);
  let count = 0;

  const visit = (node: AnyNode): void => {
    if (node.type === 'JSXElement') {
      const opening = node.openingElement;
      const name = jsxName(opening.name);
      const tagged = opening.attributes.some(
        (a) =>
          a.type === 'JSXAttribute' &&
          a.name.type === 'JSXIdentifier' &&
          (a.name.name === 'data-os' || a.name.name === 'data-os-inst'),
      );
      if (!isFragmentName(name) && !tagged) {
        const attr = isHostName(name) ? 'data-os' : 'data-os-inst';
        const typeArgs =
          (opening as { typeArguments?: AnyNode }).typeArguments ??
          (opening as { typeParameters?: AnyNode }).typeParameters;
        out.appendLeft(typeArgs?.end ?? opening.name.end!, ` ${attr}="${fileId}:${node.start}"`);
        count++;
      }
    }
    for (const child of childNodes(node)) visit(child);
  };
  visit(program);

  return {
    code: out.toString(),
    map: out.generateMap({ source: filename, includeContent: true, hires: true }),
    count,
  };
}
