import { defineConfig } from 'vite';

export default defineConfig({
  // Path relatif supaya build jalan di root (Freebuff Sites) maupun subfolder GitHub Pages.
  base: './',
  // Waktu build = waktu terakhir data dicek otomatis oleh workflow, supaya bisa dibedakan
  // dari waktu terakhir isi data berubah (generatedAt).
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toISOString())
  },
  build: {
    target: 'es2020',
    assetsInlineLimit: 4096
  }
});
