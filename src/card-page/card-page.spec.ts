// The card page as an app sees it: showCardPage with a test document, the test's own
// allowed origins and parent window, the page's DOM and the messages it posts.
import * as fetchMock from 'fetch-mock';
import { Observable } from 'rxjs/Observable';
import 'rxjs/add/observable/of';
import 'rxjs/add/observable/throw';
import { Subject } from 'rxjs/Subject';
import * as tsys from '../payment-providers/tsys/tsys';
import { showCardPage } from './card-page';

const APP = 'https://app.example.test';
const OTHER_APP = 'https://other-app.example.test';
const VISA = '4111111111111111';
const AMEX = '378282246310005';
const MANIFEST_URL = 'https://give-stage2.cru.org/cortex/tsys/manifest';

const TSYS_OK = {
  status: 'PASS',
  tsepToken: 'aNWEmSu7RRFa1111',
  maskedCardNumber: '************1111',
  transactionID: 'TX-ABC',
  cardType: 'V',
};

// Real timers, saved before any spec installs jasmine.clock().
const realSetTimeout = window.setTimeout.bind(window);

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    realSetTimeout(resolve, ms);
  });
}

async function waitFor(check: () => boolean, maxMs = 250): Promise<void> {
  for (let i = 0; i < maxMs / 10 && !check(); i++) {
    await wait(10);
  }
}

type Message = { [key: string]: unknown };

function initMessage(extra: Message = {}): Message {
  const base: Message = {
    v: 1,
    type: 'init',
    mode: 'full',
    language: 'en',
    cvv: true,
    env: 'staging',
    deviceId: '12345678901234',
    manifest: '0123456789abcdef0123456789abcdef',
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

// The app's window. Each spec's beforeEach makes one and spies on its postMessage.
interface Parent {
  frame: HTMLIFrameElement;
  window: Window;
}

function makeParent(): Parent {
  const frame = document.createElement('iframe');
  document.body.appendChild(frame);
  return { frame, window: frame.contentWindow as Window };
}

// Plays the app: a parent window, a rendered frame holding the page, and every message
// the page posts to that parent.
class TestApp {
  readonly parentFrame: HTMLIFrameElement;
  readonly pageFrame: HTMLIFrameElement;
  readonly parentWindow: Window;
  readonly doc: Document;
  readonly postSpy: jasmine.Spy;

  constructor(
    parent: Parent,
    postSpy: jasmine.Spy,
    options: { allowedOrigins?: string[]; withRoot?: boolean } = {},
  ) {
    this.parentFrame = parent.frame;
    this.parentWindow = parent.window;
    this.postSpy = postSpy;

    this.pageFrame = document.createElement('iframe');
    this.pageFrame.width = '600';
    this.pageFrame.height = '40';
    document.body.appendChild(this.pageFrame);
    this.doc = this.pageFrame.contentDocument as Document;
    this.doc.open();
    this.doc.write(
      // Body margin 0, as in the page's stylesheet (which Karma doesn't load).
      '<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body style="margin:0">' +
        (options.withRoot === false ? '' : '<main id="card-page"></main>') +
        '</body></html>',
    );
    this.doc.close();

    showCardPage(this.doc, {
      allowedOrigins: options.allowedOrigins || [APP],
      parent: this.parentWindow,
    });
  }

  // The page listens on the real window, whatever document it was given.
  send(
    data: unknown,
    origin = APP,
    source: Window | null = this.parentWindow,
  ): void {
    window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
  }

  start(extra: Message = {}, origin = APP): void {
    this.send(initMessage(extra), origin);
  }

  tokenize(id: string, origin = APP): void {
    this.send({ v: 1, type: 'tokenize', id }, origin);
  }

  posted(): { message: Message; targetOrigin: unknown }[] {
    return this.postSpy.calls.allArgs().map((args: unknown[]) => ({
      message: args[0] as Message,
      targetOrigin: args[1],
    }));
  }

  messages(): Message[] {
    return this.posted().map((p) => p.message);
  }

  ofType(type: string): Message[] {
    return this.messages().filter((m) => m.type === type);
  }

  lastChange(): Message {
    const changes = this.ofType('change');
    return changes[changes.length - 1];
  }

  answerTo(id: string): Message | undefined {
    return this.messages().filter(
      (m) => (m.type === 'result' || m.type === 'error') && m.id === id,
    )[0];
  }

  async waitForAnswer(id: string, maxMs = 250): Promise<Message | undefined> {
    await waitFor(() => !!this.answerTo(id), maxMs);
    return this.answerTo(id);
  }

  box(id: string): HTMLInputElement & HTMLSelectElement {
    return this.doc.getElementById(id) as HTMLInputElement & HTMLSelectElement;
  }

  errorText(id: string): string {
    const error = this.doc.getElementById(id + '-error');
    return error && !error.hidden ? (error.textContent as string) : '';
  }

  type(id: string, value: string): void {
    const box = this.box(id);
    box.value = value;
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }

  leave(id: string): void {
    const box = this.box(id);
    box.dispatchEvent(new Event('change', { bubbles: true }));
    box.dispatchEvent(new FocusEvent('blur'));
  }

  fill(id: string, value: string): void {
    this.type(id, value);
    this.leave(id);
  }

  fillCard(number: string, cvv?: string): void {
    this.fill('cardNumber', number);
    this.fill('expiryMonth', '12');
    this.fill('expiryYear', '2027');
    if (cvv !== undefined) {
      this.fill('cvv', cvv);
    }
  }

  // Sizes the frame from every height the page sends, as an app does.
  followHeight(): void {
    this.postSpy.and.callFake((message: Message) => {
      if (typeof message.height === 'number') {
        this.pageFrame.style.height = message.height + 'px';
      }
    });
  }

  remove(): void {
    [this.pageFrame, this.parentFrame].forEach((frame) => {
      if (frame.parentNode) {
        frame.parentNode.removeChild(frame);
      }
    });
  }
}

describe('card page', () => {
  let app: TestApp | undefined;
  let encryptSpy: jasmine.Spy;
  let initSpy: jasmine.Spy;
  let quietSpies: jasmine.Spy[];
  let pageErrors: ErrorEvent[];
  let parent: Parent;
  let parentPostSpy: jasmine.Spy;
  let replyOrigin: string;
  let hrefBefore: string;
  let cookieBefore: string;
  const onError = (event: ErrorEvent) => pageErrors.push(event);

  function open(
    options: { allowedOrigins?: string[]; withRoot?: boolean } = {},
  ): TestApp {
    app = new TestApp(parent, parentPostSpy, options);
    return app;
  }

  function started(extra: Message = {}): TestApp {
    const page = open();
    page.start(extra);
    expect(page.ofType('ready').length).toBe(1);
    return page;
  }

  beforeEach(() => {
    parent = makeParent();
    parentPostSpy = spyOn(parent.window, 'postMessage');
    // 16 June 2026: a past month this year exists, and "next year" is 2027.
    jasmine.clock().mockDate(new Date(2026, 5, 16));
    replyOrigin = APP;
    pageErrors = [];
    window.addEventListener('error', onError);
    // The page checks the card itself (card-rules.ts), then calls TSYS's encrypt.
    encryptSpy = spyOn(tsys, 'encrypt').and.returnValue(Observable.of(TSYS_OK));
    initSpy = spyOn(tsys, 'init');
    quietSpies = [
      spyOn(console, 'log'),
      spyOn(console, 'info'),
      spyOn(console, 'warn'),
      spyOn(console, 'error'),
      spyOn(console, 'debug'),
      spyOn(Storage.prototype, 'setItem'),
      spyOn(window.history, 'pushState'),
      spyOn(window.history, 'replaceState'),
      spyOn(window, 'fetch'),
      spyOn(navigator, 'sendBeacon'),
      spyOn(window.parent, 'postMessage'),
    ];
    if (window.parent !== window) {
      quietSpies.push(spyOn(window, 'postMessage'));
    }
    hrefBefore = window.location.href;
    cookieBefore = document.cookie;
  });

  // PCI and message rules, checked after every spec.
  function expectCleanFinish(): void {
    window.removeEventListener('error', onError);
    expect(pageErrors.map((e) => e.message)).toEqual([]);
    quietSpies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    expect(window.location.href).toBe(hrefBefore);
    expect(document.cookie).toBe(cookieBefore);
    if (app) {
      app.posted().forEach(({ message, targetOrigin }) => {
        expect(targetOrigin).toBe(replyOrigin);
        expect(message.v).toBe(1);
        const text = JSON.stringify(message);
        [VISA, AMEX, '4111111111111112'].forEach((number) =>
          expect(text).not.toContain(number),
        );
        if (message.type !== 'result') {
          // No digit anywhere but the version and the height.
          const rest: Message = { ...message };
          delete rest.v;
          delete rest.height;
          expect(JSON.stringify(rest)).not.toMatch(/\d/);
          expect(Object.keys(message)).not.toContain('cvv');
        }
      });
      // The number lives only in the input's value: nothing in the markup holds more than
      // its last 4 (the mask, the edit hint).
      const markup = app.doc.documentElement.outerHTML.replace(/\s/g, '');
      ['411111', '378282', '305693'].forEach((start) =>
        expect(markup).not.toContain(start),
      );
      app.remove();
      app = undefined;
    }
    if (parent.frame.parentNode) {
      parent.frame.parentNode.removeChild(parent.frame);
    }
    jasmine.clock().uninstall();
  }

  afterEach(() => {
    expectCleanFinish();
  });

  describe('with no #card-page', () => {
    it('does nothing, changes nothing and answers no message', async () => {
      const page = open({ withRoot: false });
      const before = page.doc.documentElement.outerHTML;

      page.start();
      page.tokenize('a');
      await wait(20);

      expect(page.postSpy).not.toHaveBeenCalled();
      expect(page.doc.documentElement.outerHTML).toBe(before);
    });

    it('does not throw for a document with no #card-page', () => {
      const doc = document.implementation.createHTMLDocument('other page');
      const before = doc.documentElement.outerHTML;
      expect(() => showCardPage(doc)).not.toThrow();
      expect(doc.documentElement.outerHTML).toBe(before);
    });
  });

  describe('starting', () => {
    it('answers ready with its height, and shows the boxes', () => {
      const page = started();
      const ready = page.ofType('ready')[0];
      expect(page.messages().length).toBe(1);
      expect(typeof ready.height).toBe('number');
      expect(ready.height as number).toBeGreaterThan(0);
      expect(page.doc.querySelectorAll('input, select').length).toBe(4);
    });

    it('answers a bad start message with bad-init and shows no boxes', () => {
      const page = open();
      page.start({ v: 2 });
      expect(page.messages()).toEqual([
        { v: 1, type: 'error', code: 'bad-init' },
      ]);
      expect(page.doc.querySelectorAll('input, select').length).toBe(0);
    });

    [{ deviceId: 'x/../y' }, { manifest: 'abc&x=1' }].forEach((setup) => {
      it(`answers ${JSON.stringify(setup)} with bad-init and never calls TSYS`, () => {
        const page = open();
        page.start(setup);
        page.tokenize('a');
        expect(page.messages()).toEqual([
          { v: 1, type: 'error', code: 'bad-init' },
        ]);
        expect(page.doc.querySelectorAll('input, select').length).toBe(0);
        expect(initSpy).not.toHaveBeenCalled();
        expect(encryptSpy).not.toHaveBeenCalled();
      });
    });

    it('replies only to the origin that started it, even with several allowed', () => {
      replyOrigin = OTHER_APP;
      const page = open({ allowedOrigins: [APP, OTHER_APP] });
      page.start({}, OTHER_APP);
      page.fillCard(VISA, '123');
      page.tokenize('a', OTHER_APP);

      expect(page.ofType('ready').length).toBe(1);
      expect(page.ofType('result').length).toBe(1);
    });

    it('takes no tokenize from another allowed origin after starting', () => {
      const page = open({ allowedOrigins: [APP, OTHER_APP] });
      page.start();
      page.fillCard(VISA, '123');
      const count = page.messages().length;

      page.tokenize('a', OTHER_APP);

      expect(page.messages().length).toBe(count);
      expect(encryptSpy).not.toHaveBeenCalled();
    });

    it('counts only the first good start message', () => {
      const page = started();
      page.start({ mode: 'cvv-only' });
      page.start({ v: 2 });

      expect(page.messages().length).toBe(1);
      expect(page.doc.querySelectorAll('input, select').length).toBe(4);
    });
  });

  // EP-2343: the app's look, set as --card-* properties on the page's own root.
  describe('the look', () => {
    function cardProperties(doc: Document): { [name: string]: string } {
      const found: { [name: string]: string } = {};
      const style = doc.documentElement.style;
      for (let i = 0; i < style.length; i++) {
        if (style[i].indexOf('--card-') === 0) {
          found[style[i]] = style.getPropertyValue(style[i]).trim();
        }
      }
      return found;
    }

    it("sets each good value on the page's own root, before ready", () => {
      const page = open();
      let atReady: { [name: string]: string } = {};
      parentPostSpy.and.callFake((message: Message) => {
        if (message.type === 'ready') {
          atReady = cardProperties(page.doc);
        }
      });
      page.start({
        style: {
          fontFamily: 'inter',
          fontSize: 18,
          textColor: '#123456',
          errorColor: 'rgb(1,2,3)',
          borderRadius: 4,
          inputHeight: 44,
          labelColor: 'red',
        },
      });
      expect(page.ofType('ready').length).toBe(1);
      const properties = cardProperties(page.doc);
      expect(atReady).toEqual(properties);
      expect(Object.keys(properties).sort()).toEqual([
        '--card-border-radius',
        '--card-error-color',
        '--card-error-focus-color',
        '--card-font-family',
        '--card-font-size',
        '--card-input-height',
        '--card-text-color',
      ]);
      expect(properties['--card-font-size']).toBe('18px');
      expect(properties['--card-text-color']).toBe('#123456');
      expect(properties['--card-error-focus-color']).toBe('rgb(1,2,3)');
      expect(properties['--card-border-radius']).toBe('4px');
      expect(properties['--card-input-height']).toBe('44px');
      expect(properties['--card-font-family'].indexOf('Inter,')).toBe(0);
      expect(cardProperties(document)).toEqual({});
    });

    it("sets nothing with no look, so the stylesheet gives Give's look", () => {
      const setProperty = spyOn(
        CSSStyleDeclaration.prototype,
        'setProperty',
      ).and.callThrough();
      const page = started();
      expect(cardProperties(page.doc)).toEqual({});
      expect(
        setProperty.calls
          .allArgs()
          .filter(
            (args: unknown[]) => String(args[0]).indexOf('--card-') === 0,
          ),
      ).toEqual([]);
    });

    it('sets nothing from a start message the page refuses', () => {
      const page = open();
      page.start({ mode: 'everything', style: { textColor: '#123456' } });
      expect(page.messages()).toEqual([
        { v: 1, type: 'error', code: 'bad-init' },
      ]);
      expect(cardProperties(page.doc)).toEqual({});
    });
  });

  describe('junk and early messages', () => {
    const junk: [string, unknown][] = [
      ['null', null],
      ['undefined', undefined],
      ['a string', 'init'],
      ['a JSON string', JSON.stringify(initMessage())],
      ['a number', 1],
      ['an array', [initMessage()]],
      ['no type', { v: 1 }],
      ['an unknown type', { v: 1, type: 'hello' }],
      ['a tokenize before init', { v: 1, type: 'tokenize', id: 'a' }],
    ];

    junk.forEach(([name, data]) => {
      it(`ignores ${name} without throwing, then still starts`, () => {
        const page = open();
        page.send(data);
        expect(page.messages()).toEqual([]);
        expect(encryptSpy).not.toHaveBeenCalled();

        page.start();
        expect(page.ofType('ready').length).toBe(1);
      });
    });

    it('ignores junk after starting too', () => {
      const page = started();
      page.fillCard(VISA, '123');
      const count = page.messages().length;
      [
        null,
        'tokenize',
        [],
        { v: 1 },
        { v: 2, type: 'tokenize', id: 'a' },
        { v: 1, type: 'tokenize' },
        { v: 1, type: 'tokenize', id: { x: 1 } },
        { v: 1, type: 'tokenize', id: null },
        { v: 1, type: 'tokenize', id: true },
        { v: 1, type: 'tokenize', id: ['a'] },
      ].forEach((data) => page.send(data));

      expect(page.messages().length).toBe(count);
      expect(encryptSpy).not.toHaveBeenCalled();
    });

    it('ignores a start or tokenize from a site not on the list, or not from the parent', () => {
      const page = open();
      const other = document.createElement('iframe');
      document.body.appendChild(other);
      try {
        page.send(initMessage(), 'https://evil.example.com');
        page.send(initMessage(), APP, other.contentWindow);
        page.send(initMessage(), APP, null);
        expect(page.messages()).toEqual([]);

        page.start();
        page.fillCard(VISA, '123');
        const count = page.messages().length;
        page.send(
          { v: 1, type: 'tokenize', id: 'a' },
          'https://evil.example.com',
        );
        page.send(
          { v: 1, type: 'tokenize', id: 'a' },
          APP,
          other.contentWindow,
        );
        page.send({ v: 1, type: 'tokenize', id: 'a' }, APP, null);
        expect(page.messages().length).toBe(count);
        expect(encryptSpy).not.toHaveBeenCalled();
      } finally {
        document.body.removeChild(other);
      }
    });
  });

  describe('change messages', () => {
    it('say the brand and valid state while typing, and show errors only after leaving a box', () => {
      const page = started();
      page.type('cardNumber', '4111 1111 1111 1112');
      expect(page.lastChange()).toEqual({
        v: 1,
        type: 'change',
        valid: false,
        brand: 'Visa',
        errors: {},
      });
      expect(page.errorText('cardNumber')).toBe('');

      page.leave('cardNumber');
      expect(page.lastChange().errors).toEqual({ cardNumber: ['checksum'] });
      expect(page.errorText('cardNumber')).toBe(
        'This card number is invalid. At least one digit was entered incorrectly.',
      );
    });

    it('read a number with spaces as the clean number: Visa and valid', () => {
      const page = started();
      page.fillCard('4111 1111 1111 1111', '123');
      expect(page.lastChange()).toEqual({
        v: 1,
        type: 'change',
        valid: true,
        brand: 'Visa',
        errors: {},
      });
      expect(page.doc.querySelectorAll('svg title')[0].textContent).toBe(
        'Visa',
      );
    });

    it('give an empty brand for an unknown or empty number', () => {
      const page = started();
      page.type('cardNumber', '9111');
      expect(page.lastChange().brand).toBe('');
      page.type('cardNumber', '');
      expect(page.lastChange().brand).toBe('');
      expect(page.doc.querySelectorAll('svg').length).toBe(0);
    });
  });

  describe('re-checking a box when another box changes', () => {
    it('changing the number re-checks the security code for the new brand', () => {
      const page = started();
      page.fill('cardNumber', VISA);
      page.fill('cvv', '123');
      expect(page.lastChange().errors).toEqual({});

      page.fill('cardNumber', AMEX);
      expect(page.lastChange().errors).toEqual({ cvv: ['cardTypeLength'] });
      expect(page.errorText('cvv')).toBe('4 digit code on front of card');

      page.type('cardNumber', VISA);
      expect(page.lastChange().errors).toEqual({});
      expect(page.errorText('cvv')).toBe('');
    });

    it('changing the year re-checks the month', () => {
      const page = started();
      page.fill('expiryMonth', '01');
      page.fill('expiryYear', '2027');
      expect(page.lastChange().errors).toEqual({});

      page.fill('expiryYear', '2026');
      expect(page.lastChange().errors).toEqual({ expiryMonth: ['expired'] });
      expect(page.errorText('expiryMonth')).toBe(
        'Your credit card is expired or you selected the wrong month or year',
      );
      expect(page.errorText('expiryYear')).toBe('');

      page.fill('expiryYear', '2027');
      expect(page.lastChange().errors).toEqual({});
    });

    it('a year chosen with the month left empty shows month required, not expired', () => {
      const page = started();
      page.fill('expiryYear', '2026');
      page.leave('expiryMonth');
      expect(page.lastChange().errors).toEqual({ expiryMonth: ['required'] });
      expect(page.errorText('expiryMonth')).toBe(
        'You must choose an expiration month',
      );
    });
  });

  describe('tokenize', () => {
    it('sends the result to the app, built from the clean number, then empties the security code', async () => {
      const page = started();
      page.fillCard('4111 1111 1111 1111', '123');
      page.tokenize('a');
      const result = await page.waitForAnswer('a');

      expect(initSpy).toHaveBeenCalledWith(
        'staging',
        '12345678901234',
        '0123456789abcdef0123456789abcdef',
      );
      expect(encryptSpy).toHaveBeenCalledWith(VISA, '123', 12, 2027);
      expect(result).toEqual({
        v: 1,
        type: 'result',
        id: 'a',
        tsepToken: TSYS_OK.tsepToken,
        transactionId: TSYS_OK.transactionID,
        maskedCardNumber: TSYS_OK.maskedCardNumber,
        bin: '411111',
        cardType: 'Visa',
        expiryMonth: '12',
        expiryYear: '2027',
        cvv: '123',
      });
      expect(page.box('cvv').value).toBe('');
      expect(page.box('cardNumber').value).toBe('4111 1111 1111 1111');
    });

    it('answers a tokenize with a number id, echoing the number', async () => {
      const page = started();
      page.fillCard(VISA, '123');
      page.send({ v: 1, type: 'tokenize', id: 7 });
      await waitFor(() => page.ofType('result').length > 0);
      const results = page.ofType('result');
      expect(results.length).toBe(1);
      expect(results[0].id).toBe(7);
    });

    it('with an error, shows every box, sends a change listing them, then invalid, and never calls TSYS', () => {
      const page = started();
      page.type('cardNumber', '4111111111111112');
      const before = page.messages().length;

      page.tokenize('a');

      const after = page.messages().slice(before);
      expect(after).toEqual([
        {
          v: 1,
          type: 'change',
          valid: false,
          brand: 'Visa',
          errors: {
            cardNumber: ['checksum'],
            expiryMonth: ['required'],
            expiryYear: ['required'],
            cvv: ['required'],
          },
        },
        { v: 1, type: 'error', id: 'a', code: 'invalid' },
      ]);
      expect(encryptSpy).not.toHaveBeenCalled();
      expect(page.errorText('cvv')).toBe('You must enter the security code');
      expect(page.errorText('expiryYear')).toBe(
        'You must choose an expiration year',
      );
    });

    it('a TSYS success with no tsepToken is tokenize-failed, not a result, and keeps the boxes', async () => {
      encryptSpy.and.returnValue(
        Observable.of({ status: 'FAIL', message: 'SECRET-MARKER' }),
      );
      const page = started();
      page.fillCard(VISA, '123');
      const textBefore = page.doc.body.textContent;

      page.tokenize('a');
      const answer = await page.waitForAnswer('a');

      expect(answer).toEqual({
        v: 1,
        type: 'error',
        id: 'a',
        code: 'tokenize-failed',
      });
      expect(page.ofType('result').length).toBe(0);
      expect(page.box('cvv').value).toBe('123');
      expect(page.box('cardNumber').value).toBe('4111 1111 1111 1111');
      expect(page.doc.body.textContent).toBe(textBefore);
      expect(JSON.stringify(page.messages())).not.toContain('SECRET-MARKER');
    });

    it('a TSYS error is tokenize-failed with no TSYS text, and asking again calls TSYS again', async () => {
      encryptSpy.and.returnValues(
        Observable.throw({ message: 'SECRET-MARKER', data: { cvv2: '123' } }),
        Observable.of(TSYS_OK),
      );
      const page = started();
      page.fillCard(VISA, '123');

      page.tokenize('a');
      expect(await page.waitForAnswer('a')).toEqual({
        v: 1,
        type: 'error',
        id: 'a',
        code: 'tokenize-failed',
      });
      page.tokenize('b');
      const second = await page.waitForAnswer('b');

      expect(second && second.type).toBe('result');
      expect(encryptSpy).toHaveBeenCalledTimes(2);
      expect(JSON.stringify(page.messages())).not.toContain('SECRET-MARKER');
    });

    // EP-2343 spec, "Busy reply": a tokenize while one is running gets busy, not silence.
    it('answers a tokenize while one is running with busy, and still answers the first', async () => {
      const answer = new Subject<unknown>();
      encryptSpy.and.returnValue(answer);
      const page = started();
      page.fillCard(VISA, '123');

      page.tokenize('a');
      page.tokenize('b');
      expect(page.answerTo('b')).toEqual({
        v: 1,
        type: 'error',
        id: 'b',
        code: 'busy',
      });
      expect(page.answerTo('a')).toBeUndefined();
      answer.next(TSYS_OK);
      answer.complete();
      await page.waitForAnswer('a');

      expect(encryptSpy).toHaveBeenCalledTimes(1);
      expect(page.ofType('result').length).toBe(1);
      expect(page.answerTo('a')).toEqual(
        jasmine.objectContaining({ type: 'result', id: 'a' }),
      );
    });

    it('after a result, sends a change saying the page is no longer valid, with no error shown yet', async () => {
      const page = started();
      page.fillCard(VISA, '123');
      expect(page.lastChange().valid).toBe(true);

      page.tokenize('a');
      await page.waitForAnswer('a');

      const messages = page.messages();
      const resultAt = messages.indexOf(page.answerTo('a') as Message);
      expect(messages[resultAt].type).toBe('result');
      expect(
        messages.slice(resultAt + 1).filter((m) => m.type === 'change'),
      ).toEqual([
        { v: 1, type: 'change', valid: false, brand: 'Visa', errors: {} },
      ]);
      expect(page.errorText('cvv')).toBe('');

      // The emptied box counts as untouched: leaving it shows the error again.
      page.leave('cvv');
      expect(page.lastChange().errors).toEqual({ cvv: ['required'] });
    });

    it('edit with letters in the number box is invalid, not unchanged', () => {
      const page = started({
        mode: 'edit',
        cvv: false,
        savedCard: { lastFour: '1111', expiryMonth: '12', expiryYear: '2027' },
      });
      page.fill('cardNumber', 'abc');
      expect(page.lastChange().errors).toEqual({ cardNumber: ['minLength'] });
      expect(page.errorText('cardNumber')).toBe(
        'This card number must contain at least 13 digits',
      );

      page.tokenize('a');
      expect(page.answerTo('a')).toEqual({
        v: 1,
        type: 'error',
        id: 'a',
        code: 'invalid',
      });
      expect(encryptSpy).not.toHaveBeenCalled();
    });

    it('after a result, asking again needs the security code typed again', async () => {
      const page = started();
      page.fillCard(VISA, '123');
      page.tokenize('a');
      await page.waitForAnswer('a');

      page.tokenize('b');
      expect(page.answerTo('b')).toEqual({
        v: 1,
        type: 'error',
        id: 'b',
        code: 'invalid',
      });
      expect(encryptSpy).toHaveBeenCalledTimes(1);
    });

    it('security code only sends just the code and empties the box', async () => {
      const page = started({
        mode: 'cvv-only',
        env: undefined,
        deviceId: undefined,
        manifest: undefined,
      });
      page.fill('cvv', '1234');
      page.tokenize('a');

      expect(await page.waitForAnswer('a')).toEqual({
        v: 1,
        type: 'result',
        id: 'a',
        cvv: '1234',
      });
      expect(page.box('cvv').value).toBe('');
      expect(encryptSpy).not.toHaveBeenCalled();
    });

    it('edit with the number empty and a code typed: unchanged with no code, and the box is emptied', async () => {
      const page = started({
        mode: 'edit',
        savedCard: { lastFour: '1111', expiryMonth: '12', expiryYear: '2027' },
      });
      page.fill('cvv', '1234');
      page.tokenize('a');

      expect(await page.waitForAnswer('a')).toEqual({
        v: 1,
        type: 'result',
        id: 'a',
        unchanged: true,
        expiryMonth: '12',
        expiryYear: '2027',
      });
      expect(page.box('cvv').value).toBe('');
      expect(encryptSpy).not.toHaveBeenCalled();
    });

    it('edit with an expired saved year fails the year as expired on tokenize', () => {
      const page = started({
        mode: 'edit',
        cvv: false,
        savedCard: { lastFour: '1111', expiryMonth: '12', expiryYear: '2024' },
      });
      page.tokenize('a');

      expect((page.lastChange().errors as Message).expiryYear).toEqual([
        'expired',
      ]);
      expect(page.errorText('expiryYear')).toBe(
        'Your credit card is expired or you selected the wrong month or year',
      );
      expect(page.answerTo('a')).toEqual({
        v: 1,
        type: 'error',
        id: 'a',
        code: 'invalid',
      });

      page.fill('expiryYear', '2028');
      page.tokenize('b');
      expect(page.answerTo('b')).toEqual({
        v: 1,
        type: 'result',
        id: 'b',
        unchanged: true,
        expiryMonth: '12',
        expiryYear: '2028',
      });
    });
  });

  it('lets the frame shrink again once the errors clear, never 1px short', async () => {
    const page = open();
    page.followHeight();
    page.start();
    page.tokenize('a');
    await waitFor(() => page.ofType('resize').length > 0);
    const tall = page.ofType('resize').slice(-1)[0].height as number;
    expect(page.pageFrame.style.height).toBe(tall + 'px');

    page.fillCard(VISA, '123');
    const before = page.ofType('resize').length;
    await waitFor(() => page.ofType('resize').length > before);

    const resizes = page.ofType('resize');
    const short = resizes[resizes.length - 1].height as number;
    expect(short).toBeLessThan(tall);
    // The frame now fits the content: no scrolling needed.
    const view = page.doc.defaultView as Window;
    expect(page.doc.documentElement.scrollHeight).toBeLessThanOrEqual(
      view.innerHeight,
    );
    const root = page.doc.getElementById('card-page') as HTMLElement;
    expect(short).toBeGreaterThanOrEqual(root.getBoundingClientRect().bottom);
  });

  it('tells the app its new height when an error makes it taller', async () => {
    const page = started();
    const ready = page.ofType('ready')[0];
    page.tokenize('a');
    await waitFor(() => page.ofType('resize').length > 0);

    const resizes = page.ofType('resize');
    expect(resizes.length).toBeGreaterThan(0);
    expect(resizes[resizes.length - 1].height as number).toBeGreaterThan(
      ready.height as number,
    );
  });
});

describe('card page with TSYS staging', () => {
  describe('perform live test', () => {
    let app: TestApp | undefined;

    let parent: Parent;
    let parentPostSpy: jasmine.Spy;

    beforeEach(() => {
      fetchMock.restore();
      parent = makeParent();
      parentPostSpy = spyOn(parent.window, 'postMessage');
    });

    afterEach(() => {
      if (app) {
        app.remove();
        app = undefined;
      }
      if (parent.frame.parentNode) {
        parent.frame.parentNode.removeChild(parent.frame);
      }
    });

    it('gets a real token from TSYS staging through the page, for the test card', async () => {
      const response = await window.fetch(MANIFEST_URL);
      expect(response.ok).toBe(true);
      const setup = (await response.json()) as {
        deviceId: string;
        manifest: string;
      };

      app = new TestApp(parent, parentPostSpy);
      app.start({
        env: 'staging',
        deviceId: setup.deviceId,
        manifest: setup.manifest,
      });
      expect(app.ofType('ready').length).toBe(1);

      const nextYear = String(new Date().getFullYear() + 1);
      app.fill('cardNumber', VISA);
      app.fill('expiryMonth', '12');
      app.fill('expiryYear', nextYear);
      app.fill('cvv', '123');
      app.tokenize('live');
      const result = (await app.waitForAnswer('live', 9000)) as Message;

      expect(result).toBeDefined();
      expect(result.type).toBe('result');
      expect(typeof result.tsepToken).toBe('string');
      expect(result.tsepToken).not.toBe('');
      expect(result.tsepToken).not.toBe(VISA);
      expect(result.tsepToken).not.toContain('411111111111');
      expect(typeof result.transactionId).toBe('string');
      expect(result.bin).toBe('411111');
      expect(String(result.maskedCardNumber).slice(-4)).toBe('1111');
      expect(result.cardType).toBe('Visa');
      expect(result.expiryMonth).toBe('12');
      expect(result.expiryYear).toBe(nextYear);
      expect(result.cvv).toBe('123');
      expect(JSON.stringify(result)).not.toContain(VISA);
      app.posted().forEach((p) => expect(p.targetOrigin).toBe(APP));
      expect(app.box('cvv').value).toBe('');
      // 25s, not 10s: the Referer launcher (karma/chrome-referer-launcher.js) turns on
      // Puppeteer's request interception. Puppeteer then works through the DevTools
      // frame events for the ~344 frames the earlier specs made, and a paused request
      // waits behind them, so the first request here (the manifest) can take ~10s.
    }, 25000);
  });
});
