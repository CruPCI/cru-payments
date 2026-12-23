// Answer key for EP-2343, criterion 16: everything apps call today is still offered by the
// three entry files (cru-payments.js, cru-payments-cc.js, cru-payments-ba.js), and the
// bank-only file gains nothing.
import * as bankAccount from '../../bank-account/bank-account';
import * as creditCard from '../../credit-card/credit-card';
import * as cruPayments from '../../index';

type Data = { [key: string]: unknown };

function at(root: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce(
      (value: unknown, key) =>
        value && typeof value === 'object' ? (value as Data)[key] : undefined,
      root,
    );
}

const CREDIT_CARD_FUNCTIONS = [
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
  'cvv.validate.minLength',
  'cvv.validate.maxLength',
  'cvv.validate.cardTypeLength',
  'cvv.validate.all',
  'expiryDate.validate.month',
  'expiryDate.validate.year',
  'expiryDate.validate.all',
  'card.errors',
  'cvv.errors',
  'expiryDate.errors',
];

const BANK_FUNCTIONS = [
  'init',
  'validate',
  'encrypt',
  'routingNumber.validate.length',
  'routingNumber.validate.checksum',
  'routingNumber.validate.all',
  'accountNumber.validate.minLength',
  'accountNumber.validate.maxLength',
  'accountNumber.validate.all',
  'routingNumber.errors',
  'accountNumber.errors',
];

function expectOffers(root: unknown, functions: string[]): void {
  functions.forEach((path) => expect(typeof at(root, path)).toBe('function'));
}

describe('EP-2343 answer key: existing API', () => {
  it('cru-payments.js still offers bankAccount and creditCard with every function', () => {
    expectOffers(
      cruPayments,
      CREDIT_CARD_FUNCTIONS.map((path) => 'creditCard.' + path),
    );
    expectOffers(
      cruPayments,
      BANK_FUNCTIONS.map((path) => 'bankAccount.' + path),
    );
  });

  it('cru-payments-cc.js still offers every card function', () => {
    expectOffers(creditCard, CREDIT_CARD_FUNCTIONS);
  });

  it('cru-payments-ba.js still offers every bank function, and no cardFields', () => {
    expectOffers(bankAccount, BANK_FUNCTIONS);
    expect(Object.keys(bankAccount).sort()).toEqual([
      'accountNumber',
      'encrypt',
      'init',
      'routingNumber',
      'validate',
    ]);
  });

  it('the card checks still answer as before', () => {
    expect(creditCard.card.validate.all('4111111111111111')).toBe(true);
    expect(creditCard.card.validate.all('4111111111111112')).toBe(false);
    expect(creditCard.card.info.type('4111111111111111')).toBe('Visa');
    expect(creditCard.cvv.validate.all('123', 'Visa')).toBe(true);
  });
});
