// Criterion 16 (EP-2343): the three built files apps load still offer everything they
// did, the card files also offer cardFields, and the bank-only file does not.
// It reads dist/, so it needs a build first and is not part of `yarn test` (CI's test
// job doesn't build). Run it with:
//   yarn build && node --test karma/dist-exports.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { clearTimeout, setTimeout } from 'node:timers';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const dist = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../dist',
);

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
