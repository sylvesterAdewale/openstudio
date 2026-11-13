/** Where a DOM element came from, as `<fileId>:<start>` IDs written by the loader. */
export type DomSource = {
  /** The host element in source that rendered this DOM node. Exact. */
  host: string | null;
  /** The nearest client-component instance (`<Counter />`) that contains it. */
  instance: string | null;
};

/**
 * Resolves a DOM element to source. Runs in the browser, inside or across a same-origin
 * frame. It must stay self-contained (no imports, no outer references) so it can also be
 * serialised into a page by tests.
 *
 * 1. Host: the closest ancestor with `data-os`.
 * 2. Client instance: React keeps a component's props on its fiber even when the component
 *    never passes them to the DOM, so walking the fiber's `return` chain finds
 *    `data-os-inst`. This reads React internals (`__reactFiber$…`); when they are missing
 *    the result is simply `null` and the caller falls back to the static instance graph.
 *
 * Server Components have no fiber on the client, so their instances are never found here.
 */
export function resolveDom(target: Element): DomSource {
  const hostEl = target.closest('[data-os]');
  const start = hostEl ?? target;
  let instance: string | null = null;

  const key = Object.keys(start).find((k) => k.startsWith('__reactFiber$'));
  type Fiber = { type: unknown; memoizedProps: unknown; return: Fiber | null };
  let fiber: Fiber | null = key ? (start as unknown as Record<string, Fiber>)[key]! : null;
  // Bounded so a broken chain can never hang the studio.
  for (let i = 0; fiber && i < 10_000; i++) {
    const props = fiber.memoizedProps as Record<string, unknown> | null;
    const id = props && typeof props === 'object' ? props['data-os-inst'] : undefined;
    // Host fibers (type is a tag name) only carry the prop when a component forwarded it.
    if (typeof id === 'string' && typeof fiber.type !== 'string') {
      instance = id;
      break;
    }
    fiber = fiber.return;
  }

  return { host: hostEl ? hostEl.getAttribute('data-os') : null, instance };
}

/**
 * Resolves the component instance that rendered `target` using the static instance graph
 * (`buildInstanceIndex`). This is the route for Server Components, which have no fiber.
 * Self-contained, like `resolveDom`.
 *
 * Walking up from the element, the first ancestor that is a known component root decides.
 * Its instance sites are narrowed by the host element that contains it in the DOM; if
 * several remain (the same component twice in one parent), DOM order is matched to source
 * order. Anything ambiguous returns `null`: an instance is never guessed.
 */
export function resolveStaticInstance(
  target: Element,
  index: Record<string, { instance: string; parentHost: string | null; certain: boolean }[]>,
): string | null {
  let el = target.closest('[data-os]');
  while (el) {
    const id = el.getAttribute('data-os')!;
    const sites = index[id];
    const parentEl: Element | null = el.parentElement
      ? el.parentElement.closest('[data-os]')
      : null;
    if (sites && sites.length > 0) {
      const parentId = parentEl ? parentEl.getAttribute('data-os') : null;
      let candidates = sites.filter((s) => s.parentHost !== null && s.parentHost === parentId);
      if (candidates.length === 0) candidates = sites.filter((s) => s.parentHost === null);
      if (candidates.length === 1) return candidates[0]!.instance;
      if (candidates.length > 1 && parentEl && candidates.every((s) => s.certain)) {
        const rendered = Array.from(parentEl.querySelectorAll('[data-os="' + id + '"]')).filter(
          (e) => (e.parentElement ? e.parentElement.closest('[data-os]') : null) === parentEl,
        );
        if (rendered.length === candidates.length) {
          return candidates[rendered.indexOf(el)]!.instance;
        }
      }
      return null;
    }
    el = parentEl;
  }
  return null;
}
