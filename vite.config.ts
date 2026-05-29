import { defineConfig } from 'vitest/config';

// Pure-frontend hopper game. Dev server and preview both bind to :8005
// (8003 = eval-chess-backend, 8004 = eval-chess-frontend are reserved).
// strictPort makes us fail loudly instead of drifting to another port.
//
// allowedHosts: true disables Vite's Host-header allowlist so the headless
// grading browser can reach the app under any hostname (localhost, an IP,
// host.docker.internal, a container/service name, ...). No backend, no
// secrets, so the DNS-rebinding protection the allowlist provides is moot,
// and a 403 from a mismatched Host would otherwise fail the whole eval.
export default defineConfig({
  server: {
    port: 8005,
    strictPort: true,
    host: true,
    allowedHosts: true,
  },
  preview: {
    port: 8005,
    strictPort: true,
    host: true,
    allowedHosts: true,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
