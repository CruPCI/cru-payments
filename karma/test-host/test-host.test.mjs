// Checks the local test host page. It runs test-host.js in Node with a small stand-in
// for the DOM and a stub cruPayments.cardFields, so no browser and no build are needed.
// It never reads dist/: CI's test job doesn't build it. Test card data only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { setImmediate } from 'node:timers';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = readFileSync(path.join(here, 'test-host.js'), 'utf8');
const MANIFEST_URL = 'https://give-stage2.cru.org/cortex/tsys/manifest';

const TAGS = ['li', 'details', 'summary', 'span', 'pre'];

// A small stand-in for a DOM element: enough for test-host.js to build the log
// rows. textContent reads the text of every child, and setting it drops the
// children, as in a browser.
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

// A stand-in for cruPayments.cardFields. Each mount returns fields the test drives:
// emit() plays an event from the helper, and tokenize() hands back a promise the
// test settles with answer() or refuse().
function stubCardFields({ mountError, warnings = [] } = {}) {
  const mounts = [];
  const cardFields = {
    mount(target, options) {
      if (mountError) {
        throw new Error(mountError);
      }
      const handlers = { ready: [], change: [], error: [] };
      const asks = [];
      const fields = {
        warnings: warnings.slice(),
        destroyed: 0,
        on(event, handler) {
          handlers[event].push(handler);
        },
        tokenize() {
          return new Promise((resolve, reject) => {
            asks.push({ resolve, reject });
          });
        },
        destroy() {
          fields.destroyed += 1;
        },
      };
      const mounted = {
        target,
        options: JSON.parse(JSON.stringify(options)),
        fields,
        asks,
        emit(event, data) {
          handlers[event].forEach((handler) => handler(data));
        },
        answer(result) {
          asks.shift().resolve(result);
        },
        refuse(error) {
          asks.shift().reject(error);
        },
      };
      mounts.push(mounted);
      return fields;
    },
  };
  return { cardFields, mounts };
}

// Builds the page test-host.js expects, runs the script, and returns its parts.
function loadHost({
  fetchResult,
  mode = 'full',
  editHidden = true,
  cardFields = stubCardFields(),
  noHelper = false,
  fetchImpl,
} = {}) {
  const elements = {
    log: fakeElement(),
    'card-frame-holder': fakeElement(),
    tokenize: fakeElement({ disabled: true }),
    remove: fakeElement({ disabled: true }),
    savedYear: fakeElement(),
    start: fakeElement(),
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
  const fetched = [];
  const document = {
    getElementById: (id) => elements[id] || null,
    createElement: (tag) => {
      assert.ok(TAGS.includes(tag), 'unexpected element ' + tag);
      return fakeElement({ tagName: tag.toUpperCase() });
    },
  };
  const window = {
    addEventListener() {
      assert.fail('the page listens to no window events: the helper does');
    },
    fetch(url) {
      fetched.push(url);
      if (fetchImpl) {
        return fetchImpl(url);
      }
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
  if (!noHelper) {
    window.cruPayments = { cardFields: cardFields.cardFields };
  }
  vm.runInNewContext(SCRIPT, { window, document });
  return { elements, fetched, mounts: cardFields.mounts };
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

// Lets the promise chains in test-host.js finish.
async function settle() {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
  await new Promise((resolve) => setImmediate(resolve));
}

async function startedHost(options) {
  const host = loadHost(options);
  host.elements.start.fire('click');
  await settle();
  assert.equal(host.mounts.length, 1, 'Start mounted the card fields');
  return { ...host, mounted: host.mounts[0] };
}

const RESULT = {
  tsepToken: 'aNWEmSu7RRFa1111',
  transactionID: 'TX-ABC',
  maskedCardNumber: '************1111',
  bin: '411111',
  cardType: 'Visa',
  expiryMonth: '07',
  expiryYear: '2031',
  cvv: '9876',
};

test('Start gets the TSYS setup, then mounts cardFields in the frame holder with the settings', async () => {
  const host = loadHost();
  host.elements.start.fire('click');
  assert.equal(host.mounts.length, 0, 'nothing mounts before the setup info');
  await settle();

  assert.deepEqual(host.fetched, [MANIFEST_URL]);
  assert.equal(host.mounts.length, 1);
  assert.equal(host.mounts[0].target, '#card-frame-holder');
  assert.deepEqual(host.mounts[0].options, {
    env: 'local',
    mode: 'full',
    language: 'en',
    cvv: true,
    deviceId: 'test-device',
    manifest: 'test-manifest',
  });
  assert.equal(host.elements.tokenize.disabled, false);
  assert.equal(host.elements.remove.disabled, false);
});

test('passes the edit settings and the saved card to mount', async () => {
  const host = loadHost({ mode: 'edit' });
  host.elements.language.value = 'es';
  host.elements.cvv.checked = false;
  host.elements.numberLocked.checked = true;
  host.elements.savedYear.value = '2030';
  host.elements.start.fire('click');
  await settle();

  assert.deepEqual(host.mounts[0].options, {
    env: 'local',
    mode: 'edit',
    language: 'es',
    cvv: false,
    numberLocked: true,
    savedCard: { lastFour: '1111', expiryMonth: '12', expiryYear: '2030' },
    deviceId: 'test-device',
    manifest: 'test-manifest',
  });
});

test('asks for the security code in cvv-only mode even when the hidden box is unchecked', async () => {
  const host = loadHost();
  host.elements.cvv.checked = false;
  host.elements.mode.value = 'cvv-only';
  host.elements.mode.fire('change');
  host.elements.start.fire('click');
  await settle();
  assert.equal(host.mounts[0].options.mode, 'cvv-only');
  assert.equal(host.mounts[0].options.cvv, true);
});

test('still mounts when the TSYS setup request fails, and says why', async () => {
  const host = loadHost({ fetchResult: { ok: false, status: 503 } });
  host.elements.mode.value = 'cvv-only';
  host.elements.start.fire('click');
  await settle();

  assert.equal(host.mounts.length, 1);
  assert.equal(host.mounts[0].options.deviceId, undefined);
  assert.equal(host.mounts[0].options.manifest, undefined);
  const bad = rows(host).find((row) => row.classes.includes('bad'));
  assert.equal(
    bad.summary,
    'Could not get the TSYS setup info: manifest request failed: 503',
  );
});

test('logs started, ready, change, token request, result and removed, newest first', async () => {
  const host = await startedHost();
  const { mounted, elements } = host;

  mounted.emit('ready', {});
  mounted.emit('change', {
    valid: false,
    brand: 'Visa',
    errors: { cardNumber: ['checksum'], cvv: ['required'] },
  });
  mounted.emit('change', { valid: true, brand: 'Visa', errors: {} });
  elements.tokenize.fire('click');
  mounted.answer({ ...RESULT });
  await settle();
  elements.remove.fire('click');

  assert.deepEqual(
    rows(host)
      .map((row) => [row.type, row.dir, row.className, row.summary])
      .reverse(),
    [
      [
        'started',
        'Test page',
        'app',
        'Started: Full, English, security code box on',
      ],
      ['ready', 'cardFields', 'helper', 'Ready'],
      [
        'change',
        'cardFields',
        'helper',
        'Not complete yet (Visa). Errors showing on: card number, security code',
      ],
      ['change', 'cardFields', 'helper', 'All boxes valid (Visa)'],
      ['tokenize', 'Test page', 'app', 'Asked for a token'],
      ['result', 'cardFields', 'helper ok', 'Got a token for ************1111'],
      ['removed', 'Test page', 'app', 'Removed the card page'],
    ],
  );
  assert.equal(mounted.fields.destroyed, 1);
  assert.equal(elements.tokenize.disabled, true);
  assert.equal(elements.remove.disabled, true);
});

test('hides the security code, first 6 digits and expiry of a result, and shows the rest', async () => {
  const host = await startedHost();
  const result = { ...RESULT };
  const before = JSON.stringify(result);
  host.elements.tokenize.fire('click');
  host.mounted.answer(result);
  await settle();

  const log = host.elements.log.textContent;
  assert.doesNotMatch(log, /9876|411111|2031|"07"/);
  const [row] = rows(host);
  assert.deepEqual(JSON.parse(row.full), {
    ...RESULT,
    cvv: '[REDACTED]',
    bin: '[REDACTED]',
    expiryMonth: '[REDACTED]',
    expiryYear: '[REDACTED]',
  });
  for (const field of [
    '"tsepToken": "aNWEmSu7RRFa1111"',
    '"transactionID": "TX-ABC"',
    '"maskedCardNumber": "************1111"',
    '"cardType": "Visa"',
  ]) {
    assert.ok(log.includes(field), field);
  }
  assert.equal(JSON.stringify(result), before, 'the result is not changed');
});

test('hides the code and expiry in the security-code-only and unchanged results too', async () => {
  const host = await startedHost();
  host.elements.tokenize.fire('click');
  host.mounted.answer({ cvv: '5432' });
  await settle();
  host.elements.tokenize.fire('click');
  host.mounted.answer({
    unchanged: true,
    expiryMonth: '08',
    expiryYear: '2032',
  });
  await settle();

  const [unchanged, , cvvOnly] = rows(host);
  assert.equal(cvvOnly.summary, 'Got the security code, no token');
  assert.deepEqual(JSON.parse(cvvOnly.full), { cvv: '[REDACTED]' });
  assert.equal(unchanged.summary, 'Saved card kept, expiry sent');
  assert.deepEqual(JSON.parse(unchanged.full), {
    unchanged: true,
    expiryMonth: '[REDACTED]',
    expiryYear: '[REDACTED]',
  });
  assert.doesNotMatch(host.elements.log.textContent, /5432|2032|"08"/);
});

test('logs a refused token request in a plain sentence, with the TSYS code when there is one', async () => {
  const host = await startedHost();
  const refusals = [
    {
      code: 'tokenize-failed',
      message: 'The card could not be tokenized.',
      tsysCode: 'TSEPERR911',
    },
    { code: 'tokenize-failed', message: 'The card could not be tokenized.' },
    { code: 'invalid', message: 'Some card fields have errors.' },
    { code: 'timeout', message: 'x' },
    { code: 'busy', message: 'x' },
    { code: 'reloaded', message: 'x' },
    { code: 'destroyed', message: 'x' },
    { code: 'not-ready', message: 'x' },
    { code: 'odd-code', message: 'x' },
    { message: 'x' },
  ];
  for (const error of refusals) {
    host.elements.tokenize.fire('click');
    host.mounted.refuse(error);
    await settle();
  }

  const errors = rows(host)
    .filter((row) => row.type === 'error')
    .reverse();
  assert.deepEqual(
    errors.map((row) => row.summary),
    [
      'No token: TSYS failed or could not be reached (TSYS code TSEPERR911)',
      'No token: TSYS failed or could not be reached',
      'No token: some boxes have errors',
      'No token: the card page took too long to answer',
      'No token: the card page is still working on an earlier request',
      'No token: the card page reloaded before it answered',
      'No token: the card fields were removed',
      'No token: the card page is not ready yet',
      'Error: odd-code',
      'Error with no code',
    ],
  );
  errors.forEach((row) => {
    assert.equal(row.dir, 'cardFields');
    assert.ok(row.classes.includes('bad'), row.summary);
  });
  assert.deepEqual(JSON.parse(errors[0].full), refusals[0]);
  assert.doesNotMatch(host.elements.log.textContent, /undefined/);
});

test('logs error events from the helper', async () => {
  const host = await startedHost();
  host.mounted.emit('error', {
    code: 'not-started',
    message: 'The card page could not start.',
  });
  host.mounted.emit('error', { code: 'bad-init', message: 'x' });
  const [badInit, notStarted] = rows(host);
  assert.equal(
    notStarted.summary,
    'The card page did not say it was ready in time',
  );
  assert.equal(
    badInit.summary,
    'The card page could not use the start message',
  );
  assert.equal(badInit.className, 'helper bad');
});

test('shows the look warnings the helper gives back', async () => {
  const host = await startedHost({
    cardFields: stubCardFields({ warnings: ['textColor', 'fontFamily'] }),
  });
  const [started] = rows(host);
  assert.deepEqual(JSON.parse(started.full).warnings, [
    'textColor',
    'fontFamily',
  ]);
});

test('says so when mount refuses, and leaves Get token and Remove off', async () => {
  const host = loadHost({
    cardFields: stubCardFields({ mountError: 'cardFields.mount: unknown env' }),
  });
  host.elements.start.fire('click');
  await settle();

  const [row] = rows(host);
  assert.equal(row.summary, 'Could not start: cardFields.mount: unknown env');
  assert.ok(row.classes.includes('bad'));
  assert.equal(host.elements.tokenize.disabled, true);
  assert.equal(host.elements.remove.disabled, true);
});

test('says to run yarn build when cru-payments.js did not load', async () => {
  const host = loadHost({ noHelper: true });
  host.elements.start.fire('click');
  await settle();
  const [row] = rows(host);
  assert.equal(
    row.summary,
    'cru-payments.js did not load. Run yarn build, then reload.',
  );
  assert.equal(host.elements.tokenize.disabled, true);
});

test('Start again removes the old card fields at once, and a slow older Start mounts nothing', async () => {
  const pending = [];
  const host = loadHost({
    fetchImpl: () =>
      new Promise((resolve) =>
        pending.push(() => resolve({ ok: false, status: 503 })),
      ),
  });
  host.elements.start.fire('click');
  pending.shift()();
  await settle();
  assert.equal(host.mounts.length, 1);

  // Two more Starts. The older one's setup info comes back last.
  host.elements.start.fire('click');
  assert.equal(host.mounts[0].fields.destroyed, 1, 'removed at once');
  host.elements.start.fire('click');
  const [older, newer] = pending.splice(0);
  newer();
  await settle();
  assert.equal(host.mounts.length, 2);
  older();
  await settle();
  assert.equal(host.mounts.length, 2, 'the older Start mounted nothing');
  assert.equal(host.mounts[1].fields.destroyed, 0);
});

test('Get token and Remove do nothing before Start', () => {
  const host = loadHost();
  host.elements.tokenize.fire('click');
  host.elements.remove.fire('click');
  assert.equal(host.elements.log.children.length, 0);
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
  host.mounted.emit('ready', {});
  assert.ok(rows(host).length > 0);

  host.elements['clear-log'].fire('click');
  assert.equal(host.elements.log.children.length, 0);
  assert.equal(host.elements.log.textContent, '');

  host.mounted.emit('change', { valid: true, brand: 'Visa', errors: {} });
  assert.deepEqual(
    rows(host).map((row) => row.type),
    ['change'],
  );
});

test('never touches dist/ and adds no hook to see raw messages', () => {
  assert.doesNotMatch(SCRIPT, /dist\//);
  assert.doesNotMatch(SCRIPT, /addEventListener\(\s*['"]message['"]/);
  assert.doesNotMatch(SCRIPT, /postMessage/);
});
