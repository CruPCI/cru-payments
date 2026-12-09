// Rule 2: card data never leaks.
// For any TSYS-style error response body, the CVV2 redaction removes the CVV
// value. On every error path we can drive without the network, no error
// message or Observable error contains the card number or the CVV.
// No live TSYS calls: fetch is stubbed with fetch-mock and TSYS data with spies.
import * as fc from 'fast-check';
import * as fetchMock from 'fetch-mock';
import { Observable } from 'rxjs/Observable';
import 'rxjs/add/observable/of';
import 'rxjs/add/operator/toPromise';
import * as creditCard from '../credit-card/credit-card';
import * as tsys from '../payment-providers/tsys/tsys';

const NUM_RUNS = 200;
const TIMEOUT = 30000;

// Test RSA public key, the same one tsys.spec.ts uses
const validKey =
  '-----BEGIN PUBLIC KEY-----MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCH+HoBX8drfBn88Z49gYnK7Z9FVbbBg76lXHfoEUSPHLuzQ9ws4fR3PzDcKO3VIb6/9g3VBfFvMLrdimAGRwqmm4kk/JnnDFWF/HBVmncRTtDkNPuEN15+XJSB8RcvUVQ7s8gkutCU/w2ZXzI5+7XpEyX08Ao7f2IKuncBQmDQJwIDAQAB-----END PUBLIC KEY-----';

// Well-known test card numbers, not real cards
const testCardNumbers = [
  '4111111111111111',
  '4012888888881881',
  '5555555555554444',
  '5105105105105100',
  '378282246310005',
  '371449635398431',
  '6011111111111117',
  '30569309025904',
];

interface TsysError {
  message: string;
  data: { body?: string; [key: string]: unknown };
}

const cardNumberArb = fc.constantFrom(...testCardNumbers);

const cvvArb = fc
  .array(fc.constantFrom('0', '1', '2', '3', '4', '5', '6', '7', '8', '9'), {
    minLength: 3,
    maxLength: 4,
  })
  .map((digits) => digits.join(''));

const httpErrorStatusArb = fc.integer({ min: 400, max: 599 });

// Extra fields TSYS might send back next to cvv2
const otherFieldsArb = fc.dictionary(
  fc.string().filter((key) => key !== 'cvv2' && key !== '__proto__'),
  fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null)),
  { maxKeys: 6 },
);

// A TSYS-style JSON body with cvv2 at a random spot and random spacing
const tsysBodyArb = fc.record({
  cvv: cvvArb,
  status: fc.constantFrom('FAILURE', 'FAIL', 'ERROR'),
  message: fc.string(),
  otherFields: otherFieldsArb,
  cvvPosition: fc.nat({ max: 8 }),
  indent: fc.constantFrom<string | number | undefined>(
    undefined,
    0,
    1,
    2,
    4,
    '\t',
  ),
});

type TsysBody = {
  cvv: string;
  status: string;
  message: string;
  otherFields: { [key: string]: unknown };
  cvvPosition: number;
  indent: string | number | undefined;
};

// Builds the body with cvv2 set to cvv2Value, keeping the same field order
function buildBody(body: TsysBody, cvv2Value: string) {
  const entries: [string, unknown][] = [
    ['status', body.status],
    ['message', body.message],
  ];
  Object.keys(body.otherFields).forEach((key) => {
    if (key !== 'status' && key !== 'message') {
      entries.push([key, body.otherFields[key]]);
    }
  });
  const position = Math.min(body.cvvPosition, entries.length);
  entries.splice(position, 0, ['cvv2', cvv2Value]);
  const result: { [key: string]: unknown } = {};
  entries.forEach(([key, value]) => {
    result[key] = value;
  });
  return result;
}

// True if the CVV digits also show up somewhere that is not card data: another
// field of the body, or the HTTP status code (a CVV of 404 and a 404 status).
// Then finding the digits in the error does not mean the CVV leaked.
function cvvShowsUpElsewhere(body: TsysBody, status?: number) {
  const result = buildBody(body, '');
  delete result.cvv2;
  return (
    JSON.stringify(result).indexOf(body.cvv) !== -1 ||
    (status !== undefined && String(status).indexOf(body.cvv) !== -1)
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

function serialize(error: unknown) {
  return typeof error === 'string' ? error : JSON.stringify(error);
}

function leaksCardNumber(error: unknown, cardNumber: string) {
  return serialize(error).indexOf(cardNumber) !== -1;
}

describe('property: card data never leaks', () => {
  afterEach(() => {
    fetchMock.restore();
  });

  describe('cvv2 redaction of a TSYS error body', () => {
    it(
      'removes the cvv2 value from any TSYS-style error body',
      (done) => {
        fc.assert(
          fc.asyncProperty(tsysBodyArb, httpErrorStatusArb, (body, status) => {
            const raw = JSON.stringify(
              buildBody(body, body.cvv),
              null,
              body.indent,
            );
            fetchMock.restore();
            fetchMock.once(
              '<property url>',
              new Response(raw, { status, statusText: 'Error' }),
            );
            return checkError(
              tsys._makeRequest(
                '<property url>',
                {},
                (request: Request) => request.json(),
                'testing redaction',
              ),
              (error: TsysError) => {
                expect(error.message).toEqual(
                  'Server error while testing redaction',
                );
                const parsed = JSON.parse(error.data.body);
                expect(parsed.cvv2).toEqual('[REDACTED]');
                // Nothing else in the body changed
                expect(JSON.stringify(parsed)).toEqual(
                  JSON.stringify(buildBody(body, '[REDACTED]')),
                );
                if (!cvvShowsUpElsewhere(body, status)) {
                  expect(serialize(error)).not.toContain(body.cvv);
                }
                return (
                  parsed.cvv2 === '[REDACTED]' &&
                  (cvvShowsUpElsewhere(body, status) ||
                    serialize(error).indexOf(body.cvv) === -1)
                );
              },
            );
          }),
          { numRuns: NUM_RUNS },
        ).then(done, done.fail);
      },
      TIMEOUT,
    );
  });

  describe('creditCard.encrypt with invalid details', () => {
    beforeEach(() => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2015, 3, 1)); // Apr 01 2015
    });
    afterEach(() => {
      jasmine.clock().uninstall();
    });

    it(
      'never puts the card number or CVV in the error',
      (done) => {
        fc.assert(
          fc.asyncProperty(
            cardNumberArb,
            cvvArb,
            fc.integer({ min: 1, max: 12 }),
            fc.integer({ min: 2000, max: 2014 }), // expired
            (cardNumber, cvv, month, year) =>
              checkError(
                creditCard.encrypt(cardNumber, cvv, month, year),
                (error) => {
                  expect(error).toEqual('Credit card details invalid');
                  return (
                    !leaksCardNumber(error, cardNumber) &&
                    serialize(error).indexOf(cvv) === -1
                  );
                },
              ),
          ),
          { numRuns: NUM_RUNS },
        ).then(done, done.fail);
      },
      TIMEOUT,
    );
  });

  describe('tsys.encrypt', () => {
    let fetchTsysData: jasmine.Spy;

    beforeEach(() => {
      fetchTsysData = spyOn(tsys, '_fetchTsysData').and.returnValue(
        Observable.of({ url: '<url>', key: validKey, keyId: '<keyId>' }),
      );
      tsys.init('staging', '<deviceId>', '<manifest>');
    });

    it(
      'never puts card data in the error when init was not called',
      (done) => {
        fc.assert(
          fc.asyncProperty(cardNumberArb, cvvArb, (cardNumber, cvv) => {
            tsys.init('staging', '', '');
            return checkError(
              tsys.encrypt(cardNumber, cvv, 12, 2030),
              (error: TsysError) => {
                expect(error.message).toEqual('Device ID not set');
                return (
                  !leaksCardNumber(error, cardNumber) &&
                  serialize(error).indexOf(cvv) === -1
                );
              },
            );
          }),
          { numRuns: NUM_RUNS },
        ).then(done, done.fail);
      },
      TIMEOUT,
    );

    it(
      'never puts card data in the error when the manifest was not set',
      (done) => {
        fc.assert(
          fc.asyncProperty(cardNumberArb, cvvArb, (cardNumber, cvv) => {
            tsys.init('staging', '<deviceId>', '');
            return checkError(
              tsys.encrypt(cardNumber, cvv, 12, 2030),
              (error: TsysError) => {
                expect(error.message).toEqual('Manifest not set');
                return (
                  !leaksCardNumber(error, cardNumber) &&
                  serialize(error).indexOf(cvv) === -1
                );
              },
            );
          }),
          { numRuns: NUM_RUNS },
        ).then(done, done.fail);
      },
      TIMEOUT,
    );

    it(
      'never puts card data in the error when the TSYS key is bad',
      (done) => {
        fetchTsysData.and.returnValue(
          Observable.of({ url: '<url>', key: '<key>', keyId: '<keyId>' }),
        );
        fc.assert(
          fc.asyncProperty(cardNumberArb, cvvArb, (cardNumber, cvv) =>
            checkError(
              tsys.encrypt(cardNumber, cvv, 12, 2030),
              (error: TsysError) => {
                expect(error.message).toEqual('Encryption error');
                return (
                  !leaksCardNumber(error, cardNumber) &&
                  serialize(error).indexOf(cvv) === -1
                );
              },
            ),
          ),
          { numRuns: NUM_RUNS },
        ).then(done, done.fail);
      },
      TIMEOUT,
    );

    it(
      'strips cvv2 from a failed tokenization response',
      (done) => {
        const makeRequest = spyOn(tsys, '_makeRequest');
        fc.assert(
          fc.asyncProperty(cardNumberArb, tsysBodyArb, (cardNumber, body) => {
            makeRequest.and.returnValue(
              Observable.of(buildBody(body, body.cvv)),
            );
            return checkError(
              tsys.encrypt(cardNumber, body.cvv, 12, 2030),
              (error: TsysError) => {
                expect(error.message).toEqual('Tokenization error');
                expect(error.data.cvv2).toBeUndefined();
                const cvvElsewhere = cvvShowsUpElsewhere(body);
                return (
                  !('cvv2' in error.data) &&
                  !leaksCardNumber(error, cardNumber) &&
                  (cvvElsewhere || serialize(error).indexOf(body.cvv) === -1)
                );
              },
            );
          }),
          { numRuns: NUM_RUNS },
        ).then(done, done.fail);
      },
      TIMEOUT,
    );

    it(
      'redacts cvv2 from a tokenization server error',
      (done) => {
        fc.assert(
          fc.asyncProperty(
            cardNumberArb,
            tsysBodyArb,
            httpErrorStatusArb,
            (cardNumber, body, status) => {
              fetchMock.restore();
              fetchMock.once(
                '<url>/generateTsepToken',
                new Response(
                  JSON.stringify(buildBody(body, body.cvv), null, body.indent),
                  { status, statusText: 'Error' },
                ),
              );
              return checkError(
                tsys.encrypt(cardNumber, body.cvv, 12, 2030),
                (error: TsysError) => {
                  expect(error.message).toEqual(
                    'Server error while performing tokenization',
                  );
                  const cvvElsewhere = cvvShowsUpElsewhere(body, status);
                  return (
                    JSON.parse(error.data.body).cvv2 === '[REDACTED]' &&
                    !leaksCardNumber(error, cardNumber) &&
                    (cvvElsewhere || serialize(error).indexOf(body.cvv) === -1)
                  );
                },
              );
            },
          ),
          { numRuns: NUM_RUNS },
        ).then(done, done.fail);
      },
      TIMEOUT,
    );

    it(
      'never puts card data in a network error',
      (done) => {
        fc.assert(
          fc.asyncProperty(cardNumberArb, cvvArb, (cardNumber, cvv) => {
            fetchMock.restore();
            fetchMock.once('<url>/generateTsepToken', {
              throws: new TypeError('Failed to fetch'),
            });
            return checkError(
              tsys.encrypt(cardNumber, cvv, 12, 2030),
              (error: TsysError) => {
                expect(error.message).toEqual(
                  'Network error while performing tokenization',
                );
                const text = serialize(error) + String(error.data);
                return (
                  text.indexOf(cardNumber) === -1 && text.indexOf(cvv) === -1
                );
              },
            );
          }),
          { numRuns: NUM_RUNS },
        ).then(done, done.fail);
      },
      TIMEOUT,
    );
  });
});
