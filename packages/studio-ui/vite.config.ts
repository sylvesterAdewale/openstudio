import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // The engine serves the built studio under this path and proxies everything else to the app.
  base: '/__openstudio/',
  plugins: [react(), tailwindcss()],
  server: { host: '127.0.0.1', port: 5173 },
});
