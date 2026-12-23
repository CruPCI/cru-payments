// Rule 2 for the cardFields helper (EP-2343, criterion 17): whatever the card page
// sends and whatever the app does, nothing the helper logs, stores, rejects with or
// passes to a ready, change or error handler holds the card number, the CVV or the
// token. Only a resolved result may hold the token and CVV, and only for the caller.
// No network: the frame's src is recorded, not loaded, and the spec plays the page.
import * as fc from 'fast-check';
import { cardFields, CardFields } from '../card-fields/card-fields';
import { digitsArb, testCardNumbers, textOf } from './helpers';

// A failure prints a seed and path. helpers.ts says how to replay it.
// Each run adds a frame to the page, so keep this small.
const NUM_RUNS = 40;
const TIMEOUT = 30000;
const ORIGIN = 'https://localhost.cru.org:3000';

type Data = { [key: string]: unknown };

const realSetTimeout = window.setTimeout.bind(window);
function flush(): Promise<void> {
  return new Promise((resolve) => realSetTimeout(resolve, 0));
}

interface Secrets {
  cardNumber: string;
  cvv: string;
  token: string;
}

const secretsArb: fc.Arbitrary<Secrets> = fc.record({
  cardNumber: fc.constantFrom(...testCardNumbers),
  cvv: digitsArb(3, 4),
  token: fc
    .stringMatching(/^[A-Za-z0-9]{12,16}$/)
    .map((token) => 'TOK' + token),
});

// Extra fields a broken or hostile page might add, holding the secrets.
function leakyFields(secrets: Secrets): Data {
  return {
    cardNumber: secrets.cardNumber,
    number: secrets.cardNumber,
    cvv: secrets.cvv,
    cvv2: secrets.cvv,
    tsepToken: secrets.token,
    message: 'x ' + secrets.cardNumber,
    data: { cvv2: secrets.cvv, body: secrets.cardNumber },
    tsysCode: 'TSEPERR' + secrets.cvv + ' ' + secrets.cardNumber,
  };
}

type Action =
  | { kind: 'ready' }
  | { kind: 'change' }
  | { kind: 'tokenize' }
  | { kind: 'result'; sameId: boolean }
  | { kind: 'error'; code: string; sameId: boolean; withId: boolean }
  | { kind: 'load' }
  | { kind: 'tick'; ms: number }
  | { kind: 'destroy' };

const actionArb: fc.Arbitrary<Action> = fc.oneof(
  fc.constant<Action>({ kind: 'ready' }),
  fc.constant<Action>({ kind: 'change' }),
  fc.constant<Action>({ kind: 'tokenize' }),
  fc.record({
    kind: fc.constant('result'),
    sameId: fc.boolean(),
  }) as fc.Arbitrary<Action>,
  fc.record({
    kind: fc.constant('error'),
    code: fc.constantFrom(
      'invalid',
      'tokenize-failed',
      'busy',
      'bad-init',
      'not-started',
      'odd',
    ),
    sameId: fc.boolean(),
    withId: fc.boolean(),
  }) as fc.Arbitrary<Action>,
  fc.constant<Action>({ kind: 'load' }),
  fc.record({
    kind: fc.constant('tick'),
    ms: fc.constantFrom(1000, 15000, 30000),
  }) as fc.Arbitrary<Action>,
  fc.constant<Action>({ kind: 'destroy' }),
);

// Records what a token request rejects with. A result is the caller's, so it is not kept.
function keepRejection(request: PromiseLike<unknown>, seen: unknown[]): void {
  request.then(
    () => undefined,
    (error) => seen.push(error),
  );
}

const modeArb = fc.constantFrom('full', 'cvv-only', 'edit');

describe('property: cardFields never leaks card data', () => {
  let srcDescriptor: PropertyDescriptor | undefined;
  let target: HTMLElement;

  beforeEach(() => {
    srcDescriptor = Object.getOwnPropertyDescriptor(
      HTMLIFrameElement.prototype,
      'src',
    );
    Object.defineProperty(HTMLIFrameElement.prototype, 'src', {
      configurable: true,
      get: () => '',
      set: () => undefined,
    });
    target = document.createElement('div');
    document.body.appendChild(target);
  });

  afterEach(() => {
    if (target.parentNode) {
      target.parentNode.removeChild(target);
    }
    if (srcDescriptor) {
      Object.defineProperty(HTMLIFrameElement.prototype, 'src', srcDescriptor);
    }
  });

  it(
    'logs, stores, rejects and tells handlers nothing secret, for any run of messages',
    (done) => {
      // Spied once for the whole property, and cleared before each run.
      const consoleSpies = (
        ['log', 'info', 'warn', 'error', 'debug', 'trace'] as (keyof Console)[]
      ).map((name) => spyOn(console, name));
      const setItem = spyOn(Storage.prototype, 'setItem');
      fc.assert(
        fc.asyncProperty(
          secretsArb,
          modeArb,
          // Most runs start the page and ask for a token, so answers have someone to reach.
          fc
            .array(actionArb, { minLength: 1, maxLength: 25 })
            .map((rest) =>
              (
                [
                  { kind: 'load' },
                  { kind: 'ready' },
                  { kind: 'tokenize' },
                ] as Action[]
              ).concat(rest),
            ),
          async (secrets, mode, actions) => {
            const seen: unknown[] = [];
            consoleSpies.forEach((spy) => spy.calls.reset());
            setItem.calls.reset();
            const cookieBefore = document.cookie;
            jasmine.clock().install();
            let fields: CardFields | undefined;
            try {
              fields = cardFields.mount(target, {
                env: 'local',
                mode: mode as 'full',
                language: 'en',
                deviceId: '12345678901234',
                manifest: '0123456789abcdef0123456789abcdef',
                savedCard: {
                  lastFour: '1111',
                  expiryMonth: '12',
                  expiryYear: '2027',
                },
              });
              const live = fields;
              (['ready', 'change', 'error'] as const).forEach((event) =>
                live.on(event as 'change', (data) => seen.push(data)),
              );
              const frame = target.querySelector('iframe') as HTMLIFrameElement;
              const win = frame.contentWindow as Window;
              const posted = spyOn(win, 'postMessage');
              const send = (data: Data) =>
                window.dispatchEvent(
                  new MessageEvent('message', {
                    data: { v: 1, ...data },
                    origin: ORIGIN,
                    source: win,
                  }),
                );
              const lastId = () => {
                const asks = posted.calls
                  .allArgs()
                  .map((args: unknown[]) => args[0] as Data)
                  .filter((m) => m.type === 'tokenize');
                return asks.length ? asks[asks.length - 1].id : 1;
              };

              for (const action of actions) {
                const extra = leakyFields(secrets);
                switch (action.kind) {
                  case 'ready':
                    send({ type: 'ready', height: 100, ...extra });
                    break;
                  case 'change':
                    send({
                      ...extra,
                      type: 'change',
                      valid: true,
                      brand: 'Visa',
                      errors: { cvv: ['required'] },
                    });
                    break;
                  case 'tokenize':
                    keepRejection(live.tokenize(), seen);
                    break;
                  case 'result':
                    send({
                      ...extra,
                      type: 'result',
                      id: action.sameId ? lastId() : 'other',
                    });
                    break;
                  case 'error': {
                    const message: Data = {
                      ...extra,
                      type: 'error',
                      code: action.code,
                    };
                    if (action.withId) {
                      message.id = action.sameId ? lastId() : 'other';
                    } else {
                      delete message.id;
                    }
                    send(message);
                    break;
                  }
                  case 'load':
                    frame.dispatchEvent(new Event('load'));
                    break;
                  case 'tick':
                    jasmine.clock().tick(action.ms);
                    break;
                  case 'destroy':
                    live.destroy();
                    break;
                }
                await flush();
              }
              live.destroy();
              await flush();

              const text = textOf(seen);
              [secrets.cardNumber, secrets.cvv, secrets.token, 'cvv2'].forEach(
                (secret) => {
                  if (text.indexOf(secret) !== -1) {
                    throw new Error('a handler or rejection held card data');
                  }
                },
              );
              consoleSpies.forEach((spy) => {
                if (spy.calls.count() > 0) {
                  throw new Error('cardFields wrote to the console');
                }
              });
              if (
                setItem.calls.count() > 0 ||
                document.cookie !== cookieBefore
              ) {
                throw new Error('cardFields stored something');
              }
            } finally {
              if (fields) {
                fields.destroy();
              }
              jasmine.clock().uninstall();
            }
          },
        ),
        { numRuns: NUM_RUNS },
      ).then(done, done.fail);
    },
    TIMEOUT,
  );
});
