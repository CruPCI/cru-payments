// Dev-only (EP-2342): serves the local test host page that plays the app around the card page.
// Plain node:https, no dependencies. It serves only the files listed below, and only to this laptop.
// EP-2343: it also serves the built dist/cru-payments.js, so the page uses the real cardFields helper.
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');

const PORT = 3001;
const ROOT = __dirname;
// The self-signed key and cert webpack-dev-server makes the first time `yarn start:card-page` runs.
const CERT_FILE = path.join(
  __dirname,
  '../../node_modules/.cache/webpack-dev-server/server.pem',
);
// The only files it serves. Anything else, in any spelling or case, is a 404.
// `missing` is the 404 text when a listed file isn't on disk.
const FILES = {
  '/': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/index.html': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/test-host.js': {
    file: 'test-host.js',
    type: 'text/javascript; charset=utf-8',
  },
  '/test-host.css': { file: 'test-host.css', type: 'text/css; charset=utf-8' },
  // The one built file it serves. No other path under dist/ exists here.
  '/cru-payments.js': {
    file: '../../dist/cru-payments.js',
    type: 'text/javascript; charset=utf-8',
    missing: 'Run yarn build first',
  },
};
const HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; connect-src https://give-stage2.cru.org; frame-src https://localhost.cru.org:3000",
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
};

function send(res, status, type, body) {
  if (res.headersSent) {
    res.end();
    return;
  }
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
    pathname = new URL(req.url, 'http://localhost').pathname;
  } catch {
    send(res, 400, 'text/plain; charset=utf-8', 'Bad request');
    return;
  }
  // Own keys only, so a path like /__proto__ is not a match.
  const entry = Object.prototype.hasOwnProperty.call(FILES, pathname)
    ? FILES[pathname]
    : undefined;
  if (!entry) {
    send(res, 404, 'text/plain; charset=utf-8', 'Not found');
    return;
  }

  fs.readFile(path.join(ROOT, entry.file), (err, body) => {
    if (err) {
      send(res, 404, 'text/plain; charset=utf-8', entry.missing || 'Not found');
      return;
    }
    send(res, 200, entry.type, req.method === 'HEAD' ? undefined : body);
  });
}

// Never let one bad request stop the server.
function safeHandle(req, res) {
  try {
    handle(req, res);
  } catch {
    send(res, 500, 'text/plain; charset=utf-8', 'Server error');
  }
}

function listen() {
  let pem;
  try {
    pem = fs.readFileSync(CERT_FILE);
  } catch {
    console.error(
      'No certificate found. Run `yarn start:card-page` once first, then try again.',
    );
    process.exit(1);
  }

  // localhost.cru.org maps to both 127.0.0.1 and ::1 in /etc/hosts, so listen on both, loopback only.
  const loopbacks = ['127.0.0.1', '::1'];
  let listening = 0;
  loopbacks.forEach((host) => {
    const server = https.createServer({ key: pem, cert: pem }, safeHandle);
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
        console.log(`Test host: https://localhost.cru.org:${PORT}/`);
      }
    });
  });
}

// Only `yarn card-page:host` listens; tests require this file for the handler alone.
if (require.main === module) {
  listen();
}

module.exports = { handle: safeHandle };
