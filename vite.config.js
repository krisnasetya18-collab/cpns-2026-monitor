import { defineConfig } from 'vite';

export default defineConfig({
  // Path relatif supaya build jalan di root (Freebuff Sites) maupun subfolder GitHub Pages.
  base: './',
  build: {
    target: 'es2020',
    assetsInlineLimit: 4096
  }
});
