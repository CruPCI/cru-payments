// Rule 3: bank numbers leave only encrypted.
// For any made-up account number, bankAccount.encrypt returns ciphertext that
// does not contain the plain number and decrypts back to it with the matching
// private key. No live CCP calls: fetch-mock makes the CCP key request fail so
// the library falls back to a backup key we made for this test.
import * as fc from 'fast-check';
import * as fetchMock from 'fetch-mock';
import { Observable } from 'rxjs/Observable';
import 'rxjs/add/operator/toPromise';
import { JSEncrypt } from 'jsencrypt';
import * as bankAccount from '../bank-account/bank-account';
import * as ccp from '../payment-providers/ccp/ccp';
import { cleanInput } from '../utils/parsing';

const NUM_RUNS = 200;
const TIMEOUT = 30000;

const stagingKeyUri =
  'https://ccp-stage-aws.cru.org/api/v1/rest/client-encryption-keys/current';

// Shorter numbers can turn up inside random base64 by chance, so the
// "does not contain" check only runs from this length up. Every length is
// still checked by decrypting.
const MIN_LENGTH_FOR_SUBSTRING_CHECK = 8;

const digitArb = fc.constantFrom(
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
);

// Made-up account numbers of every valid length (2 to 17 digits)
const plainAccountArb = fc
  .array(digitArb, { minLength: 2, maxLength: 17 })
  .map((digits) => digits.join(''));

// The same numbers as a donor might type them, plus whole numbers
const accountInputArb: fc.Arbitrary<string | number> = fc.oneof(
  plainAccountArb,
  plainAccountArb.map((digits) => digits.replace(/(\d{4})(?=\d)/g, '$1 ')),
  plainAccountArb.map((digits) => digits.replace(/(\d{3})(?=\d)/g, '$1-')),
  fc.integer({ min: 10, max: Number.MAX_SAFE_INTEGER }),
);

// The key pair parts of jsencrypt that src/payment-providers/declarations.d.ts
// leaves out. They exist in jsencrypt 3.1.0; only this test uses them.
interface TestKeyPair {
  getPublicKey(): string;
  getPrivateKey(): string;
  setPrivateKey(key: string): void;
  decrypt(value: string): string | false;
}

// Runs check on the Observable's value. Fails the spec if it errors instead.
function checkValue<T>(
  observable: Observable<unknown>,
  check: (value: T) => boolean,
): Promise<boolean> {
  return observable.toPromise().then(
    (value: T) => check(value),
    () => {
      fail('should not have thrown an error');
      return false;
    },
  );
}

// Runs check on the Observable's error. Fails the spec if it emits a value instead.
function checkError<T>(
  observable: Observable<unknown>,
  check: (error: T) => boolean,
): Promise<boolean> {
  return observable.toPromise().then(
    () => {
      fail('should have thrown an error');
      return false;
    },
    (error: T) => check(error),
  );
}

describe('property: bank numbers leave only encrypted', () => {
  let publicKey: string;
  let decryptor: TestKeyPair;

  beforeAll(() => {
    // A throwaway 1024-bit key pair (the jsencrypt default) made for this test only
    const keyPair = new JSEncrypt() as unknown as TestKeyPair;
    publicKey = keyPair.getPublicKey();
    decryptor = new JSEncrypt() as unknown as TestKeyPair;
    decryptor.setPrivateKey(keyPair.getPrivateKey());
  }, TIMEOUT);

  beforeEach(() => {
    fetchMock.once(stagingKeyUri, 500);
    ccp.init('staging', publicKey);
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
              decryptor.decrypt(encrypted) === plain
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
      const invalidAccountArb = fc.oneof(
        digitArb,
        fc
          .array(digitArb, { minLength: 18, maxLength: 30 })
          .map((digits) => digits.join('')),
      );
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
