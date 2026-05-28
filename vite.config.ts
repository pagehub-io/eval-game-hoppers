import { defineConfig } from 'vitest/config';

// Relative base so the built asset URLs resolve regardless of the Host header
// (the eval reaches the app via host.docker.internal:8005).
export default defineConfig({
  base: './',
  server: { host: '0.0.0.0', port: 8005, strictPort: true },
  preview: { host: '0.0.0.0', port: 8005, strictPort: true },
  build: { outDir: 'dist', target: 'es2020' },
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts']
  }
});
