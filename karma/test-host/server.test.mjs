// Checks the local test host server's file allowlist. It loads server.js with
// http.createServer swapped for a stand-in that keeps the request handler, then
// serves that handler on a free port, so it never takes the real port 3001.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import http from 'node:http';
import net from 'node:net';
import { after, before, test } from 'node:test';

const require = createRequire(import.meta.url);

let server;
let port;

before(async () => {
  const realCreateServer = http.createServer;
  let handler;
  http.createServer = (requestHandler) => {
    handler = handler || requestHandler;
    // Never listens: the test serves the handler itself.
    return { on() {}, listen() {} };
  };
  try {
    require('./server.js');
  } finally {
    http.createServer = realCreateServer;
  }
  assert.equal(typeof handler, 'function', 'server.js made no request handler');

  server = http.createServer(handler);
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

test('serves the test host page and its script', async () => {
  for (const path of ['/', '/index.html', '/test-host.js']) {
    const response = await rawGet(path);
    assert.equal(response.status, 200, path);
    assert.match(response.head, /Content-Security-Policy:/i, path);
    assert.match(response.head, /X-Content-Type-Options: nosniff/i, path);
  }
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

test('never serves anything but the two files, even for a host-like path', async () => {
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
