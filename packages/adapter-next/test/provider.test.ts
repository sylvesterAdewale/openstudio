import { applySplices, isRejection } from '@openstudio/core';
import { describe, expect, it } from 'vitest';
import {
  addProvider,
  findProvider,
  parseSource,
  removeProvider,
  usesMotion,
} from '../src/index.js';

const LAYOUT = `import type { ReactNode } from 'react';
import './globals.css';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
`;
const FILE = 'components/openstudio/motion-provider.tsx';
const apply = (code: string, f: typeof addProvider | typeof removeProvider) => {
  const splices = f(parseSource('app/layout.tsx', code), FILE);
  if (isRejection(splices)) throw new Error(splices.message);
  return applySplices(code, splices).code;
};

describe('the reduced-motion provider', () => {
  it('wraps {children} and imports the provider in the file’s style', () => {
    const added = apply(LAYOUT, addProvider);
    expect(added).toContain(
      "import { MotionProvider } from '../components/openstudio/motion-provider';",
    );
    expect(added).toContain(
      '<body className="antialiased"><MotionProvider>{children}</MotionProvider></body>',
    );
    expect(findProvider(parseSource('app/layout.tsx', added))).toBeDefined();
  });

  it('adding twice changes nothing, and removing restores the layout byte for byte', () => {
    const added = apply(LAYOUT, addProvider);
    expect(apply(added, addProvider)).toBe(added);
    expect(apply(added, removeProvider)).toBe(LAYOUT);
  });

  it('refuses a layout that does not render {children}', () => {
    const tree = parseSource('app/layout.tsx', LAYOUT.replace('{children}', '{props.slot}'));
    const result = addProvider(tree, FILE);
    expect(isRejection(result) && result.message).toContain('does not render {children}');
  });

  it('never removes a provider that wraps more than {children}', () => {
    const added = apply(LAYOUT, addProvider).replace(
      '{children}</MotionProvider>',
      '{children}<footer /></MotionProvider>',
    );
    expect(isRejection(removeProvider(parseSource('app/layout.tsx', added)))).toBe(true);
  });

  it('knows which files animate', () => {
    expect(usesMotion(parseSource('a.tsx', "import { motion } from 'motion/react';"))).toBe(true);
    expect(
      usesMotion(
        parseSource(
          'a.tsx',
          "import { ScrollEffect } from '@/components/openstudio/ScrollEffect';",
        ),
      ),
    ).toBe(true);
    expect(usesMotion(parseSource('a.tsx', LAYOUT))).toBe(false);
  });
});
