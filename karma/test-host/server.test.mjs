// Checks the local test host server's file allowlist. It serves the handler that
// server.js exports on a free port, so it never takes the real port 3001.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import process from 'node:process';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const SERVER = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'server.js',
);

let server;
let port;

before(async () => {
  const { handle } = require('./server.js');
  assert.equal(typeof handle, 'function', 'server.js exports no handle');

  server = http.createServer(handle);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

// Sends the request line exactly as written, so paths are not cleaned up first.
function rawGet(path, method = 'GET') {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1');
    let text = '';
    socket.setEncoding('latin1');
    socket.on('connect', () =>
      socket.write(
        `${method} ${path} HTTP/1.1\r\nHost: localhost.cru.org:3001\r\nConnection: close\r\n\r\n`,
      ),
    );
    socket.on('data', (chunk) => (text += chunk));
    socket.on('end', () => {
      const [head, ...rest] = text.split('\r\n\r\n');
      const status = Number(head.split(' ')[1]);
      resolve({ status, head, body: rest.join('\r\n\r\n') });
    });
    socket.on('error', reject);
    // A server that crashed on a request never answers: fail instead of hanging.
    socket.setTimeout(2000, () => {
      socket.destroy();
      reject(new Error(`no answer for ${path}`));
    });
  });
}

test('serves the test host page, its script and its styles', async () => {
  const types = {
    '/': 'text/html; charset=utf-8',
    '/index.html': 'text/html; charset=utf-8',
    '/test-host.js': 'text/javascript; charset=utf-8',
    '/test-host.css': 'text/css; charset=utf-8',
  };
  for (const [path, type] of Object.entries(types)) {
    const response = await rawGet(path);
    assert.equal(response.status, 200, path);
    assert.match(response.head, /Content-Security-Policy:/i, path);
    assert.match(response.head, /X-Content-Type-Options: nosniff/i, path);
    const contentType = response.head.match(/^Content-Type: (.*)$/im);
    assert.equal(contentType && contentType[1], type, path);
  }
});

test('sends the styles file as it is on disk', async () => {
  // http.get undoes chunked encoding, which the raw request leaves in the body.
  const body = await new Promise((resolve, reject) => {
    http
      .get(`http://127.0.0.1:${port}/test-host.css`, (response) => {
        assert.equal(response.statusCode, 200);
        let text = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => (text += chunk));
        response.on('end', () => resolve(text));
      })
      .on('error', reject);
  });
  assert.equal(
    body,
    readFileSync(path.join(path.dirname(SERVER), 'test-host.css'), 'utf8'),
  );
});

test('stays up after bad requests', async () => {
  for (const path of [
    '/index.html%00.js',
    '/index.html%00',
    '/%E0%A4%A',
    '/%',
    '/Server.js',
  ]) {
    await rawGet(path);
  }
  const response = await rawGet('/');
  assert.equal(response.status, 200);
});

test('refuses every other path, in any spelling or case', async () => {
  const refused = [
    '/server.js',
    '/Server.js',
    '/SERVER.JS',
    '/server.test.mjs',
    '/Index.html',
    '/index.html%00',
    '/index.html%00.js',
    '/%00',
    '/test-host.js%2500',
    '/test-host.css%00',
    '/Test-Host.css',
    '/test-host.CSS',
    '/test-host.css/',
    '/../test-host/test-host.css',
    '/../package.json',
    '/%2e%2e/package.json',
    '/%2e%2e%2fpackage.json',
    '/..%2fserver.js',
    '/./server.js',
    '/test-host/server.js',
    '/index.html/',
    '/__proto__',
    '/constructor',
    '/hasOwnProperty',
  ];
  for (const path of refused) {
    const response = await rawGet(path);
    assert.equal(response.status, 404, path);
    assert.doesNotMatch(response.body, /createServer|require\(/, path);
  }
});

test('never serves anything but the three files, even for a host-like path', async () => {
  // //server.js parses as a host called server.js with the path /, so it gets the page.
  const index = await rawGet('/index.html');
  for (const path of [
    '//server.js',
    '//localhost/server.js',
    '//evil.example.com/',
  ]) {
    const response = await rawGet(path);
    if (response.status === 200) {
      assert.equal(response.body, index.body, path);
    } else {
      assert.equal(response.status, 404, path);
    }
  }
});

test('refuses anything but GET and HEAD', async () => {
  const response = await rawGet('/', 'POST');
  assert.equal(response.status, 405);
});

// Stubs https.createServer and hides server.pem in a child node, so nothing listens.
const STUBS = `
const fs = require('node:fs');
const https = require('node:https');
globalThis.made = 0;
https.createServer = () => {
  globalThis.made += 1;
  return { on() {}, listen() {} };
};
const readFileSync = fs.readFileSync;
fs.readFileSync = (file, ...rest) => {
  if (String(file).endsWith('server.pem')) {
    const error = new Error('ENOENT: no such file');
    error.code = 'ENOENT';
    throw error;
  }
  return readFileSync(file, ...rest);
};
`;

test('loading server.js neither listens nor exits, even with no certificate', () => {
  const script =
    STUBS +
    `const loaded = require(${JSON.stringify(SERVER)});
setTimeout(() => process.stdout.write(JSON.stringify({ made: globalThis.made, handle: typeof loaded.handle })), 20);`;
  const child = spawnSync(process.execPath, ['-e', script], {
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), { made: 0, handle: 'function' });
});

test('run directly with no certificate, it says to start the card page first and exits', () => {
  const child = spawnSync(
    process.execPath,
    [
      '--import',
      'data:text/javascript,' +
        encodeURIComponent(
          'const require = (name) => process.getBuiltinModule(name);' + STUBS,
        ),
      SERVER,
    ],
    { encoding: 'utf8', timeout: 5000 },
  );
  assert.equal(child.status, 1);
  assert.match(child.stderr, /yarn start:card-page/);
  assert.doesNotMatch(child.stdout, /Test host:/);
});

// Runs server.js's handler in a child node whose fs.readFile answers for the built file
// from a stand-in, so the test never needs dist/ (CI's test job doesn't build it).
// `built` is the stand-in's text, or null for "not built yet".
function handleWithStubbedDist(paths, built) {
  const script = `
const fs = require('node:fs');
const path = require('node:path');
const realReadFile = fs.readFile;
globalThis.reads = [];
fs.readFile = (file, ...rest) => {
  const done = rest[rest.length - 1];
  globalThis.reads.push(path.relative(${JSON.stringify(path.dirname(SERVER))}, String(file)));
  if (String(file).split(path.sep).join('/').endsWith('dist/cru-payments.js')) {
    const built = ${JSON.stringify(built)};
    if (built === null) {
      const error = new Error('ENOENT: no such file');
      error.code = 'ENOENT';
      return done(error);
    }
    return done(null, Buffer.from(built));
  }
  return realReadFile(file, ...rest);
};
const { handle } = require(${JSON.stringify(SERVER)});
const paths = ${JSON.stringify(paths)};
const out = [];
let left = paths.length;
paths.forEach((url, i) => {
  const res = {
    headersSent: false,
    writeHead(status, headers) { this.status = status; this.headers = headers; this.headersSent = true; },
    end(body) {
      out[i] = { url, status: this.status, type: this.headers && this.headers['Content-Type'], body: body === undefined ? '' : String(body) };
      if (--left === 0) process.stdout.write(JSON.stringify({ out, reads: globalThis.reads }));
    },
  };
  handle({ method: 'GET', url }, res);
});
`;
  const child = spawnSync(process.execPath, ['-e', script], {
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(child.status, 0, child.stderr);
  return JSON.parse(child.stdout);
}

test('serves the built cru-payments.js at /cru-payments.js, and nothing else from dist/', () => {
  const { out, reads } = handleWithStubbedDist(
    [
      '/cru-payments.js',
      '/cru-payments-cc.js',
      '/cru-payments-ba.js',
      '/dist/cru-payments.js',
      '/Cru-Payments.js',
      '/CRU-PAYMENTS.JS',
      '/cru-payments.JS',
      '/cru-payments.js/',
      '/cru-payments.js%00',
      '/cru-payments.js.map',
      '/../../dist/cru-payments.js',
      '/%2e%2e/%2e%2e/dist/cru-payments.js',
      '/..%2f..%2fdist%2fcru-payments.js',
      '/../../package.json',
      '/./cru-payments.js/../../../dist/cru-payments-ba.js',
    ],
    'window.cruPayments = "STAND-IN";',
  );
  const [served, ...refused] = out;
  assert.equal(served.status, 200);
  assert.equal(served.type, 'text/javascript; charset=utf-8');
  assert.equal(served.body, 'window.cruPayments = "STAND-IN";');
  for (const response of refused) {
    assert.equal(response.status, 404, response.url);
    assert.doesNotMatch(response.body, /STAND-IN/, response.url);
  }
  // Only the one built file was ever read.
  assert.deepEqual(
    reads.filter((file) => file.includes('dist')),
    [path.join('..', '..', 'dist', 'cru-payments.js')],
  );
});

test('answers 404 with "Run yarn build first" when cru-payments.js is not built', () => {
  const { out } = handleWithStubbedDist(['/cru-payments.js', '/'], null);
  assert.equal(out[0].status, 404);
  assert.equal(out[0].body, 'Run yarn build first');
  assert.equal(out[1].status, 200, 'the page itself is still served');
});
