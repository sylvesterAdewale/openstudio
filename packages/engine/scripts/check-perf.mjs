// Measures the TSD's performance budgets on a WARM dev server, in a real browser.
//   op received -> file written            <= 50 ms
//   file written -> visible in the frame   <= 500 ms
//   re-parse of a 1,000-line file          <= 30 ms
//   studio cold start after the app is up  <= 2 s
// Run with: pnpm test:perf      Reports medians and the slowest run; exits 1 if a median is over.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSource } from '@openstudio/next';
import { chromium } from 'playwright-core';
import { WebSocket } from 'ws';
import { startEngine } from '../dist/index.js';
import { prepareFixture } from '../../../scripts/fixture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = prepareFixture('perf');
const studioDir = path.resolve(here, '../../studio-ui/dist');
const RUNS = 20;

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const results = [];
const report = (label, samples, budget) => {
  const m = median(samples);
  const worst = Math.max(...samples);
  const ok = m <= budget;
  results.push(ok);
  console.log(
    `  ${ok ? 'ok  ' : 'OVER'} ${label}: median ${m.toFixed(1)} ms, slowest ${worst.toFixed(1)} ms (budget ${budget} ms, ${samples.length} runs)`,
  );
};

let engine;
let browser;
try {
  // --- re-parse, no server needed ---
  const body = Array.from(
    { length: 248 },
    (_, i) =>
      `      <section className="px-6 py-${i % 12}">\n        <h2 className="text-xl font-semibold">Row ${i}</h2>\n        <p className="text-zinc-500">{items[${i}]}</p>\n      </section>`,
  ).join('\n');
  const big = `export default function Page({ items }) {\n  return (\n    <main>\n${body}\n    </main>\n  );\n}\n`;
  const lines = big.split('\n').length;
  parseSource('app/big.tsx', big); // warm up the parser
  const parseTimes = [];
  for (let i = 0; i < RUNS; i++) {
    const t = performance.now();
    parseSource('app/big.tsx', big + ' '.repeat(i)); // differ each time: no caching anywhere
    parseTimes.push(performance.now() - t);
  }
  console.log(`Re-parse (${lines} lines, ${248 * 3 + 1} elements)`);
  report('parse and build the source tree', parseTimes, 30);

  // --- everything else needs the app ---
  engine = await startEngine({ root, port: 4413, studioDir, stdio: 'ignore' });
  const { origin, token } = engine;
  const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');
  browser = await chromium.launch({ channel });

  console.log('Studio cold start (app already running)');
  const starts = [];
  for (let i = 0; i < 5; i++) {
    const context = await browser.newContext();
    const studio = await context.newPage();
    const t = performance.now();
    await studio.goto(engine.url);
    await studio.getByText('Connected').waitFor();
    await studio.getByRole('button', { name: /app\/page\.tsx/ }).waitFor();
    starts.push(performance.now() - t);
    await context.close();
  }
  report('open the studio until routes are listed', starts, 2000);

  const page = await browser.newPage();
  await page.goto(`${origin}/`, { waitUntil: 'networkidle' });
  const socket = new WebSocket(`${origin.replace('http', 'ws')}/__openstudio/ws?token=${token}`);
  await new Promise((resolve, reject) => socket.once('open', resolve).once('error', reject));
  const waiting = new Map();
  socket.on('message', (data) => {
    const message = JSON.parse(String(data));
    waiting.get(message.id)?.(message);
  });
  let next = 0;
  const send = (message) =>
    new Promise((resolve) => {
      const id = String(++next);
      waiting.set(id, resolve);
      socket.send(JSON.stringify({ ...message, id }));
    });
  const sectionRef = async () => {
    const outline = await (
      await fetch(`${origin}/__openstudio/api/outline?route=/&token=${token}`)
    ).json();
    const file = outline.find((f) => f.file === 'app/page.tsx');
    const all = (nodes) => nodes.flatMap((n) => [n, ...all(n.children)]);
    const node = all(file.components.flatMap((c) => c.roots)).find((n) => n.name === 'section');
    return {
      fileId: file.fileId,
      start: Number(node.id.split(':')[1]),
      jsxPath: node.jsxPath,
      contentHash: file.contentHash,
    };
  };
  const edit = async (token_, present) => {
    const target = await sectionRef();
    const sent = performance.now();
    const reply = await send({
      type: 'op',
      op: {
        kind: 'setClasses',
        target,
        add: present ? [token_] : [],
        remove: present ? [] : [token_],
      },
    });
    const written = performance.now();
    if (reply.type !== 'applied') throw new Error(reply.message);
    await page.waitForFunction(
      ([cls, want]) => document.querySelector('section.grid')?.classList.contains(cls) === want,
      [token_, present],
      { timeout: 60000, polling: 'raf' },
    );
    return { write: written - sent, visible: performance.now() - written };
  };

  // Warm up: the first edits pay for the dev server's first recompiles.
  for (let i = 0; i < 3; i++) await edit('os-perf-warm', i % 2 === 0);
  await edit('os-perf-warm', false).catch(() => {});

  const writes = [];
  const visibles = [];
  for (let i = 0; i < RUNS; i++) {
    const { write, visible } = await edit(`os-perf-${i % 4}`, i % 8 < 4);
    writes.push(write);
    visibles.push(visible);
  }
  console.log('Edit loop (warm dev server)');
  report('op sent -> file written and acknowledged', writes, 50);
  report('file written -> change visible in the page', visibles, 500);
  socket.close();

  // How long does Next itself take? Same change, written directly to the file, watched in
  // a page loaded from Next's own port with no engine or proxy in between.
  const direct = await browser.newPage();
  await direct.goto(`http://127.0.0.1:${engine.appPort}/`, { waitUntil: 'networkidle' });
  const file = path.join(root, 'app/page.tsx');
  const baseline = [];
  for (let i = 0; i < RUNS; i++) {
    const source = readFileSync(file, 'utf8');
    const cls = `os-base-${i % 4}`;
    const has = source.includes(cls);
    const nextSource = has
      ? source.replace(` ${cls}`, '')
      : source.replace('md:grid-cols-3', `md:grid-cols-3 ${cls}`);
    const t = performance.now();
    writeFileSync(file, nextSource);
    await direct.waitForFunction(
      ([c, want]) => document.querySelector('section.grid')?.classList.contains(c) === want,
      [cls, !has],
      { timeout: 60000, polling: 'raf' },
    );
    baseline.push(performance.now() - t);
  }
  console.log('Baseline: Next.js alone, no engine or proxy');
  const base = median(baseline);
  console.log(
    `  info plain file write -> visible: median ${base.toFixed(1)} ms, slowest ${Math.max(...baseline).toFixed(1)} ms`,
  );
  const overhead = median(visibles) - base;
  console.log(
    overhead > 20
      ? `  info the engine and proxy add about ${overhead.toFixed(0)} ms to Next's own hot reload`
      : "  info the engine and proxy add no measurable delay to Next's own hot reload",
  );
} catch (error) {
  results.push(false);
  console.error(error);
} finally {
  await browser?.close();
  await engine?.stop();
}

const failed = results.includes(false);
console.log(failed ? 'Performance check: OVER BUDGET or failed.' : 'Performance check passed.');
process.exit(failed ? 1 : 0);
