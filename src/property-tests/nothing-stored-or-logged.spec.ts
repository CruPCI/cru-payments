// Rule 7: card and bank data is never stored or logged.
// For any run of public calls (validate, errors, card and bank encrypt, with
// TSYS and CCP passing, failing, erroring or unreachable), nothing is written
// to localStorage, sessionStorage, cookies, a new global or the value of any
// window property, the module state tsys.ts keeps between calls (_env,
// _deviceId and _manifest) holds no card or bank data, and nothing with card
// or bank data in it goes to the console. Only the TSYS module state is
// checked here, not the CCP module or any other module.
// No live calls: fetch-mock answers with a fake TSYS library and a test key.
import * as fc from 'fast-check';
import * as fetchMock from 'fetch-mock';
import * as bankAccount from '../bank-account/bank-account';
import * as creditCard from '../credit-card/credit-card';
import * as ccp from '../payment-providers/ccp/ccp';
import * as tsys from '../payment-providers/tsys/tsys';
import { cleanInput } from '../utils/parsing';
import {
  ccpStagingKeyUri,
  cvvArbFor,
  digitsArb,
  fakeTsysLibrary,
  makeTestKeyPair,
  runInOrder,
  testCardNumbers,
  TestKeyPair,
  textOf,
  tsysLibraryUrl,
  tsysTokenUrl,
} from './helpers';

// A failure prints a seed and path. helpers.ts says how to replay it.
const NUM_RUNS = 50;
const TIMEOUT = 120000;

const consoleMethods: (keyof Console)[] = [
  'log',
  'info',
  'warn',
  'error',
  'debug',
  'trace',
];

const cardStepArb = fc.constantFrom(...testCardNumbers).chain((card) =>
  fc.record({
    kind: fc.constantFrom('validateCard', 'encryptCard'),
    card: fc.constant(card),
    cvv: cvvArbFor(card),
    month: fc.integer({ min: 1, max: 12 }),
    year: fc.integer({ min: 2016, max: 2040 }),
    tsys: fc.constantFrom('pass', 'fail', 'serverError', 'networkError'),
  }),
);

const bankStepArb = fc.record({
  kind: fc.constantFrom('validateBank', 'encryptBank'),
  routing: fc.constantFrom('021000021', '267084131', '123456789'),
  // Any valid length (2 to 17 digits). Short ones are left out of the
  // checks that could match them by chance (see secretsOf and the window scan).
  account: digitsArb(2, 17),
  ccp: fc.constantFrom('key', 'backupKey', 'noKey'),
});

type CardStep = {
  kind: string;
  card: string;
  cvv: string;
  month: number;
  year: number;
  tsys: string;
};
type BankStep = { kind: string; routing: string; account: string; ccp: string };
type Step = CardStep | BankStep;

const stepsArb = fc.array(fc.oneof(cardStepArb, bankStepArb), {
  minLength: 1,
  maxLength: 8,
});

function storageSnapshot(storage: Storage) {
  const entries: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    entries.push(`${key}=${storage.getItem(key)}`);
  }
  return entries.sort();
}

function snapshot() {
  return {
    local: storageSnapshot(window.localStorage),
    session: storageSnapshot(window.sessionStorage),
    cookie: document.cookie,
    globals: Object.getOwnPropertyNames(window).sort(),
  };
}

// Every string held by an own enumerable window property, or directly inside
// one that is a plain object or array. Properties that throw are skipped.
function windowStrings() {
  const win = window as unknown as { [name: string]: unknown };
  const found: string[] = [];
  const read = (holder: { [key: string]: unknown }, key: string) => {
    try {
      return holder[key];
    } catch {
      return undefined;
    }
  };
  Object.keys(win).forEach((name) => {
    const value = read(win, name);
    const isPlain =
      Array.isArray(value) ||
      (value !== null &&
        typeof value === 'object' &&
        Object.getPrototypeOf(value) === Object.prototype);
    const inner = isPlain
      ? Object.keys(value as object).map((key) =>
          read(value as { [key: string]: unknown }, key),
        )
      : [value];
    inner.forEach((item) => typeof item === 'string' && found.push(item));
  });
  return found.join('\n');
}

// Waits for an Observable to finish either way; the result does not matter here
function settle(observable: { toPromise(): Promise<unknown> }) {
  return observable.toPromise().then(
    () => undefined,
    () => undefined,
  );
}

describe('property: card and bank data is never stored or logged', () => {
  let tsysKey: TestKeyPair;
  let ccpKey: TestKeyPair;
  let consoleText: string[];

  beforeAll(() => {
    tsysKey = makeTestKeyPair();
    ccpKey = makeTestKeyPair();
  }, TIMEOUT);

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2015, 3, 1)); // Apr 01 2015
    consoleText = [];
    consoleMethods.forEach((method) => {
      spyOn(console, method).and.callFake((...args: unknown[]) => {
        consoleText.push(args.map(textOf).join(' '));
      });
    });
    tsys.init('staging', 'test-device', 'test-manifest');
  });

  afterEach(() => {
    jasmine.clock().uninstall();
    fetchMock.restore();
    ccp._clear();
  });

  function runCardStep(step: CardStep) {
    if (step.kind === 'validateCard') {
      creditCard.validate(step.card, step.cvv, step.month, step.year);
      creditCard.card.errors(step.card);
      creditCard.cvv.errors(step.cvv, creditCard.card.info.type(step.card));
      creditCard.expiryDate.errors(step.month, step.year);
      return Promise.resolve();
    }
    fetchMock.restore();
    fetchMock.once(
      tsysLibraryUrl('staging', 'test-device', 'test-manifest'),
      fakeTsysLibrary('staging', tsysKey.publicKey),
    );
    // TSYS echoes cvv2 back, so every outcome carries it
    const echo = { tsepToken: 'test-token', cvv2: step.cvv };
    const token = tsysTokenUrl('staging');
    if (step.tsys === 'pass') {
      fetchMock.once(token, { body: { ...echo, status: 'PASS' } });
    } else if (step.tsys === 'fail') {
      fetchMock.once(token, { body: { ...echo, status: 'FAIL' } });
    } else if (step.tsys === 'serverError') {
      fetchMock.once(token, {
        status: 500,
        body: { ...echo, status: 'ERROR' },
      });
    } else {
      fetchMock.once(token, { throws: new TypeError('Failed to fetch') });
    }
    return settle(
      creditCard.encrypt(step.card, step.cvv, step.month, step.year),
    );
  }

  function runBankStep(step: BankStep) {
    if (step.kind === 'validateBank') {
      bankAccount.validate(step.routing, step.account);
      bankAccount.routingNumber.errors(step.routing);
      bankAccount.accountNumber.errors(step.account);
      return Promise.resolve();
    }
    fetchMock.restore();
    if (step.ccp === 'key') {
      fetchMock.once(ccpStagingKeyUri, ccpKey.publicKey);
      bankAccount.init('staging');
    } else {
      fetchMock.once(ccpStagingKeyUri, 500);
      bankAccount.init(
        'staging',
        step.ccp === 'backupKey' ? ccpKey.publicKey : undefined,
      );
    }
    return settle(bankAccount.encrypt(step.account));
  }

  function secretsOf(steps: Step[]) {
    const secrets: string[] = [];
    steps.forEach((step) => {
      if ('card' in step) {
        secrets.push(
          cleanInput(step.card),
          step.cvv,
          `${`0${step.month}`.slice(-2)}/${step.year}`,
        );
      } else {
        // Short account numbers can show up inside other text by chance
        if (step.account.length >= 6) {
          secrets.push(step.account);
        }
      }
    });
    return secrets;
  }

  it(
    'leaves no trace of card or bank data after any run of calls',
    (done) => {
      fc.assert(
        fc.asyncProperty(stepsArb, (steps: Step[]) => {
          const before = snapshot();
          consoleText = [];
          return runInOrder(
            steps,
            (step) => ('card' in step ? runCardStep(step) : runBankStep(step)),
            () => {
              const after = snapshot();
              expect(after.local).toEqual(before.local);
              expect(after.session).toEqual(before.session);
              expect(after.cookie).toEqual(before.cookie);
              expect(after.globals).toEqual(before.globals);

              // The state tsys.ts keeps between calls is only the init values
              const moduleState = textOf([
                tsys._env,
                tsys._deviceId,
                tsys._manifest,
              ]);
              const logged = consoleText.join('\n');
              const secrets = secretsOf(steps);
              // CVVs and account numbers under 10 digits are short enough to
              // show up in window text (script URLs, timestamps) by chance
              const windowText = windowStrings();
              const inWindow = secrets.filter(
                (secret) =>
                  secret.length >= 10 && windowText.indexOf(secret) !== -1,
              );
              expect(inWindow).toEqual([]);
              // Storage, cookies, globals and window text are checked by the
              // expects above, which fail the spec. The console and module
              // state are checked here, which fails the property.
              return secrets.every(
                (secret) =>
                  logged.indexOf(secret) === -1 &&
                  moduleState.indexOf(secret) === -1,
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
