import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { MOTION_PROVIDER_SOURCE } from '@openstudio/engine';
import { newConfig } from '@openstudio/next';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { firstCommit, packageManager, packageName, scaffold, whyNot } from '../src/create.js';

let root: string;
let site: string;
const read = (file: string) => readFile(path.join(site, file), 'utf8');
const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: site, stdio: 'pipe', encoding: 'utf8' });
const GIT_ENV = [
  'GIT_AUTHOR_NAME',
  'GIT_AUTHOR_EMAIL',
  'GIT_COMMITTER_NAME',
  'GIT_COMMITTER_EMAIL',
];

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'create-openstudio-'));
  site = path.join(root, 'My Site');
  for (const name of GIT_ENV) process.env[name] = 'test@example.com';
});
afterEach(async () => {
  for (const name of GIT_ENV) delete process.env[name];
  await rm(root, { recursive: true, force: true });
});

describe('create-openstudio', () => {
  it('uses the package manager it was started with', () => {
    expect(packageManager('pnpm/10.34.9 npm/? node/v22 win32 x64')).toBe('pnpm');
    expect(packageManager('yarn/4.1.0 npm/? node/v22')).toBe('yarn');
    expect(packageManager('bun/1.2.0')).toBe('bun');
    expect(packageManager('something-else/1')).toBe('npm');
  });

  it('turns a folder name into a package name', () => {
    expect(packageName('My Site')).toBe('my-site');
    expect(packageName('.hidden_')).toBe('hidden');
    expect(packageName('日本')).toBe('my-site');
  });

  it('copies the template and leaves no placeholder behind', async () => {
    await scaffold(site, '1.2.3');
    const manifest = JSON.parse(await read('package.json'));
    expect(manifest.name).toBe('my-site');
    expect(manifest.devDependencies).toMatchObject({
      openstudio: '1.2.3',
      '@openstudio/next': '1.2.3',
    });
    expect(await read('.gitignore')).toContain('node_modules');
    for (const entry of await readdir(site, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      expect(entry.name).not.toBe('_gitignore');
      const text = await readFile(path.join(entry.parentPath, entry.name), 'utf8');
      expect(text, entry.name).not.toMatch(/\{\{\w+\}\}/);
    }
  });

  it('holds the same wiring that `openstudio init` writes', async () => {
    await scaffold(site, '1.2.3');
    expect(await read('next.config.ts')).toBe(newConfig(true).code);
    expect(await read('components/openstudio/motion-provider.tsx')).toBe(MOTION_PROVIDER_SOURCE);
  });

  it('refuses a folder that has something in it', async () => {
    expect(await whyNot(site)).toBeUndefined();
    await mkdir(site);
    expect(await whyNot(site)).toBeUndefined();
    await writeFile(path.join(site, 'notes.txt'), '');
    expect(await whyNot(site)).toContain('notes.txt');
  });

  it('makes one commit and leaves a clean tree', async () => {
    await scaffold(site, '1.2.3');
    expect(firstCommit(site)).toBeUndefined();
    expect(git('log', '--format=%s').trim()).toBe('Start the site with OpenStudio');
    expect(git('status', '--porcelain')).toBe('');
  });

  it('commits nothing inside someone’s repository', async () => {
    execFileSync('git', ['init'], { cwd: root, stdio: 'pipe' });
    await scaffold(site, '1.2.3');
    expect(firstCommit(site)).toContain('inside a Git repository');
    expect(() => git('log')).toThrow();
  });
});
