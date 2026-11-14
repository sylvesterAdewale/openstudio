// Builds the fixture app with the instrumentation loader under Turbopack and webpack, and
// checks three things against the real output:
//   1. every tagged element's ID resolves to a host node in the parsed source,
//   2. every host element in the source that renders on the page is tagged,
//   3. a normal production build contains no trace of OpenStudio.
// Run with: pnpm test:loader   (needs `pnpm build` first)
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { allNodes, fileIdFor, parseSource } from '../dist/index.js';
import { prepareFixture } from '../../../scripts/fixture.mjs';

// A private copy: never the real example app, which may be open in a dev session.
const app = prepareFixture('loader');
const nextBin = createRequire(path.join(app, 'package.json')).resolve('next/dist/bin/next');
const html = path.join(app, '.next/server/app/index.html');

function walk(dir, test, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, test, out);
    else if (test(full)) out.push(full);
  }
  return out;
}

// fileId -> set of host-element offsets, from the adapter's own parser.
const hosts = new Map();
for (const dir of ['app', 'components']) {
  for (const file of walk(path.join(app, dir), (f) => /\.[jt]sx$/.test(f))) {
    const rel = path.relative(app, file);
    const tree = parseSource(rel, readFileSync(file, 'utf8'));
    const starts = [...allNodes(tree)].filter((n) => n.kind === 'host').map((n) => n.range.start);
    hosts.set(fileIdFor(rel), { rel, starts: new Set(starts) });
  }
}
const expected = [...hosts.values()].reduce((n, f) => n + f.starts.size, 0);

function build(label, flag, studio) {
  rmSync(path.join(app, '.next'), { recursive: true, force: true });
  const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1' };
  delete env.OPENSTUDIO;
  if (studio) env.OPENSTUDIO = '1';
  const run = spawnSync(process.execPath, [nextBin, 'build', flag], {
    cwd: app,
    env,
    encoding: 'utf8',
  });
  if (run.status !== 0) {
    console.error(run.stdout + run.stderr);
    throw new Error(`${label}: next build failed`);
  }
  return readFileSync(html, 'utf8');
}

let failed = false;
const fail = (message) => {
  failed = true;
  console.error(`  FAIL ${message}`);
};

for (const [bundler, flag] of [
  ['Turbopack', '--turbopack'],
  ['webpack', '--webpack'],
]) {
  console.log(`${bundler}, OPENSTUDIO=1`);
  const page = build(bundler, flag, true);
  const ids = [...page.matchAll(/data-os="([^":]+):(\d+)"/g)].map((m) => [m[1], Number(m[2])]);
  const seen = new Set();
  for (const [fileId, start] of ids) {
    const file = hosts.get(fileId);
    if (!file) fail(`unknown fileId ${fileId}`);
    else if (!file.starts.has(start)) fail(`${file.rel}:${start} is not a host element in source`);
    seen.add(`${fileId}:${start}`);
  }
  if (seen.size !== expected) fail(`${seen.size} distinct elements tagged, expected ${expected}`);
  console.log(
    `  ${ids.length} tagged DOM nodes, ${seen.size}/${expected} source elements, all resolve`,
  );

  console.log(`${bundler}, production`);
  build(bundler, flag, false);
  // .next/cache is the bundler's private build cache, not shipped output.
  const leaks = walk(
    path.join(app, '.next'),
    (f) => !f.includes(`${path.sep}cache${path.sep}`),
  ).filter((f) => /data-os|@openstudio/.test(readFileSync(f, 'latin1')));
  if (leaks.length > 0)
    fail(`OpenStudio leaked into: ${leaks.map((f) => path.relative(app, f)).join(', ')}`);
  console.log(`  ${leaks.length} output files mention data-os or @openstudio`);
}

if (!existsSync(html)) fail('no prerendered page found');
if (failed) process.exit(1);
console.log('Loader check passed.');
