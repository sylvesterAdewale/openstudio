/**
 * Short stable ID for a project-relative path, used in `data-os="<fileId>:<start>"`.
 *
 * This is deliberately a small synchronous hash with no dependencies: bundlers load the
 * instrumentation loader with `require()`, which cannot load a module graph that uses
 * top-level await (as the WebAssembly content hash does). 53 bits (cyrb53) keeps
 * collisions out of reach for any real project.
 */
export function fileIdFor(relativePath: string): string {
  const text = relativePath.replaceAll('\\', '/');
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const value = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return value.toString(36).padStart(11, '0');
}
