// Unit tests for the cardFields helper (EP-2343), beyond the answer key: the plan's
// Review Focus 1 to 5 and the edge cases the spec leaves to the builder.
// The spec plays the card page: it sends the page's messages from the page's origin
// and frame. Setting the frame's src is recorded, so no page loads. Test card data only.
import { cardFields, CardFields } from './card-fields';

type Data = { [key: string]: unknown };

const LOCAL = 'https://localhost.cru.org:3000';
const VISA = '4111111111111111';
const TOKEN = 'aNWEmSu7RRFa1111';
const DEVICE_ID = '12345678901234';
const MANIFEST = '0123456789abcdef0123456789abcdef';
const SAVED = { lastFour: '1111', expiryMonth: '12', expiryYear: '2027' };

const realSetTimeout = window.setTimeout.bind(window);

function flush(): Promise<void> {
  return new Promise((resolve) => realSetTimeout(resolve, 0));
}

function options(extra: Data = {}): Data {
  const base: Data = {
    env: 'local',
    mode: 'full',
    language: 'en',
    deviceId: DEVICE_ID,
    manifest: MANIFEST,
  };
  Object.keys(extra).forEach((key) => {
    if (extra[key] === undefined) {
      delete base[key];
    } else {
      base[key] = extra[key];
    }
  });
  return base;
}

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
    cvv: '123',
    ...extra,
  };
}

interface Outcome {
  settled: number;
  value?: unknown;
  error?: unknown;
}

function track(promise: PromiseLike<unknown>): Outcome {
  const outcome: Outcome = { settled: 0 };
  promise.then(
    (value) => {
      outcome.settled += 1;
      outcome.value = value;
    },
    (error) => {
      outcome.settled += 1;
      outcome.error = error;
    },
  );
  return outcome;
}

function codeOf(outcome: Outcome): unknown {
  return outcome.error && (outcome.error as Data).code;
}

class Page {
  constructor(
    readonly fields: CardFields,
    readonly frame: HTMLIFrameElement,
    readonly post: jasmine.Spy,
  ) {}

  get win(): Window {
    return this.frame.contentWindow as Window;
  }

  messages(): Data[] {
    return this.post.calls.allArgs().map((args: unknown[]) => args[0] as Data);
  }

  ofType(type: string): Data[] {
    return this.messages().filter((m) => m.type === type);
  }

  lastId(): number {
    const asks = this.ofType('tokenize');
    return asks[asks.length - 1].id as number;
  }

  load(): void {
    this.frame.dispatchEvent(new Event('load'));
  }

  send(data: unknown, origin = LOCAL, source: Window | null = this.win): void {
    window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
  }

  ready(height: unknown = 200): void {
    this.send({ v: 1, type: 'ready', height });
  }

  height(): string {
    return this.frame.style.height;
  }
}

describe('cardFields', () => {
  let target: HTMLElement;
  let mounted: CardFields[];
  let srcDescriptor: PropertyDescriptor | undefined;
  let detached: HTMLElement[];

  function mount(
    extra: Data = {},
    where: string | HTMLElement = target,
  ): CardFields {
    const fields = cardFields.mount(
      where,
      options(extra) as unknown as Parameters<typeof cardFields.mount>[1],
    );
    mounted.push(fields);
    return fields;
  }

  function open(extra: Data = {}, where: HTMLElement = target): Page {
    const fields = mount(extra, where);
    const frames = where.querySelectorAll('iframe');
    const frame = frames[frames.length - 1];
    return new Page(fields, frame, spyOnPost(frame));
  }

  function started(extra: Data = {}): Page {
    const page = open(extra);
    page.load();
    page.ready();
    return page;
  }

  let spyOnPost: (frame: HTMLIFrameElement) => jasmine.Spy;

  beforeEach(() => {
    // A frame in an element that is not on the page has no window yet.
    spyOnPost = (frame) =>
      frame.contentWindow
        ? spyOn(frame.contentWindow, 'postMessage')
        : jasmine.createSpy('postMessage');
    mounted = [];
    detached = [];
    srcDescriptor = Object.getOwnPropertyDescriptor(
      HTMLIFrameElement.prototype,
      'src',
    );
    const sources = new WeakMap<HTMLIFrameElement, string>();
    Object.defineProperty(HTMLIFrameElement.prototype, 'src', {
      configurable: true,
      get(this: HTMLIFrameElement) {
        return sources.get(this) || '';
      },
      set(this: HTMLIFrameElement, value: string) {
        sources.set(this, String(value));
      },
    });
    target = document.createElement('div');
    target.id = 'card-fields-unit-target';
    document.body.appendChild(target);
  });

  afterEach(() => {
    mounted.forEach((fields) => fields.destroy());
    [target].concat(detached).forEach((element) => {
      if (element.parentNode) {
        element.parentNode.removeChild(element);
      }
    });
    if (srcDescriptor) {
      Object.defineProperty(HTMLIFrameElement.prototype, 'src', srcDescriptor);
    }
    jasmine.clock().uninstall();
  });

  // Review Focus 1
  describe('the target', () => {
    [
      ['a selector that does not parse', '##no'],
      ['a selector that matches nothing', '#no-such-target'],
      ['null', null],
      ['a number', 42],
      ['a plain object', { nodeType: 1 }],
      ['a text node', document.createTextNode('x')],
      ['the document', document],
    ].forEach(([name, where]) => {
      it(`refuses ${name} with a fixed message and adds no frame`, () => {
        const before = document.querySelectorAll('iframe').length;
        expect(() => mount({}, where as unknown as HTMLElement)).toThrowError(
          'cardFields.mount: target not found',
        );
        expect(document.querySelectorAll('iframe').length).toBe(before);
      });
    });

    it('mounts into an element that is not on the page yet, and starts once it is', async () => {
      const holder = document.createElement('div');
      detached.push(holder);
      const page = open({}, holder);
      expect(holder.querySelectorAll('iframe').length).toBe(1);

      document.body.appendChild(holder);
      const post = spyOn(page.frame.contentWindow as Window, 'postMessage');
      page.load();
      expect(post).toHaveBeenCalledTimes(1);
      expect(post.calls.argsFor(0)[1]).toBe(LOCAL);
      expect((post.calls.argsFor(0)[0] as Data).type).toBe('init');

      const ready = jasmine.createSpy('ready');
      page.fields.on('ready', ready);
      page.send({ v: 1, type: 'ready', height: 120 }, LOCAL, page.win);
      expect(ready).toHaveBeenCalledTimes(1);
      const outcome = track(page.fields.tokenize());
      const ask = post.calls.mostRecent().args[0] as Data;
      page.send(pageResult(ask.id), LOCAL, page.win);
      await flush();
      expect(outcome.value).toEqual(
        jasmine.objectContaining({ tsepToken: TOKEN }),
      );
    });

    it('never puts the options it was given in a refusal', () => {
      const refusals: string[] = [];
      [
        { env: VISA },
        { mode: VISA },
        { language: VISA },
        { deviceId: 'x' + VISA },
        { manifest: 'zz' + VISA },
      ].forEach((extra) => {
        try {
          mount(extra);
        } catch (error) {
          refusals.push((error as Error).message);
        }
      });
      expect(refusals.length).toBe(5);
      refusals.forEach((message) => {
        expect(message).toMatch(/^cardFields\.mount: [A-Za-z ,]+$/);
        expect(message).not.toContain(VISA);
      });
    });

    it('refuses missing options', () => {
      expect(() =>
        cardFields.mount(
          target,
          undefined as unknown as Parameters<typeof cardFields.mount>[1],
        ),
      ).toThrowError(/^cardFields\.mount: /);
      expect(target.querySelectorAll('iframe').length).toBe(0);
    });

    it('lets two targets hold card fields at once, each hearing only its own frame', async () => {
      const second = document.createElement('div');
      detached.push(second);
      document.body.appendChild(second);
      const a = open();
      const b = open({}, second);
      a.load();
      b.load();
      a.ready();
      b.ready(300);
      expect(a.height()).toBe('200px');
      expect(b.height()).toBe('300px');

      const outA = track(a.fields.tokenize());
      const outB = track(b.fields.tokenize());
      a.send(pageResult(a.lastId(), { tsepToken: 'from-a' }));
      await flush();
      expect((outA.value as Data).tsepToken).toBe('from-a');
      expect(outB.settled).toBe(0);
      b.send(pageResult(b.lastId(), { tsepToken: 'from-b' }));
      await flush();
      expect((outB.value as Data).tsepToken).toBe('from-b');
    });
  });

  // Review Focus 2
  describe('frame height', () => {
    [
      ['a string', '300'],
      ['a size with px', '300px'],
      ['a negative number', -5],
      ['NaN', NaN],
      ['Infinity', Infinity],
      ['null', null],
      ['an object', { height: 300 }],
      ['nothing', undefined],
    ].forEach(([name, height]) => {
      it(`ignores a resize with ${name} and keeps the last good height`, () => {
        const page = started();
        page.send({ v: 1, type: 'resize', height: 250 });
        expect(page.height()).toBe('250px');
        page.send({ v: 1, type: 'resize', height });
        expect(page.height()).toBe('250px');
        page.send({ v: 1, type: 'resize', height: 260 });
        expect(page.height()).toBe('260px');
      });
    });

    it('still fires ready when its height is bad, and sets no height', () => {
      const page = open();
      const ready = jasmine.createSpy('ready');
      page.fields.on('ready', ready);
      page.load();
      page.ready('tall');
      expect(ready).toHaveBeenCalledTimes(1);
      expect(page.height()).toBe('');
    });
  });

  // Review Focus 3
  describe('change events', () => {
    function heard(data: Data): unknown[] {
      const page = started();
      const seen: unknown[] = [];
      page.fields.on('change', (change) => seen.push(change));
      page.send({ v: 1, type: 'change', ...data });
      return seen;
    }

    const cases: [string, Data, Data][] = [
      [
        'errors as a string',
        { valid: false, brand: 'Visa', errors: 'cardNumber' },
        { valid: false, brand: 'Visa', errors: {} },
      ],
      [
        'errors as an array',
        { valid: false, brand: 'Visa', errors: ['checksum'] },
        { valid: false, brand: 'Visa', errors: {} },
      ],
      [
        'errors as null',
        { valid: false, brand: 'Visa', errors: null },
        { valid: false, brand: 'Visa', errors: {} },
      ],
      [
        'an error list that is not a list',
        { valid: false, brand: 'Visa', errors: { cardNumber: 'checksum' } },
        { valid: false, brand: 'Visa', errors: {} },
      ],
      [
        'an error list with things that are not text',
        {
          valid: false,
          brand: 'Visa',
          errors: { cardNumber: ['checksum', 4, null, { x: 1 }] },
        },
        { valid: false, brand: 'Visa', errors: { cardNumber: ['checksum'] } },
      ],
      [
        'a brand that is a number',
        { valid: true, brand: 4111, errors: {} },
        { valid: true, brand: null, errors: {} },
      ],
      [
        'a brand that is an object',
        { valid: true, brand: { name: 'Visa' }, errors: {} },
        { valid: true, brand: null, errors: {} },
      ],
      [
        'no brand',
        { valid: true, errors: {} },
        { valid: true, brand: null, errors: {} },
      ],
      [
        'valid as the text "true"',
        { valid: 'true', brand: '', errors: {} },
        { valid: false, brand: '', errors: {} },
      ],
      [
        'valid as 1',
        { valid: 1, brand: '', errors: {} },
        { valid: false, brand: '', errors: {} },
      ],
      ['nothing at all', {}, { valid: false, brand: null, errors: {} }],
    ];

    cases.forEach(([name, sent, expected]) => {
      it(`copies only well-typed values for ${name}, and never throws`, () => {
        expect(heard(sent)).toEqual([expected]);
      });
    });

    it('never copies a __proto__ error list onto the copy', () => {
      const errors = JSON.parse(
        '{"__proto__": ["checksum"], "cvv": ["required"]}',
      ) as Data;
      const [change] = heard({ valid: false, brand: 'Visa', errors }) as Data[];
      const copied = change.errors as Data;
      expect(Object.keys(copied)).toEqual(['cvv']);
      expect(Object.getPrototypeOf(copied)).toBe(Object.prototype);
    });

    it("gives each handler its own copy, never the page's objects", () => {
      const page = started();
      const seen: Data[] = [];
      page.fields.on('change', (change) => {
        seen.push(change as unknown as Data);
        (change.errors as Data).cardNumber = ['changed by the app'];
      });
      page.fields.on('change', (change) =>
        seen.push(change as unknown as Data),
      );
      const errors = { cardNumber: ['checksum'] };
      page.send({ v: 1, type: 'change', valid: false, brand: 'Visa', errors });
      expect(seen[0]).not.toBe(seen[1]);
      expect(seen[1].errors).toEqual({ cardNumber: ['checksum'] });
      expect(seen[1].errors).not.toBe(errors);
      expect((seen[1].errors as Data).cardNumber).not.toBe(errors.cardNumber);
      expect(errors).toEqual({ cardNumber: ['checksum'] });
    });
  });

  // Review Focus 4
  describe('destroy from inside a handler, or as an answer arrives', () => {
    it('runs no handler after destroy is called inside a change handler', () => {
      const page = started();
      const later = jasmine.createSpy('later handler');
      page.fields.on('change', () => page.fields.destroy());
      page.fields.on('change', later);
      page.send({
        v: 1,
        type: 'change',
        valid: true,
        brand: 'Visa',
        errors: {},
      });
      page.send({
        v: 1,
        type: 'change',
        valid: true,
        brand: 'Visa',
        errors: {},
      });
      expect(later).not.toHaveBeenCalled();
      expect(target.querySelectorAll('iframe').length).toBe(0);
    });

    it('settles a waiting request once, with destroyed, when destroy runs inside a change handler', async () => {
      const page = started();
      const outcome = track(page.fields.tokenize());
      const id = page.lastId();
      page.fields.on('change', () => page.fields.destroy());
      page.send({
        v: 1,
        type: 'change',
        valid: true,
        brand: 'Visa',
        errors: {},
      });
      page.send(pageResult(id));
      await flush();
      expect(outcome.settled).toBe(1);
      expect(codeOf(outcome)).toBe('destroyed');
    });

    it('settles once with destroyed when the answer comes in the same tick, after destroy', async () => {
      const page = started();
      const outcome = track(page.fields.tokenize());
      const id = page.lastId();
      page.fields.destroy();
      page.send(pageResult(id));
      page.send({ v: 1, type: 'error', id, code: 'invalid' });
      await flush();
      expect(outcome.settled).toBe(1);
      expect(codeOf(outcome)).toBe('destroyed');
      expect(outcome.value).toBeUndefined();
    });

    it('keeps the answer that came first when destroy follows in the same tick', async () => {
      const page = started();
      const outcome = track(page.fields.tokenize());
      page.send(pageResult(page.lastId()));
      page.fields.destroy();
      await flush();
      expect(outcome.settled).toBe(1);
      expect(outcome.value).toEqual(
        jasmine.objectContaining({ tsepToken: TOKEN }),
      );
    });

    it('runs no handler after destroy is called inside a ready handler', () => {
      const page = open();
      const later = jasmine.createSpy('later ready');
      page.fields.on('ready', () => page.fields.destroy());
      page.fields.on('ready', later);
      page.load();
      page.ready();
      expect(later).not.toHaveBeenCalled();
    });
  });

  describe('handlers', () => {
    it('runs every handler, even after one throws, and writes nothing to the console', () => {
      const consoleSpies = (
        ['log', 'info', 'warn', 'error', 'debug'] as (keyof Console)[]
      ).map((name) => spyOn(console, name));
      const errors: ErrorEvent[] = [];
      const onError = (event: ErrorEvent) => errors.push(event);
      window.addEventListener('error', onError);
      try {
        const page = started();
        const second = jasmine.createSpy('second');
        page.fields.on('change', () => {
          throw new Error('app bug');
        });
        page.fields.on('change', second);
        page.send({
          v: 1,
          type: 'change',
          valid: true,
          brand: 'Visa',
          errors: {},
        });
        page.send({
          v: 1,
          type: 'change',
          valid: false,
          brand: '',
          errors: {},
        });
        expect(second).toHaveBeenCalledTimes(2);
        expect(errors).toEqual([]);
        consoleSpies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
      } finally {
        window.removeEventListener('error', onError);
      }
    });

    it('ignores an unknown event name or a handler that is not a function', () => {
      const page = open();
      const fields = page.fields as unknown as {
        on(event: string, handler: unknown): void;
      };
      expect(() => fields.on('result', (): void => undefined)).not.toThrow();
      expect(() => fields.on('change', 'not a function')).not.toThrow();
      expect(() => fields.on('change', null)).not.toThrow();
      page.load();
      expect(() => page.ready()).not.toThrow();
      expect(() =>
        page.send({ v: 1, type: 'change', valid: true, brand: '', errors: {} }),
      ).not.toThrow();
    });

    it('gives ready an empty object, a new one per handler', () => {
      const page = open();
      const seen: unknown[] = [];
      page.fields.on('ready', (data) => seen.push(data));
      page.fields.on('ready', (data) => seen.push(data));
      page.load();
      page.send({ v: 1, type: 'ready', height: 200, cardNumber: VISA });
      expect(seen).toEqual([{}, {}]);
      expect(seen[0]).not.toBe(seen[1]);
    });

    it('ignores a handler added after destroy', () => {
      const page = started();
      page.fields.destroy();
      const late = jasmine.createSpy('late');
      page.fields.on('change', late);
      page.send({ v: 1, type: 'change', valid: true, brand: '', errors: {} });
      expect(late).not.toHaveBeenCalled();
    });
  });

  // Review Focus 5
  describe('the look in init', () => {
    it('sends only good keys and names the rest, from own data keys only', () => {
      const getter = jasmine.createSpy('getter').and.returnValue('#abc');
      const style = JSON.parse(
        '{"__proto__": {"fontSize": 16}, "constructor": "x", "textColor": "#123456"}',
      ) as Data;
      Object.defineProperty(style, 'focusColor', {
        enumerable: true,
        get: getter,
      });
      const page = open({ style });
      page.load();
      expect(getter).not.toHaveBeenCalled();
      expect(page.ofType('init')[0].style).toEqual({ textColor: '#123456' });
      expect(page.fields.warnings.slice().sort()).toEqual([
        '__proto__',
        'constructor',
        'focusColor',
      ]);
      expect(({} as Data).fontSize).toBeUndefined();
    });

    it("never sends the app's own style object, and later changes to it do nothing", () => {
      const style: Data = { textColor: '#123456' };
      const page = open({ style });
      style.textColor = 'red';
      style.fontSize = 18;
      page.load();
      const sent = page.ofType('init')[0].style;
      expect(sent).toEqual({ textColor: '#123456' });
      expect(sent).not.toBe(style);
    });
  });

  describe('init', () => {
    it('sends exactly the full-mode start message, with the look and layout', () => {
      const page = open({ style: { fontSize: 16 }, layout: 'other' });
      page.load();
      expect(page.messages()).toEqual([
        {
          v: 1,
          type: 'init',
          env: 'staging',
          mode: 'full',
          language: 'en',
          cvv: true,
          style: { fontSize: 16 },
          layout: 'give',
          deviceId: DEVICE_ID,
          manifest: MANIFEST,
        },
      ]);
    });

    it('sends no TSYS setup for security-code-only, even when the app gives it', () => {
      const page = open({ mode: 'cvv-only' });
      page.load();
      const init = page.ofType('init')[0];
      expect(Object.keys(init)).not.toContain('deviceId');
      expect(Object.keys(init)).not.toContain('manifest');
    });

    it('copies only the three saved card fields', () => {
      const page = open({
        mode: 'edit',
        savedCard: { ...SAVED, cardNumber: VISA, cvv: '123' },
        numberLocked: false,
      });
      page.load();
      const init = page.ofType('init')[0];
      expect(init.savedCard).toEqual(SAVED);
      expect(init.numberLocked).toBe(false);
      expect(JSON.stringify(init)).not.toContain(VISA);
    });

    it('leaves numberLocked out unless it is true or false', () => {
      const page = open({
        mode: 'edit',
        savedCard: SAVED,
        numberLocked: 'yes',
      });
      page.load();
      expect(Object.keys(page.ofType('init')[0])).not.toContain('numberLocked');
    });

    it('needs no TSYS setup for a locked-number edit', () => {
      let page: Page | undefined;
      expect(() => {
        page = open({
          mode: 'edit',
          savedCard: SAVED,
          numberLocked: true,
          deviceId: undefined,
          manifest: undefined,
        });
      }).not.toThrow();
      if (!page) {
        return fail('mount threw');
      }
      page.load();
      const init = page.ofType('init')[0];
      expect(Object.keys(init)).not.toContain('deviceId');
      expect(Object.keys(init)).not.toContain('manifest');
      expect(init.numberLocked).toBe(true);
    });

    it('sends the same start message again after a reload', () => {
      const page = open({ style: { fontSize: 16 } });
      page.load();
      page.load();
      const inits = page.ofType('init');
      expect(inits.length).toBe(2);
      expect(inits[1]).toEqual(inits[0]);
    });
  });

  describe('tokenize', () => {
    it('drops result values that are not text, and unchanged outside edit mode', async () => {
      const page = started();
      const outcome = track(page.fields.tokenize());
      page.send(
        pageResult(page.lastId(), {
          tsepToken: 42,
          bin: { first: '411111' },
          unchanged: true,
        }),
      );
      await flush();
      expect(outcome.value).toEqual({
        transactionID: 'TX-ABC',
        maskedCardNumber: '************1111',
        cardType: 'Visa',
        expiryMonth: '12',
        expiryYear: '2027',
        cvv: '123',
      });
    });

    it('ignores an answer whose id is the right number as text', async () => {
      jasmine.clock().install();
      const page = started();
      const outcome = track(page.fields.tokenize());
      page.send(pageResult(String(page.lastId())));
      await flush();
      expect(outcome.settled).toBe(0);
      jasmine.clock().tick(30000);
      await flush();
      expect(codeOf(outcome)).toBe('timeout');
    });

    it('leaves the request waiting on an error code it does not know', async () => {
      jasmine.clock().install();
      const page = started();
      const outcome = track(page.fields.tokenize());
      page.send({ v: 1, type: 'error', id: page.lastId(), code: 'odd' });
      page.send({ v: 1, type: 'error', id: page.lastId(), code: 'not-ready' });
      await flush();
      expect(outcome.settled).toBe(0);
      jasmine.clock().tick(30000);
      await flush();
      expect(codeOf(outcome)).toBe('timeout');
    });

    [
      ['text', '10000'],
      ['NaN', NaN],
      ['Infinity', Infinity],
    ].forEach(([name, timeoutMs]) => {
      it(`uses 30 seconds for a time limit given as ${name}`, async () => {
        jasmine.clock().install();
        const page = started({ timeoutMs });
        const outcome = track(page.fields.tokenize());
        jasmine.clock().tick(29999);
        await flush();
        expect(outcome.settled).toBe(0);
        jasmine.clock().tick(1);
        await flush();
        expect(codeOf(outcome)).toBe('timeout');
      });
    });

    it('keeps counting ids up across a reload', async () => {
      const page = started();
      track(page.fields.tokenize());
      const first = page.lastId();
      page.load();
      page.ready();
      track(page.fields.tokenize());
      expect(page.lastId()).toBeGreaterThan(first);
    });

    it('gives each rejection its own fixed message and only code, message and tsysCode', async () => {
      jasmine.clock().install();
      const page = started();
      const outcomes: Outcome[] = [];
      const answers: Data[] = [
        { code: 'invalid', message: 'from the page' },
        {
          code: 'tokenize-failed',
          message: 'from the page',
          tsysCode: 'TSEPERR911',
          data: { cvv2: '123' },
        },
        { code: 'busy', message: 'from the page', extra: VISA },
      ];
      answers.forEach((answer) => {
        const outcome = track(page.fields.tokenize());
        outcomes.push(outcome);
        page.send({ v: 1, type: 'error', id: page.lastId(), ...answer });
      });
      await flush();
      outcomes.forEach((outcome) => {
        const keys = Object.keys(outcome.error as Data).sort();
        expect(['code,message', 'code,message,tsysCode']).toContain(
          keys.join(','),
        );
        expect((outcome.error as Data).message).not.toBe('from the page');
        expect(JSON.stringify(outcome.error)).not.toContain(VISA);
        expect(JSON.stringify(outcome.error)).not.toContain('cvv2');
      });
    });
  });

  // Review fix 1d2f50c: the page answered with bad-init, so not-started must not follow.
  describe('bad-init and the start timer', () => {
    it('fires bad-init and no not-started, then times the next load afresh', () => {
      jasmine.clock().install();
      const page = open();
      const codes: unknown[] = [];
      page.fields.on('error', (error) => codes.push(error.code));
      page.load();
      page.send({ v: 1, type: 'error', code: 'bad-init' });
      jasmine.clock().tick(60000);
      expect(codes).toEqual(['bad-init']);

      page.load();
      jasmine.clock().tick(14999);
      expect(codes).toEqual(['bad-init']);
      jasmine.clock().tick(1);
      expect(codes).toEqual(['bad-init', 'not-started']);
    });
  });

  // Review fix 1e9eadc: with no id, the page may only send bad-init. The helper's
  // own codes never come from the page.
  describe('page errors with no id', () => {
    [
      'timeout',
      'not-started',
      'destroyed',
      'not-ready',
      'reloaded',
      'busy',
      'invalid',
      'tokenize-failed',
    ].forEach((code) => {
      it(`ignores ${code} with no id`, () => {
        jasmine.clock().install();
        const page = open();
        const seen: unknown[] = [];
        page.fields.on('error', (error) => seen.push(error.code));
        page.load();
        page.send({ v: 1, type: 'error', code });
        expect(seen).toEqual([]);
        page.ready();
        jasmine.clock().tick(60000);
        expect(seen).toEqual([]);
      });
    });

    it('still passes on bad-init with no id, once', () => {
      const page = open();
      const seen: unknown[] = [];
      page.fields.on('error', (error) => seen.push(error.code));
      page.load();
      page.send({ v: 1, type: 'error', code: 'bad-init' });
      expect(seen).toEqual(['bad-init']);
    });
  });

  describe('error events', () => {
    it('passes on page errors with no id only for known codes, as { code, message }', () => {
      const page = started();
      const seen: unknown[] = [];
      page.fields.on('error', (error) => seen.push(error));
      page.send({ v: 1, type: 'error', code: 'odd' });
      page.send({ v: 1, type: 'error', code: 42 });
      page.send({ v: 1, type: 'error' });
      page.send({
        v: 1,
        type: 'error',
        code: 'bad-init',
        message: 'from the page',
        cardNumber: VISA,
      });
      expect(seen.length).toBe(1);
      expect(Object.keys(seen[0] as Data).sort()).toEqual(['code', 'message']);
      expect((seen[0] as Data).code).toBe('bad-init');
      expect((seen[0] as Data).message).not.toBe('from the page');
    });

    it('leaves a waiting request waiting after bad-init, until the time limit', async () => {
      jasmine.clock().install();
      const page = started();
      page.fields.on('error', () => undefined);
      const outcome = track(page.fields.tokenize());
      page.send({ v: 1, type: 'error', code: 'bad-init' });
      await flush();
      expect(outcome.settled).toBe(0);
      jasmine.clock().tick(30000);
      await flush();
      expect(codeOf(outcome)).toBe('timeout');
    });
  });

  // Agent review #1: only the card page's own origin and frame are heard, and
  // the frame points only at that env's card page, sandboxed.
  describe('who the helper listens to', () => {
    const EVIL = 'https://evil.example';

    it('ignores ready from another origin or another window', () => {
      const page = open();
      const ready = jasmine.createSpy('ready');
      page.fields.on('ready', ready);
      page.load();
      page.send({ v: 1, type: 'ready', height: 200 }, EVIL);
      page.send({ v: 1, type: 'ready', height: 200 }, LOCAL, window);
      expect(ready).not.toHaveBeenCalled();
      expect(page.height()).toBe('');
      page.ready();
      expect(ready).toHaveBeenCalledTimes(1);
    });

    it('ignores change from another origin or another window', () => {
      const page = started();
      const change = jasmine.createSpy('change');
      page.fields.on('change', change);
      const data = { v: 1, type: 'change', valid: true, brand: 'Visa' };
      page.send(data, EVIL);
      page.send(data, LOCAL, window);
      expect(change).not.toHaveBeenCalled();
      page.send(data);
      expect(change).toHaveBeenCalledTimes(1);
    });

    it('ignores a result from another origin or another window, and keeps waiting', async () => {
      const page = started();
      const outcome = track(page.fields.tokenize());
      page.send(pageResult(page.lastId()), EVIL);
      page.send(pageResult(page.lastId()), LOCAL, window);
      await flush();
      expect(outcome.settled).toBe(0);
      page.send(pageResult(page.lastId()));
      await flush();
      expect((outcome.value as Data).tsepToken).toBe(TOKEN);
    });

    [
      ['local', 'https://localhost.cru.org:3000/card/v1/'],
      ['staging', 'https://pay-stage.cru.org/card/v1/'],
      ['production', 'https://pay.cru.org/card/v1/'],
    ].forEach(([env, src]) => {
      it(`points the ${env} frame at ${src}, sandboxed`, () => {
        const page = open({ env });
        expect(page.frame.src).toBe(src);
        expect(page.frame.getAttribute('sandbox')).toBe(
          'allow-scripts allow-same-origin',
        );
      });
    });
  });

  // Agent review #2: tokenize's public rules.
  describe('tokenize rules', () => {
    it('rejects a waiting request with reloaded when the page reloads', async () => {
      const page = started();
      const outcome = track(page.fields.tokenize());
      page.load();
      await flush();
      expect(codeOf(outcome)).toBe('reloaded');
    });

    it('rejects with not-ready before the page says it is ready', async () => {
      const page = open();
      const beforeLoad = track(page.fields.tokenize());
      page.load();
      const afterLoad = track(page.fields.tokenize());
      await flush();
      expect(codeOf(beforeLoad)).toBe('not-ready');
      expect(codeOf(afterLoad)).toBe('not-ready');
      expect(page.ofType('tokenize').length).toBe(0);
    });

    it('hands back the same promise to a second call while one is waiting', () => {
      const page = started();
      const first = page.fields.tokenize();
      const second = page.fields.tokenize();
      track(first);
      expect(second).toBe(first);
      expect(page.ofType('tokenize').length).toBe(1);
    });

    [
      ['nothing', undefined, 30000],
      ['1', 1, 5000],
      ['999999', 999999, 120000],
      ['60000', 60000, 60000],
    ].forEach(([name, timeoutMs, limit]) => {
      it(`times out at ${limit} ms for a time limit of ${name}`, async () => {
        jasmine.clock().install();
        const page = started(
          timeoutMs === undefined ? {} : { timeoutMs: timeoutMs as number },
        );
        const outcome = track(page.fields.tokenize());
        jasmine.clock().tick((limit as number) - 1);
        await flush();
        expect(outcome.settled).toBe(0);
        jasmine.clock().tick(1);
        await flush();
        expect(codeOf(outcome)).toBe('timeout');
      });
    });
  });
});
