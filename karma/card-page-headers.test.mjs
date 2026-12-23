// Starts the local card page server and checks the security headers it really sends
// for /card/v1/. Karma runs in the browser and can't read response headers, so this
// runs in Node (`node --test`, from `yarn test`).
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import process from 'node:process';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webpackCli = path.join(root, 'node_modules/webpack-cli/bin/cli.js');
const START_TIMEOUT_MS = 60000;

const EXPECTED_CSP = {
  'default-src': ["'none'"],
  'script-src': ["'self'", "'unsafe-eval'"],
  'connect-src': [
    'https://gateway.transit-pass.com',
    'https://stagegw.transnox.com',
  ],
  'style-src': ["'self'"],
  'font-src': ["'self'"],
  'frame-ancestors': [
    'https://localhost.cru.org:9000',
    'https://localhost.cru.org:3001',
  ],
  'base-uri': ["'none'"],
  'form-action': ["'none'"],
};

// A port nothing is using now (not 3000, which `yarn start` may hold).
function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

// One request to the local server. The server uses webpack-dev-server's self-signed
// certificate, so only this request skips the certificate check.
function get(port, pathname, keepBody = false) {
  return new Promise((resolve, reject) => {
    const request = https.request(
      {
        host: '127.0.0.1',
        port,
        path: pathname,
        method: 'GET',
        // CI has no /etc/hosts entry, and allowedHosts needs this name.
        headers: { Host: 'localhost.cru.org' },
        servername: 'localhost.cru.org',
        rejectUnauthorized: false,
        agent: false,
      },
      (response) => {
        const chunks = [];
        response.on('data', (chunk) => {
          if (keepBody) {
            chunks.push(chunk);
          }
        });
        response.on('end', () =>
          resolve({
            status: response.statusCode,
            headers: response.headers,
            body: Buffer.concat(chunks),
          }),
        );
      },
    );
    request.on('error', reject);
    request.end();
  });
}

function parseCsp(csp) {
  const directives = {};
  csp
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .forEach((part) => {
      const [name, ...values] = part.split(/\s+/);
      assert.equal(directives[name], undefined, `${name} appears twice`);
      directives[name] = values;
    });
  return directives;
}

let server;
let port;
let output = '';
let response;

before(async () => {
  port = await freePort();
  server = spawn(
    process.execPath,
    [
      webpackCli,
      'serve',
      '--config',
      'webpack.card-page.config.js',
      '--port',
      String(port),
    ],
    { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  server.stdout.on('data', (chunk) => (output += chunk));
  server.stderr.on('data', (chunk) => (output += chunk));

  const deadline = Date.now() + START_TIMEOUT_MS;
  while (!response) {
    if (server.exitCode !== null) {
      throw new Error(`card page server stopped:\n${output}`);
    }
    try {
      response = await get(port, '/card/v1/');
    } catch (error) {
      if (Date.now() > deadline) {
        throw new Error(`card page server did not start:\n${output}`, {
          cause: error,
        });
      }
      await delay(250);
    }
  }
});

after(async () => {
  if (server && server.exitCode === null) {
    const exited = new Promise((resolve) => server.once('exit', resolve));
    server.kill('SIGTERM');
    await exited;
  }
});

test('serves the card page', () => {
  assert.equal(response.status, 200);
  assert.match(String(response.headers['content-type']), /^text\/html/);
});

test('sends the Content-Security-Policy, with frame-ancestors and only TSYS to connect to', () => {
  const csp = response.headers['content-security-policy'];
  assert.equal(typeof csp, 'string', 'Content-Security-Policy is missing');
  assert.deepEqual(parseCsp(csp), EXPECTED_CSP);
  assert.doesNotMatch(csp, /give-stage2\.cru\.org/);
  assert.doesNotMatch(csp, /'unsafe-inline'|\*|data:/);
});

test('sends Referrer-Policy: strict-origin-when-cross-origin', () => {
  assert.equal(
    response.headers['referrer-policy'],
    'strict-origin-when-cross-origin',
  );
});

test('sends X-Content-Type-Options: nosniff', () => {
  assert.equal(response.headers['x-content-type-options'], 'nosniff');
});

test('does not send X-Frame-Options, which would stop the app showing the page', () => {
  assert.equal(response.headers['x-frame-options'], undefined);
});

// Criterion 14 (EP-2343): the page loads Give's font only from its own site.
test("allows fonts only from the page's own site: font-src is exactly 'self'", () => {
  const directives = parseCsp(response.headers['content-security-policy']);
  assert.deepEqual(directives['font-src'], ["'self'"]);
});

const FONT_PATH = '/card/v1/fonts/inter-latin-wght-normal.woff2';
const PUBLIC = path.join(root, 'src/card-page/public');

test("serves Give's font from the page's own site, byte for byte", async () => {
  const font = await get(port, FONT_PATH, true);
  assert.equal(font.status, 200);
  assert.deepEqual(
    font.body,
    readFileSync(path.join(PUBLIC, 'fonts/inter-latin-wght-normal.woff2')),
  );
});

test('the page and its styles point at the font by a same-site path only', () => {
  const css = readFileSync(path.join(PUBLIC, 'card-page.css'), 'utf8');
  const html = readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
  const cssUrls = [...css.matchAll(/url\(\s*['"]?([^'")]+)/g)].map((m) => m[1]);
  assert.deepEqual(cssUrls, [FONT_PATH]);
  const fontLinks = [...html.matchAll(/<link\b[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => /\bas="font"/.test(tag));
  assert.equal(fontLinks.length, 1);
  assert.match(fontLinks[0], new RegExp('href="' + FONT_PATH + '"'));
  assert.doesNotMatch(css + html, /fonts\.googleapis|fonts\.gstatic|@import/);
});

// EP-2343: the card page bundle must not carry the app-side cardFields helper.
test('the card page script does not include the cardFields helper', async () => {
  const script = await get(port, '/card/v1/card-page.js', true);
  assert.equal(script.status, 200);
  const text = script.body.toString('utf8');
  // Development mode keys each module by its path, like "./src/card-page/form.ts".
  const modules = [...text.matchAll(/"\.\/src\/[^"]+\.ts"/g)].map((m) => m[0]);
  assert.ok(modules.includes('"./src/card-page/card-page.ts"'), 'module ids');
  assert.deepEqual(
    modules.filter((id) => /card-fields|credit-card\/credit-card\.ts/.test(id)),
    [],
  );
  assert.doesNotMatch(text, /cardFields/);
});
