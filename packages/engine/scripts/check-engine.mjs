// End-to-end check of the engine against the fixture app, in a real browser (spike S4).
//   - the app renders and hydrates through the proxy, with no failed requests
//   - HMR's WebSocket passes through
//   - the API and the engine WebSocket require the session token
//   - an op sent over the WebSocket changes the file AND shows up in the page through HMR
//   - undo restores the file byte for byte, and the page follows
//   - an edit made outside the studio is announced as fileChanged
// Run with: pnpm test:engine
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { WebSocket } from 'ws';
import { startEngine } from '../dist/index.js';
import { prepareFixture } from '../../../scripts/fixture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
// A private copy: never the real example app, which may be open in a dev session.
const root = prepareFixture('engine');
const studioDir = path.resolve(here, '../../studio-ui/dist');
const pageFile = path.join(root, 'app/page.tsx');
const original = readFileSync(pageFile, 'utf8');

let failed = false;
const check = (label, ok, detail = '') => {
  if (!ok) failed = true;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`);
};

/** A tiny request/response client over the engine WebSocket. */
function connect(origin, token) {
  const socket = new WebSocket(`${origin.replace('http', 'ws')}/__openstudio/ws?token=${token}`);
  const waiting = new Map();
  const events = [];
  socket.on('message', (data) => {
    const message = JSON.parse(String(data));
    if (message.id && waiting.has(message.id)) waiting.get(message.id)(message);
    else events.push(message);
  });
  let next = 0;
  return {
    events,
    opened: new Promise((resolve, reject) => socket.once('open', resolve).once('error', reject)),
    send: (message) =>
      new Promise((resolve) => {
        const id = String(++next);
        waiting.set(id, resolve);
        socket.send(JSON.stringify({ ...message, id }));
      }),
    close: () => socket.close(),
  };
}

let engine;
let browser;
try {
  engine = await startEngine({ root, port: 4411, studioDir, stdio: 'ignore' });
  const { origin, token } = engine;
  const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');
  browser = await chromium.launch({ channel });
  const page = await browser.newPage();

  const problems = [];
  const hmrSockets = [];
  page.on('requestfailed', (r) => problems.push(`failed ${r.url()}`));
  // The fixture has no favicon; that 404 is the app's own, not the proxy's.
  const expected404 = (url) => url.endsWith('/favicon.ico');
  page.on('response', (r) => {
    if (r.status() >= 400 && !expected404(r.url())) problems.push(`${r.status()} ${r.url()}`);
  });
  page.on('console', (m) => {
    if (m.type() === 'error' && !expected404(m.location().url))
      problems.push(`console: ${m.text()}`);
  });
  page.on('websocket', (ws) => hmrSockets.push(ws));

  console.log('S4: the app through the proxy');
  await page.goto(`${origin}/`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() =>
    Object.keys(document.querySelector('button') ?? {}).some((k) => k.startsWith('__reactFiber$')),
  );
  check('page renders and hydrates', true);
  check('elements are instrumented', (await page.locator('[data-os]').count()) >= 20);
  check('no failed requests or console errors', problems.length === 0, problems.join('; '));
  const hmr = hmrSockets.find((ws) => ws.url().includes('/_next/'));
  check(
    'HMR WebSocket connects through the proxy',
    !!hmr && !hmr.isClosed(),
    hmr?.url() ?? 'none seen',
  );

  console.log('Session token');
  const noToken = await fetch(`${origin}/__openstudio/api/routes`);
  check('API refuses a request without the token', noToken.status === 401);
  const routes = await (await fetch(`${origin}/__openstudio/api/routes?token=${token}`)).json();
  check(
    'API lists routes with the token',
    routes.some((r) => r.path === '/' && r.file === 'app/page.tsx'),
  );
  const refused = await new Promise((resolve) => {
    const ws = new WebSocket(`${origin.replace('http', 'ws')}/__openstudio/ws?token=wrong`);
    ws.once('open', () => resolve(false)).once('error', () => resolve(true));
  });
  check('engine WebSocket refuses a wrong token', refused);
  const studio = await fetch(`${origin}/__openstudio/`);
  check('studio UI is served', studio.ok && (await studio.text()).includes('<div id="root">'));

  console.log('Op over the WebSocket -> file -> HMR -> page');
  const client = connect(origin, token);
  await client.opened;
  const outline = await (
    await fetch(`${origin}/__openstudio/api/outline?route=/&token=${token}`)
  ).json();
  const pageOutline = outline.find((f) => f.file === 'app/page.tsx');
  const all = (nodes) => nodes.flatMap((n) => [n, ...all(n.children)]);
  const section = all(pageOutline.components.flatMap((c) => c.roots)).find(
    (n) => n.name === 'section',
  );
  const target = {
    fileId: pageOutline.fileId,
    start: Number(section.id.split(':')[1]),
    jsxPath: section.jsxPath,
    contentHash: pageOutline.contentHash,
  };
  const started = Date.now();
  const applied = await client.send({
    type: 'op',
    op: { kind: 'setClasses', target, add: ['os-e2e-probe'], remove: [] },
  });
  check('op is applied', applied.type === 'applied', applied.message ?? '');
  check(
    'file on disk has the class',
    readFileSync(pageFile, 'utf8') ===
      original.replace('md:grid-cols-3"', 'md:grid-cols-3 os-e2e-probe"'),
  );
  await page.waitForSelector('section.os-e2e-probe', { timeout: 15000 });
  check('page shows the edit without a reload', true, `${Date.now() - started} ms from op to DOM`);
  const stillSameDocument = await page.evaluate(
    () => performance.getEntriesByType('navigation').length === 1,
  );
  check('it was HMR, not a navigation', stillSameDocument);

  const undone = await client.send({ type: 'undo' });
  check('undo is applied', undone.type === 'applied', undone.message ?? '');
  check('file is byte-identical to the original', readFileSync(pageFile, 'utf8') === original);
  await page.waitForSelector('section.os-e2e-probe', { state: 'detached', timeout: 15000 });
  check('page follows the undo', true);
  check(
    'the engine did not announce its own writes',
    client.events.length === 0,
    JSON.stringify(client.events),
  );

  console.log('Edit from outside the studio');
  writeFileSync(pageFile, original.replace('Ship polished pages', 'Edited outside'));
  const deadline = Date.now() + 10000;
  while (client.events.length === 0 && Date.now() < deadline)
    await new Promise((r) => setTimeout(r, 100));
  check(
    'fileChanged is broadcast',
    client.events[0]?.type === 'fileChanged' && client.events[0].fileId === pageOutline.fileId,
    JSON.stringify(client.events[0] ?? null),
  );
  await page.waitForFunction(
    () => document.querySelector('h1')?.textContent === 'Edited outside',
    null,
    {
      timeout: 15000,
    },
  );
  check('page shows the outside edit', true);
  client.close();
} catch (error) {
  failed = true;
  console.error(error);
} finally {
  writeFileSync(pageFile, original);
  await browser?.close();
  await engine?.stop();
}

console.log(failed ? 'Engine check FAILED.' : 'Engine check passed.');
process.exit(failed ? 1 : 0);
