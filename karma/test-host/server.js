// Dev-only (EP-2342): serves the local test host page that plays the app around the card page.
// Plain node:http, no dependencies. It serves only files in this folder, and only to this laptop.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = 3001;
const ROOT = __dirname;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};
const HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; connect-src https://give-stage2.cru.org; frame-src https://localhost.cru.org:3000",
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
};

function send(res, status, type, body) {
  res.writeHead(status, { ...HEADERS, 'Content-Type': type });
  res.end(body);
}

function handle(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(res, 405, 'text/plain; charset=utf-8', 'Method not allowed');
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(
      new URL(req.url, 'http://localhost').pathname,
    );
  } catch {
    send(res, 400, 'text/plain; charset=utf-8', 'Bad request');
    return;
  }
  if (pathname === '/') {
    pathname = '/index.html';
  }

  // Refuse anything that resolves outside this folder (for example ../ or an encoded %2e%2e).
  const file = path.resolve(ROOT, '.' + pathname);
  const type = TYPES[path.extname(file)];
  if (!file.startsWith(ROOT + path.sep) || !type || file === __filename) {
    send(res, 404, 'text/plain; charset=utf-8', 'Not found');
    return;
  }

  fs.readFile(file, (err, body) => {
    if (err) {
      send(res, 404, 'text/plain; charset=utf-8', 'Not found');
      return;
    }
    send(res, 200, type, req.method === 'HEAD' ? undefined : body);
  });
}

// localhost.cru.org maps to both 127.0.0.1 and ::1 in /etc/hosts, so listen on both, loopback only.
const loopbacks = ['127.0.0.1', '::1'];
let listening = 0;
loopbacks.forEach((host) => {
  const server = http.createServer(handle);
  server.on('error', (err) => {
    if (host === '::1' && err.code === 'EADDRNOTAVAIL') {
      return; // No IPv6 loopback on this machine; 127.0.0.1 is enough.
    }
    console.error(
      `Test host could not listen on ${host}:${PORT}: ${err.message}`,
    );
    process.exit(1);
  });
  server.listen(PORT, host, () => {
    listening += 1;
    if (listening === 1) {
      console.log(`Test host: http://localhost.cru.org:${PORT}/`);
    }
  });
});
