import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // Library components import `cn` from '@/lib/utils', where a project keeps it; the
  // thumbnails use the library's own copy.
  resolve: {
    alias: {
      '@/lib/utils': fileURLToPath(new URL('../ui/lib/utils.ts', import.meta.url)),
      // next/image needs the Next.js runtime; the thumbnails draw a plain picture.
      'next/image': fileURLToPath(new URL('./src/editor/next-image.tsx', import.meta.url)),
    },
  },
  // The engine serves the built studio under this path and proxies everything else to the app.
  base: '/__openstudio/',
  plugins: [react(), tailwindcss()],
  server: { host: '127.0.0.1', port: 5173 },
});
