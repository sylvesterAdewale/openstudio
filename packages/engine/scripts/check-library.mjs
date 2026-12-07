// Library check (Phase 2.5, task L.10): every component of the OpenStudio UI library, as it
// is copied into a project, builds with `next build` and plays as it should in a production
// build, as a visitor would see it.
//
// Each component is put on one page with its defaults, in a section of its own. The page is
// built and served, then each section is scrolled to the middle of the screen and checked:
// entrances end fully shown, loops keep moving, Scroll reveal lights the words in the middle
// and dims them away from it. Nothing of OpenStudio may be in the built page.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { printNewNode } from '@openstudio/next';
import { LIBRARY } from '@openstudio/ui';
import { componentSource } from '@openstudio/ui/source';
import { chromium } from 'playwright-core';
import { prepareFixture } from '../../../scripts/fixture.mjs';

const root = prepareFixture('library');
let failed = false;
const check = (label, ok, detail = '') => {
  if (!ok) failed = true;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`);
};

// ---- the page: every component, with its defaults ----
mkdirSync(path.join(root, 'components/ui'), { recursive: true });
for (const entry of LIBRARY) {
  writeFileSync(path.join(root, `components/ui/${entry.id}.tsx`), componentSource(entry.id));
}
const imports = LIBRARY.map((e) => `import { ${e.export} } from '@/components/ui/${e.id}';`).join(
  '\n',
);
const sections = LIBRARY.map((e) => {
  const jsx = printNewNode(e.node, '        ', '  ', '\n');
  return `      <section data-library="${e.id}" className="flex min-h-[90vh] items-center justify-center p-12 text-4xl">\n${jsx}\n      </section>`;
}).join('\n');
mkdirSync(path.join(root, 'app/library'), { recursive: true });
writeFileSync(
  path.join(root, 'app/library/page.tsx'),
  `${imports}\n\nexport default function Library() {\n  return (\n    <main>\n${sections}\n    </main>\n  );\n}\n`,
);
console.log(`${LIBRARY.length} components on app/library/page.tsx`);

// ---- build ----
const nextBin = createRequire(path.join(root, 'package.json')).resolve('next/dist/bin/next');
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1' };
delete env.OPENSTUDIO;
const build = spawnSync(process.execPath, [nextBin, 'build'], { cwd: root, env, encoding: 'utf8' });
check(
  'next build type-checks and builds every component',
  build.status === 0,
  build.status === 0 ? '' : (build.stdout + build.stderr).slice(-1500),
);
const html = path.join(root, '.next/server/app/library.html');
check(
  'the built page has no trace of OpenStudio',
  existsSync(html) && !/data-os|@openstudio|openstudio\//.test(readFileSync(html, 'utf8')),
);

if (build.status === 0) await inProduction();

if (failed) {
  console.log('Library check FAILED.');
  process.exit(1);
}
console.log('Library check passed.');

async function freePort() {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** Serves the build, and checks each component where a visitor would see it. */
async function inProduction() {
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
  let browser;
  try {
    for (let i = 0; i < 120; i++) {
      const up = await fetch(`http://127.0.0.1:${port}/library`).then(
        (r) => r.ok,
        () => false,
      );
      if (up) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');
    browser = await chromium.launch({ channel });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const thrown = [];
    page.on('pageerror', (e) => thrown.push(String(e)));
    await page.goto(`http://127.0.0.1:${port}/library`, { waitUntil: 'networkidle' });

    /** Puts a section in the middle of the screen and lets its effects play. */
    const centre = async (id, wait = 2000) => {
      await page.evaluate((id) => {
        const el = document.querySelector(`[data-library="${id}"]`);
        const box = el.getBoundingClientRect();
        window.scrollTo(0, window.scrollY + box.top + box.height / 2 - window.innerHeight / 2);
      }, id);
      await page.waitForTimeout(wait);
    };
    /** Opacity of every element in a section that Motion has styled. */
    const opacities = (id) =>
      page.evaluate(
        (id) =>
          Array.from(document.querySelectorAll(`[data-library="${id}"] [style]`)).map((el) => ({
            text: (el.textContent ?? '').trim().slice(0, 20),
            opacity: Number(getComputedStyle(el).opacity),
            cursor: el.getAttribute('aria-hidden') === 'true',
          })),
        id,
      );

    // Before anything is scrolled to, every entrance below the fold waits hidden: proof that
    // the entrances play, and do not just happen to end visible.
    const waiting = [];
    for (const entry of LIBRARY.slice(1)) {
      if (entry.id === 'shiny-text' || entry.id === 'scroll-reveal-text') continue;
      const shown = (await opacities(entry.id)).filter((o) => !o.cursor && o.opacity > 0.05);
      if (shown.length > 0) waiting.push(`${entry.name} (${shown.length} shown)`);
    }
    check(
      'below the fold, every entrance waits hidden until it is scrolled to',
      waiting.length === 0,
      waiting.join(', '),
    );

    for (const entry of LIBRARY) {
      const { id } = entry;
      if (id === 'scroll-reveal-text') {
        await centre(id, 1200);
        const lit = (await opacities(id)).filter((o) => o.opacity > 0.99).length;
        // Pushed to the bottom of the screen, its words are out of the middle band: dim.
        await page.evaluate((id) => {
          const box = document.querySelector(`[data-library="${id}"] p`).getBoundingClientRect();
          window.scrollTo(0, window.scrollY + box.top - window.innerHeight + box.height + 10);
        }, id);
        await page.waitForTimeout(1200);
        const dim = (await opacities(id)).filter((o) => o.opacity < 0.5).length;
        check(
          `${entry.name}: words in the middle light up, and dim away from it`,
          lit > 0 && dim > 0,
          `${lit} lit in the middle, ${dim} dim at the bottom`,
        );
        continue;
      }
      if (id === 'shiny-text') {
        await centre(id, 500);
        const position = () =>
          page.evaluate(
            (id) =>
              getComputedStyle(
                document.querySelector(`[data-library="${id}"] [style*="background"]`),
              ).backgroundPosition,
            id,
          );
        const a = await position();
        await page.waitForTimeout(700);
        const b = await position();
        check(`${entry.name}: the sheen keeps moving`, a !== b, `${a} -> ${b}`);
        continue;
      }
      await centre(id);
      const all = await opacities(id);
      const hidden = all.filter((o) => !o.cursor && o.opacity < 0.99);
      check(
        `${entry.name}: plays as it comes into view and ends fully shown`,
        all.length > 0 && hidden.length === 0,
        hidden.length
          ? `still hidden: ${hidden.map((o) => `"${o.text}" ${o.opacity.toFixed(2)}`).join(', ')}`
          : `${all.length} animated elements`,
      );
      if (id === 'typewriter-text') {
        const blink = async () => (await opacities(id)).find((o) => o.cursor)?.opacity ?? -1;
        const seen = new Set();
        for (let i = 0; i < 8; i++) {
          seen.add((await blink()).toFixed(1));
          await page.waitForTimeout(90);
        }
        check(`${entry.name}: the cursor blinks`, seen.size > 2, [...seen].join(' '));
      }
    }
    check('no errors in the page', thrown.length === 0, thrown.join(' | ').slice(0, 400));
  } finally {
    await browser?.close();
    server.kill();
  }
}
