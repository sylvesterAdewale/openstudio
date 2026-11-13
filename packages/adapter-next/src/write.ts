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
      await rename(temp, full);
    } catch (cause) {
      await rm(temp, { force: true });
      throw cause;
    }
  }
  return { code, contentHash: hashContent(code), inverse };
}
