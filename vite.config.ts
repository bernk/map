import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { serviceWorker } from './build/serviceWorker';

export default defineConfig({
  // Relative asset paths, so the build works from any subpath (e.g. GitHub Pages at /waymark/).
  base: './',
  plugins: [react(), serviceWorker()],
  server: { host: true },
});
