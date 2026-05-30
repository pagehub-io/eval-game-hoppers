import { defineConfig } from "vite";

// Pure-frontend build. The eval reaches the app through pagehub-browser at
// http://host.docker.internal:8005, so dev + preview servers must bind on all
// interfaces and accept any Host header.
export default defineConfig({
  base: "./",
  server: {
    host: "0.0.0.0",
    port: 8005,
    strictPort: true,
    allowedHosts: true,
  },
  preview: {
    host: "0.0.0.0",
    port: 8005,
    strictPort: true,
    allowedHosts: true,
  },
  test: {
    globals: true,
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
