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

const TAGS = ['li', 'details', 'summary', 'span', 'pre', 'iframe'];

// A small stand-in for a DOM element: enough for test-host.js to build the log
// rows and the frame. textContent reads the text of every child, and setting it
// drops the children, as in a browser.
function fakeElement(fields = {}) {
  const listeners = {};
  let ownText = '';
  return {
    value: '',
    checked: false,
    disabled: false,
    hidden: false,
    className: '',
    style: {},
    children: [],
    listeners,
    ...fields,
    get textContent() {
      return ownText + this.children.map((child) => child.textContent).join('');
    },
    set textContent(text) {
      ownText = String(text);
      this.children = [];
    },
    get firstChild() {
      return this.children[0] || null;
    },
    addEventListener(type, listener) {
      (listeners[type] = listeners[type] || []).push(listener);
    },
    fire(type, event = {}) {
      (listeners[type] || []).forEach((listener) => listener(event));
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    insertBefore(child, reference) {
      const at = reference === null ? -1 : this.children.indexOf(reference);
      assert.ok(reference === null || at >= 0, 'reference is not a child');
      if (at < 0) {
        this.children.push(child);
      } else {
        this.children.splice(at, 0, child);
      }
      return child;
    },
  };
}

// Builds the page test-host.js expects, runs the script, and returns its parts.
function loadHost({ fetchResult, mode = 'full', editHidden = true } = {}) {
  const elements = {
    log: fakeElement(),
    tokenize: fakeElement(),
    savedYear: fakeElement(),
    start: fakeElement(),
    'frame-slot': fakeElement(),
    'clear-log': fakeElement(),
    'edit-options': fakeElement({ hidden: editHidden }),
    'cvv-option': fakeElement({ hidden: !editHidden }),
    'mode-help': fakeElement(),
    mode: fakeElement({ value: mode }),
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
      assert.ok(TAGS.includes(tag), 'unexpected element ' + tag);
      const element = fakeElement({ tagName: tag.toUpperCase() });
      if (tag === 'iframe') {
        element.contentWindow = {
          postMessage: (message, targetOrigin) =>
            posted.push({ message, targetOrigin }),
        };
        frames.push(element);
      }
      return element;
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

// Reads the log back: one entry per row, newest first, as the page shows it.
function rows(host) {
  return host.elements.log.children.map((row) => {
    assert.equal(row.tagName, 'LI');
    const [details] = row.children;
    assert.equal(details.tagName, 'DETAILS');
    const [summary, full] = details.children;
    assert.equal(summary.tagName, 'SUMMARY');
    assert.equal(full.tagName, 'PRE');
    const cells = {};
    for (const span of summary.children) {
      assert.equal(span.tagName, 'SPAN');
      cells[span.className] = span.textContent;
    }
    assert.deepEqual(Object.keys(cells), ['time', 'dir', 'summary', 'type']);
    return {
      className: row.className,
      classes: row.className.split(' ').filter(Boolean),
      ...cells,
      full: full.textContent,
      text: row.textContent,
    };
  });
}

async function startedHost(options) {
  const host = loadHost(options);
  host.elements.start.fire('click');
  host.frames[0].fire('load');
  await settle();
  return host;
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

test('sends cvv true in cvv-only mode even when the hidden security code box is unchecked', async () => {
  const host = loadHost();
  host.elements.cvv.checked = false;
  host.elements.mode.value = 'cvv-only';
  host.elements.mode.fire('change');
  host.elements.start.fire('click');
  host.frames[0].fire('load');
  await settle();

  assert.equal(host.posted.length, 1);
  assert.equal(host.posted[0].message.mode, 'cvv-only');
  assert.equal(host.posted[0].message.cvv, true);
});

test('sends cvv false in full mode when the security code box is unchecked', async () => {
  const host = loadHost();
  host.elements.cvv.checked = false;
  host.elements.start.fire('click');
  host.frames[0].fire('load');
  await settle();

  assert.equal(host.posted.length, 1);
  assert.equal(host.posted[0].message.mode, 'full');
  assert.equal(host.posted[0].message.cvv, false);
});

test('logs a received result with the card data hidden and every other field shown', async () => {
  const host = await startedHost();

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

  // Every bit of text in the log: summary cells and the full message.
  const log = host.elements.log.textContent;
  assert.doesNotMatch(log, /9876|5432|411111|2031|"07"/);
  const [second, first] = rows(host);
  for (const field of ['cvv', 'bin', 'expiryMonth', 'expiryYear']) {
    assert.equal(JSON.parse(first.full)[field], '[REDACTED]', field);
  }
  assert.deepEqual(JSON.parse(second.full), {
    v: 1,
    type: 'result',
    id: 2,
    cvv: '[REDACTED]',
  });
  assert.deepEqual(JSON.parse(first.full), {
    ...result,
    cvv: '[REDACTED]',
    bin: '[REDACTED]',
    expiryMonth: '[REDACTED]',
    expiryYear: '[REDACTED]',
  });
  for (const field of [
    '"tsepToken": "aNWEmSu7RRFa1111"',
    '"transactionId": "TX-ABC"',
    '"maskedCardNumber": "************1111"',
    '"cardType": "Visa"',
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
  const host = await startedHost();

  host.message(
    { v: 1, type: 'error', id: 3, code: 'tokenize-failed' },
    host.frames[0],
  );
  host.message('plain text', host.frames[0]);

  const [text, error] = rows(host);
  assert.deepEqual(JSON.parse(error.full), {
    v: 1,
    type: 'error',
    id: 3,
    code: 'tokenize-failed',
  });
  assert.ok(error.classes.includes('received'));
  assert.equal(text.full, '"plain text"');
  assert.equal(text.summary, '"plain text"');
  assert.ok(text.classes.includes('received'));
  assert.doesNotMatch(host.elements.log.textContent, /REDACTED/);
});

test('puts the newest message at the top of the log', async () => {
  const host = await startedHost();
  host.message({ v: 1, type: 'ready', height: 180 }, host.frames[0]);
  host.message({ v: 1, type: 'resize', height: 220 }, host.frames[0]);

  // Start note, then the init sent on load, then ready, then resize.
  assert.deepEqual(
    rows(host).map((row) => row.type),
    ['resize', 'ready', 'init', 'note'],
  );
});

test('marks each row with where it came from and an ok or bad tone', async () => {
  const host = await startedHost({ fetchResult: { ok: false, status: 503 } });
  host.message({ v: 1, type: 'change', valid: false }, host.frames[0]);
  host.message({ v: 1, type: 'result', id: 1 }, host.frames[0]);
  host.message(
    { v: 1, type: 'error', id: 2, code: 'tokenize-failed' },
    host.frames[0],
  );

  // The failed manifest leaves a second host note, before init.
  assert.deepEqual(
    rows(host).map((row) => [row.type, row.className, row.dir]),
    [
      ['error', 'received bad', 'Page → app'],
      ['result', 'received ok', 'Page → app'],
      ['change', 'received', 'Page → app'],
      ['init', 'sent', 'App → page'],
      ['note', 'host bad', 'Test page'],
      ['note', 'host', 'Test page'],
    ],
  );
});

test('sums up each message in a plain sentence', async () => {
  const host = loadHost({ mode: 'edit' });
  host.elements.language.value = 'es';
  host.elements.cvv.checked = false;
  host.elements.numberLocked.checked = true;
  host.elements.start.fire('click');
  host.frames[0].fire('load');
  await settle();
  host.elements.tokenize.fire('click');
  host.elements.tokenize.fire('click');

  const messages = [
    { v: 1, type: 'ready', height: 146 },
    { v: 1, type: 'resize', height: 288 },
    { v: 1, type: 'change', valid: true, brand: 'Visa' },
    {
      v: 1,
      type: 'change',
      valid: false,
      brand: 'Visa',
      errors: { cardNumber: 'bad', cvv: 'bad' },
    },
    {
      v: 1,
      type: 'change',
      valid: false,
      errors: { expiryMonth: 'bad', expiryYear: 'bad', other: 'bad' },
    },
    { v: 1, type: 'change', valid: false },
    {
      v: 1,
      type: 'result',
      id: 2,
      tsepToken: 'aNWEmSu7RRFa1111',
      maskedCardNumber: '************1111',
    },
    { v: 1, type: 'result', id: 3, tsepToken: 'aNWEmSu7RRFa1111' },
    { v: 1, type: 'result', id: 2, unchanged: true },
    { v: 1, type: 'result', id: 5 },
    { v: 1, type: 'error', id: 1, code: 'invalid' },
    { v: 1, type: 'error', id: 2, code: 'tokenize-failed' },
    { v: 1, type: 'error', code: 'bad-init' },
    { v: 1, type: 'error', id: 4, code: 'odd-code' },
    { v: 1, type: 'error', code: 'odd-code' },
    { v: 1, type: 'error', id: 7 },
    { v: 1, type: 'error' },
  ];
  messages.forEach((data) => host.message(data, host.frames[0]));

  assert.deepEqual(
    rows(host)
      .map((row) => row.summary)
      .reverse(),
    [
      'Loading the card page',
      'Start: Edit saved card, Spanish, security code box off, card number locked',
      'Asked for a token (request 1)',
      'Asked for a token (request 2)',
      'Ready, 146px tall',
      'Height is now 288px',
      'All boxes valid (Visa)',
      'Not complete yet (Visa). Errors showing on: card number, security code',
      'Not complete yet. Errors showing on: expiry month, expiry year, other',
      'Not complete yet',
      'Got a token for ************1111 (request 2)',
      'Got a token (request 3)',
      'Saved card kept, expiry sent (request 2)',
      'Got the security code, no token (request 5)',
      'No token: some boxes have errors (request 1)',
      'No token: TSYS failed or could not be reached (request 2)',
      'The card page could not use the start message',
      'Error: odd-code (request 4)',
      'Error: odd-code',
      'Error with no code (request 7)',
      'Error with no code',
    ],
  );
  assert.doesNotMatch(host.elements.log.textContent, /undefined/);
});

test('sums up the start message for full mode with the security code box on', async () => {
  const host = await startedHost();
  const init = rows(host).find((row) => row.type === 'init');
  assert.equal(init.summary, 'Start: Full, English, security code box on');
});

test('says why the TSYS setup info could not be loaded', async () => {
  const host = await startedHost({ fetchResult: { ok: false, status: 503 } });
  const bad = rows(host).find((row) => row.className === 'host bad');
  assert.equal(
    bad.summary,
    'Could not get the TSYS setup info: manifest request failed: 503',
  );
});

test('keeps the security code, first 6 digits and expiry out of every summary', async () => {
  const host = await startedHost();
  host.message(
    {
      v: 1,
      type: 'result',
      id: 4,
      tsepToken: 'aNWEmSu7RRFa1111',
      maskedCardNumber: '************1111',
      bin: '411111',
      expiryMonth: '07',
      expiryYear: '2031',
      cvv: '9876',
    },
    host.frames[0],
  );
  // The cvv-only shape: no token, just the CVV.
  host.message({ v: 1, type: 'result', id: 5, cvv: '5432' }, host.frames[0]);
  host.message(
    {
      v: 1,
      type: 'result',
      id: 6,
      unchanged: true,
      expiryMonth: '08',
      expiryYear: '2032',
    },
    host.frames[0],
  );

  const [unchanged, noToken, withToken] = rows(host);
  assert.equal(
    withToken.summary,
    'Got a token for ************1111 (request 4)',
  );
  assert.equal(noToken.summary, 'Got the security code, no token (request 5)');
  assert.doesNotMatch(noToken.summary, /Got a token/);
  assert.equal(unchanged.summary, 'Saved card kept, expiry sent (request 6)');
  assert.doesNotMatch(
    host.elements.log.textContent,
    /9876|5432|411111|2031|2032|"07"|"08"/,
  );
});

function modeHost(mode) {
  const host = loadHost({ mode });
  const read = () => ({
    edit: host.elements['edit-options'].hidden,
    cvv: host.elements['cvv-option'].hidden,
    help: host.elements['mode-help'].textContent,
  });
  const pick = (value) => {
    host.elements.mode.value = value;
    host.elements.mode.fire('change');
    return read();
  };
  return { host, read, pick };
}

test('shows the edit fields only in edit mode', () => {
  for (const [mode, hidden] of [
    ['full', true],
    ['cvv-only', true],
    ['edit', false],
  ]) {
    // On load the script sets it from the mode, whatever the page had.
    for (const editHidden of [true, false]) {
      const host = loadHost({ mode, editHidden });
      assert.equal(host.elements['edit-options'].hidden, hidden, mode);
    }
  }

  const { pick } = modeHost('full');
  assert.equal(pick('edit').edit, false, 'full to edit');
  assert.equal(pick('cvv-only').edit, true, 'edit to cvv-only');
  pick('edit');
  assert.equal(pick('full').edit, true, 'edit to full');
});

test('hides the security code box option only in cvv-only mode', () => {
  for (const [mode, hidden] of [
    ['full', false],
    ['cvv-only', true],
    ['edit', false],
  ]) {
    // The fake page starts with the option in the other state.
    for (const editHidden of [true, false]) {
      const host = loadHost({ mode, editHidden });
      assert.equal(host.elements['cvv-option'].hidden, hidden, mode);
    }
  }

  const { pick } = modeHost('full');
  assert.equal(pick('cvv-only').cvv, true, 'full to cvv-only');
  assert.equal(pick('edit').cvv, false, 'cvv-only to edit');
  pick('cvv-only');
  assert.equal(pick('full').cvv, false, 'cvv-only to full');
});

test('explains the chosen mode in one sentence and updates it on change', () => {
  const help = {};
  for (const mode of ['full', 'cvv-only', 'edit']) {
    help[mode] = modeHost(mode).read().help;
    assert.match(help[mode], /^[A-Z][^]*\.$/, mode);
  }
  assert.equal(new Set(Object.values(help)).size, 3, 'each mode has its own');

  const { pick } = modeHost('full');
  assert.equal(pick('cvv-only').help, help['cvv-only']);
  assert.equal(pick('edit').help, help.edit);
  assert.equal(pick('full').help, help.full);
});

test('Clear empties the log', async () => {
  const host = await startedHost();
  host.message({ v: 1, type: 'ready', height: 180 }, host.frames[0]);
  assert.ok(rows(host).length > 0);

  host.elements['clear-log'].fire('click');
  assert.equal(host.elements.log.children.length, 0);
  assert.equal(host.elements.log.textContent, '');

  host.message({ v: 1, type: 'resize', height: 200 }, host.frames[0]);
  assert.deepEqual(
    rows(host).map((row) => row.type),
    ['resize'],
  );
});
