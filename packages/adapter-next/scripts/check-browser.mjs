// Browser checks against the fixture app running under `next dev` with the loader on.
//   S2: a client component's fiber keeps `data-os-inst` even though it never reaches the DOM.
//   S3: Motion's animate(), called from a parent window, drives an element in a same-origin iframe.
// Also exercises the real resolveDom() from dist.
// Run with: pnpm test:browser   (uses an installed Chrome or Edge; set PW_CHANNEL to choose)
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { buildInstanceIndex, fileIdFor, parseSource } from '../dist/index.js';
import { resolveDom, resolveStaticInstance } from '../dist/resolve-dom.js';
import { prepareFixture } from '../../../scripts/fixture.mjs';

// A private copy: never the real example app, which may be open in a dev session.
const app = prepareFixture('browser');
const require = createRequire(path.join(app, 'package.json'));
const nextBin = require.resolve('next/dist/bin/next');
const motionBundle = path.join(
  path.dirname(require.resolve('motion/package.json')),
  'dist/motion.js',
);
const port = 3117;
const url = `http://127.0.0.1:${port}/`;

const idOf = (file, needle) => {
  const source = readFileSync(path.join(app, file), 'utf8');
  const at = source.indexOf(needle);
  if (at === -1) throw new Error(`${needle} not found in ${file}`);
  return `${fileIdFor(file)}:${at}`;
};

let failed = false;
const check = (label, ok, detail = '') => {
  if (!ok) failed = true;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`);
};

const env = { ...process.env, OPENSTUDIO: '1', NEXT_TELEMETRY_DISABLED: '1' };
const dev = spawn(process.execPath, [nextBin, 'dev', '-p', String(port), '-H', '127.0.0.1'], {
  cwd: app,
  env,
  stdio: 'ignore',
});

async function waitForServer() {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('next dev did not start');
}

let browser;
try {
  await waitForServer();
  const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');
  browser = await chromium.launch({ channel });
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: 'networkidle' });
  // Hydration attaches the fibers.
  await page.waitForFunction(() =>
    Object.keys(document.querySelector('button') ?? {}).some((k) => k.startsWith('__reactFiber$')),
  );

  const resolve = (selector, nth = 0) =>
    page.evaluate(
      ([fn, sel, n]) => new Function(`return ${fn}`)()(document.querySelectorAll(sel)[n]),
      [resolveDom.toString(), selector, nth],
    );

  console.log('S2: client component instance through the fiber');
  const button = await resolve('button');
  check(
    'button resolves to its host element',
    button.host === idOf('components/Counter.tsx', '<button'),
    button.host,
  );
  check('data-os-inst is not in the DOM', (await page.locator('[data-os-inst]').count()) === 0);
  check(
    'fiber walk finds the <Counter /> instance in page.tsx',
    button.instance === idOf('app/page.tsx', '<Counter'),
    String(button.instance),
  );

  console.log('Server component instance (expected: host only, no fiber)');
  const h1a = await resolve('h1', 0);
  const h1b = await resolve('h1', 1);
  const heroH1 = idOf('components/Hero.tsx', '<h1');
  check(
    'both Hero headings resolve to the same host element',
    h1a.host === heroH1 && h1b.host === heroH1,
  );
  check(
    'no instance from the fiber for a Server Component',
    h1a.instance === null,
    String(h1a.instance),
  );

  console.log('Static instance graph: which <Hero /> rendered this heading?');
  const sources = [
    'app/layout.tsx',
    'app/page.tsx',
    'components/Hero.tsx',
    'components/Counter.tsx',
  ];
  const index = buildInstanceIndex(
    sources.map((f) => parseSource(f, readFileSync(path.join(app, f), 'utf8'))),
  );
  const staticInstance = (selector, nth) =>
    page.evaluate(
      ([fn, sel, n, idx]) => new Function('return ' + fn)()(document.querySelectorAll(sel)[n], idx),
      [resolveStaticInstance.toString(), selector, nth, index],
    );
  const pageSource = readFileSync(path.join(app, 'app/page.tsx'), 'utf8');
  const firstHero = pageSource.indexOf('<Hero');
  const secondHero = pageSource.indexOf('<Hero', firstHero + 1);
  const pageId = fileIdFor('app/page.tsx');
  check(
    'first heading -> first <Hero />',
    (await staticInstance('h1', 0)) === pageId + ':' + firstHero,
  );
  check(
    'second heading -> second <Hero />',
    (await staticInstance('h1', 1)) === pageId + ':' + secondHero,
  );
  check(
    'client component also resolves statically',
    (await staticInstance('button', 0)) === idOf('app/page.tsx', '<Counter'),
  );
  check(
    'an element outside any component instance -> null',
    (await staticInstance('article', 0)) === null,
  );

  console.log('S3: Motion animate() on an element in a same-origin iframe');
  const motionSource = readFileSync(motionBundle, 'utf8');
  await page.addScriptTag({ content: motionSource });
  const result = await page.evaluate(
    async ([src, motionCode]) => {
      const frame = document.createElement('iframe');
      frame.src = src;
      frame.style.cssText = 'width:800px;height:600px';
      document.body.append(frame);
      await new Promise((r) => frame.addEventListener('load', r, { once: true }));
      const view = frame.contentWindow;
      const el = frame.contentDocument.querySelector('h1');
      const before = el.style.cssText;
      const read = () => ({
        opacity: view.getComputedStyle(el).opacity,
        transform: view.getComputedStyle(el).transform,
      });

      // A: Motion loaded in the parent window, as the spike first asked.
      await window.Motion.animate(el, { opacity: 0.25, x: 40 }, { duration: 0.15 });
      const fromParent = read();
      // An element from another frame fails the parent's `instanceof Element`, so Motion
      // treats it as a plain object and writes JS properties instead of styles.
      const treatedAsObject = el.opacity === 0.25;
      delete el.opacity;
      delete el.x;
      el.style.cssText = before;

      // B (plan B): Motion loaded inside the frame, called from the parent.
      const script = frame.contentDocument.createElement('script');
      script.textContent = motionCode;
      frame.contentDocument.head.append(script);
      await view.Motion.animate(el, { opacity: 0.25, x: 40 }, { duration: 0.15 });
      const inFrame = read();
      el.style.cssText = before;

      return {
        sameOrigin: !!frame.contentDocument,
        fromParent,
        treatedAsObject,
        inFrame,
        restored: el.style.cssText === before && read().opacity === '1',
      };
    },
    [url, motionSource],
  );
  const animated = (r) => r.opacity === '0.25' && r.transform === 'matrix(1, 0, 0, 1, 40, 0)';
  check('parent window can reach the frame document', result.sameOrigin);
  console.log(
    `  info Motion in the parent window: ${animated(result.fromParent) ? 'animates' : 'does NOT animate'} the frame element` +
      (result.treatedAsObject ? ' (it was treated as a plain object)' : ''),
  );
  check(
    'Motion loaded inside the frame animates opacity and transform',
    animated(result.inFrame),
    JSON.stringify(result.inFrame),
  );
  check('inline styles restored afterwards', result.restored);
} catch (error) {
  failed = true;
  console.error(error);
} finally {
  await browser?.close();
  // `next dev` starts child processes; on Windows a plain kill leaves them holding the port.
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(dev.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    dev.kill('SIGTERM');
  }
}

console.log(failed ? 'Browser check FAILED.' : 'Browser check passed.');
process.exitCode = failed ? 1 : 0;
