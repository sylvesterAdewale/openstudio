import { spawn } from 'node:child_process';
import { styleText } from 'node:util';
import { cancel, confirm, intro, isCancel, log, note, outro } from '@clack/prompts';
import { isRejection, type FileChange } from '@openstudio/core';
import { planInit, writeChanges } from '@openstudio/engine';
import { createTwoFilesPatch } from 'diff';

/** One file as a unified diff, coloured when the terminal shows colour. */
export function diffOf({ path, before, after }: FileChange): string {
  const patch = createTwoFilesPatch(
    before === null ? '/dev/null' : `a/${path}`,
    `b/${path}`,
    before ?? '',
    after ?? '',
    undefined,
    undefined,
    { context: 3 },
  );
  return patch
    .split(/\r?\n/)
    .slice(1) // the "====" rule
    .map((line) => {
      if (/^(---|\+\+\+) /.test(line)) return styleText('bold', line);
      if (line.startsWith('+')) return styleText('green', line);
      if (line.startsWith('-')) return styleText('red', line);
      if (line.startsWith('@@')) return styleText('cyan', line);
      return line;
    })
    .join('\n')
    .trimEnd();
}

/** Runs an install command in the project, showing its output. */
function run(command: string, cwd: string): Promise<boolean> {
  return new Promise((resolve) => {
    // The command is built from fixed package names; the shell finds npm.cmd on Windows.
    spawn(command, { cwd, stdio: 'inherit', shell: true })
      .on('error', () => resolve(false))
      .on('exit', (code) => resolve(code === 0));
  });
}

/** `openstudio init`: shows every change, asks, then installs and writes. Returns the exit code. */
export async function init(root: string, yes: boolean): Promise<number> {
  intro('OpenStudio');
  const plan = await planInit(root);
  if (isRejection(plan)) {
    log.error(plan.message);
    if (plan.snippet) {
      log.message('Add this to your Next.js config by hand, then run the command again:');
      console.log(`\n${plan.snippet}`);
    }
    cancel('Nothing was changed.');
    return 1;
  }

  for (const text of plan.notes) log.warn(text);
  if (plan.changes.length === 0 && plan.install.length === 0) {
    outro('This project is already set up. Start the studio with: npx openstudio dev');
    return 0;
  }
  for (const change of plan.changes) console.log(`\n${diffOf(change)}`);
  console.log();
  if (plan.install.length > 0) note(plan.install.join('\n'), 'Commands to run');

  if (!yes) {
    if (!process.stdin.isTTY) {
      cancel('Nothing was changed. Run it again with --yes to apply this.');
      return 1;
    }
    const answer = await confirm({ message: 'Apply these changes?' });
    if (isCancel(answer) || !answer) {
      cancel('Nothing was changed.');
      return 1;
    }
  }

  // Packages first: the files import them, so a failed install must leave the files alone.
  for (const command of plan.install) {
    log.step(command);
    if (!(await run(command, root))) {
      cancel(`"${command}" failed. None of your source files were changed.`);
      return 1;
    }
  }
  const failed = await writeChanges(root, plan.changes);
  if (failed) {
    log.error(failed.message);
    cancel('None of your source files were changed.');
    return 1;
  }
  outro('Done. Start the studio with: npx openstudio dev');
  return 0;
}
