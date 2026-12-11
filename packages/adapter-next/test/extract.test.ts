import { isRejection } from '@openstudio/core';
import { describe, expect, it } from 'vitest';
import { extractPlan, findByPath, parseSource } from '../src/index.js';

/** What an element's markup needs in a file of its own (task C.5). */

const page = (head: string, jsx: string, body = '') =>
  `${head}\nexport default function Page() {\n${body}  return (\n    <main>\n      ${jsx}\n    </main>\n  );\n}\n`;
const planOf = (code: string, path = [0, 0, 0]) => {
  const tree = parseSource('app/page.tsx', code);
  return extractPlan(tree, findByPath(tree, path)!);
};

describe('extractPlan', () => {
  it('carries the imports the markup uses, and nothing else', () => {
    const code = page(
      "import { Counter } from '@/components/Counter';\nimport * as motion from 'motion/react-client';\nimport Link from 'next/link';\n",
      '<motion.footer animate={{ opacity: 1 }}><Counter /><Link href="/a">A</Link></motion.footer>',
    );
    const plan = planOf(code);
    if (isRejection(plan)) throw new Error(plan.message);
    expect(plan.jsx.startsWith('<motion.footer')).toBe(true);
    expect(plan.carried).toEqual([
      { local: 'Counter', imported: 'Counter', source: '@/components/Counter' },
      { local: 'motion', imported: '*', source: 'motion/react-client' },
      { local: 'Link', imported: 'default', source: 'next/link' },
    ]);
  });

  it('allows names the markup declares itself, globals, and property names', () => {
    const code = page(
      '',
      '<button onClick={(event) => console.log(event.target, Math.max(1, 2))} style={{ color: "red" }}>Go</button>',
    );
    const plan = planOf(code);
    expect(isRejection(plan) ? plan.message : plan.carried).toEqual([]);
  });

  it('refuses markup that uses a value only the page has, and names it', () => {
    const code = page('', '<h1>{title}</h1>', "  const title = 'Hi';\n");
    const plan = planOf(code);
    expect(isRejection(plan) && plan.message).toMatch(/uses "title" from this page/);
  });

  it('refuses an element made by .map()', () => {
    const code = page('', '<ul>{[1, 2].map((n) => <li key={n}>{n}</li>)}</ul>');
    const plan = planOf(code, [0, 0, 0, 0, 0]);
    expect(isRejection(plan) && plan.message).toMatch(/made by code around it/);
    // The list that holds it can move: its .map() declares its own n.
    const whole = planOf(code);
    expect(isRejection(whole) ? whole.message : whole.carried).toEqual([]);
  });
});
