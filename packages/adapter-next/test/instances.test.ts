import { describe, expect, it } from 'vitest';
import { buildInstanceIndex, fileIdFor, parseSource, resolveImport } from '../src/index.js';

const FILES: Record<string, string> = {
  'app/page.tsx': `import { Hero } from "@/components/Hero";
import Card from "../components/Card";
import { Button } from "some-package";

export default function Page() {
  return (
    <main>
      <Hero />
      <section>
        <Hero />
        {items.map((i) => <Card key={i} />)}
      </section>
      <Wrapper><Hero /></Wrapper>
      <Button />
      <Local />
    </main>
  );
}

function Local() {
  return <aside />;
}
`,
  'components/Hero.tsx': `export function Hero() {
  return <header><h1>Hi</h1></header>;
}
`,
  'components/Card.tsx': `import { Hero } from "./Hero";
function Card() {
  return (
    <>
      <Hero />
      <footer />
    </>
  );
}
export default Card;
`,
};

const trees = Object.entries(FILES).map(([file, code]) => parseSource(file, code));
const index = buildInstanceIndex(trees);
const id = (file: string, needle: string, nth = 0) => {
  let at = -1;
  for (let i = 0; i <= nth; i++) at = FILES[file]!.indexOf(needle, at + 1);
  return `${fileIdFor(file)}:${at}`;
};

describe('resolveImport', () => {
  const files = new Set(Object.keys(FILES).concat('lib/index.ts'));
  it('resolves aliases, relative paths and index files; ignores packages', () => {
    expect(resolveImport('app/page.tsx', '@/components/Hero', files)).toBe('components/Hero.tsx');
    expect(resolveImport('app/page.tsx', '../components/Card', files)).toBe('components/Card.tsx');
    expect(resolveImport('app/page.tsx', '@/lib', files)).toBe('lib/index.ts');
    expect(resolveImport('app/page.tsx', 'react', files)).toBeUndefined();
    expect(resolveImport('app/page.tsx', './missing', files)).toBeUndefined();
  });
});

describe('buildInstanceIndex', () => {
  const header = id('components/Hero.tsx', '<header');
  const site = (instance: string) => index[header]!.find((s) => s.instance === instance)!;

  it('lists every site of a component under its root host element', () => {
    expect(index[header]!.map((s) => s.instance).sort()).toEqual(
      [
        id('app/page.tsx', '<Hero', 0),
        id('app/page.tsx', '<Hero', 1),
        id('app/page.tsx', '<Hero', 2),
        // Card's fragment root starts with <Hero />, so Card's site counts for <header> too.
        id('app/page.tsx', '<Card'),
        id('components/Card.tsx', '<Hero'),
      ].sort(),
    );
  });

  it('records the containing host element, or null when it cannot be known', () => {
    expect(site(id('app/page.tsx', '<Hero', 0))).toMatchObject({
      parentHost: id('app/page.tsx', '<main'),
      certain: true,
    });
    expect(site(id('app/page.tsx', '<Hero', 1)).parentHost).toBe(id('app/page.tsx', '<section'));
    // Inside an unknown component's children, and as the root of Card.
    expect(site(id('app/page.tsx', '<Hero', 2)).parentHost).toBeNull();
    expect(site(id('components/Card.tsx', '<Hero')).parentHost).toBeNull();
    expect(site(id('app/page.tsx', '<Card'))).toMatchObject({
      parentHost: id('app/page.tsx', '<section'),
      certain: false,
    });
  });

  it('follows default exports, fragments and same-file components', () => {
    expect(index[id('components/Card.tsx', '<footer')]!.map((s) => s.instance)).toEqual([
      id('app/page.tsx', '<Card'),
    ]);
    expect(index[id('app/page.tsx', '<aside')]!.map((s) => s.instance)).toEqual([
      id('app/page.tsx', '<Local'),
    ]);
  });

  it('skips components from packages and unknown names', () => {
    const all = Object.values(index)
      .flat()
      .map((s) => s.instance);
    expect(all).not.toContain(id('app/page.tsx', '<Button'));
    expect(all).not.toContain(id('app/page.tsx', '<Wrapper'));
  });
});
