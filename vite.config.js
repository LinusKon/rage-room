import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { prepareApartment } from './scripts/prepare.mjs';

if (!existsSync(new URL('./content/apartment/flat.json', import.meta.url))) {
  throw new Error('Run npm run assets before starting or building Rage Room.');
}

export default defineConfig(({ isPreview }) => {
  if (!isPreview) {
    prepareApartment(
      fileURLToPath(new URL('./content/apartment/', import.meta.url)),
      fileURLToPath(new URL('./packed/', import.meta.url)),
    );
  }
  return {
    base: './',
    build: { target: 'es2022', assetsInlineLimit: 0 },
    server: { host: '127.0.0.1' },
    preview: { host: '127.0.0.1' },
  };
});
