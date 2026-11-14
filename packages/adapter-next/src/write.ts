import { randomBytes } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { applySplices, reject, type Rejection, type Splice } from '@openstudio/core';
import { hashContent } from './hash.js';
import { parseSource } from './parse.js';

export type Committed = {
  code: string;
  /** Hash of what is now on disk. The watcher uses it to ignore the engine's own write. */
  contentHash: string;
  /** Applying these to the new content restores the old bytes. */
  inverse: Splice[];
};

/** Resolves a project-relative path, refusing anything a write must never touch. */
export function resolveWritable(root: string, relativePath: string): string | Rejection {
  const full = path.resolve(root, relativePath);
  const rel = path.relative(path.resolve(root), full);
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) {
    return reject('outside-root', `${relativePath} is outside the project`);
  }
  const parts = rel.split(path.sep);
  if (parts.includes('node_modules') || parts.includes('.git')) {
    return reject('outside-root', `${relativePath} is in a folder OpenStudio never writes to`);
  }
  return full;
}

const BUSY = new Set(['EPERM', 'EBUSY', 'EACCES']);

/**
 * Renames `from` over `to`, retrying while the target is briefly locked.
 *
 * On Windows a rename fails with EPERM (or EBUSY / EACCES) while any other process has the
 * target open, and a dev server's watcher or a code editor opens the file the moment it
 * changes. The lock lasts milliseconds, so a few spaced retries make the write reliable.
 * Any other error, or a lock that outlasts the retries, is thrown.
 */
export async function renameWithRetry(
  from: string,
  to: string,
  doRename: (from: string, to: string) => Promise<void> = rename,
  attempts = 12,
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await doRename(from, to);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (attempt >= attempts || !code || !BUSY.has(code)) throw error;
      // 10, 20, 30… ms: about 0.7 s in total before giving up.
      await new Promise((resolve) => setTimeout(resolve, attempt * 10));
    }
  }
}

/**
 * The only way splices reach disk. In order: the path is checked, the file on disk must
 * still be the version the splices were computed against, the result must parse, and the
 * write is atomic (temp file next to the original, then rename).
 */
export async function commitSplices(
  root: string,
  relativePath: string,
  expectedHash: string,
  splices: readonly Splice[],
): Promise<Committed | Rejection> {
  const full = resolveWritable(root, relativePath);
  if (typeof full !== 'string') return full;

  const current = await readFile(full, 'utf8');
  if (hashContent(current) !== expectedHash) {
    return reject('stale-target', 'File changed, select again');
  }

  const { code, inverse } = applySplices(current, splices);
  const error = parseSource(relativePath, code).syntaxError;
  if (error) return reject('would-not-parse', `The edit would break the file: ${error}`);

  if (code !== current) {
    const temp = `${full}.${randomBytes(6).toString('hex')}.tmp`;
    try {
      await writeFile(temp, code, 'utf8');
      await renameWithRetry(temp, full);
    } catch (cause) {
      await rm(temp, { force: true });
      throw cause;
    }
  }
  return { code, contentHash: hashContent(code), inverse };
}
