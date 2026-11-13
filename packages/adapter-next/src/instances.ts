import path from 'node:path';
import { allNodes, type NextNode, type NextSourceTree } from './parse.js';

/** One place in source where a component is used: `<Hero />` in `app/page.tsx`. */
export type InstanceSite = {
  /** `<fileId>:<start>` of the instance, the same ID the loader writes as `data-os-inst`. */
  instance: string;
  /**
   * `data-os` ID of the host element that directly contains the instance in source, when
   * only host elements and fragments sit between them. `null` when the instance is a
   * component's root or sits inside another component's children, where the DOM parent
   * cannot be predicted from this file alone.
   */
  parentHost: string | null;
  /** False inside `.map()`, a conditional or another expression: count and order vary. */
  certain: boolean;
};

/**
 * The static instance graph, keyed by the `data-os` ID of a component's root host element.
 * Plain JSON so the engine can send it to the studio.
 */
export type InstanceIndex = Record<string, InstanceSite[]>;

const EXTENSIONS = ['', '.tsx', '.jsx', '.ts', '.js', '/index.tsx', '/index.jsx', '/index.ts'];

/** Resolves an import to a project file, or `undefined` for packages. */
export function resolveImport(
  fromFile: string,
  source: string,
  files: ReadonlySet<string>,
  aliases: Record<string, string> = { '@/': '', '~/': '' },
): string | undefined {
  let base: string | undefined;
  if (source.startsWith('.')) base = path.posix.join(path.posix.dirname(fromFile), source);
  else {
    const alias = Object.keys(aliases).find((a) => source.startsWith(a));
    if (alias !== undefined) base = path.posix.join(aliases[alias]!, source.slice(alias.length));
  }
  if (base === undefined) return undefined;
  return EXTENSIONS.map((ext) => base + ext).find((candidate) => files.has(candidate));
}

/**
 * Builds the graph from every parsed file in the project. Server Components leave no trace
 * of their instances in the browser (their props never reach the client), so this is how a
 * click inside one is traced back to the `<Hero />` that rendered it.
 */
export function buildInstanceIndex(
  trees: readonly NextSourceTree[],
  aliases?: Record<string, string>,
): InstanceIndex {
  const byPath = new Map(trees.map((t) => [t.path, t]));
  const files = new Set(byPath.keys());
  const index: InstanceIndex = {};
  const idOf = (tree: NextSourceTree, node: NextNode) => `${tree.fileId}:${node.range.start}`;

  /** The component a JSX name refers to, following its import if it has one. */
  const definitionOf = (tree: NextSourceTree, name: string) => {
    if (name.includes('.')) return undefined;
    const imported = tree.importMap.get(name);
    if (!imported) {
      const local = tree.components.find((c) => c.name === name);
      return local ? { tree, component: local } : undefined;
    }
    const file = resolveImport(tree.path, imported.source, files, aliases);
    const target = file ? byPath.get(file) : undefined;
    if (!target || imported.imported === '*') return undefined;
    const localName = target.exportMap.get(imported.imported);
    const component =
      target.components.find((c) => c.name === localName) ??
      (imported.imported === 'default'
        ? target.components.find((c) => c.name === 'default')
        : undefined);
    return component ? { tree: target, component } : undefined;
  };

  /** Host elements that end up as the DOM root(s) of a component. */
  const rootHosts = (tree: NextSourceTree, roots: NextNode[], depth: number): string[] => {
    if (depth > 8) return [];
    return roots.flatMap((root) => {
      if (root.kind === 'host') return [idOf(tree, root)];
      if (root.kind === 'fragment') {
        const direct = root.children.filter((c) => c.editability.structure);
        return rootHosts(tree, direct, depth + 1);
      }
      const inner = definitionOf(tree, root.name);
      return inner ? rootHosts(inner.tree, inner.component.roots, depth + 1) : [];
    });
  };

  for (const tree of trees) {
    // Nearest host container of each node, or null where it cannot be known statically.
    const parentHost = new Map<NextNode, string | null>();
    const walk = (node: NextNode, container: string | null) => {
      parentHost.set(node, container);
      const next =
        node.kind === 'host' ? idOf(tree, node) : node.kind === 'fragment' ? container : null;
      for (const child of node.children) walk(child, next);
    };
    for (const component of tree.components) for (const root of component.roots) walk(root, null);

    for (const node of allNodes(tree)) {
      if (node.kind !== 'component') continue;
      const definition = definitionOf(tree, node.name);
      if (!definition) continue;
      const reason = node.editability.reason;
      const site: InstanceSite = {
        instance: idOf(tree, node),
        parentHost: parentHost.get(node) ?? null,
        certain: reason !== 'map' && reason !== 'conditional' && reason !== 'expression',
      };
      for (const host of new Set(rootHosts(definition.tree, definition.component.roots, 0))) {
        (index[host] ??= []).push(site);
      }
    }
  }
  return index;
}
