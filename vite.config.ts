import { defineConfig } from 'vite';

// The eval grader calls us through pagehub-browser, which runs in a
// docker container and addresses us via `host.docker.internal:8005`.
// Vite 5's preview server rejects any Host header it doesn't recognize
// (DNS-rebinding mitigation) and returns 403. `allowedHosts: true`
// disables that check, which is safe here: this is a local-dev eval
// surface, never exposed to the public internet.
export default defineConfig({
  server: {
    host: '0.0.0.0',
    port: 8005,
    strictPort: true,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 8005,
    strictPort: true,
    allowedHosts: true,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.ts'],
  },
});
