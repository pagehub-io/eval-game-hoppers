import { defineConfig } from "vite";

// base: "./" keeps asset URLs relative so the app loads correctly no matter
// which host serves it (localhost, host.docker.internal, etc.) and survives
// query-string-only navigations such as /?seed=...&deterministic=1.
export default defineConfig({
  base: "./",
  server: { host: true, port: 8005, strictPort: true },
  preview: { host: true, port: 8005, strictPort: true },
  build: {
    target: "es2020",
    outDir: "dist",
    emptyOutDir: true,
  },
});
