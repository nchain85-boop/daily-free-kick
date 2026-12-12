import { defineConfig } from 'vite';

// Relative base so the build works at https://<user>.github.io/daily-free-kick/
// and on any other static host or sub-path.
export default defineConfig({
  base: './',
  build: { target: 'es2020', assetsInlineLimit: 0 },
});
