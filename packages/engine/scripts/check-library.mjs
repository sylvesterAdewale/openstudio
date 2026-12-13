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
import { fileURLToPath } from 'node:url';
import { allNodes, parseSource, printNewNode, readAnimations } from '@openstudio/next';
import { LIBRARY } from '@openstudio/ui';
import { componentSource, utilsSource } from '@openstudio/ui/source';
import { chromium } from 'playwright-core';
import { MOTION_PROVIDER_SOURCE, SCROLL_EFFECT_SOURCE } from '../dist/index.js';
import { prepareFixture } from '../../../scripts/fixture.mjs';

const root = prepareFixture('library');
const shots = process.argv[2];
let failed = false;
const check = (label, ok, detail = '') => {
  if (!ok) failed = true;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`);
};

// ---- the page: every component, with its defaults ----
mkdirSync(path.join(root, 'components/ui'), { recursive: true });
mkdirSync(path.join(root, 'components/openstudio'), { recursive: true });
writeFileSync(path.join(root, 'components/openstudio/ScrollEffect.tsx'), SCROLL_EFFECT_SOURCE);
writeFileSync(path.join(root, 'components/openstudio/motion-provider.tsx'), MOTION_PROVIDER_SOURCE);
mkdirSync(path.join(root, 'lib'), { recursive: true });
writeFileSync(path.join(root, 'lib/utils.ts'), utilsSource());
// Blocks are markup in the page itself: they have no file and no import.
const COMPONENTS = LIBRARY.filter((e) => !e.inline);
for (const entry of COMPONENTS) {
  writeFileSync(path.join(root, `components/ui/${entry.id}.tsx`), componentSource(entry.id));
}
const imports = COMPONENTS.map(
  (e) => `import { ${e.export} } from '@/components/ui/${e.id}';`,
).join('\n');
const sections = LIBRARY.map((e) => {
  const jsx = printNewNode(e.node, '        ', '  ', '\n');
  return `      <section data-library="${e.id}" className="flex min-h-[90vh] items-center justify-center p-12 text-4xl">\n${jsx}\n      </section>`;
})
  // A real picture, from public/, through next/image (task L.15): the defaults show a gradient.
  .concat(
    `      <section data-image-test className="flex min-h-[90vh] items-center justify-center p-12">\n        <ImageReveal src="/library-test.png" alt="A test picture" />\n      </section>`,
  )
  .join('\n');
mkdirSync(path.join(root, 'public'), { recursive: true });
writeFileSync(
  path.join(root, 'public/library-test.png'),
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAHUlEQVR42mNk+M9AEmAcVTiqcFThqMJRhaMKgQAAhD8AEV1pVugAAAAASUVORK5CYII=',
    'base64',
  ),
);
mkdirSync(path.join(root, 'app/library'), { recursive: true });
writeFileSync(
  path.join(root, 'app/library/page.tsx'),
  // Inside the reduced-motion provider the studio adds to a project, as a real page is.
  `${imports}\nimport { MotionProvider } from '@/components/openstudio/motion-provider';\n\nexport default function Library() {\n  return (\n    <MotionProvider>\n    <main>\n${sections}\n    </main>\n    </MotionProvider>\n  );\n}\n`,
);
console.log(`${LIBRARY.length} components on app/library/page.tsx`);

/** Entrances timed against their code: tweens only. */
const TIMED = new Set([
  'blur-text',
  'typewriter-text',
  'fade-in',
  'stagger-grid',
  'animated-list',
  'bento-grid',
  'logo-cloud',
  'image-reveal',
]);
const references = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'screens',
  process.platform,
);
const updateScreens = process.env.UPDATE_SCREENS === '1';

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

    const difference = (a, b) => differenceIn(page, a, b);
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
          Array.from(document.querySelectorAll(`[data-library="${id}"] [style*="opacity"]`)).map(
            (el) => ({
              text: (el.textContent ?? '').trim().slice(0, 20),
              opacity: Number(getComputedStyle(el).opacity),
              cursor: el.getAttribute('aria-hidden') === 'true',
            }),
          ),
        id,
      );

    /** The computed transform of the first element matching `selector` in a section. */
    const transformOf = (id, selector) =>
      page.evaluate(
        ([id, selector]) => {
          const el = document.querySelector(`[data-library="${id}"] ${selector}`);
          return el ? getComputedStyle(el).transform : 'missing';
        },
        [id, selector],
      );
    /** Whether a value keeps changing on its own, sampled a few times. */
    const keepsChanging = async (read, samples = 5) => {
      const seen = new Set();
      for (let i = 0; i < samples; i++) {
        seen.add(await read());
        await page.waitForTimeout(150);
      }
      return seen.size > 2 ? [...seen].length : 0;
    };

    // Before anything is scrolled to, every entrance below the fold waits hidden: proof that
    // the entrances play, and do not just happen to end visible.
    const LOOPS = new Set([
      'marquee',
      'floating-badge',
      'border-beam',
      'aurora-background',
      'ripple-rings',
      'spinner',
      'thinking-dots',
      'shimmer-skeleton',
      'pulse-dot',
      'sheen-button',
      'orbit-icons',
    ]);
    /** Components that answer the pointer, and the element that does. */
    const HOVERS = {
      'hover-card': 'div',
      'press-button': 'button',
      'zoom-image-card': '.h-full',
    };
    const ENTRANCES = new Set([
      'blur-text',
      'typewriter-text',
      'fade-in',
      'stagger-grid',
      'animated-list',
      'scroll-stack',
      'bounce-cards',
      'bento-grid',
      'logo-cloud',
      'image-reveal',
    ]);
    const waiting = [];
    for (const entry of LIBRARY.filter((e) => ENTRANCES.has(e.id))) {
      const shown = (await opacities(entry.id)).filter((o) => !o.cursor && o.opacity > 0.05);
      if (shown.length > 0) waiting.push(`${entry.name} (${shown.length} shown)`);
    }
    check(
      'below the fold, every entrance waits hidden until it is scrolled to',
      waiting.length === 0,
      waiting.join(', '),
    );

    // ---- timing: each entrance takes as long as its own code says ----
    // The expected length comes from the component's source, read with the same reader as
    // the studio: delay + (items - 1) x stagger + duration. Springs are not timed (their
    // duration is a feel, not an end time). Measured in the page, every frame, from the
    // first item starting to move to the last one arriving.
    for (const entry of LIBRARY.filter((e) => TIMED.has(e.id))) {
      const timing = expectedTiming(entry);
      if (!timing) {
        check(`${entry.name}: its timing can be read from its code`, false);
        continue;
      }
      const measured = await page.evaluate(
        async ({ id, rest }) => {
          const section = document.querySelector(`[data-library="${id}"]`);
          // Decorative parts (Typewriter's cursor) are not items.
          const items = () =>
            Array.from(section.querySelectorAll('[style*="opacity"]')).filter(
              (el) => el.getAttribute('aria-hidden') !== 'true',
            );
          const box = section.getBoundingClientRect();
          window.scrollTo(0, window.scrollY + box.top + box.height / 2 - window.innerHeight / 2);
          let started;
          const began = performance.now();
          return new Promise((resolve) => {
            const tick = (now) => {
              const all = items().map((el) => Number(getComputedStyle(el).opacity));
              if (started === undefined && all.some((o) => o > 0.01)) started = now;
              if (started !== undefined && all.length > 0 && all.every((o) => o >= rest - 0.01)) {
                return resolve({ ms: now - started, items: all.length });
              }
              if (now - began > 8000) return resolve({ ms: Infinity, items: all.length });
              requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          });
        },
        { id: entry.id, rest: timing.rest },
      );
      const expected = ((measured.items - 1) * timing.each + timing.duration) * 1000;
      // An ease-out passes 99% a little before its end; frames add up to one frame each way.
      const low = expected * 0.7 - 50;
      const high = expected * 1.1 + 120;
      check(
        `${entry.name}: plays for as long as its code says`,
        measured.ms >= low && measured.ms <= high,
        `${Math.round(measured.ms)} ms measured, ${Math.round(expected)} ms expected for ${measured.items} items`,
      );
    }

    // Every component takes up space: a box that collapses to nothing shows nothing.
    const sizes = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[data-library]')).map((section) => {
        const box = section.firstElementChild?.getBoundingClientRect();
        // The deepest visible part, where there is one: the picture inside the parallax frame.
        const picture = section.querySelector('.h-full')?.getBoundingClientRect();
        return {
          id: section.getAttribute('data-library'),
          width: Math.round(box?.width ?? 0),
          height: Math.round(box?.height ?? 0),
          picture: picture ? Math.round(picture.height) : null,
        };
      }),
    );
    const empty = sizes.filter(
      (s) => s.width < 8 || s.height < 8 || (s.picture !== null && s.picture < 100),
    );
    check(
      'every component takes up space on the page',
      empty.length === 0,
      empty.map((s) => `${s.id} ${s.width}x${s.height} picture ${s.picture}`).join(', '),
    );

    for (const entry of LIBRARY) {
      const { id, name } = entry;
      // Blocks (task C.6) do not animate: their size and reference picture are their checks.
      if (entry.category === 'block') continue;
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
          `${name}: words in the middle light up, and dim away from it`,
          lit > 0 && dim > 0,
          `${lit} lit in the middle, ${dim} dim at the bottom`,
        );
        continue;
      }
      if (id === 'shiny-text') {
        await centre(id, 500);
        const changes = await keepsChanging(() =>
          page.evaluate(
            (id) =>
              getComputedStyle(
                document.querySelector(`[data-library="${id}"] [style*="background"]`),
              ).backgroundPosition,
            id,
          ),
        );
        check(`${name}: the sheen keeps moving`, changes > 0);
        continue;
      }
      if (LOOPS.has(id)) {
        await centre(id, 500);
        // Every looping element's look, together: it keeps changing on its own. A loop that
        // rests between passes (Sheen button) is watched for a whole cycle.
        const changes = await keepsChanging(
          () =>
            page.evaluate(
              (id) =>
                Array.from(
                  document.querySelectorAll(
                    `[data-library="${id}"] [style*="transform"], [data-library="${id}"] [style*="opacity"]`,
                  ),
                )
                  // Computed, not the style attribute: Motion runs many loops on the compositor.
                  .map((el) => {
                    const c = getComputedStyle(el);
                    return `${c.transform} ${c.opacity}`;
                  })
                  .join('|'),
              id,
            ),
          id === 'sheen-button' ? 26 : 5,
        );
        check(`${name}: keeps moving on its own`, changes > 0);
        if (id === 'marquee') {
          // It loops by half its track: two copies, side by side.
          const copies = await page.locator(`[data-library="${id}"] .w-max > div`).count();
          check(`${name}: the track holds two copies, for a seamless loop`, copies === 2);
        }
        continue;
      }
      if (id === 'parallax-image') {
        await centre(id, 500);
        const middle = await transformOf(id, '[style*="transform"]');
        await page.evaluate(() => window.scrollBy(0, -300));
        await page.waitForTimeout(400);
        const lower = await transformOf(id, '[style*="transform"]');
        check(`${name}: moves as the page scrolls`, middle !== lower, `${middle} -> ${lower}`);
        continue;
      }
      if (HOVERS[id]) {
        await centre(id, 500);
        const target = page.locator(`[data-library="${id}"] ${HOVERS[id]}`).first();
        const rest = await target.evaluate((el) => getComputedStyle(el).transform);
        await target.hover();
        await page.waitForTimeout(600);
        const hovered = await target.evaluate((el) => getComputedStyle(el).transform);
        check(`${name}: responds to the pointer`, rest !== hovered, `${rest} -> ${hovered}`);
        if (id === 'press-button') {
          await page.mouse.down();
          await page.waitForTimeout(400);
          const pressed = await target.evaluate(
            (el) => new DOMMatrix(getComputedStyle(el).transform).a,
          );
          await page.mouse.up();
          check(`${name}: pushes in while pressed`, pressed < 1, `scale ${pressed.toFixed(3)}`);
        }
        await page.mouse.move(0, 0);
        continue;
      }
      if (id === 'logo-cloud') {
        // Its logos come in and rest dim, then brighten under the pointer.
        await centre(id);
        const rest = (await opacities(id)).map((o) => o.opacity);
        const logo = page.locator(`[data-library="${id}"] [style*="opacity"]`).first();
        await logo.hover();
        await page.waitForTimeout(500);
        const hovered = Number(await logo.evaluate((el) => getComputedStyle(el).opacity));
        await page.mouse.move(0, 0);
        check(
          `${name}: logos come in and rest dim, and brighten under the pointer`,
          rest.length > 0 && rest.every((o) => Math.abs(o - 0.5) < 0.02) && hovered > 0.99,
          `at rest ${rest.map((o) => o.toFixed(2)).join(' ')}, hovered ${hovered.toFixed(2)}`,
        );
        continue;
      }
      // Entrances: they play as they come into view and end fully shown.
      await centre(id);
      const all = await opacities(id);
      const hidden = all.filter((o) => !o.cursor && o.opacity < 0.99);
      check(
        `${name}: plays as it comes into view and ends fully shown`,
        all.length > 0 && hidden.length === 0,
        hidden.length
          ? `still hidden: ${hidden.map((o) => `"${o.text}" ${o.opacity.toFixed(2)}`).join(', ')}`
          : `${all.length} animated elements`,
      );
      if (id === 'typewriter-text') {
        const changes = await keepsChanging(
          async () => (await opacities(id)).find((o) => o.cursor)?.opacity.toFixed(1) ?? '-',
        );
        check(`${name}: the cursor blinks`, changes > 0);
      }
      if (id === 'bounce-cards') {
        const fanned = await page.evaluate(
          (id) =>
            Array.from(document.querySelectorAll(`[data-library="${id}"] [style]`)).map((el) =>
              Math.round(new DOMMatrix(getComputedStyle(el).transform).e),
            ),
          id,
        );
        check(
          `${name}: the side cards fan out`,
          fanned.some((x) => x < -50) && fanned.some((x) => x > 50),
          fanned.join(', '),
        );
      }
    }
    // ---- reference pictures: each component, once played, looks as it did ----
    // Loops are left out (their look depends on the moment; their movement is checked
    // above). A missing reference is written; UPDATE_SCREENS=1 rewrites them all.
    let written = 0;
    for (const entry of LIBRARY.filter((e) => !LOOPS.has(e.id) && e.id !== 'shiny-text')) {
      await centre(entry.id, 2500);
      await page.mouse.move(0, 0);
      const section = page.locator(`[data-library="${entry.id}"]`);
      const shot = await section.screenshot({
        // Typewriter's cursor blinks: cover it, and only it (split text is aria-hidden too).
        mask: [section.locator('[aria-hidden="true"].bg-current')],
      });
      const file = path.join(references, `library-${entry.id}.png`);
      if (updateScreens || !existsSync(file)) {
        mkdirSync(references, { recursive: true });
        writeFileSync(file, shot);
        written++;
        continue;
      }
      const off = await difference(shot, readFileSync(file));
      check(
        `${entry.name}: once played it looks as it did`,
        off <= 0.001,
        `${(off * 100).toFixed(2)}% of pixels differ from ${path.basename(file)}`,
      );
    }
    if (written > 0) console.log(`  wrote ${written} reference image(s) to ${references}`);

    // A real picture goes through next/image: optimised by Next, and loaded.
    await page.evaluate(() =>
      document.querySelector('[data-image-test]').scrollIntoView({ block: 'center' }),
    );
    await page.waitForTimeout(2500);
    const picture = await page.evaluate(() => {
      const img = document.querySelector('[data-image-test] img');
      return img
        ? { loaded: img.complete && img.naturalWidth > 0, src: img.currentSrc, alt: img.alt }
        : null;
    });
    check(
      'a picture from public/ goes through next/image, and loads',
      picture !== null &&
        picture.loaded &&
        picture.src.includes('/_next/image') &&
        picture.alt === 'A test picture',
      JSON.stringify(picture),
    );

    check('no errors in the page', thrown.length === 0, thrown.join(' | ').slice(0, 400));

    // With a folder given, a picture of each component as it looks once it has played.
    if (shots) {
      mkdirSync(shots, { recursive: true });
      for (const entry of LIBRARY) {
        await centre(entry.id, 1500);
        await page
          .locator(`[data-library="${entry.id}"]`)
          .screenshot({ path: path.join(shots, `${entry.id}.png`) });
      }
      console.log(`Pictures of each component in ${shots}`);
    }

    // ---- reduced motion (L.14): for people who ask their system for less motion ----
    // Every endless loop stands still (WCAG 2.2.2), and every entrance still ends shown.
    const calm = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: 'reduce',
    });
    const quiet = await calm.newPage();
    await quiet.goto(`http://127.0.0.1:${port}/library`, { waitUntil: 'networkidle' });
    const moving = [];
    const hidden = [];
    for (const entry of LIBRARY) {
      await quiet.evaluate((id) => {
        const box = document.querySelector(`[data-library="${id}"]`).getBoundingClientRect();
        window.scrollTo(0, window.scrollY + box.top + box.height / 2 - window.innerHeight / 2);
      }, entry.id);
      await quiet.waitForTimeout(1500);
      const looks = async () =>
        quiet.evaluate(
          (id) =>
            Array.from(document.querySelectorAll(`[data-library="${id}"] *`))
              .map((el) => {
                const c = getComputedStyle(el);
                return `${c.transform} ${c.opacity} ${c.backgroundPosition}`;
              })
              .join('|'),
          entry.id,
        );
      if (LOOPS.has(entry.id) || entry.id === 'shiny-text') {
        const seen = new Set();
        for (let i = 0; i < (entry.id === 'sheen-button' ? 26 : 6); i++) {
          seen.add(await looks());
          await quiet.waitForTimeout(150);
        }
        if (seen.size > 1) moving.push(entry.name);
      }
      if (ENTRANCES.has(entry.id)) {
        const low = await quiet.evaluate(
          (id) =>
            Array.from(document.querySelectorAll(`[data-library="${id}"] [style*="opacity"]`))
              .filter((el) => el.getAttribute('aria-hidden') !== 'true')
              .filter((el) => Number(getComputedStyle(el).opacity) < 0.99).length,
          entry.id,
        );
        // Logo cloud rests dim by design.
        if (low > 0 && entry.id !== 'logo-cloud') hidden.push(entry.name);
      }
    }
    check(
      'with reduced motion, every endless loop stands still',
      moving.length === 0,
      moving.length ? `still moving: ${moving.join(', ')}` : '',
    );
    check(
      'with reduced motion, every entrance still ends shown',
      hidden.length === 0,
      hidden.length ? `not shown: ${hidden.join(', ')}` : '',
    );
    await calm.close();
  } finally {
    await browser?.close();
    server.kill();
  }
}

/**
 * A component's entrance timing, read from its source with the studio's own reader: the
 * stagger interval (0 without one), the duration of each item, and the opacity it rests at.
 */
function expectedTiming(entry) {
  const tree = parseSource(`components/ui/${entry.id}.tsx`, componentSource(entry.id));
  for (const node of allNodes(tree)) {
    const read = readAnimations(tree, node);
    const entrance = read.effects.find((e) => e.trigger === 'appear' || e.trigger === 'inView');
    if (!entrance || read.inStagger || entrance.transition?.type !== 'tween') continue;
    return {
      each: entrance.stagger?.each ?? 0,
      duration: entrance.transition.duration + (entrance.transition.delay ?? 0),
      rest: entrance.to.opacity ?? 1,
    };
  }
  return undefined;
}

/** Share of pixels that differ by more than a little (as in check-screens). */
async function differenceIn(page, a, b) {
  return page.evaluate(
    async ([a, b]) => {
      const load = (b64) =>
        new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = `data:image/png;base64,${b64}`;
        });
      const [x, y] = await Promise.all([load(a), load(b)]);
      if (x.width !== y.width || x.height !== y.height) return 1;
      const pixels = (img) => {
        const c = new OffscreenCanvas(img.width, img.height);
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, img.width, img.height).data;
      };
      const p = pixels(x);
      const q = pixels(y);
      let off = 0;
      for (let i = 0; i < p.length; i += 4) {
        const d =
          Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]);
        if (d > 24) off++;
      }
      return off / (p.length / 4);
    },
    [a.toString('base64'), b.toString('base64')],
  );
}
