// Criterion 16 (EP-2343): the three built files apps load still offer everything they
// did, the card files also offer cardFields, and the bank-only file does not.
// It reads dist/, so it needs a build first and is not part of `yarn test` (CI's test
// job doesn't build). Run it with:
//   yarn build && node --test karma/dist-exports.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { test } from 'node:test';
import { clearTimeout, setTimeout } from 'node:timers';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

// CRU_PAYMENTS_DIST points it at another build, for example one made without a fix.
const dist =
  process.env.CRU_PAYMENTS_DIST ||
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');

// Runs a built file in its own context with a bare window, as a script tag would,
// and returns the cruPayments global it sets.
function load(file) {
  const code = readFileSync(path.join(dist, file), 'utf8');
  const context = {
    navigator: { userAgent: 'node' },
    document: {},
    setTimeout,
    clearTimeout,
  };
  context.window = context;
  context.self = context;
  vm.createContext(context);
  vm.runInContext(code, context, { filename: file });
  assert.equal(
    typeof context.cruPayments,
    'object',
    file + ' sets cruPayments',
  );
  return context.cruPayments;
}

function at(root, dotted) {
  return dotted
    .split('.')
    .reduce(
      (value, key) =>
        value && typeof value === 'object' ? value[key] : undefined,
      root,
    );
}

const CARD_FUNCTIONS = [
  'init',
  'validate',
  'encrypt',
  'card.validate.minLength',
  'card.validate.maxLength',
  'card.validate.knownType',
  'card.validate.typeLength',
  'card.validate.checksum',
  'card.validate.all',
  'card.info.type',
  'card.info.expectedLengthForType',
  'card.errors',
  'cvv.validate.minLength',
  'cvv.validate.maxLength',
  'cvv.validate.cardTypeLength',
  'cvv.validate.all',
  'cvv.errors',
  'expiryDate.validate.month',
  'expiryDate.validate.year',
  'expiryDate.validate.all',
  'expiryDate.errors',
];

const BANK_FUNCTIONS = [
  'init',
  'validate',
  'encrypt',
  'routingNumber.validate.length',
  'routingNumber.validate.checksum',
  'routingNumber.validate.all',
  'routingNumber.errors',
  'accountNumber.validate.minLength',
  'accountNumber.validate.maxLength',
  'accountNumber.validate.all',
  'accountNumber.errors',
];

function expectFunctions(root, prefix, names) {
  names.forEach((name) =>
    assert.equal(typeof at(root, prefix + name), 'function', prefix + name),
  );
}

test('cru-payments.js offers creditCard, bankAccount and cardFields', () => {
  const lib = load('cru-payments.js');
  expectFunctions(lib, 'creditCard.', CARD_FUNCTIONS);
  expectFunctions(lib, 'bankAccount.', BANK_FUNCTIONS);
  assert.equal(typeof at(lib, 'cardFields.mount'), 'function');
  assert.equal(lib.creditCard.card.validate.all('4111111111111111'), true);
  assert.equal(lib.creditCard.card.info.type('4111111111111111'), 'Visa');
});

test('cru-payments-cc.js offers every card function and cardFields', () => {
  const lib = load('cru-payments-cc.js');
  expectFunctions(lib, '', CARD_FUNCTIONS);
  assert.equal(typeof at(lib, 'cardFields.mount'), 'function');
  assert.equal(lib.cvv.validate.all('123', 'Visa'), true);
});

test('cru-payments-ba.js offers every bank function and nothing new', () => {
  const lib = load('cru-payments-ba.js');
  expectFunctions(lib, '', BANK_FUNCTIONS);
  assert.deepEqual(Object.keys(lib).sort(), [
    'accountNumber',
    'encrypt',
    'init',
    'routingNumber',
    'validate',
  ]);
  assert.doesNotMatch(
    readFileSync(path.join(dist, 'cru-payments-ba.js'), 'utf8'),
    /cardFields|card\/v1/,
  );
});

// Review fix 6c99b6d: the bundles load, and cardFields works, in a browser with no
// ES2015 collections (IE 10 and 11 have no WeakSet).
const NO_ES2015 =
  'delete globalThis.WeakSet; delete globalThis.WeakMap; delete globalThis.Map;' +
  ' delete globalThis.Set; delete globalThis.Symbol;';

// A bare element: enough for cardFields to add and remove its frame.
function fakeElement() {
  return {
    nodeType: 1,
    style: {},
    attributes: {},
    children: [],
    parentNode: null,
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    addEventListener() {},
    removeEventListener() {},
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    },
    removeChild(child) {
      this.children.splice(this.children.indexOf(child), 1);
      child.parentNode = null;
      return child;
    },
  };
}

function loadWithoutEs2015(file) {
  const code = readFileSync(path.join(dist, file), 'utf8');
  const context = {
    navigator: { userAgent: 'node' },
    document: { createElement: fakeElement, querySelector: () => null },
    addEventListener() {},
    removeEventListener() {},
    setTimeout,
    clearTimeout,
  };
  context.window = context;
  context.self = context;
  vm.createContext(context);
  vm.runInContext(NO_ES2015, context);
  assert.equal(
    vm.runInContext(
      '[typeof WeakSet, typeof Map, typeof Set, typeof Symbol].join()',
      context,
    ),
    'undefined,undefined,undefined,undefined',
  );
  vm.runInContext(code, context, { filename: file });
  assert.equal(
    typeof context.cruPayments,
    'object',
    file + ' sets cruPayments',
  );
  return context.cruPayments;
}

// Mount, refuse a second mount in the same place, destroy, mount again.
function mountCycle(cardFields) {
  const host = fakeElement();
  const options = { env: 'local', mode: 'cvv-only', language: 'en' };
  const first = cardFields.mount(host, options);
  assert.equal(host.children.length, 1);
  assert.throws(
    () => cardFields.mount(host, options),
    /^Error: cardFields\.mount: target already has card fields$/,
  );
  assert.equal(host.children.length, 1);
  first.destroy();
  assert.equal(host.children.length, 0, 'destroy removes the frame');
  const second = cardFields.mount(host, options);
  assert.equal(host.children.length, 1);
  second.destroy();
  assert.equal(host.children.length, 0);
  // A different place can hold card fields while this one does.
  const other = fakeElement();
  const a = cardFields.mount(host, options);
  const b = cardFields.mount(other, options);
  a.destroy();
  b.destroy();
}

test('with no WeakSet, Map, Set or Symbol, cru-payments.js loads and cardFields mounts', () => {
  const lib = loadWithoutEs2015('cru-payments.js');
  expectFunctions(lib, 'creditCard.', CARD_FUNCTIONS);
  expectFunctions(lib, 'bankAccount.', BANK_FUNCTIONS);
  mountCycle(lib.cardFields);
});

test('with no WeakSet, Map, Set or Symbol, cru-payments-cc.js loads and cardFields mounts', () => {
  const lib = loadWithoutEs2015('cru-payments-cc.js');
  expectFunctions(lib, '', CARD_FUNCTIONS);
  mountCycle(lib.cardFields);
});

test('with no WeakSet, Map, Set or Symbol, cru-payments-ba.js loads', () => {
  const lib = loadWithoutEs2015('cru-payments-ba.js');
  expectFunctions(lib, '', BANK_FUNCTIONS);
});
