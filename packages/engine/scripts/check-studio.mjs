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

  await page.getByLabel('Add classes').fill('os-ui-probe');
  await page.getByLabel('Add classes').press('Enter');
  await desktop.locator('section.os-ui-probe').waitFor({ timeout: 15000 });
  await phone.locator('section.os-ui-probe').waitFor({ timeout: 15000 });
  check('the edit reaches every frame', true);
  check(
    'the file has exactly that change',
    readFileSync(pageFile, 'utf8') ===
      original.replace('md:grid-cols-3"', 'md:grid-cols-3 os-ui-probe"'),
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

  await page.locator('[data-canvas]').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  await desktop.locator('section.os-ui-probe').waitFor({ state: 'detached', timeout: 15000 });
  check('Ctrl+Z restores the file byte for byte', readFileSync(pageFile, 'utf8') === original);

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
