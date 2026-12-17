import { existsSync } from 'node:fs';
import { defineConfig } from 'vite';

if (!existsSync(new URL('./content/apartment/flat.json', import.meta.url))) {
  throw new Error('Run npm run assets before starting or building Rage Room.');
}

export default defineConfig({
  base: './',
  build: { target: 'es2022', assetsInlineLimit: 0 },
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
});
