// Shared helpers for the property specs in this folder. Test only: only
// .spec.ts files import this, so it never reaches the webpack bundles.
//
// Replaying a failure: fast-check picks a new random seed on every run, so
// each run tries new inputs. When a property fails, fast-check prints the
// seed and path it used. To run that exact case again, add them to the
// failing spec's options for a moment, for example
// `fc.assert(property, { numRuns: NUM_RUNS, seed: 1234, path: '0:1' })`.
// Take them out again before you commit.
import * as fc from 'fast-check';
import { JSEncrypt } from 'jsencrypt';
import { Observable } from 'rxjs/Observable';
import 'rxjs/add/operator/toPromise';
import { cleanInput } from '../utils/parsing';

// Well-known test card numbers, not real cards. Each passes the Luhn check.
export const testCardNumbers = [
  '4111111111111111',
  '4012888888881881',
  '4222222222222',
  '5555555555554444',
  '5105105105105100',
  '2223000048400011',
  '378282246310005',
  '371449635398431',
  '6011111111111117',
  '30569309025904',
];

// Very long inputs made of digits and the separators people type
const longInput = fc
  .array(fc.constantFrom('0', '1', '4', '9', ' ', '-', '.', 'x'), {
    minLength: 200,
    maxLength: 3000,
  })
  .map((chars) => chars.join(''));

// Any input the public types accept (string | number), including odd ones
export const anyInput: fc.Arbitrary<string | number> = fc.oneof(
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

// A string of random digits, minLength to maxLength long
export function digitsArb(minLength: number, maxLength: number) {
  return fc
    .array(digitArb, { minLength, maxLength })
    .map((digits) => digits.join(''));
}

// A CVV of the length the card type needs (4 digits for Amex, else 3), so
// validate does not stop the call
export function cvvArbFor(cardNumber: string) {
  const isAmex = /^3[47]/.test(cleanInput(cardNumber));
  return isAmex ? digitsArb(4, 4) : digitsArb(3, 3);
}

// Everything in value as text, so a spec can search it for card or bank data.
// JSON.stringify drops an Error's message, so Errors are written out by hand.
export function textOf(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (value instanceof Error) {
    return `${value.name}: ${value.message}`;
  }
  return (
    JSON.stringify(value, (_key, inner) =>
      inner instanceof Error ? textOf(inner) : inner,
    ) || String(value)
  );
}

// The key pair parts of jsencrypt that src/payment-providers/declarations.d.ts
// leaves out. They exist in jsencrypt 3.1.0; only the tests use them.
interface JSEncryptKeyPair {
  getPublicKey(): string;
  getPrivateKey(): string;
  setPrivateKey(key: string): void;
  decrypt(value: string): string | false;
}

export interface TestKeyPair {
  publicKey: string;
  decrypt(value: string): string | false;
}

// A throwaway 1024-bit RSA key pair (the jsencrypt default), made in the test
export function makeTestKeyPair(): TestKeyPair {
  const keyPair = new JSEncrypt() as unknown as JSEncryptKeyPair;
  const decryptor = new JSEncrypt() as unknown as JSEncryptKeyPair;
  decryptor.setPrivateKey(keyPair.getPrivateKey());
  return {
    publicKey: keyPair.getPublicKey(),
    decrypt: (value: string) => decryptor.decrypt(value),
  };
}

// Test RSA public key, the same one tsys.spec.ts uses. Fixed, so the specs
// that only need a valid key do not make one each run.
export const testPublicKey =
  '-----BEGIN PUBLIC KEY-----MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCH+HoBX8drfBn88Z49gYnK7Z9FVbbBg76lXHfoEUSPHLuzQ9ws4fR3PzDcKO3VIb6/9g3VBfFvMLrdimAGRwqmm4kk/JnnDFWF/HBVmncRTtDkNPuEN15+XJSB8RcvUVQ7s8gkutCU/w2ZXzI5+7XpEyX08Ao7f2IKuncBQmDQJwIDAQAB-----END PUBLIC KEY-----';

// The URL ccp.ts fetches the CCP staging key from
export const ccpStagingKeyUri =
  'https://ccp-stage-aws.cru.org/api/v1/rest/client-encryption-keys/current';

// The hosts tsys.ts loads the TSYS library from
const tsysHosts: { [env: string]: string } = {
  staging: 'https://stagegw.transnox.com',
  production: 'https://gateway.transit-pass.com',
};

// The URL tsys.ts loads the TSYS library from for these init values
export function tsysLibraryUrl(
  env: string,
  deviceId: string,
  manifest: string,
) {
  return `${tsysHosts[env]}/transit-tsep-web/jsView/${deviceId}?${manifest}`;
}

// The URL our fake TSYS library tells tsys.ts to send the card to
export function tsysTokenUrl(env: string) {
  return `${tsysHosts[env]}/transit-tsep-web/generateTsepToken`;
}

// A stand-in for the TSYS library script. tsys.ts runs it and reads the token
// URL, key and key ID from these three functions, like the real one.
export function fakeTsysLibrary(env: string, publicKey: string) {
  return [
    `function getUrl() { return ${JSON.stringify(`${tsysHosts[env]}/transit-tsep-web`)}; }`,
    `function getKey() { return ${JSON.stringify(publicKey)}; }`,
    "function getKeyId() { return 'test-key-id'; }",
  ].join('\n');
}

// Runs each item through run, one after another, then returns what finish
// returns. If any run rejects, the rest are skipped and the promise rejects.
export function runInOrder<T, R>(
  items: T[],
  run: (item: T, index: number) => Promise<unknown>,
  finish: () => R,
): Promise<R> {
  return items
    .reduce(
      (previous: Promise<unknown>, item, index) =>
        previous.then(() => run(item, index)),
      Promise.resolve(),
    )
    .then(() => finish());
}

// Runs check on the Observable's value. Fails the spec if it errors instead.
export function checkValue<T>(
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
export function checkError<T>(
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
