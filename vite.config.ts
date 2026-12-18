import { defineConfig } from 'vite';
import { pwa } from './build/pwa-plugin';

// Relative base, so the same build works at "/", /magnet-io/ (GitHub Pages) and /play/magnet-io/.
export default defineConfig({
  base: process.env.BASE_PATH || './',
  plugins: [pwa('magnet-io')],
  server: { host: '127.0.0.1', port: 5671, strictPort: true },
  preview: { host: '127.0.0.1', port: 5672, strictPort: true },
});
