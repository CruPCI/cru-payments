// Checks that the local test host sends init once the card page frame loads. It runs
// test-host.js in Node with a small stand-in for the DOM, so no browser is needed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { setImmediate } from 'node:timers';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = readFileSync(path.join(here, 'test-host.js'), 'utf8');
const CARD_ORIGIN = 'https://localhost.cru.org:3000';

function fakeElement(fields = {}) {
  const listeners = {};
  return {
    value: '',
    checked: false,
    disabled: false,
    textContent: '',
    style: {},
    children: [],
    listeners,
    ...fields,
    addEventListener(type, listener) {
      (listeners[type] = listeners[type] || []).push(listener);
    },
    fire(type, event = {}) {
      (listeners[type] || []).forEach((listener) => listener(event));
    },
    appendChild(child) {
      this.children.push(child);
    },
  };
}

// Builds the page test-host.js expects, runs the script, and returns its parts.
function loadHost({ fetchResult } = {}) {
  const elements = {
    log: fakeElement(),
    tokenize: fakeElement(),
    savedYear: fakeElement(),
    start: fakeElement(),
    'frame-slot': fakeElement(),
    'clear-log': fakeElement(),
    mode: fakeElement({ value: 'full' }),
    language: fakeElement({ value: 'en' }),
    cvv: fakeElement({ checked: true }),
    numberLocked: fakeElement(),
    lastFour: fakeElement({ value: '1111' }),
    savedMonth: fakeElement({ value: '12' }),
  };
  const frames = [];
  const posted = [];
  const fetched = [];
  const windowListeners = {};
  const document = {
    getElementById: (id) => elements[id] || null,
    createElement: (tag) => {
      assert.equal(tag, 'iframe');
      const frame = fakeElement({
        contentWindow: {
          postMessage: (message, targetOrigin) =>
            posted.push({ message, targetOrigin }),
        },
      });
      frames.push(frame);
      return frame;
    },
  };
  const window = {
    addEventListener(type, listener) {
      (windowListeners[type] = windowListeners[type] || []).push(listener);
    },
    fetch(url) {
      fetched.push(url);
      return Promise.resolve(
        fetchResult || {
          ok: true,
          json: () =>
            Promise.resolve({
              deviceId: 'test-device',
              manifest: 'test-manifest',
            }),
        },
      );
    },
  };
  vm.runInNewContext(SCRIPT, { window, document });
  const message = (data, frame) =>
    (windowListeners.message || []).forEach((listener) =>
      listener({ origin: CARD_ORIGIN, source: frame.contentWindow, data }),
    );
  return { elements, frames, posted, fetched, message };
}

// Lets the fetch promise chain in test-host.js finish.
async function settle() {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
  await new Promise((resolve) => setImmediate(resolve));
}

test('sends init to the card page once its frame loads, without waiting for ready', async () => {
  const host = loadHost();
  host.elements.start.fire('click');
  assert.equal(host.frames.length, 1);
  assert.equal(host.frames[0].src, CARD_ORIGIN + '/card/v1/');
  await settle();
  assert.deepEqual(host.posted, [], 'nothing is sent before the frame loads');

  host.frames[0].fire('load');
  await settle();

  assert.deepEqual(host.fetched.slice(), [
    'https://give-stage2.cru.org/cortex/tsys/manifest',
  ]);
  assert.equal(host.posted.length, 1);
  assert.equal(host.posted[0].targetOrigin, CARD_ORIGIN);
  // The message was made in the script's own realm, so compare a plain copy.
  assert.deepEqual(JSON.parse(JSON.stringify(host.posted[0].message)), {
    v: 1,
    type: 'init',
    mode: 'full',
    language: 'en',
    cvv: true,
    env: 'staging',
    deviceId: 'test-device',
    manifest: 'test-manifest',
  });
  assert.equal(host.elements.tokenize.disabled, false);
});

test('a ready or resize from the page sizes the frame and sends no second init', async () => {
  const host = loadHost();
  host.elements.start.fire('click');
  host.frames[0].fire('load');
  await settle();

  host.message({ v: 1, type: 'ready', height: 180 }, host.frames[0]);
  host.message({ v: 1, type: 'resize', height: 220 }, host.frames[0]);
  await settle();

  assert.equal(host.posted.length, 1);
  assert.equal(host.frames[0].style.height, '220px');
});

test('still sends init when the manifest request fails, for modes that need no TSYS', async () => {
  const host = loadHost({ fetchResult: { ok: false, status: 503 } });
  host.elements.mode.value = 'cvv-only';
  host.elements.start.fire('click');
  host.frames[0].fire('load');
  await settle();

  assert.equal(host.posted.length, 1);
  assert.equal(host.posted[0].message.mode, 'cvv-only');
  assert.equal(host.posted[0].targetOrigin, CARD_ORIGIN);
});

test('logs a received result with the card data hidden and every other field shown', async () => {
  const host = loadHost();
  host.elements.start.fire('click');
  host.frames[0].fire('load');
  await settle();

  const result = {
    v: 1,
    type: 'result',
    id: 1,
    tsepToken: 'aNWEmSu7RRFa1111',
    transactionId: 'TX-ABC',
    maskedCardNumber: '************1111',
    bin: '411111',
    cardType: 'Visa',
    expiryMonth: '07',
    expiryYear: '2031',
    cvv: '9876',
  };
  const before = JSON.stringify(result);
  host.message(result, host.frames[0]);
  host.message({ v: 1, type: 'result', id: 2, cvv: '5432' }, host.frames[0]);

  const log = host.elements.log.textContent;
  assert.doesNotMatch(log, /9876|5432|411111|2031|"07"/);
  for (const field of ['cvv', 'bin', 'expiryMonth', 'expiryYear']) {
    assert.ok(log.includes(`"${field}":"[REDACTED]"`), field);
  }
  for (const field of [
    '"tsepToken":"aNWEmSu7RRFa1111"',
    '"transactionId":"TX-ABC"',
    '"maskedCardNumber":"************1111"',
    '"cardType":"Visa"',
    '"type":"result","id":1',
  ]) {
    assert.ok(log.includes(field), field);
  }
  assert.equal(
    JSON.stringify(result),
    before,
    'the message itself is not changed',
  );
});

test('logs messages with no CVV as they are', async () => {
  const host = loadHost();
  host.elements.start.fire('click');
  host.frames[0].fire('load');
  await settle();

  host.message(
    { v: 1, type: 'error', id: 3, code: 'tokenize-failed' },
    host.frames[0],
  );
  host.message('plain text', host.frames[0]);

  const log = host.elements.log.textContent;
  assert.ok(
    log.includes(
      'received {"v":1,"type":"error","id":3,"code":"tokenize-failed"}',
    ),
  );
  assert.ok(log.includes('received "plain text"'));
  assert.doesNotMatch(log, /REDACTED/);
});
