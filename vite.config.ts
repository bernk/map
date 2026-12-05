/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { serviceWorker } from './build/serviceWorker.ts';

export default defineConfig({
  // Relative asset paths, so the build works from any subpath (e.g. GitHub Pages at /waymark/).
  base: './',
  plugins: [react(), serviceWorker()],
  server: { host: true },
  // Unit tests live beside the code; e2e/ holds Playwright tests, run by `npm run e2e`.
  test: { include: ['src/**/*.test.ts'] },
});
