import { describe, expect, it } from 'vitest';
import { renameWithRetry } from '../src/write.js';

/**
 * Regression: on Windows the atomic rename failed with EPERM while Next's watcher had the
 * file open, so roughly one edit or undo in twenty was refused. Seen in `pnpm test:studio`
 * as "Engine error: EPERM: operation not permitted, rename …page.tsx.<id>.tmp".
 */
const failing = (code: string, times: number) => {
  let calls = 0;
  const fn = async () => {
    calls++;
    if (calls <= times) throw Object.assign(new Error(`${code}: locked`), { code });
  };
  return { fn, calls: () => calls };
};

describe('renameWithRetry', () => {
  it('retries while the target is briefly locked, then succeeds', async () => {
    for (const code of ['EPERM', 'EBUSY', 'EACCES']) {
      const rename = failing(code, 3);
      await renameWithRetry('a.tmp', 'a', rename.fn);
      expect(rename.calls(), code).toBe(4);
    }
  });

  it('gives up when the lock outlasts the retries', async () => {
    const rename = failing('EPERM', 99);
    await expect(renameWithRetry('a.tmp', 'a', rename.fn, 3)).rejects.toThrow('EPERM');
    expect(rename.calls()).toBe(3);
  });

  it('does not retry other errors', async () => {
    const rename = failing('ENOENT', 99);
    await expect(renameWithRetry('a.tmp', 'a', rename.fn)).rejects.toThrow('ENOENT');
    expect(rename.calls()).toBe(1);
  });
});
