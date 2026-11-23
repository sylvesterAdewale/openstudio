// The Phase 1 exit gate: build a landing page (hero, features, pricing, FAQ, footer) using
// ONLY the studio's UI. This script is a person's hands: it clicks, types and presses keys
// in the real studio and never writes a source file itself.
//
// Afterwards it checks what the studio produced: it parses, `next build` accepts it, and
// whether Prettier would accept it as written.
// Run with: pnpm dogfood [folder for the result]
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSource } from '@openstudio/next';
import { chromium } from 'playwright-core';
import * as prettier from 'prettier';
import { startEngine } from '../dist/index.js';
import { prepareFixture } from '../../../scripts/fixture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = prepareFixture('dogfood');
const studioDir = path.resolve(here, '../../studio-ui/dist');
const pageFile = path.join(root, 'app/landing/page.tsx');
const outDir = process.argv[2];
const source = () => readFileSync(pageFile, 'utf8');

let failed = false;
const check = (label, ok, detail = '') => {
  if (!ok) failed = true;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`);
};

let engine;
let browser;
let actions = 0;
const started = Date.now();
try {
  engine = await startEngine({ root, port: 4414, studioDir, stdio: 'ignore' });
  const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');
  browser = await chromium.launch({ channel });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errors = [];
  // Errors thrown by the user's app in the frames (its Next.js chunks) are the app's, not
  // the studio's: kept apart and shown, never counted as a studio failure.
  const appErrors = [];
  page.on('pageerror', (e) =>
    (/\/_next\//.test(e.stack ?? '') ? appErrors : errors).push(String(e)),
  );

  // ---- the hands ----
  /** Does one thing in the UI and waits for the file to change because of it. */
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
    await page.waitForTimeout(350); // let Layers catch up with the new file
  };
  /** Selects the last Layers row with this name: the element most recently added. */
  const select = async (name) => {
    const rows = page.locator(`[data-layer="${name}"]`);
    await rows.last().click();
    await page.getByRole('heading', { name, exact: true }).waitFor();
  };
  const insert = (kind) =>
    act(`insert ${kind}`, () =>
      page
        .getByRole('button', { name: 'Insert', exact: true })
        .click()
        .then(() =>
          page
            .getByRole('group', { name: 'Insert' })
            .getByRole('button', { name: kind, exact: true })
            .click(),
        ),
    );
  const classes = (list) =>
    act(`classes ${list}`, async () => {
      await page.getByLabel('Add classes').fill(list);
      await page.getByLabel('Add classes').press('Enter');
    });
  const removeClass = (token) =>
    act(`remove ${token}`, () =>
      page.getByRole('button', { name: `Remove ${token}`, exact: true }).click(),
    );
  const text = (value) =>
    act(`text ${value}`, async () => {
      await page.getByLabel('Text', { exact: true }).fill(value);
      await page.getByLabel('Text', { exact: true }).press('Enter');
    });
  const style = (label, value) =>
    act(`${label} = ${value}`, () => page.getByLabel(label, { exact: true }).selectOption(value));
  const duplicate = () =>
    act('duplicate', () => page.getByRole('button', { name: 'Duplicate' }).click());
  /** Adds an element inside `parent`, selects it, and optionally sets its classes and text. */
  const add = async (parent, kind, tag, { cls, txt } = {}) => {
    await select(parent);
    await insert(kind);
    await select(tag);
    if (cls) await classes(cls);
    if (txt) await text(txt);
  };

  // ---- create the page ----
  await page.goto(engine.url);
  await page.getByText('Connected').waitFor({ timeout: 20000 });
  await page.getByRole('button', { name: 'New page' }).click();
  await page.getByLabel('New page path').fill('/landing');
  await page.getByLabel('New page path').press('Enter');
  const desktop = page.frameLocator('iframe[data-frame]');
  await desktop.getByRole('heading', { name: 'Landing' }).waitFor({ timeout: 90000 });
  // Classes, text and structure are edited on the Design tab.
  await page.getByRole('tab', { name: 'Design', exact: true }).click();
  // Phone is the base breakpoint: everything typed here is unprefixed.
  await page.getByRole('radio', { name: 'Phone', exact: true }).click();

  console.log('Building the page in the studio…');
  // The starter page centres one heading. Turn it into a plain column and drop the heading.
  await select('main');
  for (const token of ['items-center', 'justify-center', 'gap-4', 'p-6']) await removeClass(token);
  await select('h1');
  await act('delete starter heading', () =>
    page.getByRole('button', { name: 'Delete element' }).click(),
  );

  // Hero
  await add('main', 'Section', 'section', {
    cls: 'flex flex-col items-center gap-6 px-6 py-24 text-center',
  });
  await add('section', 'Heading', 'h2', { txt: 'Ship polished pages without leaving your repo' });
  await style('Font size', '4xl');
  await page.getByRole('radio', { name: 'Desktop', exact: true }).click();
  await style('Font size', '6xl'); // larger from lg up
  await page.getByRole('radio', { name: 'Phone', exact: true }).click();
  await add('section', 'Text', 'p', {
    cls: 'max-w-xl text-lg text-zinc-500',
    txt: 'Design and animate on the real app. Every change is a clean diff.',
  });
  await add('section', 'Button', 'button', { txt: 'Get started' });

  // Features: one card, then two copies
  await add('main', 'Section', 'section', { cls: 'grid gap-6 px-6 py-16 md:grid-cols-3' });
  await add('section', 'Stack', 'div', { cls: 'rounded-2xl bg-zinc-50 p-6' });
  await add('div', 'Heading', 'h2', { txt: 'Real code' });
  await add('div', 'Text', 'p', {
    cls: 'text-sm text-zinc-500',
    txt: 'Plain React, Tailwind and Motion. Nothing to uninstall later.',
  });
  await select('div');
  await duplicate();
  await duplicate();

  // Pricing: a heading, then two plans side by side from md up
  await add('main', 'Section', 'section', { cls: 'flex flex-col items-center gap-8 px-6 py-16' });
  await add('section', 'Heading', 'h2', { txt: 'Pricing' });
  await add('section', 'Stack', 'div', { cls: 'w-full max-w-3xl md:flex-row' });
  await add('div', 'Stack', 'div', { cls: 'flex-1 rounded-2xl border border-zinc-200 p-6' });
  await add('div', 'Heading', 'h2', { txt: 'Free' });
  await add('div', 'Text', 'p', { cls: 'text-zinc-500', txt: 'Everything, on your own machine.' });
  await add('div', 'Button', 'button', { txt: 'Start free' });
  await select('div');
  await duplicate();

  // FAQ: one question and answer, then two copies
  await add('main', 'Section', 'section', {
    cls: 'mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-16',
  });
  await add('section', 'Heading', 'h2', { txt: 'Questions' });
  await add('section', 'Stack', 'div', { cls: 'gap-2' });
  await add('div', 'Heading', 'h2', { txt: 'Does it change my code style?' });
  await style('Font size', 'lg');
  await add('div', 'Text', 'p', {
    cls: 'text-zinc-500',
    txt: 'No. Only the element you edit changes.',
  });
  await select('div');
  await duplicate();
  await duplicate();

  // Footer
  await add('main', 'Section', 'section', {
    cls: 'border-t border-zinc-100 py-8 text-sm text-zinc-400',
  });
  await add('section', 'Text', 'p', { txt: 'Built with OpenStudio' });

  // A scroll effect on the hero: the build below type-checks the generated ScrollEffect.tsx.
  await page.locator('[data-layer="section"]').first().click();
  await page.getByRole('tab', { name: 'Animate', exact: true }).click();
  await act('scroll effect on the hero', async () => {
    await page.getByRole('button', { name: 'Add effect' }).click();
    await page.getByRole('button', { name: /^Scroll/ }).click();
    await page.getByRole('button', { name: 'Wrap and add Scroll' }).click();
  });
  await page.getByRole('tab', { name: 'Design', exact: true }).click();
  check('the hero is wrapped in ScrollEffect', /<ScrollEffect\b/.test(source()));

  // ---- what did the studio produce? ----
  console.log(
    `Result: ${actions} edits through the UI in ${Math.round((Date.now() - started) / 1000)} s`,
  );
  const code = source();
  const tree = parseSource('app/landing/page.tsx', code);
  check('the page parses', tree.syntaxError === undefined, tree.syntaxError ?? '');
  const count = (re) => (code.match(re) ?? []).length;
  check(
    'it has the five sections: hero, features, pricing, FAQ, footer',
    count(/<section/g) === 5,
    `${count(/<section/g)} sections, ${count(/<h2/g)} headings, ${count(/<button/g)} buttons, ${code.split('\n').length} lines`,
  );
  check('no OpenStudio imports or attributes in the source', !/@openstudio|data-os/.test(code));
  check('no uncaught errors in the studio', errors.length === 0, errors.join('; '));
  if (appErrors.length > 0)
    console.log(`  note the app itself threw: ${[...new Set(appErrors)].join('; ')}`);

  await page.getByRole('radio', { name: 'Desktop', exact: true }).click();
  await page.locator('[data-canvas]').click({ position: { x: 5, y: 5 } });
  await desktop.getByText('Built with OpenStudio').waitFor({ timeout: 30000 });
  const rendered = await desktop.locator('section').count();
  check('the running app renders all five sections', rendered === 5, `${rendered} rendered`);
  const cols = await desktop
    .locator('section')
    .nth(1)
    .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  check('features are three columns on Desktop', cols === 3);

  if (outDir) {
    mkdirSync(outDir, { recursive: true });
    await page.screenshot({ path: path.join(outDir, 'dogfood-studio.png') });
    const app = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await app.goto(`${engine.origin}/landing`, { waitUntil: 'networkidle' });
    await app.screenshot({ path: path.join(outDir, 'dogfood-page.png'), fullPage: true });
    copyFileSync(pageFile, path.join(outDir, 'landing-page.tsx'));
  }

  // Judge the file by the project's own Prettier config, the one the engine formats with.
  // (This copy of the app sits inside the OpenStudio repo and inherits its config.)
  const config = (await prettier.resolveConfig(pageFile)) ?? {};
  const formatted = await prettier.format(code, { ...config, parser: 'typescript' });
  const longest = Math.max(...code.split('\n').map((l) => l.length));
  // On a difference, say where: the first line that Prettier would write differently.
  const ours = code.split('\n');
  const theirs = formatted.split('\n');
  const at = ours.findIndex((line, i) => line !== theirs[i]);
  check(
    'Prettier accepts the file exactly as the studio wrote it',
    formatted === code,
    formatted === code
      ? `longest line ${longest} characters, project limit ${config.printWidth ?? 80}`
      : `line ${at + 1} is ${JSON.stringify(ours[at])}, Prettier writes ${JSON.stringify(theirs[at])}`,
  );
} catch (error) {
  failed = true;
  console.error(String(error?.message ?? error));
  if (existsSync(pageFile)) console.error(`--- page so far ---\n${source()}`);
} finally {
  await browser?.close();
  await engine?.stop();
}

if (!failed) {
  console.log('Production build of the app, with the page the studio made');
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
    build.status === 0 ? '' : (build.stdout + build.stderr).slice(-400),
  );
  const html = path.join(root, '.next/server/app/landing.html');
  check(
    'the built page has the content and no trace of OpenStudio',
    existsSync(html) &&
      readFileSync(html, 'utf8').includes('Built with OpenStudio') &&
      !readFileSync(html, 'utf8').includes('data-os'),
  );
}

console.log(failed ? 'Dogfood FAILED.' : 'Dogfood passed.');
process.exit(failed ? 1 : 0);
