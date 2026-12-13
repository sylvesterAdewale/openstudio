import type { InstanceProps } from '@openstudio/core';
import type { OutlineNode } from '@openstudio/engine';
import { resolveStaticInstance } from '@openstudio/next/dom';
import { api } from '../engine.js';
import { locate, useStudio, type InstanceRef } from '../store.js';

/** The component instance that rendered an element, e.g. the page's `<Hero />`. */
export type Owner = { ref: InstanceRef; props: InstanceProps };

/** The client-component instances around `el`, nearest first, from React's own tree. */
function clientInstances(el: Element): string[] {
  const out: string[] = [];
  const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
  type Fiber = { type: unknown; memoizedProps: unknown; return: Fiber | null };
  let fiber: Fiber | null = key ? (el as unknown as Record<string, Fiber>)[key]! : null;
  // Bounded so a broken chain can never hang the studio.
  for (let i = 0; fiber && i < 10_000; i++, fiber = fiber.return) {
    const props = fiber.memoizedProps as Record<string, unknown> | null;
    const id = props && typeof props === 'object' ? props['data-os-inst'] : undefined;
    if (typeof id === 'string' && typeof fiber.type !== 'string' && !out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * Finds the instance whose component file `el` was written in. Only an instance of that very
 * component counts: an element passed in as children belongs to the page, not to the
 * component around it. `undefined` when there is none, or it cannot be told which.
 */
export async function ownerOf(el: Element): Promise<Owner | undefined> {
  const { files, instances } = useStudio.getState();
  const id = el.getAttribute('data-os');
  const found = id ? locate(files, id) : undefined;
  if (!found) return undefined;

  const known = new Set(Object.values(instances).flatMap((sites) => sites.map((s) => s.instance)));
  const candidates = clientInstances(el).filter((i) => known.has(i));

  // Server Components leave no trace in the browser: use the static graph, from this
  // component's own root, and only with instances in files this page renders. The same
  // component on another page is not a candidate.
  const rendered = new Set(files.map((f) => f.fileId));
  el.ownerDocument
    .querySelectorAll('[data-os]')
    .forEach((e) => rendered.add(e.getAttribute('data-os')!.split(':')[0]!));
  const here = Object.fromEntries(
    Object.entries(instances).map(([host, sites]) => [
      host,
      sites.filter((s) => rendered.has(s.instance.split(':')[0]!)),
    ]),
  );
  for (let up: Element | null = el; up; up = up.parentElement?.closest('[data-os]') ?? null) {
    const upId = up.getAttribute('data-os')!;
    const at = locate(files, upId);
    const sameComponent =
      at?.file.fileId === found.file.fileId && at.node.jsxPath[0] === found.node.jsxPath[0];
    if (!sameComponent || !here[upId]?.length) continue;
    const instance = resolveStaticInstance(up, here);
    if (instance && !candidates.includes(instance)) candidates.push(instance);
    break;
  }

  for (const candidate of candidates) {
    const props = await api.props(candidate).catch(() => undefined);
    if (props?.file !== found.file.file) continue;
    const at = locate(useStudio.getState().files, candidate);
    if (!at) return undefined;
    const { name, jsxPath } = at.node;
    return { ref: { id: candidate, file: at.file.file, jsxPath, name }, props };
  }
  return undefined;
}

/**
 * Whether the element's text can be typed over in place as `prop`. Not when the component
 * shows the same prop in a second element (Shiny text draws its text twice, one over the
 * other): the old text would show through.
 */
export function showsPropOnce(el: Element, prop: string): boolean {
  const { files } = useStudio.getState();
  const id = el.getAttribute('data-os')!;
  const component = locate(files, id)?.file.components.find((c) => c.roots.some((r) => has(r, id)));
  if (!component) return false;
  const same: string[] = [];
  const walk = (node: OutlineNode) => {
    if (node.textProp === prop) same.push(node.id);
    node.children.forEach(walk);
  };
  component.roots.forEach(walk);
  // Two branches of a condition are two elements in source and one on the page.
  const parent = el.parentElement;
  return !same.some(
    (other) => other !== id && parent !== null && parent.querySelector(`[data-os="${other}"]`),
  );
}

const has = (node: OutlineNode, id: string): boolean =>
  node.id === id || node.children.some((child) => has(child, id));
