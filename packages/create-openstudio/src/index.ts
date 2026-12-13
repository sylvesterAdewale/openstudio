#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { cancel, intro, isCancel, log, text } from '@clack/prompts';
import { firstCommit, packageManager, scaffold, whyNot } from './create.js';

const HELP = `npm create openstudio [folder]

  --skip-install    Do not install the packages
`;

function install(manager: string, cwd: string): Promise<boolean> {
  return new Promise((resolve) => {
    // One of four fixed names; the shell finds npm.cmd on Windows.
    spawn(`${manager} install`, { cwd, stdio: 'inherit', shell: true })
      .on('error', () => resolve(false))
      .on('exit', (code) => resolve(code === 0));
  });
}

async function main(args: string[]): Promise<number> {
  if (args.includes('--help') || args.includes('-h')) {
    console.log(HELP);
    return 0;
  }
  intro('OpenStudio');
  let folder = args.find((arg) => !arg.startsWith('-'));
  if (!folder && !process.stdin.isTTY) {
    cancel('Name a folder: npm create openstudio my-site');
    return 1;
  }
  if (!folder) {
    const answer = await text({
      message: 'Where should the site go?',
      placeholder: 'my-site',
      defaultValue: 'my-site',
    });
    if (isCancel(answer)) {
      cancel('Nothing was created.');
      return 1;
    }
    folder = answer;
  }

  const dir = path.resolve(folder);
  const problem = await whyNot(dir);
  if (problem) {
    cancel(`${problem}. Nothing was created.`);
    return 1;
  }
  const manifest = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
  await scaffold(dir, (JSON.parse(manifest) as { version: string }).version);
  log.success(`Created ${dir}`);

  const manager = packageManager();
  const installed = args.includes('--skip-install') || (await install(manager, dir));
  // Committed after the install, so the lockfile is part of the first commit.
  const uncommitted = firstCommit(dir);
  if (uncommitted) log.warn(uncommitted);
  if (!installed) {
    cancel(`"${manager} install" failed. The site is in ${dir}; run it again there.`);
    return 1;
  }

  const relative = path.relative(process.cwd(), dir);
  console.log('\nNext:\n');
  if (relative) console.log(`  cd ${relative.includes(' ') ? `"${relative}"` : relative}`);
  console.log('  npx openstudio dev\n');
  return 0;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(`create-openstudio: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
