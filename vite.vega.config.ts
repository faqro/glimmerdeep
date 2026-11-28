import { resolve } from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  define: {
    'import.meta.env.VITE_MOBILE': JSON.stringify('false'),
    'import.meta.env.VITE_ANDROID_TV': JSON.stringify('true'),
    'import.meta.env.VITE_VEGA_OS': JSON.stringify('true'),
  },
  build: {
    outDir: 'dist-vega',
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        index: resolve(__dirname, 'index.html'),
      },
    },
  },
  server: {
    port: 5176,
    open: false,
  },
});
