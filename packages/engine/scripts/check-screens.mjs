// Screenshot tests (task 2.26): every built-in preset, at every frame width (Desktop 1440,
// Tablet 768, Phone 390), in a real browser running the Motion code OpenStudio writes.
//
// 1. An effect that has finished leaves no trace: the element looks pixel for pixel like the
//    same element with no animation (no blur left, no offset, no transparency).
// 2. Each preset's start state (without its opacity, so it can be seen), and each hover or
//    press state held on, looks as it did: it
//    is compared with a reference image in scripts/screens/<platform>/. A missing reference is
//    written on the first run; UPDATE_SCREENS=1 rewrites them all after a deliberate change.
//
// Images are compared in the browser on a canvas, so no image library is needed.
// Run with: pnpm test:screens
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { BUILT_IN_PRESETS } from '@openstudio/core';
import { motionProps } from '@openstudio/next';
import { startEngine } from '../dist/index.js';
import { prepareFixture } from '../../../scripts/fixture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = prepareFixture('screens');
const studioDir = path.resolve(here, '../../studio-ui/dist');
const references = path.join(here, 'screens', process.platform);
const update = process.env.UPDATE_SCREENS === '1';
const WIDTHS = [
  { name: 'desktop', width: 1440 },
  { name: 'tablet', width: 768 },
  { name: 'phone', width: 390 },
];

let failed = false;
const check = (label, ok, detail = '') => {
  if (!ok) failed = true;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`);
};

// ---- the page: one card per preset, in one of four states chosen by ?state= ----
//   plain  no Motion at all          to    the real effect, run to its end
//   from   held at its start state   held  a hover or press state held on
const PRESETS = BUILT_IN_PRESETS.filter((p) => p.animation.trigger !== 'scroll').map((p) => ({
  ...p,
  animation:
    p.animation.trigger === 'inView'
      ? { ...p.animation, trigger: 'appear', viewport: undefined }
      : p.animation,
}));
const gesture = (p) => p.animation.trigger === 'hover' || p.animation.trigger === 'press';
const card = (p, props) =>
  `<div data-slot="${p.id}" className="p-10"><${props ? 'motion.div' : 'div'} data-card="${p.id}" className="flex h-24 w-40 items-center justify-center rounded-xl bg-zinc-900 text-sm font-semibold text-white"${props ? ` ${props}` : ''}>${p.name}</${props ? 'motion.div' : 'div'}></div>`;
const literal = (keyframe) =>
  motionProps([
    { trigger: 'appear', to: keyframe, transition: { type: 'tween', duration: 0, ease: 'linear' } },
  ]).find(([name]) => name === 'animate')[1];
const states = {
  plain: PRESETS.map((p) => card(p, '')),
  to: PRESETS.filter((p) => !gesture(p) && p.animation.trigger !== 'loop').map((p) =>
    card(
      p,
      motionProps([p.animation])
        .map(([n, v]) => `${n}={${v}}`)
        .join(' '),
    ),
  ),
  from: PRESETS.filter((p) => p.animation.from).map((p) => {
    const { opacity: _hidden, ...shape } = p.animation.from;
    const at = literal(Object.keys(shape).length > 0 ? shape : { opacity: 1 });
    return card(p, `initial={${at}} animate={${at}}`);
  }),
  held: PRESETS.filter(gesture).map((p) => {
    const at = literal(p.animation.to);
    return card(p, `initial={${at}} animate={${at}}`);
  }),
};
mkdirSync(path.join(root, 'app/screens'), { recursive: true });
writeFileSync(
  path.join(root, 'app/screens/page.tsx'),
  `'use client';

import { motion } from 'motion/react';
import { useEffect, useState } from 'react';

export default function Screens() {
  const [state, setState] = useState<string | null>(null);
  useEffect(() => setState(new URLSearchParams(location.search).get('state')), []);
  return (
    <main className="flex flex-wrap gap-6 bg-white p-6" data-state={state ?? ''}>
${Object.entries(states)
  .map(
    ([name, cards]) =>
      `      {state === '${name}' && (\n        <>\n          ${cards.join('\n          ')}\n        </>\n      )}`,
  )
  .join('\n')}
    </main>
  );
}
`,
);

let engine;
let browser;
try {
  engine = await startEngine({ root, port: 4417, studioDir, stdio: 'ignore' });
  const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');
  browser = await chromium.launch({ channel });
  const page = await browser.newPage({ deviceScaleFactor: 1 });

  /** Screenshots of every card in one state at one width, by preset id. */
  const shoot = async (state, width) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${engine.origin}/screens?state=${state}`);
    await page.locator(`main[data-state="${state}"]`).waitFor({ timeout: 90000 });
    await page.locator('[data-card]').first().waitFor({ timeout: 30000 });
    // Every effect has run to its end, and the dev overlay has settled.
    await page.waitForTimeout(2500);
    const shots = {};
    for (const el of await page.locator('[data-slot]').all()) {
      shots[await el.getAttribute('data-slot')] = await el.screenshot({ animations: 'disabled' });
    }
    return shots;
  };
  /** Share of pixels that differ by more than a little, compared in the browser. */
  const difference = (a, b) =>
    page.evaluate(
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

  let written = 0;
  for (const { name, width } of WIDTHS) {
    console.log(`${name[0].toUpperCase()}${name.slice(1)} (${width}px)`);
    const plain = await shoot('plain', width);
    const ended = await shoot('to', width);
    for (const [id, shot] of Object.entries(ended)) {
      const preset = PRESETS.find((p) => p.id === id);
      const off = await difference(shot, plain[id]);
      check(
        `${preset.name}: once finished it looks exactly like the element without it`,
        off <= 0.001,
        `${(off * 100).toFixed(2)}% of pixels differ`,
      );
    }
    for (const state of ['from', 'held']) {
      for (const [id, shot] of Object.entries(await shoot(state, width))) {
        const preset = PRESETS.find((p) => p.id === id);
        const file = path.join(references, `${id}-${state}-${name}.png`);
        if (update || !existsSync(file)) {
          mkdirSync(references, { recursive: true });
          writeFileSync(file, shot);
          written++;
          continue;
        }
        const off = await difference(shot, readFileSync(file));
        check(
          `${preset.name}: its ${state === 'from' ? 'start state' : `${preset.animation.trigger} state`} looks as it did`,
          off <= 0.01,
          `${(off * 100).toFixed(2)}% of pixels differ from ${path.relative(here, file)}`,
        );
      }
    }
  }
  if (written > 0)
    console.log(
      `  wrote ${written} reference image(s) to ${path.relative(process.cwd(), references)}`,
    );
} catch (error) {
  failed = true;
  console.error(error);
} finally {
  await browser?.close();
  await engine?.stop();
}

console.log(failed ? 'Screenshot check FAILED.' : 'Screenshot check passed.');
process.exit(failed ? 1 : 0);
