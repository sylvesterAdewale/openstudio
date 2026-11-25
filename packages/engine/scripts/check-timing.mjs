// Timing tests (task 2.25): the Motion code OpenStudio writes, run in a real browser, must
// move exactly as the effect says. Every built-in preset is written into a page by the
// codegen, started with one click, and sampled on every animation frame. Opacity, x, y,
// scale and blur are then compared, at 0, 25, 50 and 100% of each effect, with Motion's own
// maths: the bezier solver for eases and Motion's spring() generator for springs.
//
// Run with: pnpm test:timing
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import {
  BUILT_IN_PRESETS,
  bezierEasing,
  springGeneratorOptions,
  staggerDelay,
} from '@openstudio/core';
import { motionProps } from '@openstudio/next';
import { startEngine } from '../dist/index.js';
import { prepareFixture } from '../../../scripts/fixture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = prepareFixture('timing');
const studioDir = path.resolve(here, '../../studio-ui/dist');
// The project's own Motion, for the expected spring curves.
const { spring } = createRequire(path.join(root, 'package.json'))('motion');

let failed = false;
const check = (label, ok, detail = '') => {
  if (!ok) failed = true;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`);
};

// ---- the page: one element per timed preset, written by the codegen ----
// Entrances run as Appear (In view has the same timing once the element is on screen);
// a loop is measured over its first pass. Gestures and scroll effects are not timed here.
const TIMED = BUILT_IN_PRESETS.filter((p) =>
  ['appear', 'inView', 'loop'].includes(p.animation.trigger),
).map((p) => ({
  ...p,
  animation:
    p.animation.trigger === 'inView'
      ? { ...p.animation, trigger: 'appear', viewport: undefined }
      : p.animation,
}));
const GESTURES = BUILT_IN_PRESETS.filter((p) => ['hover', 'press'].includes(p.animation.trigger));
const STAGGER = {
  ...BUILT_IN_PRESETS.find((p) => p.id === 'fade-up').animation,
  trigger: 'appear',
  viewport: undefined,
  stagger: { each: 0.15 },
};
const STAGGER_FORMS = [
  { form: 'client', client: true, label: 'delayChildren: stagger()' },
  { form: 'server', client: false, label: 'staggerChildren' },
];
const CHILDREN = 3;
const attrs = (props) => props.map(([name, value]) => `${name}={${value}}`).join(' ');
const staggerBlock = ({ form, client }) =>
  `<motion.div data-stagger="${form}" className="flex gap-4" ${attrs(motionProps([STAGGER], { client }))}>` +
  Array.from(
    { length: CHILDREN },
    (_, i) =>
      `<motion.div data-preset="stagger-${form}-${i}" className="size-16 bg-black" ${attrs(
        motionProps([], { client, staggerChild: STAGGER }),
      )} />`,
  ).join('') +
  '</motion.div>';
const element = (p) =>
  `<motion.div data-preset="${p.id}" className="size-16 bg-black" ${motionProps([p.animation])
    .map(([name, value]) => `${name}={${value}}`)
    .join(' ')} />`;
mkdirSync(path.join(root, 'app/timing'), { recursive: true });
writeFileSync(
  path.join(root, 'app/timing/page.tsx'),
  `'use client';

import { motion, stagger } from 'motion/react';
import { useState } from 'react';

export default function Timing() {
  const [run, setRun] = useState(false);
  return (
    <main className="flex flex-wrap gap-8 p-8">
      <button id="start" onClick={() => setRun((r) => !r)}>Start</button>
      ${GESTURES.map(element).join('\n      ')}
      {run && (
        <>
          ${TIMED.map(element).join('\n          ')}
          ${STAGGER_FORMS.map(staggerBlock).join('\n          ')}
        </>
      )}
    </main>
  );
}
`,
);

// ---- what each property should be at time t (seconds since the effect started) ----
const NAMED = {
  linear: [0, 0, 1, 1],
  easeIn: [0.42, 0, 1, 1],
  easeOut: [0, 0, 0.58, 1],
  easeInOut: [0.42, 0, 0.58, 1],
  backOut: [0.33, 1.53, 0.69, 0.99],
};
function progress(transition, t) {
  const delay = transition.delay ?? 0;
  const local = Math.max(0, t - delay);
  if (transition.type === 'spring') {
    const options = springGeneratorOptions(transition);
    return spring(options).next(local * 1000).value;
  }
  const curve = typeof transition.ease === 'string' ? NAMED[transition.ease] : transition.ease;
  return bezierEasing(curve)(Math.min(1, local / transition.duration));
}
const number = (v) =>
  typeof v === 'number' ? v : Number.parseFloat(String(v).replace(/[^\d.-]/g, ''));
/** The default value of a property when the effect does not give a start. */
const REST = { opacity: 1, x: 0, y: 0, scale: 1, filter: 0 };
function expected(effect, key, t) {
  const from = number(effect.from?.[key] ?? REST[key]);
  const to = number(effect.to[key] ?? REST[key]);
  const value = from + (to - from) * progress(effect.transition, t);
  // A spring can overshoot past full opacity; the browser shows at most 1.
  return key === 'opacity' ? Math.min(1, Math.max(0, value)) : value;
}

// ---- run it ----
let engine;
let browser;
try {
  engine = await startEngine({ root, port: 4416, studioDir, stdio: 'ignore' });
  const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');
  browser = await chromium.launch({ channel });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(`${engine.origin}/timing`);
  await page.locator('#start').waitFor({ timeout: 90000 });
  // Let hydration and the dev overlay settle. A Motion version the dev server has not seen
  // compiles longer and can reload the page once more after the button first shows, so wait
  // until the page has been still (no navigation) for two seconds.
  let lastLoad = Date.now();
  page.on('load', () => (lastLoad = Date.now()));
  while (Date.now() - lastLoad < 2000) await page.waitForTimeout(250);
  await page.locator('#start').waitFor({ timeout: 90000 });

  // Sample every element on every frame from the click, for as long as the longest effect.
  const longest = Math.max(
    ...TIMED.map((p) => (p.animation.transition.delay ?? 0) + p.animation.transition.duration),
  );
  const sampleEntrances = () =>
    page.evaluate(
      async (ms) => {
        const out = {};
        const read = () => {
          const now = performance.now();
          for (const el of document.querySelectorAll('[data-preset]')) {
            const c = getComputedStyle(el);
            const m = new DOMMatrixReadOnly(c.transform === 'none' ? undefined : c.transform);
            const blur = /blur\(([-\d.]+)px\)/.exec(c.filter);
            (out[el.dataset.preset] ??= []).push({
              t: now,
              opacity: Number(c.opacity),
              x: m.m41,
              y: m.m42,
              scale: Math.hypot(m.m11, m.m12),
              filter: blur ? Number(blur[1]) : 0,
            });
          }
        };
        const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
        // Already mounted from an earlier attempt: take them away first.
        if (document.querySelector('[data-preset="fade"]')) {
          document.querySelector('#start').click();
          await frame();
          await frame();
        }
        const start = performance.now();
        document.querySelector('#start').click();
        await new Promise((resolve) => {
          const tick = () => {
            read();
            if (performance.now() - start < ms) requestAnimationFrame(tick);
            else resolve();
          };
          requestAnimationFrame(tick);
        });
        return { start, out };
      },
      longest * 1000 + 400,
    );

  const TOL = { opacity: 0.06, x: 3, y: 3, scale: 0.04, filter: 0.8 };
  const FLOOR = { opacity: 0.02, x: 0.6, y: 0.6, scale: 0.01, filter: 0.3 };
  // Seconds either side of a sample, for the frame an effect starts on and where in a frame
  // the sample was taken: a fraction of the effect, at least one frame, at most 35 ms.
  const slackFor = (duration) => Math.max(0.017, Math.min(0.035, 0.06 * duration));
  /** Compares the samples of one effect, whose clock started at `first` (ms), with Motion. */
  /**
   * When Motion really started: a frame or more after the element mounted, depending on how
   * busy the page is. Take the property that travels furthest, find when it has gone 2% of the
   * way, and subtract how long Motion's curve takes to go 2%.
   */
  const startOf = (effect, rows, mounted) => {
    const keys = Object.keys(effect.to).filter((k) => k in TOL);
    const lead = keys
      .map((key) => ({
        key,
        travel: Math.abs(expected(effect, key, 1e9) - expected(effect, key, 0)),
      }))
      .sort((a, b) => b.travel - a.travel)[0];
    if (!lead || lead.travel === 0) return mounted;
    const base = expected(effect, lead.key, 0);
    const moved = rows.find((r) => Math.abs(r[lead.key] - base) > 0.02 * lead.travel);
    let reach = 0;
    while (reach < 5 && Math.abs(expected(effect, lead.key, reach) - base) <= 0.02 * lead.travel) {
      reach += 0.001;
    }
    return moved ? Math.max(mounted, moved.t - reach * 1000) : mounted;
  };
  /** With `fixed`, `mounted` is the effect's known start and is not estimated again. */
  const judge = (preset, rows, mounted, fixed = false) => {
    const effect = preset.animation;
    if (rows.length === 0) return ['the element did not render'];
    const keys = Object.keys(effect.to).filter((k) => k in TOL);
    const first = fixed ? mounted : startOf(effect, rows, mounted);
    const at = (seconds) => {
      const target = first + seconds * 1000;
      return rows.reduce((best, r) =>
        Math.abs(r.t - target) < Math.abs(best.t - target) ? r : best,
      );
    };
    const misses = [];
    for (const fraction of [0, 0.25, 0.5, 1]) {
      const t = (effect.transition.delay ?? 0) + fraction * effect.transition.duration;
      const sample = at(t);
      const real = (sample.t - first) / 1000;
      for (const key of keys) {
        // Within tolerance of what Motion should show at some moment in [t - slack, t + slack].
        const slack = slackFor(effect.transition.duration);
        const options = [-slack, 0, slack].map((d) => expected(effect, key, Math.max(0, real + d)));
        // A small movement gets a tight tolerance: 15% of how far it travels, within limits.
        const travel = Math.abs(expected(effect, key, 1e9) - expected(effect, key, 0));
        const tol = Math.min(TOL[key], Math.max(FLOOR[key], 0.15 * travel));
        const lo = Math.min(...options) - tol;
        const hi = Math.max(...options) + tol;
        if (sample[key] < lo || sample[key] > hi) {
          misses.push(
            `${key} at ${fraction * 100}% is ${sample[key].toFixed(3)}, expected ${options[1].toFixed(3)}`,
          );
        }
      }
    }
    // The whole curve, every frame while it runs: the average distance from Motion's curve,
    // as a share of how far the property travels. Four points alone cannot tell a short, small
    // movement (a 4px hover lift) from one with the wrong timing.
    const slack = slackFor(effect.transition.duration);
    const end = (effect.transition.delay ?? 0) + effect.transition.duration;
    for (const key of keys) {
      const travel = Math.abs(expected(effect, key, 1e9) - expected(effect, key, 0));
      if (travel === 0) continue;
      // When the effect really started is known only to within a frame, and a frame is a
      // large part of a 0.2 s press. So the best start within ±20 ms is found: a shift can
      // absorb a late first frame, but it cannot make a curve with the wrong timing fit.
      const points = rows
        .map((r) => [(r.t - first) / 1000, r[key]])
        .filter(([real]) => real <= end + 0.02);
      const rmsAt = (shift) =>
        Math.sqrt(
          points.reduce((sum, [real, value]) => {
            const e = value - expected(effect, key, Math.max(0, real + shift));
            return sum + e * e;
          }, 0) / Math.max(1, points.length),
        );
      let rms = Infinity;
      for (let shift = -0.02; shift <= 0.02 + 1e-9; shift += 0.002)
        rms = Math.min(rms, rmsAt(shift));
      void slack;
      // Correct code stays under 3.5% here; timing 40% off is over 5% (measured 2026-11-23).
      if (rms / travel > 0.04) {
        misses.push(
          `${key} is ${((rms / travel) * 100).toFixed(1)}% of its travel off the curve on average`,
        );
      }
    }
    return misses;
  };
  const report = (preset, misses, note = '') => {
    const effect = preset.animation;
    const keys = Object.keys(effect.to).filter((k) => k in TOL);
    check(
      `${preset.name}: ${keys.join(', ')} follow the ${effect.transition.type} at 0, 25, 50 and 100%${note}`,
      misses.length === 0,
      misses.slice(0, 3).join('; '),
    );
  };
  // An entrance starts on the first frame after the element mounts, not at the click.
  // Entrances are measured up to three times and a preset passes on its best attempt. A
  // timing bug fails every attempt; frames dropped while the dev server is busy (the first
  // run after a cold start) do not repeat.
  const result = new Map(
    [...TIMED.map((p) => p.id), ...STAGGER_FORMS.map((f) => `stagger-${f.form}`)].map((id) => [
      id,
      { misses: ['not measured'], attempt: 0 },
    ]),
  );
  /** Each child starts one stagger step after the one before; the first child sets the clock. */
  const judgeStagger = (form, out) => {
    const rows = (i) => out[`stagger-${form}-${i}`] ?? [];
    if (rows(0).length === 0) return ['the children did not render'];
    const start = startOf(STAGGER, rows(0), rows(0)[0].t);
    const misses = [];
    for (let i = 0; i < CHILDREN; i++) {
      const offset = staggerDelay(i, CHILDREN, STAGGER.stagger);
      const effect = {
        ...STAGGER,
        stagger: undefined,
        transition: { ...STAGGER.transition, delay: offset },
      };
      misses.push(
        ...judge({ name: `child ${i + 1}`, animation: effect }, rows(i), start, true).map(
          (m) => `child ${i + 1}: ${m}`,
        ),
      );
    }
    return misses;
  };
  // One run first, not judged: the first animations after the page compiles drop frames.
  await sampleEntrances();
  for (let attempt = 1; attempt <= 3; attempt++) {
    const open = TIMED.filter((p) => result.get(p.id).misses.length > 0);
    const openForms = STAGGER_FORMS.filter(
      (f) => result.get(`stagger-${f.form}`).misses.length > 0,
    );
    if (open.length === 0 && openForms.length === 0) break;
    const samples = await sampleEntrances();
    for (const preset of open) {
      const rows = samples.out[preset.id] ?? [];
      result.set(preset.id, { misses: judge(preset, rows, rows[0]?.t ?? 0), attempt });
    }
    for (const { form } of openForms) {
      result.set(`stagger-${form}`, { misses: judgeStagger(form, samples.out), attempt });
    }
  }
  for (const preset of TIMED) {
    const { misses, attempt } = result.get(preset.id);
    report(preset, misses, attempt > 1 ? ` (attempt ${attempt} of 3)` : '');
  }
  for (const { form, label } of STAGGER_FORMS) {
    const { misses, attempt } = result.get(`stagger-${form}`);
    check(
      `Stagger (${label}): each of ${CHILDREN} children starts ${STAGGER.stagger.each}s after the last and follows the spring${attempt > 1 ? ` (attempt ${attempt} of 3)` : ''}`,
      misses.length === 0,
      misses.slice(0, 3).join('; '),
    );
  }

  // Gestures: the clock starts at the pointer event, which the page records.
  for (const preset of GESTURES) {
    let misses = ['not measured'];
    let attempt = 0;
    while (misses.length > 0 && attempt < 3) {
      attempt++;
      const target = page.locator(`[data-preset="${preset.id}"]`);
      const box = await target.boundingBox();
      await page.mouse.move(box.x - 40, box.y - 40);
      await page.waitForTimeout(400);
      const ms =
        ((preset.animation.transition.delay ?? 0) + preset.animation.transition.duration) * 1000 +
        300;
      const event = preset.animation.trigger === 'hover' ? 'pointerenter' : 'pointerdown';
      const sampled = page.evaluate(
        async ({ id, ms, event }) => {
          const el = document.querySelector(`[data-preset="${id}"]`);
          const rows = [];
          let start = null;
          el.addEventListener(event, () => (start = performance.now()), { once: true });
          const until = performance.now() + ms + 1500;
          await new Promise((resolve) => {
            const tick = () => {
              const c = getComputedStyle(el);
              const m = new DOMMatrixReadOnly(c.transform === 'none' ? undefined : c.transform);
              if (start !== null) {
                rows.push({
                  t: performance.now(),
                  opacity: Number(c.opacity),
                  x: m.m41,
                  y: m.m42,
                  scale: Math.hypot(m.m11, m.m12),
                  filter: 0,
                });
              }
              if ((start !== null && performance.now() - start > ms) || performance.now() > until)
                resolve();
              else requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          });
          return { start, rows };
        },
        { id: preset.id, ms, event },
      );
      await page.waitForTimeout(100);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      if (preset.animation.trigger === 'press') await page.mouse.down();
      const { start, rows } = await sampled;
      if (preset.animation.trigger === 'press') await page.mouse.up();
      misses =
        start === null
          ? [`the ${preset.animation.trigger} did not start`]
          : judge(preset, rows, rows[0]?.t ?? start);
    }
    report(preset, misses, attempt > 1 ? ` (attempt ${attempt} of 3)` : '');
  }
} catch (error) {
  failed = true;
  console.error(error);
} finally {
  await browser?.close();
  await engine?.stop();
}

console.log(failed ? 'Timing check FAILED.' : 'Timing check passed.');
process.exit(failed ? 1 : 0);
