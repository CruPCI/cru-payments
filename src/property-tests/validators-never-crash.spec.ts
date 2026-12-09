// Rule 1: validators never crash.
// For any input the public TypeScript types accept (string | number), every
// public validate function returns a boolean and every errors function returns
// a list of strings. None of them throw.
import * as fc from 'fast-check';
import * as creditCard from '../credit-card/credit-card';
import * as bankAccount from '../bank-account/bank-account';

// A failure prints a seed and path. helpers.ts says how to replay it.
const NUM_RUNS = 300;

const knownCardTypes = [
  'Visa',
  'MasterCard',
  'American Express',
  'Discover',
  'Diners Club',
];

// Very long inputs made of digits and the separators people type
const longInput = fc
  .array(fc.constantFrom('0', '1', '4', '9', ' ', '-', '.', 'x'), {
    minLength: 200,
    maxLength: 3000,
  })
  .map((chars) => chars.join(''));

const anyInput: fc.Arbitrary<string | number> = fc.oneof(
  fc.string(),
  fc.string({ unit: 'binary' }),
  fc.string({ unit: 'grapheme' }),
  fc.constantFrom(
    '',
    ' ',
    '   ',
    '\t',
    '\n',
    '\r\n',
    ' ',
    '​',
    '٣٤٥', // Arabic-Indic digits
    '４１１１', // full-width digits
    '4111 1111 1111 1111',
    '4111-1111-1111-1111',
    '021000021',
  ),
  fc.integer(),
  fc.double(),
  fc.constantFrom(
    NaN,
    Infinity,
    -Infinity,
    -0,
    Number.MAX_VALUE,
    Number.MIN_VALUE,
    Number.MAX_SAFE_INTEGER,
  ),
  longInput,
);

const cardTypeInput: fc.Arbitrary<string | undefined> = fc.oneof(
  fc.constantFrom(...knownCardTypes),
  // wrong case and names the library does not know
  fc.constantFrom(
    'visa',
    'VISA',
    'mastercard',
    'american express',
    'AMERICAN EXPRESS',
    'Amex',
    'AmEx',
    'JCB',
    'Maestro',
    '',
    ' ',
  ),
  // names that live on Object.prototype
  fc.constantFrom(
    'toString',
    'valueOf',
    'constructor',
    '__proto__',
    'hasOwnProperty',
    'isPrototypeOf',
    'propertyIsEnumerable',
    'toLocaleString',
  ),
  fc.string(),
  fc.constant(undefined),
);

// Valid test values, mixed into the combined validate checks. Random input
// almost never passes the first check, and validate stops at the first false,
// so without these the later checks would never run.
const validCardNumberInput: fc.Arbitrary<string | number> = fc.oneof(
  fc.constantFrom(
    '4111111111111111',
    '5555555555554444',
    '378282246310005',
    '6011111111111117',
    '30569309025904',
  ),
  anyInput,
);
const validCvvInput: fc.Arbitrary<string | number> = fc.oneof(
  fc.constantFrom('123', '1234'),
  anyInput,
);
const validRoutingNumberInput: fc.Arbitrary<string | number> = fc.oneof(
  fc.constantFrom('021000021', '267084131', '021300420'),
  anyInput,
);

function isStringList(value: unknown) {
  return (
    Array.isArray(value) &&
    value.every((item: unknown) => typeof item === 'string')
  );
}

describe('property: validators never crash', () => {
  describe('card number', () => {
    it('validate functions return a boolean', () => {
      fc.assert(
        fc.property(anyInput, (input) => {
          const validate = creditCard.card.validate;
          return [
            validate.minLength(input),
            validate.maxLength(input),
            validate.knownType(input),
            validate.typeLength(input),
            validate.checksum(input),
            validate.all(input),
          ].every((result) => typeof result === 'boolean');
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it('errors returns a list of strings', () => {
      fc.assert(
        fc.property(anyInput, (input) =>
          isStringList(creditCard.card.errors(input)),
        ),
        { numRuns: NUM_RUNS },
      );
    });

    it('info functions do not throw', () => {
      fc.assert(
        fc.property(anyInput, fc.string(), (input, text) => {
          const type = creditCard.card.info.type(input);
          const lengths = creditCard.card.info.expectedLengthForType(text);
          return (
            typeof type === 'string' &&
            (lengths === undefined ||
              lengths.every((length) => typeof length === 'number'))
          );
        }),
        { numRuns: NUM_RUNS },
      );
    });
  });

  describe('cvv', () => {
    it('validate functions return a boolean for any card type name', () => {
      fc.assert(
        fc.property(anyInput, cardTypeInput, (input, cardType) => {
          const validate = creditCard.cvv.validate;
          return [
            validate.minLength(input),
            validate.maxLength(input),
            validate.cardTypeLength(input, cardType),
            validate.all(input, cardType),
          ].every((result) => typeof result === 'boolean');
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it('errors returns a list of strings for any card type name', () => {
      fc.assert(
        fc.property(anyInput, cardTypeInput, (input, cardType) =>
          isStringList(creditCard.cvv.errors(input, cardType)),
        ),
        { numRuns: NUM_RUNS },
      );
    });
  });

  describe('expiry date', () => {
    beforeEach(() => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2015, 3, 1)); // Apr 01 2015
    });
    afterEach(() => {
      jasmine.clock().uninstall();
    });

    it('validate functions return a boolean', () => {
      fc.assert(
        fc.property(anyInput, anyInput, (month, year) => {
          const validate = creditCard.expiryDate.validate;
          return [
            validate.month(month, year),
            validate.year(year),
            validate.all(month, year),
          ].every((result) => typeof result === 'boolean');
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it('errors returns a list of strings', () => {
      fc.assert(
        fc.property(anyInput, anyInput, (month, year) =>
          isStringList(creditCard.expiryDate.errors(month, year)),
        ),
        { numRuns: NUM_RUNS },
      );
    });

    it('credit card validate returns a boolean', () => {
      fc.assert(
        fc.property(
          validCardNumberInput,
          validCvvInput,
          anyInput,
          anyInput,
          (cardNumber, cvv, month, year) =>
            typeof creditCard.validate(cardNumber, cvv, month, year) ===
            'boolean',
        ),
        { numRuns: NUM_RUNS },
      );
    });
  });

  describe('routing number', () => {
    it('validate functions return a boolean', () => {
      fc.assert(
        fc.property(anyInput, (input) => {
          const validate = bankAccount.routingNumber.validate;
          return [
            validate.length(input),
            validate.checksum(input),
            validate.all(input),
          ].every((result) => typeof result === 'boolean');
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it('errors returns a list of strings', () => {
      fc.assert(
        fc.property(anyInput, (input) =>
          isStringList(bankAccount.routingNumber.errors(input)),
        ),
        { numRuns: NUM_RUNS },
      );
    });
  });

  describe('account number', () => {
    it('validate functions return a boolean', () => {
      fc.assert(
        fc.property(anyInput, (input) => {
          const validate = bankAccount.accountNumber.validate;
          return [
            validate.minLength(input),
            validate.maxLength(input),
            validate.all(input),
          ].every((result) => typeof result === 'boolean');
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it('errors returns a list of strings', () => {
      fc.assert(
        fc.property(anyInput, (input) =>
          isStringList(bankAccount.accountNumber.errors(input)),
        ),
        { numRuns: NUM_RUNS },
      );
    });

    it('bank account validate returns a boolean', () => {
      fc.assert(
        fc.property(
          validRoutingNumberInput,
          anyInput,
          (routingNumber, accountNumber) =>
            typeof bankAccount.validate(routingNumber, accountNumber) ===
            'boolean',
        ),
        { numRuns: NUM_RUNS },
      );
    });
  });
});
