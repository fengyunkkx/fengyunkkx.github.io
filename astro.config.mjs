import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwind from '@tailwindcss/vite';
import redirects from './src/data/post-redirects.json' with { type: 'json' };

export default defineConfig({
  site: 'https://ifoxfactory.com',
  output: 'static',
  redirects,
  trailingSlash: 'ignore',
  integrations: [react()],
  devToolbar: { enabled: false },
  vite: {
    plugins: [tailwind()],
    ssr: { noExternal: ['@gravity-ui/icons'] },
  },
});
