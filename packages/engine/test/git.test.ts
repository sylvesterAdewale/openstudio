import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { gitCommit, gitStatus } from '../src/index.js';

let repo: string;
let site: string;
const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: repo, encoding: 'utf8', windowsHide: true }).trim();

beforeEach(async () => {
  if (repo) await rm(repo, { recursive: true, force: true });
  repo = await mkdtemp(path.join(os.tmpdir(), 'openstudio-git-'));
  site = path.join(repo, 'site');
  await mkdir(path.join(site, 'app'), { recursive: true });
  await writeFile(path.join(site, 'app/page.tsx'), 'export default () => <main />;\n');
  await writeFile(path.join(repo, 'outside.txt'), 'one\n');
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  git('add', '-A');
  git('commit', '-q', '-m', 'start');
});
afterAll(() => rm(repo, { recursive: true, force: true }));

describe('git for the Commit button', () => {
  it('says when a folder is not a repository', async () => {
    const plain = await mkdtemp(path.join(os.tmpdir(), 'openstudio-nogit-'));
    expect(await gitStatus(plain)).toEqual({ repo: false });
    await rm(plain, { recursive: true, force: true });
  });

  it('lists only the project folder’s changes', async () => {
    await writeFile(path.join(site, 'app/page.tsx'), 'export default () => <main>Hi</main>;\n');
    await writeFile(path.join(site, 'app/new.tsx'), 'export const x = 1;\n');
    await writeFile(path.join(repo, 'outside.txt'), 'two\n');
    expect(await gitStatus(site)).toEqual({
      repo: true,
      branch: 'main',
      files: [
        { path: 'site/app/page.tsx', change: 'modified' },
        { path: 'site/app/new.tsx', change: 'untracked' },
      ],
    });
  });

  it('commits exactly the confirmed files, and nothing else', async () => {
    await writeFile(path.join(site, 'app/page.tsx'), 'export default () => <main>Hi</main>;\n');
    await writeFile(path.join(site, 'app/new.tsx'), 'export const x = 1;\n');
    const result = await gitCommit(site, 'Animate the hero', ['site/app/page.tsx']);
    expect(result.ok).toBe(true);
    expect(git('log', '-1', '--format=%s')).toBe('Animate the hero');
    expect(git('show', '--name-only', '--format=', 'HEAD')).toBe('site/app/page.tsx');
    expect((await gitStatus(site)) as { files: unknown[] }).toMatchObject({
      files: [{ path: 'site/app/new.tsx', change: 'untracked' }],
    });
  });

  it('refuses files outside the project, unchanged files and an empty message', async () => {
    await writeFile(path.join(repo, 'outside.txt'), 'two\n');
    expect(await gitCommit(site, 'x', ['outside.txt'])).toEqual({
      ok: false,
      error: 'outside.txt has no changes to commit any more',
    });
    expect(await gitCommit(site, '  ', ['site/app/page.tsx'])).toEqual({
      ok: false,
      error: 'Write a commit message',
    });
    expect(git('log', '--format=%s')).toBe('start');
  });
});
