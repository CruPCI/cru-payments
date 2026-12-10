// Rule 5: card data goes only to TSYS.
// For any test card, creditCard.encrypt makes exactly two requests, both to
// the TSYS host for the env it was set up with: one that loads the TSYS
// library and carries no card data, and one that sends the card number
// encrypted (never in plain text) with the CVV and expiry date. It sends
// nothing any other way: no beacon, image request or XMLHttpRequest.
// No live calls: fetch-mock answers with a fake TSYS library and a test key.
import * as fc from 'fast-check';
import * as fetchMock from 'fetch-mock';
import * as creditCard from '../credit-card/credit-card';
import { cleanInput } from '../utils/parsing';
import {
  checkValue,
  digitsArb,
  fakeTsysLibrary,
  makeTestKeyPair,
  testCardNumbers,
  TestKeyPair,
  textOf,
  tsysLibraryUrl,
  tsysTokenUrl,
} from './helpers';

// A failure prints a seed and path. helpers.ts says how to replay it.
const NUM_RUNS = 100;
const TIMEOUT = 60000;

const envArb = fc.constantFrom('staging', 'production');

// Test cards as a donor might type them
const cardInputArb = fc.oneof(
  fc.constantFrom(...testCardNumbers),
  fc
    .constantFrom(...testCardNumbers)
    .map((card) => card.replace(/(\d{4})(?=\d)/g, '$1 ')),
  fc
    .constantFrom(...testCardNumbers)
    .map((card) => card.replace(/(\d{4})(?=\d)/g, '$1-')),
);

// The CVV length has to match the card type, or validate stops the call
function cvvArbFor(cardNumber: string) {
  const isAmex = /^3[47]/.test(cleanInput(cardNumber));
  return isAmex ? digitsArb(4, 4) : digitsArb(3, 3);
}

const cardDetailsArb = cardInputArb.chain((card) =>
  fc.record({
    card: fc.constant(card),
    cvv: cvvArbFor(card),
    month: fc.integer({ min: 1, max: 12 }),
    year: fc.integer({ min: 2016, max: 2040 }),
  }),
);

type Call = [string, { method?: string; body?: string }];

// With no route name, fetch-mock 5 returns every call split into matched and
// unmatched. Its typings only describe the call list for one route.
function recordedCalls() {
  return fetchMock.calls() as unknown as {
    matched: Call[];
    unmatched: Call[];
  };
}

function allCalls(): Call[] {
  const calls = recordedCalls();
  return calls.matched.concat(calls.unmatched);
}

function unmatchedCalls(): Call[] {
  return recordedCalls().unmatched;
}

describe('property: card data goes only to TSYS', () => {
  let tsysKey: TestKeyPair;
  // Other ways to send data that fetch-mock does not see. Jasmine puts each
  // one back after the spec.
  let sideChannels: jasmine.Spy[];

  beforeAll(() => {
    tsysKey = makeTestKeyPair();
  }, TIMEOUT);

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2015, 3, 1)); // Apr 01 2015
    sideChannels = [
      spyOn(navigator, 'sendBeacon').and.returnValue(true),
      spyOnProperty(HTMLImageElement.prototype, 'src', 'set'),
      spyOn(XMLHttpRequest.prototype, 'open'),
    ];
  });

  afterEach(() => {
    jasmine.clock().uninstall();
    fetchMock.restore();
  });

  it(
    'sends the card only to the TSYS host, with the number encrypted',
    (done) => {
      fc.assert(
        fc.asyncProperty(envArb, cardDetailsArb, (env, details) => {
          const cardNumber = cleanInput(details.card);
          const libraryUrl = tsysLibraryUrl(
            env,
            'test-device',
            'test-manifest',
          );
          fetchMock.restore();
          fetchMock.once(libraryUrl, fakeTsysLibrary(env, tsysKey.publicKey));
          // Wrapped in body so fetch-mock does not read status as the HTTP status
          fetchMock.once(tsysTokenUrl(env), {
            body: { status: 'PASS', tsepToken: 'test-token' },
          });
          creditCard.init(env, 'test-device', 'test-manifest');

          return checkValue(
            creditCard.encrypt(
              details.card,
              details.cvv,
              details.month,
              details.year,
            ),
            (response: { tsepToken: string }) => {
              const calls = allCalls();
              expect(unmatchedCalls()).toEqual([]);
              expect(calls.map(([url]) => url)).toEqual([
                libraryUrl,
                tsysTokenUrl(env),
              ]);
              // No beacon, image or XMLHttpRequest sends anything
              sideChannels.forEach((spy) => expect(spy).not.toHaveBeenCalled());
              const noSideChannel = sideChannels.every(
                (spy) => spy.calls.count() === 0,
              );

              // Loading the library sends no card data at all
              const [, libraryRequest] = calls[0];
              const libraryText = calls[0][0] + textOf(libraryRequest || {});
              const libraryClean =
                libraryText.indexOf(cardNumber) === -1 &&
                libraryText.indexOf(details.cvv) === -1;

              // The token request has the number only in encrypted form
              const [, tokenRequest] = calls[1];
              const sent = JSON.parse(tokenRequest.body);
              const month = String(details.month);
              const expiry = `${month.length === 1 ? '0' + month : month}/${details.year}`;
              const noPlainNumber =
                (calls[1][0] + tokenRequest.body).indexOf(cardNumber) === -1;

              return (
                response.tsepToken === 'test-token' &&
                noSideChannel &&
                libraryClean &&
                tokenRequest.method === 'POST' &&
                noPlainNumber &&
                tsysKey.decrypt(sent.encCardNumber) === cardNumber &&
                sent.cvv2 === details.cvv &&
                sent.expirationDate === expiry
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
