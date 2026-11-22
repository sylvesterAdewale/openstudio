// Soak test (Phase 1 exit gate): with an element selected in the studio, make 100 random
// edits to its file from OUTSIDE, as a developer would in a code editor, and check after
// every one that the studio still has the same element selected and knows its new line.
//
// The edits never add or remove a sibling BEFORE the selected element: the studio follows
// a selection by its path among siblings, so that kind of edit is known to move it.
// Run with: pnpm test:soak
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSource } from '@openstudio/next';
import { chromium } from 'playwright-core';
import { startEngine } from '../dist/index.js';
import { prepareFixture } from '../../../scripts/fixture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = prepareFixture('soak');
const studioDir = path.resolve(here, '../../studio-ui/dist');
const file = path.join(root, 'app/page.tsx');
const EDITS = 100;

// A small seeded generator, so a failing run can be repeated exactly.
let seed = Number(process.env.SOAK_SEED ?? 20261114);
const random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
const pick = (list) => list[Math.floor(random() * list.length)];

/** Outside edits. Each returns the new source, or null if it does not apply right now. */
const EDITS_KINDS = {
  'change its classes': (s, i) => s.replace(/(<section className="grid[^"]*)"/, `$1 soak-${i}"`),
  'drop a class from it': (s) =>
    / soak-\d+"/.test(s) ? s.replace(/ soak-\d+(?=[^"]*">\s*\n\s*\{features)/, '') : null,
  'add a sibling after it': (s, i) =>
    s.replace('      <Counter />', `      <Counter />\n      <p>Added by hand ${i}</p>`),
  'remove a sibling after it': (s) =>
    /\n {6}<p>Added by hand \d+<\/p>/.test(s)
      ? s.replace(/\n {6}<p>Added by hand \d+<\/p>/, '')
      : null,
  'edit a child': (s, i) =>
    s.replace(/<h3 className="font-semibold[^"]*">/, `<h3 className="font-semibold c${i}">`),
  'add lines above the component': (s, i) =>
    s.replace('export default function Page', `// note ${i}\nexport default function Page`),
  'remove a line above': (s) =>
    /\/\/ note \d+\n/.test(s) ? s.replace(/\/\/ note \d+\n/, '') : null,
  'reformat the top of the file': (s) =>
    s.replace(/const features = \[\n/, 'const features = [\n\n').replace(/\n\n\n+/g, '\n\n'),
  'change data': (s, i) => s.replace(/title: 'Real code[^']*'/, `title: 'Real code ${i}'`),
  'edit text before it': (s, i) =>
    s.replace(
      /<Hero title="Ship polished pages[^"]*" \/>/,
      `<Hero title="Ship polished pages ${i}" />`,
    ),
};

let failed = false;
let engine;
let browser;
try {
  engine = await startEngine({ root, port: 4415, studioDir, stdio: 'ignore' });
  const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');
  browser = await chromium.launch({ channel });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(engine.url);
  await page.getByRole('button', { name: /app\/page\.tsx/ }).click();
  await page
    .frameLocator('iframe[data-frame]')
    .locator('main[data-os]')
    .waitFor({ timeout: 60000 });
  await page.locator('[data-layer="section"]').first().click();
  await page.getByRole('tab', { name: 'Code', exact: true }).click();
  await page.locator('[data-code]').waitFor();

  const kinds = Object.keys(EDITS_KINDS);
  const used = {};
  let done = 0;
  for (let i = 1; done < EDITS; i++) {
    const kind = pick(kinds);
    const before = readFileSync(file, 'utf8');
    const after = EDITS_KINDS[kind](before, i);
    if (after === null || after === before) continue;
    if (parseSource('app/page.tsx', after).syntaxError) throw new Error(`bad test edit: ${kind}`);
    writeFileSync(file, after);
    done++;
    used[kind] = (used[kind] ?? 0) + 1;

    // What the studio should now show for the selection.
    const at = after.indexOf('<section className="grid');
    const line = after.slice(0, at).split('\n').length;
    const firstLine = after.slice(at, after.indexOf('\n', at));
    const label = `app/page.tsx:${line}-`;
    let ok = false;
    for (let t = 0; t < 80 && !ok; t++) {
      await page.waitForTimeout(50);
      const heading = await page.getByRole('heading', { name: 'section', exact: true }).count();
      const shown =
        (await page
          .locator('[data-code]')
          .textContent()
          .catch(() => '')) ?? '';
      const where = await page.getByText(label).count();
      ok = heading === 1 && where >= 1 && shown.startsWith(firstLine);
    }
    if (!ok) {
      failed = true;
      console.log(
        `  FAIL after edit ${done} (${kind}): the studio lost or misplaced the selection`,
      );
      console.log(`       expected ${label} starting with: ${firstLine}`);
      console.log(
        `       code panel shows: ${
          (
            (await page
              .locator('[data-code]')
              .textContent()
              .catch(() => '(none)')) ?? ''
          ).split('\n')[0]
        }`,
      );
      break;
    }
  }
  if (!failed) {
    console.log(`  ok   the selection survived ${done} outside edits`);
    console.log(
      `       ${Object.entries(used)
        .map(([k, n]) => `${k} ×${n}`)
        .join(', ')}`,
    );
    // The frames hot-reload more slowly than the files change; give them time to catch up.
    const waited = Date.now();
    let boxes = 0;
    for (let t = 0; t < 600 && boxes !== 1; t++) {
      await page.waitForTimeout(100);
      boxes = await page.locator('[data-outline=selected]').count();
    }
    console.log(`       frames caught up after ${((Date.now() - waited) / 1000).toFixed(1)} s`);
    const fine = boxes === 1;
    if (!fine) failed = true;
    console.log(`  ${fine ? 'ok  ' : 'FAIL'} and it is still outlined in the frame (${boxes})`);
  }
} catch (error) {
  failed = true;
  console.error(String(error?.message ?? error));
} finally {
  await browser?.close();
  await engine?.stop();
}

console.log(failed ? 'Soak test FAILED.' : 'Soak test passed.');
process.exit(failed ? 1 : 0);
