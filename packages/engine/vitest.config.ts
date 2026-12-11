import { defineConfig } from 'vitest/config';

// The engine's tests write real projects, run Prettier and spawn git: seconds each, and
// more on a busy machine (several timed out at the 5 s default when every package's tests
// ran at once). A slow machine is not a failure; a hang still is.
export default defineConfig({
  test: { testTimeout: 30_000, hookTimeout: 30_000 },
});
