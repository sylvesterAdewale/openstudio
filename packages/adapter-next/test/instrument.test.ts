import { describe, expect, it } from 'vitest';
import { allNodes, instrument, parseSource } from '../src/index.js';

const SRC = `import { Fragment } from "react";

export default function Page() {
  return (
    <main className="p-4">
      <>
        <Hero title="Hi" />
      </>
      <Fragment>
        <motion.div data-os="keep:1" />
      </Fragment>
      <List<Item> items={items} />
      {items.map((i) => <li key={i}>{i}</li>)}
    </main>
  );
}
`;

describe('instrument', () => {
  const result = instrument(SRC, 'f1', 'app/page.tsx')!;

  it('tags hosts with data-os and component instances with data-os-inst', () => {
    const main = SRC.indexOf('<main');
    const hero = SRC.indexOf('<Hero');
    const li = SRC.indexOf('<li');
    const list = SRC.indexOf('<List');
    expect(result.code).toContain(`<main data-os="f1:${main}" className="p-4">`);
    expect(result.code).toContain(`<Hero data-os-inst="f1:${hero}" title="Hi" />`);
    expect(result.code).toContain(`<li data-os="f1:${li}" key={i}>`);
    expect(result.code).toContain(`<List<Item> data-os-inst="f1:${list}" items={items} />`);
    expect(result.count).toBe(4);
  });

  it('skips fragments and elements that are already tagged', () => {
    expect(result.code).toContain('<Fragment>');
    expect(result.code).toContain('<motion.div data-os="keep:1" />');
    expect(result.code).toContain('<>');
  });

  it('uses offsets that match the source tree, so IDs resolve to nodes', () => {
    const tree = parseSource('app/page.tsx', SRC);
    const starts = new Set([...allNodes(tree)].map((n) => n.range.start));
    const ids = [...result.code.matchAll(/data-os(?:-inst)?="f1:(\d+)"/g)].map((m) => Number(m[1]));
    expect(ids.length).toBe(4);
    for (const id of ids) expect(starts.has(id)).toBe(true);
  });

  it('still parses, and removing the attributes gives back the original bytes', () => {
    expect(parseSource('app/page.tsx', result.code).syntaxError).toBeUndefined();
    expect(result.code.replace(/ data-os(?:-inst)?="f1:\d+"/g, '')).toBe(SRC);
  });

  it('produces a source map that points at the original file', () => {
    expect(result.map.sources).toEqual(['app/page.tsx']);
    expect(result.map.sourcesContent).toEqual([SRC]);
    expect(result.map.mappings.length).toBeGreaterThan(0);
  });

  it('returns null for a file that does not parse', () => {
    expect(instrument('const x = <div>', 'f1')).toBeNull();
  });
});
