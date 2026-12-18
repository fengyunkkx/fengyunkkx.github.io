import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwind from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://ifoxfactory.com',
  output: 'static',
  trailingSlash: 'ignore',
  integrations: [react()],
  devToolbar: { enabled: false },
  vite: {
    plugins: [tailwind()],
    ssr: { noExternal: ['@gravity-ui/icons'] },
  },
});
