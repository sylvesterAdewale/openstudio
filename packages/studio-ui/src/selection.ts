import type { OutlineFile, OutlineNode } from '@openstudio/engine';

/** A selected node. `file` + `jsxPath` survive edits; `id` does not, so both are kept. */
export type Selection = { id: string; file: string; jsxPath: number[] };

export type Located = { node: OutlineNode; file: OutlineFile; parent: OutlineNode | null };

/** Finds a node in the loaded outlines by DOM ID. */
export function locate(files: readonly OutlineFile[], id: string): Located | undefined {
  for (const file of files) {
    const walk = (node: OutlineNode, parent: OutlineNode | null): Located | undefined => {
      if (node.id === id) return { node, file, parent };
      for (const child of node.children) {
        const found = walk(child, node);
        if (found) return found;
      }
      return undefined;
    };
    for (const component of file.components) {
      for (const root of component.roots) {
        const found = walk(root, null);
        if (found) return found;
      }
    }
  }
  return undefined;
}

/** Finds a node by file and path; if it is gone, the nearest surviving ancestor. */
export function locateByPath(files: readonly OutlineFile[], file: string, jsxPath: number[]) {
  const outline = files.find((f) => f.file === file);
  if (!outline) return undefined;
  const all: OutlineNode[] = [];
  const collect = (node: OutlineNode) => {
    all.push(node);
    node.children.forEach(collect);
  };
  outline.components.forEach((c) => c.roots.forEach(collect));
  for (let length = jsxPath.length; length >= 2; length--) {
    const key = jsxPath.slice(0, length).join('.');
    const node = all.find((n) => n.jsxPath.join('.') === key);
    if (node) return node;
  }
  return undefined;
}

/**
 * The same node in newer outlines. Ids carry source offsets, so after an edit the id of a
 * selection made meanwhile may point at nothing; the node is then found by file and path
 * (found by dogfood, 2026-11-25: the inspector went blank after a quick click).
 */
export function reselect(selection: Selection, files: readonly OutlineFile[]): Selection {
  const node =
    locate(files, selection.id)?.node ?? locateByPath(files, selection.file, selection.jsxPath);
  return node ? { id: node.id, file: selection.file, jsxPath: node.jsxPath } : selection;
}
