// Runs a check script and keeps its full output.
//
// The browser checks fail now and then for reasons that do not repeat on the next run. A
// failure that leaves no trace cannot be fixed, so every run is logged to
// .tmp-check/logs/<name>.last.log and a failing run is also kept as
// .tmp-check/logs/<name>.failed-<time>.log.
//
// Usage: node scripts/run-check.mjs <script.mjs> [args…]
import { spawn } from 'node:child_process';
import { copyFileSync, createWriteStream, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [script, ...args] = process.argv.slice(2);
if (!script) {
  console.error('Usage: node scripts/run-check.mjs <script.mjs> [args…]');
  process.exit(2);
}

const name = path.basename(script, path.extname(script));
const logs = path.join(repo, '.tmp-check', 'logs');
mkdirSync(logs, { recursive: true });
const last = path.join(logs, `${name}.last.log`);
const log = createWriteStream(last);

const child = spawn(process.execPath, [script, ...args], {
  cwd: repo,
  stdio: ['inherit', 'pipe', 'pipe'],
});
child.stdout.on('data', (chunk) => {
  process.stdout.write(chunk);
  log.write(chunk);
});
child.stderr.on('data', (chunk) => {
  process.stderr.write(chunk);
  log.write(chunk);
});
child.on('close', (code) => {
  log.end(() => {
    if (code !== 0) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const kept = path.join(logs, `${name}.failed-${stamp}.log`);
      copyFileSync(last, kept);
      console.error(`\nFull output of this failed run: ${path.relative(repo, kept)}`);
    }
    process.exit(code ?? 1);
  });
});
