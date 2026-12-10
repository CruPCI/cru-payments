// Rule 3: bank numbers leave only encrypted.
// For any made-up account number, bankAccount.encrypt returns ciphertext that
// does not contain the plain number and decrypts back to it with the matching
// private key. No live CCP calls: fetch-mock makes the CCP key request fail so
// the library falls back to a backup key we made for this test.
import * as fc from 'fast-check';
import * as fetchMock from 'fetch-mock';
import * as bankAccount from '../bank-account/bank-account';
import * as ccp from '../payment-providers/ccp/ccp';
import { cleanInput } from '../utils/parsing';
import {
  ccpStagingKeyUri,
  checkError,
  checkValue,
  digitsArb,
  makeTestKeyPair,
  TestKeyPair,
} from './helpers';

// A failure prints a seed and path. helpers.ts says how to replay it.
const NUM_RUNS = 200;
const TIMEOUT = 30000;

// Shorter numbers can turn up inside random base64 by chance, so the
// "does not contain" check only runs from this length up. Every length is
// still checked by decrypting.
const MIN_LENGTH_FOR_SUBSTRING_CHECK = 8;

// Made-up account numbers of every valid length (2 to 17 digits)
const plainAccountArb = digitsArb(2, 17);

// The same numbers as a donor might type them, plus whole numbers
const accountInputArb: fc.Arbitrary<string | number> = fc.oneof(
  plainAccountArb,
  plainAccountArb.map((digits) => digits.replace(/(\d{4})(?=\d)/g, '$1 ')),
  plainAccountArb.map((digits) => digits.replace(/(\d{3})(?=\d)/g, '$1-')),
  fc.integer({ min: 10, max: Number.MAX_SAFE_INTEGER }),
);

describe('property: bank numbers leave only encrypted', () => {
  let backupKey: TestKeyPair;

  beforeAll(() => {
    backupKey = makeTestKeyPair();
  }, TIMEOUT);

  beforeEach(() => {
    fetchMock.once(ccpStagingKeyUri, 500);
    ccp.init('staging', backupKey.publicKey);
  });

  afterEach(() => {
    fetchMock.restore();
    ccp._clear();
  });

  it(
    'returns ciphertext that hides the account number and decrypts back to it',
    (done) => {
      fc.assert(
        fc.asyncProperty(accountInputArb, (input) => {
          const plain = cleanInput(input);
          return checkValue(bankAccount.encrypt(input), (encrypted: string) => {
            expect(typeof encrypted).toEqual('string');
            const isBase64 = /^[A-Za-z0-9+/]{100,}={0,2}$/.test(encrypted);
            const hidesPlain =
              plain.length < MIN_LENGTH_FOR_SUBSTRING_CHECK ||
              (encrypted.indexOf(plain) === -1 &&
                encrypted.indexOf(String(input)) === -1);
            return (
              encrypted !== plain &&
              encrypted !== String(input) &&
              isBase64 &&
              hidesPlain &&
              backupKey.decrypt(encrypted) === plain
            );
          });
        }),
        { numRuns: NUM_RUNS },
      ).then(done, done.fail);
    },
    TIMEOUT,
  );

  it(
    'never puts the account number in the error for an invalid number',
    (done) => {
      // One digit is too short, 18 to 30 digits is too long
      const invalidAccountArb = fc.oneof(digitsArb(1, 1), digitsArb(18, 30));
      fc.assert(
        fc.asyncProperty(invalidAccountArb, (input) =>
          checkError(bankAccount.encrypt(input), (error) => {
            expect(error).toEqual('Bank account number invalid');
            return String(error).indexOf(input) === -1;
          }),
        ),
        { numRuns: NUM_RUNS },
      ).then(done, done.fail);
    },
    TIMEOUT,
  );
});
