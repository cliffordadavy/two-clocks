import { defineConfig, type Plugin } from 'vite';
import { resolve } from 'node:path';

// /guide opens the guide page, as vercel.json does on the live site.
const guideRoute = (): Plugin => {
  const rewrite = (req: { url?: string }, _res: unknown, next: () => void) => {
    if (req.url === '/guide' || req.url?.startsWith('/guide?')) req.url = req.url.replace('/guide', '/guide.html');
    next();
  };
  return { name: 'guide-route', configureServer: (s) => { s.middlewares.use(rewrite); }, configurePreviewServer: (s) => { s.middlewares.use(rewrite); } };
};

// Four pages: the app, the guide, the card for other websites, and the floating clock.
export default defineConfig({
  plugins: [guideRoute()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        guide: resolve(import.meta.dirname, 'guide.html'),
        embed: resolve(import.meta.dirname, 'embed.html'),
        float: resolve(import.meta.dirname, 'float.html'),
      },
    },
  },
});
