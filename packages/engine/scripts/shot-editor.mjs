// Screenshots the editor and the Commit panel, for checking the design against the mockup.
// Run with: node packages/engine/scripts/shot-editor.mjs <folder>
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { startEngine } from '../dist/index.js';
import { prepareFixture } from '../../../scripts/fixture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = prepareFixture('shot');
const studioDir = path.resolve(here, '../../studio-ui/dist');
const out = process.argv[2] ?? path.join(here, '../../../.tmp-check/shots');
mkdirSync(out, { recursive: true });

let engine;
let browser;
try {
  engine = await startEngine({ root, port: 4419, studioDir, stdio: 'ignore' });
  const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');
  browser = await chromium.launch({ channel });
  const page = await browser.newPage({ viewport: { width: 1280, height: 725 } });
  await page.goto(engine.url);
  await page.getByRole('button', { name: /app\/page\.tsx/ }).click();
  const frame = page.frameLocator('iframe[data-frame]');
  await frame.locator('main[data-os]').waitFor({ timeout: 90000 });

  // A repository of its own, so Commit has real changes to show. Started once the page has
  // compiled: the copy links the monorepo's node_modules, and Next.js refuses to start a
  // linked copy that is also its own repository.
  writeFileSync(path.join(root, '.gitignore'), 'node_modules\n.next\nnext-env.d.ts\nAGENTS.md\n');
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.email=shot@example.com', '-c', 'user.name=Shot', ...args], {
      cwd: root,
      stdio: 'ignore',
    });
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '-m', 'start');

  // Something to show: a Fade up on the hero heading.
  const hero = path.join(root, 'components/Hero.tsx');
  writeFileSync(
    hero,
    "import * as motion from 'motion/react-client';\n" +
      readFileSync(hero, 'utf8')
        .replace(
          /<h1([^>]*)>/,
          "<motion.h1$1 initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.3 }} transition={{ type: 'tween', duration: 0.6, delay: 0.1, ease: 'easeOut' }}>",
        )
        .replace('</h1>', '</motion.h1>'),
  );
  await frame.locator('h1').first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(2000);
  await frame.locator('h1').first().click();
  await page.getByRole('button', { name: /^Commit \d/ }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(out, 'editor.png') });
  console.log('saved', path.join(out, 'editor.png'));

  await page.getByRole('button', { name: /^Commit \d/ }).click();
  await page.getByLabel('Commit message').fill('Animate the hero heading');
  await page.screenshot({ path: path.join(out, 'commit.png') });
  console.log('saved', path.join(out, 'commit.png'));
} finally {
  await browser?.close();
  await engine?.stop();
}
