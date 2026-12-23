// Answer key for EP-2343: the cardFields helper as an app sees it.
// The app calls cruPayments.cardFields.mount(...). These specs play the card page: they send
// the page's messages to the app's window from the page's origin and frame, and read what the
// helper posts to the frame. The frame never loads a real page here: setting its src is
// recorded instead, so the frame stays a blank, same-origin window the specs can watch.
// Test card data only.
import * as creditCard from '../../credit-card/credit-card';
import * as cruPayments from '../../index';

type Data = { [key: string]: unknown };

interface CardFieldsInstance {
  warnings: string[];
  on(event: string, handler: (data: unknown) => void): void;
  tokenize(): PromiseLike<unknown>;
  destroy(): void;
}

interface CardFieldsApi {
  mount(target: string | HTMLElement, options: Data): CardFieldsInstance;
}

function cardFieldsOn(module: unknown): CardFieldsApi | undefined {
  return (module as { cardFields?: CardFieldsApi }).cardFields;
}

function api(): CardFieldsApi {
  const found = cardFieldsOn(cruPayments);
  if (!found || typeof found.mount !== 'function') {
    throw new Error('cardFields.mount is not exported from src/index.ts yet');
  }
  return found;
}

const ORIGINS: { [env: string]: string } = {
  local: 'https://localhost.cru.org:3000',
  staging: 'https://pay-stage.cru.org',
  production: 'https://pay.cru.org',
};
const LOCAL = ORIGINS.local;
const VISA = '4111111111111111';
const CVV = '123';
const TOKEN = 'aNWEmSu7RRFa1111';
const DEVICE_ID = '12345678901234';
const MANIFEST = '0123456789abcdef0123456789abcdef';
const TARGET_ID = 'answer-key-card-target';

// Fields a wrong or future page might add to a result. The helper must not pass them on.
const EXTRA_PAGE_FIELDS: Data = {
  cardNumber: VISA,
  raw: 'x',
  tsysCode: 'TSEPERR911',
};

// The page's result for a new card, as the card page sends it today.
function pageResult(id: unknown, extra: Data = {}): Data {
  return {
    v: 1,
    type: 'result',
    id,
    tsepToken: TOKEN,
    transactionId: 'TX-ABC',
    maskedCardNumber: '************1111',
    bin: '411111',
    cardType: 'Visa',
    expiryMonth: '12',
    expiryYear: '2027',
    cvv: CVV,
    ...extra,
  };
}

// Real timers, saved before any spec installs jasmine.clock().
const realSetTimeout = window.setTimeout.bind(window);

function flush(ms = 0): Promise<void> {
  return new Promise((resolve) => {
    realSetTimeout(resolve, ms);
  });
}

// ---- Keep the frame from loading a real page ----

const recordedSrc: { frame: HTMLIFrameElement; src: string }[] = [];
let srcDescriptor: PropertyDescriptor | undefined;

function srcOf(frame: HTMLIFrameElement): string {
  for (let i = recordedSrc.length - 1; i >= 0; i--) {
    if (recordedSrc[i].frame === frame) {
      return recordedSrc[i].src;
    }
  }
  return '';
}

function recordFrameSources(): void {
  recordedSrc.length = 0;
  srcDescriptor = Object.getOwnPropertyDescriptor(
    HTMLIFrameElement.prototype,
    'src',
  );
  Object.defineProperty(HTMLIFrameElement.prototype, 'src', {
    configurable: true,
    enumerable: true,
    get(this: HTMLIFrameElement) {
      return srcOf(this);
    },
    set(this: HTMLIFrameElement, value: unknown) {
      recordedSrc.push({ frame: this, src: String(value) });
    },
  });
  const realSetAttribute = Element.prototype.setAttribute;
  spyOn(Element.prototype, 'setAttribute').and.callFake(function (
    this: Element,
    name: string,
    value: string,
  ) {
    if (
      this instanceof HTMLIFrameElement &&
      String(name).toLowerCase() === 'src'
    ) {
      recordedSrc.push({ frame: this, src: String(value) });
      return;
    }
    realSetAttribute.call(this, name, value);
  });
}

function restoreFrameSources(): void {
  if (srcDescriptor) {
    Object.defineProperty(HTMLIFrameElement.prototype, 'src', srcDescriptor);
    srcDescriptor = undefined;
  }
}

// ---- Promise outcomes ----

interface Outcome {
  settled: boolean;
  resolved: boolean;
  value?: unknown;
  error?: unknown;
}

function track(promise: PromiseLike<unknown>): Outcome {
  const outcome: Outcome = { settled: false, resolved: false };
  promise.then(
    (value) => {
      outcome.settled = true;
      outcome.resolved = true;
      outcome.value = value;
    },
    (error) => {
      outcome.settled = true;
      outcome.error = error;
    },
  );
  return outcome;
}

function codeOf(error: unknown): unknown {
  return error && typeof error === 'object' ? (error as Data).code : undefined;
}

async function expectRejected(outcome: Outcome, code: string): Promise<void> {
  await flush();
  if (!outcome.settled) {
    fail(`expected a "${code}" rejection, but the request is still waiting`);
    return;
  }
  if (outcome.resolved) {
    fail(`expected a "${code}" rejection, but it resolved`);
    return;
  }
  expect(codeOf(outcome.error)).toBe(code);
  const message = (outcome.error as Data).message;
  expect(typeof message).toBe('string');
  expect((message as string).length).toBeGreaterThan(0);
}

async function expectResolved(outcome: Outcome): Promise<unknown> {
  await flush();
  if (!outcome.settled) {
    fail('expected a result, but the request is still waiting');
    return undefined;
  }
  if (!outcome.resolved) {
    fail(
      'expected a result, but it rejected with ' +
        JSON.stringify(codeOf(outcome.error)),
    );
    return undefined;
  }
  return outcome.value;
}

async function expectWaiting(outcome: Outcome): Promise<void> {
  await flush();
  if (outcome.settled) {
    fail(
      outcome.resolved
        ? 'expected the request to keep waiting, but it resolved'
        : 'expected the request to keep waiting, but it rejected with ' +
            JSON.stringify(codeOf(outcome.error)),
    );
  }
}

// ---- What the helper might keep ----

function storageKeys(): { local: string[]; session: string[] } {
  const keys = (storage: Storage) => {
    const found: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      found.push(String(storage.key(i)));
    }
    return found.sort();
  };
  return { local: keys(localStorage), session: keys(sessionStorage) };
}

// The own properties of an object as text, one property at a time, so a frame or window
// that can't be turned into JSON doesn't hide the rest.
function ownPropertiesText(holder: unknown): string {
  if (!holder || (typeof holder !== 'object' && typeof holder !== 'function')) {
    return '';
  }
  const record = holder as Data;
  return Object.getOwnPropertyNames(holder)
    .map((key) => {
      try {
        const value = record[key];
        if (typeof value === 'function') {
          return '';
        }
        return JSON.stringify(value) || '';
      } catch {
        try {
          return String(record[key]);
        } catch {
          return '';
        }
      }
    })
    .join(' ');
}

// ---- The card page, played by the spec ----

class FakePage {
  constructor(
    readonly fields: CardFieldsInstance,
    readonly frame: HTMLIFrameElement,
    readonly win: Window,
    readonly post: jasmine.Spy,
    readonly origin: string,
  ) {}

  posted(): { message: Data; targetOrigin: unknown }[] {
    return this.post.calls.allArgs().map((args: unknown[]) => ({
      message: args[0] as Data,
      targetOrigin: args[1],
    }));
  }

  ofType(type: string): Data[] {
    return this.posted()
      .map((p) => p.message)
      .filter((m) => m && m.type === type);
  }

  lastTokenizeId(): unknown {
    const asks = this.ofType('tokenize');
    return asks.length ? asks[asks.length - 1].id : undefined;
  }

  // The frame finished loading (or reloading) the card page.
  load(): void {
    this.frame.dispatchEvent(new Event('load'));
  }

  send(
    data: unknown,
    origin = this.origin,
    source: Window | null = this.win,
  ): void {
    window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
  }

  ready(height = 200): void {
    this.send({ v: 1, type: 'ready', height });
  }

  frameHeight(): number {
    return Math.round(this.frame.getBoundingClientRect().height);
  }
}

function withoutUndefined(data: Data): Data {
  const copy: Data = {};
  Object.keys(data).forEach((key) => {
    if (data[key] !== undefined) {
      copy[key] = data[key];
    }
  });
  return copy;
}

function mountOptions(extra: Data = {}): Data {
  return withoutUndefined({
    env: 'local',
    mode: 'full',
    language: 'en',
    deviceId: DEVICE_ID,
    manifest: MANIFEST,
    ...extra,
  });
}

describe('EP-2343 answer key: cardFields', () => {
  let target: HTMLElement;
  let mounted: CardFieldsInstance[];
  let extraFrames: HTMLIFrameElement[];

  function mount(
    extra: Data = {},
    where: string | HTMLElement = target,
  ): CardFieldsInstance {
    const fields = api().mount(where, mountOptions(extra));
    mounted.push(fields);
    return fields;
  }

  function open(extra: Data = {}): FakePage {
    const fields = mount(extra);
    const frame = target.querySelector('iframe');
    if (!frame || !frame.contentWindow) {
      throw new Error('mount added no frame to the target');
    }
    const win = frame.contentWindow;
    const post = spyOn(win, 'postMessage');
    const env = mountOptions(extra).env as string;
    return new FakePage(fields, frame, win, post, ORIGINS[env] || LOCAL);
  }

  function started(extra: Data = {}, height = 200): FakePage {
    const page = open(extra);
    page.load();
    page.ready(height);
    return page;
  }

  function otherFrameWindow(): Window {
    const other = document.createElement('iframe');
    document.body.appendChild(other);
    extraFrames.push(other);
    return other.contentWindow as Window;
  }

  beforeEach(() => {
    mounted = [];
    extraFrames = [];
    recordFrameSources();
    target = document.createElement('div');
    target.id = TARGET_ID;
    target.style.width = '400px';
    document.body.appendChild(target);
  });

  afterEach(() => {
    mounted.forEach((fields) => {
      try {
        fields.destroy();
      } catch {
        // A spec that expects destroy to work checks it itself.
      }
    });
    if (target.parentNode) {
      target.parentNode.removeChild(target);
    }
    extraFrames.forEach((frame) => {
      if (frame.parentNode) {
        frame.parentNode.removeChild(frame);
      }
    });
    restoreFrameSources();
    jasmine.clock().uninstall();
  });

  describe('exports', () => {
    it('cruPayments.cardFields has mount (src/index.ts)', () => {
      const found = cardFieldsOn(cruPayments);
      expect(found).toBeDefined();
      expect(typeof (found && found.mount)).toBe('function');
    });

    it('the cards-only file also offers cardFields (src/credit-card/credit-card.ts)', () => {
      const found = cardFieldsOn(creditCard);
      expect(found).toBeDefined();
      expect(typeof (found && found.mount)).toBe('function');
    });
  });

  // Criterion 1
  describe('the frame', () => {
    it('shows the card page in a frame inside the target, from a selector', () => {
      const before = document.querySelectorAll('iframe').length;
      mount({}, '#' + TARGET_ID);
      const frames = target.querySelectorAll('iframe');
      expect(frames.length).toBe(1);
      expect(document.querySelectorAll('iframe').length).toBe(before + 1);

      const src = srcOf(frames[0]);
      const url = new URL(src, 'https://wrong.example');
      expect(url.origin).toBe(LOCAL);
      expect(url.pathname).toBe('/card/v1/');
    });

    it('shows the card page in a frame inside a target element', () => {
      mount();
      expect(target.querySelectorAll('iframe').length).toBe(1);
    });

    it('points the frame at the staging and live card pages', () => {
      ['staging', 'production'].forEach((env) => {
        const fields = mount({ env });
        const frame = target.querySelector('iframe') as HTMLIFrameElement;
        const url = new URL(srcOf(frame), 'https://wrong.example');
        expect(url.origin).toBe(ORIGINS[env]);
        expect(url.pathname).toBe('/card/v1/');
        fields.destroy();
      });
    });

    it('gives the frame a title in the donor language, the sandbox, full width and no border', () => {
      mount();
      const frame = target.querySelector('iframe') as HTMLIFrameElement;
      expect(frame.title).toBe('Card details');
      const sandbox = (frame.getAttribute('sandbox') || '')
        .split(/\s+/)
        .filter((token) => token !== '')
        .sort();
      expect(sandbox).toEqual(['allow-same-origin', 'allow-scripts']);
      const style = window.getComputedStyle(frame);
      expect(style.borderTopWidth).toBe('0px');
      expect(style.borderLeftWidth).toBe('0px');
      expect(Math.round(frame.getBoundingClientRect().width)).toBe(400);
    });

    it('titles the frame in Spanish for language es', () => {
      mount({ language: 'es' });
      const frame = target.querySelector('iframe') as HTMLIFrameElement;
      expect(frame.title).toBe('Datos de la tarjeta');
    });

    it("sets the frame's height from ready, then from each resize", () => {
      const page = started({}, 321);
      expect(page.frameHeight()).toBe(321);

      page.send({ v: 1, type: 'resize', height: 150 });
      expect(page.frameHeight()).toBe(150);

      page.send({ v: 1, type: 'resize', height: 287 });
      expect(page.frameHeight()).toBe(287);
    });
  });

  // Criterion 2
  describe('what the app hears', () => {
    it('fires ready once, after the page says ready', () => {
      const page = open();
      const onReady = jasmine.createSpy('ready');
      page.fields.on('ready', onReady);
      page.load();
      expect(onReady).not.toHaveBeenCalled();

      page.ready();
      expect(onReady).toHaveBeenCalledTimes(1);
    });

    it('passes on each change with only valid, brand and errors, never card data', () => {
      const page = started();
      const heard: unknown[] = [];
      page.fields.on('change', (data) => heard.push(data));

      // Typing.
      page.send({
        v: 1,
        type: 'change',
        valid: false,
        brand: 'Visa',
        errors: {},
      });
      // Leaving a box with an error.
      page.send({
        v: 1,
        type: 'change',
        valid: false,
        brand: 'Visa',
        errors: { cardNumber: ['checksum'] },
      });
      // A page that wrongly adds card data: none of it reaches the app.
      const leaky = {
        v: 1,
        type: 'change',
        valid: true,
        brand: 'Visa',
        errors: {},
        cardNumber: VISA,
        cvv: CVV,
        expiryMonth: '12',
        expiryYear: '2027',
      };
      page.send(leaky);

      expect(heard).toEqual([
        { valid: false, brand: 'Visa', errors: {} },
        { valid: false, brand: 'Visa', errors: { cardNumber: ['checksum'] } },
        { valid: true, brand: 'Visa', errors: {} },
      ]);
      expect(heard[2]).not.toBe(leaky);
      const text = JSON.stringify(heard);
      [VISA, CVV, '2027'].forEach((secret) =>
        expect(text).not.toContain(secret),
      );
    });

    it('hears a size change as a new frame height, not as a change', () => {
      const page = started();
      const onChange = jasmine.createSpy('change');
      page.fields.on('change', onChange);
      page.send({ v: 1, type: 'resize', height: 410 });
      expect(page.frameHeight()).toBe(410);
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  // Criterion 3
  describe('a token for a new card', () => {
    it('sends init to the card page on load, with staging env for local', () => {
      const page = open();
      page.load();
      const inits = page.ofType('init');
      expect(inits.length).toBe(1);
      expect(inits[0]).toEqual(
        jasmine.objectContaining({
          v: 1,
          type: 'init',
          mode: 'full',
          language: 'en',
          cvv: true,
          env: 'staging',
          deviceId: DEVICE_ID,
          manifest: MANIFEST,
        }),
      );
    });

    it('sends env production for the live site and staging for staging', () => {
      ['staging', 'production'].forEach((env) => {
        const page = open({ env });
        page.load();
        expect(page.ofType('init')[0]).toEqual(
          jasmine.objectContaining({ env }),
        );
        page.fields.destroy();
      });
    });

    it('gives back the token, masked number, transactionID, bin, card type, expiry and security code', async () => {
      const page = started();
      const outcome = track(page.fields.tokenize());

      const asks = page.ofType('tokenize');
      expect(asks.length).toBe(1);
      expect(asks[0]).toEqual({ v: 1, type: 'tokenize', id: asks[0].id });
      expect(typeof asks[0].id).toBe('number');

      page.send(pageResult(asks[0].id, EXTRA_PAGE_FIELDS));
      const result = await expectResolved(outcome);
      expect(result).toEqual({
        tsepToken: TOKEN,
        transactionID: 'TX-ABC',
        maskedCardNumber: '************1111',
        bin: '411111',
        cardType: 'Visa',
        expiryMonth: '12',
        expiryYear: '2027',
        cvv: CVV,
      });
    });

    it('leaves out the security code when the app turned it off', async () => {
      const page = started({ cvv: false });
      expect(page.ofType('init')[0]).toEqual(
        jasmine.objectContaining({ cvv: false }),
      );
      const outcome = track(page.fields.tokenize());
      const result = pageResult(page.lastTokenizeId());
      delete result.cvv;
      page.send(result);

      const value = (await expectResolved(outcome)) as Data;
      expect(value).toEqual(
        jasmine.objectContaining({ tsepToken: TOKEN, transactionID: 'TX-ABC' }),
      );
      expect(Object.keys(value || {})).not.toContain('cvv');
    });

    it('leaves out the security code when the app turned it off, even if the page sends one', async () => {
      const page = started({ cvv: false });
      const outcome = track(page.fields.tokenize());
      page.send(pageResult(page.lastTokenizeId(), EXTRA_PAGE_FIELDS));

      expect(await expectResolved(outcome)).toEqual({
        tsepToken: TOKEN,
        transactionID: 'TX-ABC',
        maskedCardNumber: '************1111',
        bin: '411111',
        cardType: 'Visa',
        expiryMonth: '12',
        expiryYear: '2027',
      });
    });

    it('uses a new, larger number id for each request', async () => {
      const page = started();
      const first = track(page.fields.tokenize());
      const firstId = page.lastTokenizeId();
      page.send(pageResult(firstId));
      await expectResolved(first);

      const second = track(page.fields.tokenize());
      const secondId = page.lastTokenizeId();
      page.send(pageResult(secondId));
      await expectResolved(second);

      expect(typeof firstId).toBe('number');
      expect(typeof secondId).toBe('number');
      expect(secondId as number).toBeGreaterThan(firstId as number);
    });
  });

  // Criterion 4
  describe('saved cards', () => {
    it('security-code-only mode needs no TSYS setup and gives back only the security code', async () => {
      const page = started({
        mode: 'cvv-only',
        deviceId: undefined,
        manifest: undefined,
      });
      expect(page.ofType('init')[0]).toEqual(
        jasmine.objectContaining({ mode: 'cvv-only', cvv: true }),
      );
      const outcome = track(page.fields.tokenize());
      page.send({
        v: 1,
        type: 'result',
        id: page.lastTokenizeId(),
        cvv: CVV,
        ...EXTRA_PAGE_FIELDS,
      });
      expect(await expectResolved(outcome)).toEqual({ cvv: CVV });
    });

    it('security-code-only mode always asks for the security code', () => {
      const page = open({
        mode: 'cvv-only',
        cvv: false,
        deviceId: undefined,
        manifest: undefined,
      });
      page.load();
      expect(page.ofType('init')[0]).toEqual(
        jasmine.objectContaining({ mode: 'cvv-only', cvv: true }),
      );
    });

    it('edit mode with the number left empty gives back unchanged plus the expiry', async () => {
      const savedCard = {
        lastFour: '1111',
        expiryMonth: '12',
        expiryYear: '2027',
      };
      const page = started({ mode: 'edit', savedCard });
      expect(page.ofType('init')[0]).toEqual(
        jasmine.objectContaining({ mode: 'edit', savedCard }),
      );
      const outcome = track(page.fields.tokenize());
      page.send({
        v: 1,
        type: 'result',
        id: page.lastTokenizeId(),
        unchanged: true,
        expiryMonth: '01',
        expiryYear: '2028',
        ...EXTRA_PAGE_FIELDS,
      });
      expect(await expectResolved(outcome)).toEqual({
        unchanged: true,
        expiryMonth: '01',
        expiryYear: '2028',
      });
    });

    it('edit mode with a new number gives back the full result', async () => {
      const page = started({
        mode: 'edit',
        savedCard: { lastFour: '1111', expiryMonth: 12, expiryYear: 2027 },
      });
      const outcome = track(page.fields.tokenize());
      page.send(pageResult(page.lastTokenizeId()));
      expect(await expectResolved(outcome)).toEqual(
        jasmine.objectContaining({
          tsepToken: TOKEN,
          transactionID: 'TX-ABC',
          bin: '411111',
        }),
      );
    });

    it('edit mode with a locked number needs no TSYS setup', () => {
      const page = open({
        mode: 'edit',
        numberLocked: true,
        savedCard: { lastFour: '1111', expiryMonth: '12', expiryYear: '2027' },
        deviceId: undefined,
        manifest: undefined,
      });
      page.load();
      expect(page.ofType('init')[0]).toEqual(
        jasmine.objectContaining({ mode: 'edit', numberLocked: true }),
      );
    });
  });

  // Criterion 5
  describe('errors from the card page', () => {
    it('gives the invalid error when boxes have errors', async () => {
      const page = started();
      const outcome = track(page.fields.tokenize());
      page.send({
        v: 1,
        type: 'error',
        id: page.lastTokenizeId(),
        code: 'invalid',
      });
      await expectRejected(outcome, 'invalid');
    });

    it('gives tokenize-failed with only a valid tsysCode from the token service', async () => {
      const page = started();
      const outcome = track(page.fields.tokenize());
      page.send({
        v: 1,
        type: 'error',
        id: page.lastTokenizeId(),
        code: 'tokenize-failed',
        message: 'SECRET-MARKER',
        tsysCode: 'TSEPERR911',
        data: { cvv2: CVV, number: VISA, message: 'SECRET-MARKER' },
      });
      await expectRejected(outcome, 'tokenize-failed');
      const error = (outcome.error || {}) as Data;
      expect(error.tsysCode).toBe('TSEPERR911');
      const text = JSON.stringify(error) + ' ' + String(error.message);
      [VISA, 'SECRET-MARKER', 'cvv2'].forEach((secret) =>
        expect(text).not.toContain(secret),
      );
    });

    // Criterion 20 (helper side)
    describe('tsysCode', () => {
      async function rejectionFor(tsysCode: unknown): Promise<Data> {
        const page = started();
        const outcome = track(page.fields.tokenize());
        page.send({
          v: 1,
          type: 'error',
          id: page.lastTokenizeId(),
          code: 'tokenize-failed',
          tsysCode,
          message: 'SECRET-MARKER',
          status: 'FAIL',
          body: 'SECRET-BODY',
          data: { responseCode: 'TSEPERR911', cvv2: CVV, number: VISA },
        });
        await expectRejected(outcome, 'tokenize-failed');
        const error = (outcome.error || {}) as Data;
        expect(error.message).not.toBe('SECRET-MARKER');
        ['data', 'status', 'body'].forEach((key) =>
          expect(Object.keys(error)).not.toContain(key),
        );
        const text = JSON.stringify(error) + ' ' + String(error.message);
        [VISA, 'SECRET-MARKER', 'SECRET-BODY', 'cvv2'].forEach((secret) =>
          expect(text).not.toContain(secret),
        );
        return error;
      }

      it('passes a valid TSEPERR code on to the rejection', async () => {
        const error = await rejectionFor('TSEPERR911');
        expect(error.tsysCode).toBe('TSEPERR911');
        expect(
          Object.keys(error).filter(
            (key) => ['code', 'message', 'tsysCode'].indexOf(key) === -1,
          ),
        ).toEqual([]);
      });

      const badCodes: unknown[] = [
        'TSEPERR911x',
        'TSEPERR911\n',
        VISA,
        ['TSEPERR911'],
        911,
      ];
      badCodes.forEach((tsysCode) => {
        it(`leaves the tsysCode key out for ${JSON.stringify(tsysCode)}`, async () => {
          const error = await rejectionFor(tsysCode);
          expect(Object.keys(error)).not.toContain('tsysCode');
        });
      });

      it('leaves the tsysCode key out when the page sends none', async () => {
        const page = started();
        const outcome = track(page.fields.tokenize());
        page.send({
          v: 1,
          type: 'error',
          id: page.lastTokenizeId(),
          code: 'tokenize-failed',
        });
        await expectRejected(outcome, 'tokenize-failed');
        expect(Object.keys((outcome.error || {}) as Data)).not.toContain(
          'tsysCode',
        );
      });

      it('never adds a tsysCode to other errors', async () => {
        const page = started();
        const outcome = track(page.fields.tokenize());
        page.send({
          v: 1,
          type: 'error',
          id: page.lastTokenizeId(),
          code: 'invalid',
          tsysCode: 'TSEPERR911',
        });
        await expectRejected(outcome, 'invalid');
        expect(Object.keys((outcome.error || {}) as Data)).not.toContain(
          'tsysCode',
        );
      });
    });

    it('rejects with not-ready before the card page is ready, and asks nothing', async () => {
      const page = open();
      page.load();
      const outcome = track(page.fields.tokenize());
      await expectRejected(outcome, 'not-ready');
      expect(page.ofType('tokenize').length).toBe(0);
    });
  });

  // Criterion 6
  describe('time limit', () => {
    it('rejects with timeout after 30 seconds, then a retry gets the busy answer at once', async () => {
      jasmine.clock().install();
      const page = started();
      const first = track(page.fields.tokenize());

      jasmine.clock().tick(29999);
      await expectWaiting(first);
      jasmine.clock().tick(1);
      await expectRejected(first, 'timeout');

      const second = track(page.fields.tokenize());
      const asks = page.ofType('tokenize');
      expect(asks.length).toBe(2);
      expect(asks[1].id).not.toBe(asks[0].id);
      page.send({ v: 1, type: 'error', id: asks[1].id, code: 'busy' });
      await expectRejected(second, 'busy');
    });

    it('ignores a late answer to a request that timed out', async () => {
      jasmine.clock().install();
      const page = started();
      const first = track(page.fields.tokenize());
      const firstId = page.lastTokenizeId();
      jasmine.clock().tick(30000);
      await expectRejected(first, 'timeout');

      const second = track(page.fields.tokenize());
      page.send(pageResult(firstId, { tsepToken: 'stale' }));
      await expectWaiting(second);
      page.send(pageResult(page.lastTokenizeId()));
      expect(await expectResolved(second)).toEqual(
        jasmine.objectContaining({ tsepToken: TOKEN }),
      );
    });

    it('uses the time limit the app chose', async () => {
      jasmine.clock().install();
      const page = started({ timeoutMs: 10000 });
      const outcome = track(page.fields.tokenize());
      jasmine.clock().tick(9999);
      await expectWaiting(outcome);
      jasmine.clock().tick(1);
      await expectRejected(outcome, 'timeout');
    });

    it('raises a time limit under 5 seconds to 5 seconds', async () => {
      jasmine.clock().install();
      const page = started({ timeoutMs: 1000 });
      const outcome = track(page.fields.tokenize());
      jasmine.clock().tick(4999);
      await expectWaiting(outcome);
      jasmine.clock().tick(1);
      await expectRejected(outcome, 'timeout');
    });

    it('lowers a time limit over 120 seconds to 120 seconds', async () => {
      jasmine.clock().install();
      const page = started({ timeoutMs: 600000 });
      const outcome = track(page.fields.tokenize());
      jasmine.clock().tick(119999);
      await expectWaiting(outcome);
      jasmine.clock().tick(1);
      await expectRejected(outcome, 'timeout');
    });
  });

  // Criterion 7
  describe('removing the card page', () => {
    it('ends a waiting request with destroyed and takes the frame off the page', async () => {
      const page = started();
      const outcome = track(page.fields.tokenize());
      page.fields.destroy();

      await expectRejected(outcome, 'destroyed');
      expect(target.querySelectorAll('iframe').length).toBe(0);
      expect(page.frame.parentNode).toBeNull();
    });

    it('rejects every later request with destroyed, and is safe to call twice', async () => {
      const page = started();
      page.fields.destroy();
      expect(() => page.fields.destroy()).not.toThrow();

      const outcome = track(page.fields.tokenize());
      await expectRejected(outcome, 'destroyed');
      expect(page.ofType('tokenize').length).toBe(0);
    });

    it('hears nothing more after it is removed, and its timers are gone', async () => {
      jasmine.clock().install();
      const page = open();
      const heard = jasmine.createSpy('any event');
      ['ready', 'change', 'error'].forEach((event) =>
        page.fields.on(event, heard),
      );
      page.load();
      page.fields.destroy();

      page.ready();
      page.send({ v: 1, type: 'change', valid: true, brand: '', errors: {} });
      page.send({ v: 1, type: 'error', code: 'bad-init' });
      jasmine.clock().tick(200000);
      await flush();
      expect(heard).not.toHaveBeenCalled();
    });

    it('can mount again in the same spot after removing', () => {
      const first = mount();
      first.destroy();
      expect(() => mount()).not.toThrow();
      expect(target.querySelectorAll('iframe').length).toBe(1);
    });
  });

  // Criterion 8
  describe('asking twice', () => {
    it('sends one request and gives both callers the same answer', async () => {
      const page = started();
      const first = track(page.fields.tokenize());
      const second = track(page.fields.tokenize());
      expect(page.ofType('tokenize').length).toBe(1);

      page.send(pageResult(page.lastTokenizeId()));
      const a = await expectResolved(first);
      const b = await expectResolved(second);
      expect(a).toEqual(jasmine.objectContaining({ tsepToken: TOKEN }));
      expect(b).toEqual(a);
      expect(page.ofType('tokenize').length).toBe(1);
    });

    it('gives both callers the same error', async () => {
      const page = started();
      const first = track(page.fields.tokenize());
      const second = track(page.fields.tokenize());
      page.send({
        v: 1,
        type: 'error',
        id: page.lastTokenizeId(),
        code: 'invalid',
      });
      await expectRejected(first, 'invalid');
      await expectRejected(second, 'invalid');
    });
  });

  // Criterion 9: the ticket's "done when"
  describe('messages from the wrong place', () => {
    const fakes: [string, (page: FakePage, data: Data) => void][] = [
      [
        'another website, from the right frame',
        (page, data) => page.send(data, 'https://evil.example', page.win),
      ],
      [
        "another env's real card page origin, from the right frame",
        (page, data) => page.send(data, 'https://pay.cru.org', page.win),
      ],
      [
        'a site that starts with the card page origin, from the right frame',
        (page, data) =>
          page.send(
            data,
            'https://localhost.cru.org:3000.evil.example',
            page.win,
          ),
      ],
      [
        'the card page host over http, from the right frame',
        (page, data) =>
          page.send(data, 'http://localhost.cru.org:3000', page.win),
      ],
      [
        'the card page host on another port, from the right frame',
        (page, data) =>
          page.send(data, 'https://localhost.cru.org:3001', page.win),
      ],
      [
        'the card page site, from a different frame',
        (page, data) => page.send(data, page.origin, otherFrameWindow()),
      ],
      [
        'the card page site, from no frame',
        (page, data) => page.send(data, page.origin, null),
      ],
      [
        'the right site and frame, with the wrong version',
        (page, data) => page.send({ ...data, v: 2 }),
      ],
      [
        'the right site and frame, with the version as a string',
        (page, data) => page.send({ ...data, v: '1' }),
      ],
      [
        'the right site and frame, with no version',
        (page, data) => {
          const copy = { ...data };
          delete copy.v;
          page.send(copy);
        },
      ],
    ];

    fakes.forEach(([name, sendFake]) => {
      it(`ignores a result from ${name}, and still waits for the real one`, async () => {
        const page = started();
        const outcome = track(page.fields.tokenize());
        const id = page.lastTokenizeId();

        sendFake(page, pageResult(id, { tsepToken: 'FAKE-TOKEN' }));
        sendFake(page, { v: 1, type: 'error', id, code: 'invalid' });
        await expectWaiting(outcome);

        page.send(pageResult(id));
        const result = await expectResolved(outcome);
        expect(result).toEqual(jasmine.objectContaining({ tsepToken: TOKEN }));
      });

      it(`ignores a result from ${name}, and the time limit still fires`, async () => {
        jasmine.clock().install();
        const page = started();
        const outcome = track(page.fields.tokenize());
        const id = page.lastTokenizeId();

        sendFake(page, pageResult(id, { tsepToken: 'FAKE-TOKEN' }));
        await expectWaiting(outcome);
        jasmine.clock().tick(30000);
        await expectRejected(outcome, 'timeout');
      });

      it(`ignores ready and change from ${name}`, async () => {
        const page = open();
        const onReady = jasmine.createSpy('ready');
        const onChange = jasmine.createSpy('change');
        page.fields.on('ready', onReady);
        page.fields.on('change', onChange);
        page.load();

        sendFake(page, { v: 1, type: 'ready', height: 900 });
        sendFake(page, {
          v: 1,
          type: 'change',
          valid: true,
          brand: 'Visa',
          errors: {},
        });
        expect(onReady).not.toHaveBeenCalled();
        expect(onChange).not.toHaveBeenCalled();
        expect(page.frameHeight()).not.toBe(900);
        await expectRejected(track(page.fields.tokenize()), 'not-ready');
      });

      it(`ignores resize from ${name}`, () => {
        const page = started({}, 200);
        expect(page.frameHeight()).toBe(200);
        sendFake(page, { v: 1, type: 'resize', height: 900 });
        expect(page.frameHeight()).toBe(200);
      });
    });

    it('ignores an answer to a request it never sent', async () => {
      const page = started();
      const outcome = track(page.fields.tokenize());
      const id = page.lastTokenizeId() as number;
      page.send(pageResult(id + 1000, { tsepToken: 'FAKE-TOKEN' }));
      page.send(pageResult('someone-else', { tsepToken: 'FAKE-TOKEN' }));
      await expectWaiting(outcome);

      page.send(pageResult(id));
      expect(await expectResolved(outcome)).toEqual(
        jasmine.objectContaining({ tsepToken: TOKEN }),
      );
    });

    it('ignores junk and unknown message types without throwing', async () => {
      const page = started();
      const outcome = track(page.fields.tokenize());
      [
        null,
        undefined,
        'result',
        42,
        [],
        { v: 1 },
        { v: 1, type: 'hello' },
      ].forEach((data) => page.send(data));
      await expectWaiting(outcome);
    });
  });

  // Criterion 10
  describe('where it posts', () => {
    ['local', 'staging', 'production'].forEach((env) => {
      it(`posts only to the exact ${env} card page origin, never "*"`, async () => {
        const page = started({ env });
        const outcome = track(page.fields.tokenize());
        page.fields.destroy();
        await expectRejected(outcome, 'destroyed');
        expect(page.ofType('tokenize').length).toBe(1);

        // A reload sends init again: that post must go to the exact origin too.
        const reloaded = started({ env });
        reloaded.load();
        expect(reloaded.ofType('init').length).toBe(2);
        reloaded.fields.destroy();

        const posts = page.posted().concat(reloaded.posted());
        expect(posts.length).toBeGreaterThan(0);
        posts.forEach(({ message, targetOrigin }) => {
          expect(targetOrigin).toBe(ORIGINS[env]);
          expect(message.v).toBe(1);
        });
      });
    });
  });

  // Criterion 11
  describe('refusing a bad mount', () => {
    function expectRefused(extra: Data, where: string | HTMLElement = target) {
      const before = document.querySelectorAll('iframe').length;
      let thrown: unknown;
      try {
        mount(extra, where);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toEqual(jasmine.any(Error));
      const message = thrown instanceof Error ? thrown.message : '';
      expect(message.length).toBeGreaterThan(0);
      expect(document.querySelectorAll('iframe').length).toBe(before);
    }

    [
      'dev',
      'Production',
      'https://evil.example',
      'https://pay.cru.org.evil.example',
      '',
      undefined,
      'toString',
      'constructor',
      '__proto__',
      'hasOwnProperty',
    ].forEach((env) => {
      it(`refuses env ${JSON.stringify(env)} and adds no frame`, () => {
        expectRefused({ env });
      });
    });

    it('refuses an unknown mode or language', () => {
      expectRefused({ mode: 'everything' });
      expectRefused({ language: 'fr' });
      expectRefused({ mode: 'constructor' });
      expectRefused({ language: 'constructor' });
    });

    it('refuses a target that is not on the page', () => {
      expectRefused({}, '#no-such-card-target');
    });

    it('refuses a mode that can call TSYS without its setup', () => {
      expectRefused({ deviceId: undefined });
      expectRefused({ manifest: undefined });
      expectRefused({
        mode: 'edit',
        savedCard: { lastFour: '1111', expiryMonth: '12', expiryYear: '2027' },
        deviceId: undefined,
      });
    });

    it('refuses a second mount in the same spot until the first is removed', () => {
      mount();
      expectRefused({});
      expectRefused({}, '#' + TARGET_ID);
      expect(target.querySelectorAll('iframe').length).toBe(1);
    });
  });

  // Criterion 12
  describe('the look', () => {
    const goodStyle: Data = {
      fontFamily: 'inter',
      fontSize: 16,
      textColor: '#555',
      labelColor: '#000000',
      backgroundColor: 'rgb(255,255,255)',
      inputBackgroundColor: 'rgba(255,255,255,0.5)',
      borderColor: 'rgba(0,0,0,0.2)',
      focusColor: '#00c0d8',
      errorColor: '#a94442',
      placeholderColor: '#757575',
      borderRadius: 2,
      inputHeight: 39,
    };

    it('sends a good look to the card page as it is, with no warnings', () => {
      const page = open({ style: goodStyle });
      page.load();
      expect(page.fields.warnings).toEqual([]);
      expect(page.ofType('init')[0].style).toEqual(goodStyle);
    });

    [
      { fontFamily: 'system' },
      { fontSize: 12 },
      { fontSize: 20 },
      { borderRadius: 0 },
      { borderRadius: 12 },
      { inputHeight: 28 },
      { inputHeight: 56 },
      { textColor: '#abc' },
    ].forEach((style) => {
      it(`keeps the edge value ${JSON.stringify(style)}`, () => {
        const page = open({ style });
        page.load();
        expect(page.fields.warnings).toEqual([]);
        expect(page.ofType('init')[0].style).toEqual(style);
      });
    });

    const badValues: [string, unknown][] = [
      ['textColor', 'red'],
      ['labelColor', 'url(x)'],
      ['backgroundColor', '#fff;x'],
      ['inputBackgroundColor', 'var(--a)'],
      ['borderColor', 'expression(alert(1))'],
      ['focusColor', '#12345'],
      ['errorColor', 42],
      ['placeholderColor', 'rgb(0,0,0);background:url(x)'],
      ['fontSize', 11],
      ['fontSize', 21],
      ['fontSize', '16px'],
      ['fontSize', 16.5],
      ['borderRadius', -1],
      ['borderRadius', 13],
      ['inputHeight', 27],
      ['inputHeight', 57],
      ['fontFamily', 'Comic Sans'],
      ['position', 'fixed'],
    ];

    badValues.forEach(([key, value]) => {
      it(`drops ${key}: ${JSON.stringify(value)}, names only the key, and still starts`, () => {
        const style: Data = { textColor: '#333333' };
        style[key] = value;
        if (key === 'textColor') {
          style.labelColor = '#333333';
        }
        let fields: CardFieldsInstance | undefined;
        expect(() => {
          fields = mount({ style });
        }).not.toThrow();
        const frame = target.querySelector('iframe') as HTMLIFrameElement;
        const post = spyOn(frame.contentWindow as Window, 'postMessage');
        frame.dispatchEvent(new Event('load'));

        expect(fields && fields.warnings).toEqual([key]);
        const init = post.calls
          .allArgs()
          .map((a: unknown[]) => a[0] as Data)[0];
        const sent = (init && init.style) as Data;
        expect(Object.keys(sent || {})).not.toContain(key);
        expect(sent).toEqual(
          key === 'textColor'
            ? { labelColor: '#333333' }
            : { textColor: '#333333' },
        );
      });
    });

    it('drops every bad value at once and keeps the good ones', () => {
      const page = open({
        style: {
          fontFamily: 'Comic Sans',
          fontSize: 18,
          textColor: 'red',
          focusColor: '#00c0d8',
          extra: 'x',
        },
      });
      page.load();
      expect(page.fields.warnings.slice().sort()).toEqual([
        'extra',
        'fontFamily',
        'textColor',
      ]);
      expect(page.ofType('init')[0].style).toEqual({
        fontSize: 18,
        focusColor: '#00c0d8',
      });
    });

    it('has no warnings with no look', () => {
      const page = open();
      expect(page.fields.warnings).toEqual([]);
    });
  });

  // Criterion 17
  describe('card data is never logged or kept', () => {
    it('writes nothing to the console, storage, cookies or new globals over a full run', async () => {
      jasmine.clock().install();
      const consoleSpies = (
        ['log', 'info', 'warn', 'error', 'debug', 'trace'] as (keyof Console)[]
      ).map((name) => spyOn(console, name));
      const setItem = spyOn(Storage.prototype, 'setItem');
      const storageBefore = storageKeys();
      const cookieBefore = document.cookie;
      const globalsBefore = Object.keys(window);

      const page = started({ style: { textColor: 'red', fontSize: 16 } });
      page.fields.on('change', () => undefined);
      page.fields.on('error', () => undefined);
      page.send({
        v: 1,
        type: 'change',
        valid: true,
        brand: 'Visa',
        errors: {},
        cardNumber: VISA,
      });

      const ok = track(page.fields.tokenize());
      page.send(pageResult(page.lastTokenizeId()));
      const result = await expectResolved(ok);
      expect(result).toEqual(jasmine.objectContaining({ tsepToken: TOKEN }));

      // Nothing from the request is kept on the instance or on cardFields.
      [page.fields, cardFieldsOn(cruPayments)].forEach((holder) => {
        const text = ownPropertiesText(holder);
        [VISA, TOKEN, '411111'].forEach((secret) =>
          expect(text).not.toContain(secret),
        );
      });

      const failed = track(page.fields.tokenize());
      page.send({
        v: 1,
        type: 'error',
        id: page.lastTokenizeId(),
        code: 'tokenize-failed',
        data: { cvv2: CVV, cardNumber: VISA, tsepToken: TOKEN },
      });
      await expectRejected(failed, 'tokenize-failed');

      const timedOut = track(page.fields.tokenize());
      jasmine.clock().tick(30000);
      await expectRejected(timedOut, 'timeout');

      const removed = track(page.fields.tokenize());
      page.fields.destroy();
      await expectRejected(removed, 'destroyed');

      consoleSpies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
      expect(setItem).not.toHaveBeenCalled();
      expect(storageKeys()).toEqual(storageBefore);
      expect(document.cookie).toBe(cookieBefore);

      [failed, timedOut, removed].forEach((outcome) => {
        const text = JSON.stringify(outcome.error);
        [VISA, TOKEN, 'cvv2'].forEach((secret) =>
          expect(text).not.toContain(secret),
        );
      });

      const w = window as unknown as Data;
      Object.keys(window)
        .filter((key) => globalsBefore.indexOf(key) === -1)
        .forEach((key) => {
          let text = '';
          try {
            text = JSON.stringify(w[key]) || '';
          } catch {
            text = String(w[key]);
          }
          [VISA, TOKEN, '411111'].forEach((secret) =>
            expect(text).not.toContain(secret),
          );
        });
    });
  });

  // Criterion 19
  describe('the card page reloading or not starting', () => {
    it('ends a waiting request with reloaded, sends init again, and works after the new ready', async () => {
      const page = started();
      const onReady = jasmine.createSpy('ready');
      page.fields.on('ready', onReady);
      const outcome = track(page.fields.tokenize());
      const initsBefore = page.ofType('init').length;

      page.load();
      await expectRejected(outcome, 'reloaded');
      expect(page.ofType('init').length).toBe(initsBefore + 1);

      await expectRejected(track(page.fields.tokenize()), 'not-ready');

      page.ready();
      expect(onReady).toHaveBeenCalledTimes(1);
      const again = track(page.fields.tokenize());
      page.send(pageResult(page.lastTokenizeId()));
      expect(await expectResolved(again)).toEqual(
        jasmine.objectContaining({ tsepToken: TOKEN }),
      );
    });

    it('fires not-started when no ready comes within 15 seconds of loading', async () => {
      jasmine.clock().install();
      const page = open();
      const errors: unknown[] = [];
      page.fields.on('error', (data) => errors.push(data));
      page.load();

      jasmine.clock().tick(14999);
      await flush();
      expect(errors).toEqual([]);

      jasmine.clock().tick(1);
      await flush();
      expect(errors.length).toBe(1);
      expect(codeOf(errors[0])).toBe('not-started');
    });

    it('times not-started from the load, not from mount, and fires it once', async () => {
      jasmine.clock().install();
      const page = open();
      const errors: unknown[] = [];
      page.fields.on('error', (data) => errors.push(data));
      jasmine.clock().tick(10000);
      page.load();

      jasmine.clock().tick(14999);
      await flush();
      expect(errors).toEqual([]);

      jasmine.clock().tick(1);
      await flush();
      expect(errors.length).toBe(1);
      expect(codeOf(errors[0])).toBe('not-started');

      jasmine.clock().tick(60000);
      await flush();
      expect(errors.length).toBe(1);
    });

    it('fires not-started 15 seconds after a reload with no new ready', async () => {
      jasmine.clock().install();
      const page = started();
      const errors: unknown[] = [];
      page.fields.on('error', (data) => errors.push(data));
      jasmine.clock().tick(20000);
      page.load();

      jasmine.clock().tick(14999);
      await flush();
      expect(errors).toEqual([]);

      jasmine.clock().tick(1);
      await flush();
      expect(errors.length).toBe(1);
      expect(codeOf(errors[0])).toBe('not-started');
    });

    it('still works if ready comes late', async () => {
      jasmine.clock().install();
      const page = open();
      const onReady = jasmine.createSpy('ready');
      page.fields.on('ready', onReady);
      page.fields.on('error', () => undefined);
      page.load();
      jasmine.clock().tick(20000);

      page.ready();
      expect(onReady).toHaveBeenCalledTimes(1);
      const outcome = track(page.fields.tokenize());
      page.send(pageResult(page.lastTokenizeId()));
      await expectResolved(outcome);
    });

    it('does not fire not-started when ready comes in time', async () => {
      jasmine.clock().install();
      const page = open();
      const errors: unknown[] = [];
      page.fields.on('error', (data) => errors.push(data));
      page.load();
      jasmine.clock().tick(5000);
      page.ready();
      jasmine.clock().tick(60000);
      await flush();
      expect(errors).toEqual([]);
    });

    it('passes on bad-init as an error event', () => {
      const page = open();
      const errors: unknown[] = [];
      page.fields.on('error', (data) => errors.push(data));
      page.load();
      page.send({ v: 1, type: 'error', code: 'bad-init' });
      expect(errors.length).toBe(1);
      expect(codeOf(errors[0])).toBe('bad-init');
    });
  });
});
