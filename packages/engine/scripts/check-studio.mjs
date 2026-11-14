// Drives the real studio UI in a browser against the fixture app.
//   dashboard -> open a page -> three live frames -> select from Layers and from the canvas
//   -> add a class in the inspector -> the file and all frames change -> undo with Ctrl+Z
// Run with: pnpm test:studio     Pass a folder as the first argument to save screenshots.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { startEngine } from '../dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../examples/fixture-next');
const studioDir = path.resolve(here, '../../studio-ui/dist');
const pageFile = path.join(root, 'app/page.tsx');
const original = readFileSync(pageFile, 'utf8');
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });

let failed = false;
const check = (label, ok, detail = '') => {
  if (!ok) failed = true;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`);
};

let engine;
let browser;
try {
  engine = await startEngine({ root, port: 4412, studioDir, stdio: 'ignore' });
  const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');
  browser = await chromium.launch({ channel });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const shot = async (name) => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });

  console.log('Dashboard');
  await page.goto(engine.url);
  await page.getByText('Connected').waitFor({ timeout: 15000 });
  const card = page.getByRole('button', { name: /app\/page\.tsx/ });
  check('lists the real route', (await card.count()) === 1);
  await page.waitForTimeout(1500);
  await shot('dashboard');

  console.log('Editor');
  await card.click();
  const desktop = page.frameLocator('iframe[title="Desktop preview"]');
  const phone = page.frameLocator('iframe[title="Phone preview"]');
  await desktop.locator('main[data-os]').waitFor({ timeout: 30000 });
  await phone.locator('main[data-os]').waitFor({ timeout: 30000 });
  check('three frames show the running app', (await page.locator('iframe').count()) === 3);
  const columns = (frame) =>
    frame
      .locator('section.grid')
      .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  check(
    'frames are at real breakpoint widths',
    (await columns(desktop)) === 3 && (await columns(phone)) === 1,
  );
  check('Layers shows the page file', (await page.getByText('app/page.tsx').count()) >= 1);

  console.log('Select from Layers, edit classes');
  await page.getByRole('treeitem').getByRole('button', { name: 'section', exact: true }).click();
  await page.getByText('md:grid-cols-3').waitFor();
  const boxes = () => page.locator('.border-2.border-accent').count();
  await page.waitForFunction(
    () => document.querySelectorAll('.border-2.border-accent').length === 3,
  );
  check('selection is outlined in all three frames', (await boxes()) === 3);
  await shot('selected');

  // Mobile-first: the Phone frame edits base classes, Tablet writes md:, Desktop writes lg:.
  const addClass = async (frameButton, token) => {
    await page.getByRole('button', { name: frameButton }).click();
    await page.getByLabel('Add classes').fill(token);
    await page.getByLabel('Add classes').press('Enter');
  };
  const before = 'md:grid-cols-3"';
  await addClass('Phone · 390', 'os-ui-probe');
  await desktop.locator('section.os-ui-probe').waitFor({ timeout: 15000 });
  await phone.locator('section.os-ui-probe').waitFor({ timeout: 15000 });
  check('the edit reaches every frame', true);
  check(
    'Phone frame writes an unprefixed base class, and nothing else changes',
    readFileSync(pageFile, 'utf8') === original.replace(before, 'md:grid-cols-3 os-ui-probe"'),
  );
  await page.getByText('os-ui-probe', { exact: true }).waitFor();
  check(
    'the selection survived the edit',
    (await page.getByRole('heading', { name: 'section' }).count()) === 1,
  );
  await page.waitForFunction(
    () => document.querySelectorAll('.border-2.border-accent').length === 3,
  );
  check('and is still outlined', true);

  await addClass('Tablet · 768', 'os-tab');
  await page.getByText('md:os-tab', { exact: true }).waitFor({ timeout: 15000 });
  await addClass('Desktop · 1440', 'os-desk xl:os-explicit');
  await page.getByText('lg:os-desk', { exact: true }).waitFor({ timeout: 15000 });
  check(
    'Tablet writes md:, Desktop writes lg:, an explicit prefix is kept as typed',
    readFileSync(pageFile, 'utf8') ===
      original.replace(before, 'md:grid-cols-3 os-ui-probe md:os-tab xl:os-explicit lg:os-desk"'),
    readFileSync(pageFile, 'utf8').match(/md:grid-cols-3[^"]*/)?.[0],
  );

  await page.locator('[data-canvas]').click({ position: { x: 5, y: 5 } });
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(400);
  }
  await desktop.locator('section.os-ui-probe').waitFor({ state: 'detached', timeout: 15000 });
  check(
    'undoing each step restores the file byte for byte',
    readFileSync(pageFile, 'utf8') === original,
  );

  console.log('Insert and drag in Layers');
  const undoFromCanvas = async () => {
    await page.locator('[data-canvas]').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Control+z');
  };
  const row = (name) =>
    page.locator('[draggable="true"]', { hasText: new RegExp('^' + name + '$') });
  await row('section').click();
  await page
    .getByRole('group', { name: 'Insert' })
    .getByRole('button', { name: 'Heading' })
    .click();
  await desktop.locator('section.grid > h2').waitFor({ timeout: 15000 });
  check(
    'Insert adds a formatted element at the end of the selection, and nothing else',
    readFileSync(pageFile, 'utf8') ===
      original.replace(
        '      </section>',
        '        <h2 className="text-2xl font-semibold">Heading</h2>\n      </section>',
      ),
  );
  await undoFromCanvas();
  await desktop.locator('section.grid > h2').waitFor({ state: 'detached', timeout: 15000 });
  check('undo removes it again', readFileSync(pageFile, 'utf8') === original);

  await row('Counter').dragTo(row('section'), { targetPosition: { x: 60, y: 3 } });
  await page.getByRole('heading', { name: 'Counter' }).waitFor({ timeout: 15000 });
  const counterLine = '      <Counter />\n';
  const movedUp = original
    .replace(counterLine, '')
    .replace('      <section', counterLine + '      <section');
  check(
    'dragging a row above another moves the element in source',
    readFileSync(pageFile, 'utf8') === movedUp,
  );
  check(
    'the selection follows the moved element',
    (await page.getByRole('heading', { name: 'Counter' }).count()) === 1,
  );
  await page.waitForFunction(
    () => {
      const frame = document.querySelector('iframe[title="Desktop preview"]');
      const main = frame?.contentDocument?.querySelector('main');
      return main?.children[1]?.tagName === 'BUTTON';
    },
    null,
    { timeout: 15000 },
  );
  check('the page shows the new order', true);
  await undoFromCanvas();
  await page.waitForTimeout(600);
  check('undo puts it back byte for byte', readFileSync(pageFile, 'utf8') === original);

  const rootRow = page.getByRole('treeitem').getByRole('button', { name: 'main', exact: true });
  check(
    'a component root cannot be dragged',
    (await row('main').count()) === 0 && (await rootRow.count()) === 1,
  );

  console.log('Select on the canvas');
  await desktop.locator('h1').first().click();
  await page.getByText('components/Hero.tsx').first().waitFor();
  check('a click resolves into the component file', true);
  await page.waitForFunction(
    () => document.querySelectorAll('.border-2.border-accent').length === 6,
  );
  check('both <Hero /> headings are outlined in every frame', (await boxes()) === 6);
  check(
    'the app did not handle the click',
    (await desktop.locator('button[data-os]').textContent()).includes('Clicked 0 times'),
  );
  await desktop.locator('button[data-os]').click();
  check(
    'nor a click on its button',
    (await desktop.locator('button[data-os]').textContent()).includes('Clicked 0 times'),
  );
  await shot('canvas-select');

  check('no uncaught errors in the studio', errors.length === 0, errors.join('; '));
} catch (error) {
  failed = true;
  console.error(error);
} finally {
  writeFileSync(pageFile, original);
  await browser?.close();
  await engine?.stop();
}

console.log(failed ? 'Studio check FAILED.' : 'Studio check passed.');
process.exit(failed ? 1 : 0);
