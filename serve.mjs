// Zero-dependency static file server for the production build (dist/).
// Serves on 0.0.0.0:8005 so the dockerized pagehub-browser can reach it via
// host.docker.internal:8005. No websockets => `networkidle` settles instantly.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize, sep } from 'node:path';

const DIST = join(process.cwd(), 'dist');
const PORT = Number(process.env.PORT) || 8005;
const HOST = '0.0.0.0';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8'
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/' || pathname === '') pathname = '/index.html';

    let filePath = normalize(join(DIST, pathname));
    // Block path traversal outside dist/.
    if (filePath !== DIST && !filePath.startsWith(DIST + sep)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    let body;
    try {
      const s = await stat(filePath);
      if (s.isDirectory()) filePath = join(filePath, 'index.html');
      body = await readFile(filePath);
    } catch {
      // SPA fallback: any unknown path serves index.html (queries live on `/`).
      filePath = join(DIST, 'index.html');
      body = await readFile(filePath);
    }

    res.writeHead(200, {
      'Content-Type': TYPES[extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(body);
  } catch {
    res.writeHead(500);
    res.end('Server error');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`eval-game-hoppers serving dist/ on http://${HOST}:${PORT}`);
});
