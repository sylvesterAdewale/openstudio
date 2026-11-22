import { execFile } from 'node:child_process';
import path from 'node:path';

/**
 * Git for the studio's Commit button (decided 2026-11-21): the status of the project's
 * files, and a commit of exactly the files the user confirmed. It never pushes, never
 * amends, and never touches files outside the project folder.
 */

export type GitFile = {
  /** Relative to the repository root, with forward slashes. */
  path: string;
  /** `modified`, `added`, `deleted`, `renamed` or `untracked`. */
  change: 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked';
};
export type GitStatus = { repo: false } | { repo: true; branch: string | null; files: GitFile[] };

function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      ['-c', 'core.quotepath=false', ...args],
      { cwd, maxBuffer: 16 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) =>
        error ? reject(new Error(stderr.trim() || error.message)) : resolve(stdout),
    );
  });
}

async function repoRoot(root: string): Promise<string | null> {
  try {
    return (await git(root, ['rev-parse', '--show-toplevel'])).trim();
  } catch {
    return null;
  }
}

/** The project folder as a pathspec relative to the repository root. */
function scope(top: string, root: string): string {
  const rel = path.relative(top, root).replaceAll('\\', '/');
  return rel === '' ? '.' : rel;
}

const CHANGE: Record<string, GitFile['change']> = {
  M: 'modified',
  T: 'modified',
  A: 'added',
  D: 'deleted',
  R: 'renamed',
  C: 'added',
};

export async function gitStatus(root: string): Promise<GitStatus> {
  const top = await repoRoot(root);
  if (!top) return { repo: false };
  const out = await git(top, [
    'status',
    '--porcelain=v1',
    '-z',
    '--untracked-files=all',
    '--',
    scope(top, path.resolve(root)),
  ]);
  const files: GitFile[] = [];
  const entries = out.split('\0');
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    if (entry.length < 4) continue;
    const xy = entry.slice(0, 2);
    const file = entry.slice(3);
    if (xy[0] === 'R' || xy[0] === 'C') i++; // the original path follows a rename
    const change =
      xy === '??' ? 'untracked' : (CHANGE[xy[1] !== ' ' ? xy[1]! : xy[0]!] ?? 'modified');
    files.push({ path: file, change });
  }
  let branch: string | null = null;
  try {
    branch = (await git(top, ['symbolic-ref', '--short', '-q', 'HEAD'])).trim() || null;
  } catch {
    branch = null;
  }
  return { repo: true, branch, files };
}

/**
 * Commits exactly `files` (as `gitStatus` listed them) with `message`. Files that are no
 * longer changed, or that lie outside the project folder, are refused rather than skipped.
 */
export async function gitCommit(
  root: string,
  message: string,
  files: string[],
): Promise<{ ok: true; hash: string } | { ok: false; error: string }> {
  const text = message.trim();
  if (!text) return { ok: false, error: 'Write a commit message' };
  if (files.length === 0) return { ok: false, error: 'Choose at least one file to commit' };
  const status = await gitStatus(root);
  if (!status.repo) return { ok: false, error: 'This project is not a git repository' };
  const changed = new Set(status.files.map((f) => f.path));
  const stale = files.find((f) => !changed.has(f));
  if (stale) return { ok: false, error: `${stale} has no changes to commit any more` };
  const top = (await repoRoot(root))!;
  try {
    await git(top, ['add', '-A', '--', ...files]);
    await git(top, ['commit', '-m', text, '--', ...files]);
    return { ok: true, hash: (await git(top, ['rev-parse', '--short', 'HEAD'])).trim() };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
