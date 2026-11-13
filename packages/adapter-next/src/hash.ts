import xxhash from 'xxhash-wasm';

export { fileIdFor } from './file-id.js';

const { h64ToString } = await xxhash();

/** xxhash64 of the file content, as 16 hex characters. Fast enough to run on every op. */
export function hashContent(content: string): string {
  return h64ToString(content);
}
