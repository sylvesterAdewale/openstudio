#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { startEngine } from '@openstudio/engine';
import { init } from './init.js';

const HELP = `openstudio <command>

  dev [--port 4400] [--no-open] [--root <dir>]
                                  Start the app's dev server and the studio
  init [--yes] [--root <dir>]     Add OpenStudio to an existing Next.js app
  add <plugin>                    Install a plugin                    (not built yet)
`;

function rootOf(args: string[]): string {
  const at = args.indexOf('--root');
  return path.resolve(at === -1 ? '.' : (args[at + 1] ?? '.'));
}

async function dev(args: string[]): Promise<void> {
  const portFlag = args.indexOf('--port');
  const port = portFlag === -1 ? 4400 : Number(args[portFlag + 1]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('--port needs a number between 1 and 65535');
  }
  const root = rootOf(args);
  if (!existsSync(path.join(root, 'package.json'))) {
    throw new Error(`No package.json in ${root}. Run this from your project folder.`);
  }

  const studioDir = findStudio();
  const engine = await startEngine({ root, port, ...(studioDir ? { studioDir } : {}) });
  console.log(`\n  OpenStudio  ${engine.url}\n  App         ${engine.origin}/\n`);
  if (!args.includes('--no-open')) openBrowser(engine.url);

  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    void engine.stop().finally(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

/** The built studio UI ships as a dependency of the CLI. */
function findStudio(): string | undefined {
  try {
    const manifest = createRequire(import.meta.url).resolve('@openstudio/studio-ui/package.json');
    return path.join(path.dirname(manifest), 'dist');
  } catch {
    return undefined;
  }
}

function openBrowser(url: string): void {
  const [command, args] =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '""', url.replaceAll('&', '^&')]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]];
  spawn(command as string, args as string[], { stdio: 'ignore', detached: true })
    .on('error', () => {})
    .unref();
}

const [command, ...rest] = process.argv.slice(2);
try {
  if (command === 'dev') await dev(rest);
  else if (command === 'init') {
    process.exitCode = await init(rootOf(rest), rest.includes('--yes') || rest.includes('-y'));
  } else if (command === 'add') {
    console.error(`"openstudio ${command}" is not built yet.`);
    process.exit(1);
  } else {
    console.log(HELP);
    process.exit(command === undefined || command === '--help' || command === '-h' ? 0 : 1);
  }
} catch (error) {
  console.error(`openstudio: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
