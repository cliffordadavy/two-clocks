import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Three pages: the app, the card for other websites, and the floating clock.
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        embed: resolve(import.meta.dirname, 'embed.html'),
        float: resolve(import.meta.dirname, 'float.html'),
      },
    },
  },
});
