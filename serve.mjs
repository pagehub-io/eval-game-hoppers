// Minimal dependency-free static file server for the production build in dist/.
// Binds 0.0.0.0:8005 so a containerized browser can reach it via
// host.docker.internal:8005. No host-header checks, no websockets, so a page
// load reaches "networkidle" quickly and deterministically.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, normalize, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "dist");
const PORT = Number(process.env.PORT) || 8005;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".map": "application/json; charset=utf-8",
};

const server = createServer(async (req, res) => {
  try {
    // Drop the query string; the SPA reads it client-side via location.search.
    const rawPath = decodeURIComponent((req.url || "/").split("?")[0]);

    // Readiness probe used by the benchmark runner before it starts grading.
    if (rawPath === "/health" || rawPath === "/healthz") {
      res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ status: "ok", service: "eval-game-hoppers" }));
      return;
    }
    let rel = normalize(rawPath).replace(/^(\.\.[/\\])+/, "");
    if (rel === "/" || rel.endsWith("/")) rel += "index.html";

    let filePath = join(ROOT, rel);
    if (!filePath.startsWith(ROOT)) {
      res.writeHead(403);
      res.end("forbidden");
      return;
    }

    let info;
    try {
      info = await stat(filePath);
    } catch {
      // Unknown path -> serve the app shell (single page, query-driven state).
      filePath = join(ROOT, "index.html");
    }
    if (info && info.isDirectory()) filePath = join(filePath, "index.html");

    const body = await readFile(filePath);
    const type = MIME[extname(filePath)] || "application/octet-stream";
    res.writeHead(200, {
      "content-type": type,
      "cache-control": "no-cache",
    });
    res.end(body);
  } catch (err) {
    res.writeHead(500);
    res.end("server error: " + (err && err.message ? err.message : String(err)));
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`eval-game-hoppers serving ${ROOT} on http://0.0.0.0:${PORT}`);
});
