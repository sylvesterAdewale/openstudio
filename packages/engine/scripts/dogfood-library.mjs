// Phase 2.5 exit (task L.11): build an animated landing page from the OpenStudio UI library,
// using ONLY the studio's UI. Like dogfood.mjs, this script is a person's hands: it clicks and
// types in the real studio, adds components from Insert > Library, sets their props in the
// Props panel, and never writes a source file itself.
//
// Then it checks what the studio produced: every file parses and is formatted, every animated
// element reads back as editable, `next build` accepts it with no trace of OpenStudio, and in
// the production build the page plays: entrances end shown, loops move, the button answers.
// Run with: pnpm dogfood:library [folder for the result]
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { allNodes, parseSource, readAnimations } from '@openstudio/next';
import { chromium } from 'playwright-core';
import * as prettier from 'prettier';
import { freePort, startEngine } from '../dist/index.js';
import { prepareFixture } from '../../../scripts/fixture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = prepareFixture('dogfood-library');
const studioDir = path.resolve(here, '../../studio-ui/dist');
const pageFile = path.join(root, 'app/launch/page.tsx');
const outDir = process.argv[2];
const source = () => readFileSync(pageFile, 'utf8');

let failed = false;
const check = (label, ok, detail = '') => {
  if (!ok) failed = true;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`);
};

/** What the page is made of, top to bottom: library component, its props, and text edits. */
const PLAN = [
  { name: 'Aurora background', tag: 'AuroraBackground', heading: 'Ship polished pages' },
  { name: 'Text reveal', tag: 'TextReveal', props: { Text: 'Design and animate on the real app' } },
  { name: 'Logo cloud', tag: 'LogoCloud' },
  { name: 'Bento grid', tag: 'BentoGrid', props: { Each: '0.12' } },
  { name: 'Marquee', tag: 'Marquee' },
  {
    name: 'Scroll reveal text',
    tag: 'ScrollRevealText',
    props: { Text: 'Every change is a clean diff in your own repo, reviewed like any other code.' },
  },
  { name: 'Press button', tag: 'PressButton', props: { Label: 'Start building' } },
  { name: 'Shiny text', tag: 'ShinyText', props: { Text: 'Built with OpenStudio' } },
];

let engine;
let browser;
let actions = 0;
const started = Date.now();
try {
  engine = await startEngine({ root, port: 4418, studioDir, stdio: 'ignore' });
  const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');
  browser = await chromium.launch({ channel });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errors = [];
  const appErrors = [];
  page.on('pageerror', (e) =>
    (/\/_next\//.test(e.stack ?? '') ? appErrors : errors).push(String(e)),
  );

  // ---- the hands ----
  /** Does one thing in the UI and waits for the page file to change because of it. */
  const act = async (what, fn) => {
    const before = source();
    await fn();
    for (let i = 0; i < 150 && source() === before; i++) await page.waitForTimeout(100);
    if (source() === before) {
      const said = await page.locator('[role=status]').allTextContents();
      throw new Error(
        `"${what}" changed nothing${said.length ? `. The studio said: ${said.join(' / ')}` : ''}`,
      );
    }
    actions++;
    await page.waitForTimeout(350);
  };
  /** Selects the last Layers row with this name and waits for the inspector to show it. */
  const select = async (name) => {
    await page.locator(`[data-layer="${name}"]`).last().click();
    await page.getByRole('heading', { name, exact: true }).waitFor();
  };
  const addFromLibrary = (name) =>
    act(`add ${name}`, async () => {
      await page.getByRole('button', { name: 'Insert', exact: true }).click();
      const menu = page.getByRole('group', { name: 'Insert' });
      await menu.getByRole('radio', { name: 'Library' }).click();
      await menu.getByRole('button', { name: `Add ${name}`, exact: true }).click();
    });
  /** Types a prop value in the Props panel; it is written once typing stops. */
  const prop = (label, value) =>
    act(`${label} = ${value}`, async () => {
      const field = page.getByLabel(label, { exact: true });
      await field.fill(value);
      await field.blur();
    });
  const text = (value) =>
    act(`text ${value}`, async () => {
      await page.getByLabel('Text', { exact: true }).fill(value);
      await page.getByLabel('Text', { exact: true }).press('Enter');
    });

  // ---- create the page ----
  await page.goto(engine.url);
  await page.getByText('Connected').waitFor({ timeout: 20000 });
  await page.getByRole('button', { name: 'New page' }).click();
  await page.getByLabel('New page path').fill('/launch');
  await page.getByLabel('New page path').press('Enter');
  const desktop = page.frameLocator('iframe[data-frame]');
  await desktop.getByRole('heading', { name: 'Launch' }).waitFor({ timeout: 90000 });
  await page.getByRole('tab', { name: 'Design', exact: true }).click();
  // The starter page centres one heading: keep the column, drop the heading.
  await select('h1');
  await act('delete starter heading', () =>
    page.getByRole('button', { name: 'Delete element' }).click(),
  );

  console.log('Building the page from the library…');
  for (const step of PLAN) {
    await select('main');
    await addFromLibrary(step.name);
    if (step.heading) {
      await select('h2');
      await text(step.heading);
    }
    if (step.props) {
      await select(step.tag);
      for (const [label, value] of Object.entries(step.props)) await prop(label, value);
    }
  }

  // ---- what did the studio produce? ----
  console.log(
    `Result: ${actions} edits through the UI in ${Math.round((Date.now() - started) / 1000)} s`,
  );
  const code = source();
  const tree = parseSource('app/launch/page.tsx', code);
  check('the page parses', tree.syntaxError === undefined, tree.syntaxError ?? '');
  const used = PLAN.filter((s) => code.includes(`<${s.tag}`)).length;
  check(`the page uses all ${PLAN.length} components`, used === PLAN.length, `${used} found`);
  check(
    'the props typed in the panel are in the page',
    code.includes('text="Design and animate on the real app"') &&
      code.includes('each={0.12}') &&
      code.includes('label="Start building"') &&
      code.includes('Ship polished pages'),
  );
  check('no OpenStudio imports or attributes in the source', !/@openstudio|data-os/.test(code));

  // Every file the studio wrote: the page and each component, formatted and fully editable.
  const uiDir = path.join(root, 'components/ui');
  const written = readdirSync(uiDir).map((f) => `components/ui/${f}`);
  check(
    'each component was copied into components/ui/',
    written.length === PLAN.length,
    written.join(', '),
  );
  const custom = [];
  for (const file of ['app/launch/page.tsx', ...written]) {
    const t = parseSource(file, readFileSync(path.join(root, file), 'utf8'));
    for (const node of allNodes(t))
      if (readAnimations(t, node).custom) custom.push(`${file} <${node.name}>`);
  }
  check('every animated element reads back as editable', custom.length === 0, custom.join(', '));
  const unformatted = [];
  for (const file of ['app/launch/page.tsx', ...written]) {
    const full = path.join(root, file);
    const text_ = readFileSync(full, 'utf8');
    const config = (await prettier.resolveConfig(full)) ?? {};
    if ((await prettier.format(text_, { ...config, filepath: full })) !== text_)
      unformatted.push(file);
  }
  check(
    'Prettier accepts every file exactly as written',
    unformatted.length === 0,
    unformatted.join(', '),
  );
  check('no uncaught errors in the studio', errors.length === 0, errors.join('; '));
  if (appErrors.length > 0)
    console.log(`  note the app itself threw: ${[...new Set(appErrors)].join('; ')}`);

  if (outDir) {
    mkdirSync(outDir, { recursive: true });
    await page.screenshot({ path: path.join(outDir, 'library-dogfood-studio.png') });
    copyFileSync(pageFile, path.join(outDir, 'launch-page.tsx'));
  }
} catch (error) {
  failed = true;
  console.error(String(error?.message ?? error));
  if (existsSync(pageFile)) console.error(`--- page so far ---\n${source()}`);
} finally {
  await browser?.close();
  await engine?.stop();
}

if (!failed) {
  console.log('Production build of the page the studio made');
  const nextBin = createRequire(path.join(root, 'package.json')).resolve('next/dist/bin/next');
  const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1' };
  delete env.OPENSTUDIO;
  const build = spawnSync(process.execPath, [nextBin, 'build'], {
    cwd: root,
    env,
    encoding: 'utf8',
  });
  check(
    'next build succeeds',
    build.status === 0,
    build.status === 0 ? '' : (build.stdout + build.stderr).slice(-600),
  );
  const html = path.join(root, '.next/server/app/launch.html');
  check(
    'the built page has its content and no trace of OpenStudio',
    existsSync(html) &&
      readFileSync(html, 'utf8').includes('Start building') &&
      !/data-os|@openstudio/.test(readFileSync(html, 'utf8')),
  );
  if (build.status === 0) await inProduction(nextBin, env);
}

console.log(failed ? 'Library dogfood FAILED.' : 'Library dogfood passed.');
process.exit(failed ? 1 : 0);

/** Serves the build, scrolls through the page as a visitor would, and checks it played. */
async function inProduction(nextBin, env) {
  const port = await freePort();
  const server = spawn(
    process.execPath,
    [nextBin, 'start', '-p', String(port), '-H', '127.0.0.1'],
    {
      cwd: root,
      env,
      stdio: 'ignore',
    },
  );
  let prod;
  try {
    for (let i = 0; i < 120; i++) {
      const up = await fetch(`http://127.0.0.1:${port}/launch`).then(
        (r) => r.ok,
        () => false,
      );
      if (up) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');
    prod = await chromium.launch({ channel });
    const visit = await prod.newPage({ viewport: { width: 1440, height: 900 } });
    const thrown = [];
    visit.on('pageerror', (e) => thrown.push(String(e)));
    await visit.goto(`http://127.0.0.1:${port}/launch`, { waitUntil: 'networkidle' });
    // Scroll down slowly to the end, as a reader would, so every entrance fires.
    const height = await visit.evaluate(() => document.body.scrollHeight);
    for (let y = 0; y <= height; y += 250) {
      await visit.evaluate((top) => window.scrollTo(0, top), y);
      await visit.waitForTimeout(150);
    }
    await visit.waitForTimeout(1500);
    // Entrances end fully shown: the revealed words and the bento tiles.
    const shown = await visit.evaluate(() => {
      const opacity = (el) => Number(getComputedStyle(el).opacity);
      const words = Array.from(document.querySelectorAll('p > span.inline-block'))
        .filter((el) => el.closest('p')?.textContent?.startsWith('Design and animate'))
        .map(opacity);
      const tiles = Array.from(document.querySelectorAll('.auto-rows-\\[10rem\\] > div')).map(
        opacity,
      );
      return { words, tiles };
    });
    check(
      'in production the text reveal and the bento tiles end fully shown',
      shown.words.length > 0 &&
        shown.tiles.length > 0 &&
        [...shown.words, ...shown.tiles].every((o) => o > 0.99),
      `${shown.words.length} words, ${shown.tiles.length} tiles`,
    );
    // A loop keeps moving: the marquee.
    const track = visit.locator('.w-max').first();
    // It never stops moving, so it is scrolled to from inside the page (Playwright waits
    // for an element to be still).
    await track.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const a = await track.evaluate((el) => getComputedStyle(el).transform);
    await visit.waitForTimeout(500);
    const b = await track.evaluate((el) => getComputedStyle(el).transform);
    check('the marquee keeps moving', a !== b);
    // The button answers the pointer.
    const button = visit.getByRole('button', { name: 'Start building' });
    await button.scrollIntoViewIfNeeded();
    await button.hover();
    await visit.waitForTimeout(500);
    const scale = await button.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
    check('the button grows under the pointer', scale > 1.01, `scale ${scale.toFixed(3)}`);
    check('no errors in the page', thrown.length === 0, thrown.join(' | ').slice(0, 300));
    if (outDir) {
      await visit.evaluate(() => window.scrollTo(0, 0));
      await visit.waitForTimeout(800);
      await visit.screenshot({
        path: path.join(outDir, 'library-dogfood-page.png'),
        fullPage: true,
      });
    }
  } finally {
    await prod?.close();
    server.kill();
  }
}
