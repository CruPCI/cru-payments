// Answer key for EP-2343: the card page's half of the new contract (busy reply, look, layout)
// and its font rule. The page is driven the way the existing card page spec drives it:
// showCardPage with a test document, a test parent window and this spec's allowed origin.
// Test card data only. TSYS is never called: its init and encrypt are spied on.
import { Observable } from 'rxjs/Observable';
import 'rxjs/add/observable/of';
import 'rxjs/add/observable/throw';
import { Subject } from 'rxjs/Subject';
import * as tsys from '../../payment-providers/tsys/tsys';
import { showCardPage } from '../../card-page/card-page';
import { cardPageHeaders } from '../../card-page/headers';
import { parseInit } from '../../card-page/messages';

type Data = { [key: string]: unknown };

const APP = 'https://app.answer-key.example.test';
const VISA = '4111111111111111';

const TSYS_OK = {
  status: 'PASS',
  tsepToken: 'aNWEmSu7RRFa1111',
  maskedCardNumber: '************1111',
  transactionID: 'TX-ABC',
  cardType: 'V',
};

// A key whose value is undefined is left out of the message.
function initMessage(extra: Data = {}): Data {
  const message: Data = {
    v: 1,
    type: 'init',
    mode: 'full',
    language: 'en',
    cvv: true,
    env: 'staging',
    deviceId: '12345678901234',
    manifest: '0123456789abcdef0123456789abcdef',
    ...extra,
  };
  Object.keys(message).forEach((key) => {
    if (message[key] === undefined) {
      delete message[key];
    }
  });
  return message;
}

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

class TestPage {
  readonly parentFrame: HTMLIFrameElement;
  readonly parentWindow: Window;
  readonly pageFrame: HTMLIFrameElement;
  readonly doc: Document;
  readonly post: jasmine.Spy;

  constructor() {
    this.parentFrame = document.createElement('iframe');
    document.body.appendChild(this.parentFrame);
    this.parentWindow = this.parentFrame.contentWindow as Window;
    this.post = spyOn(this.parentWindow, 'postMessage');

    this.pageFrame = document.createElement('iframe');
    this.pageFrame.width = '600';
    document.body.appendChild(this.pageFrame);
    this.doc = this.pageFrame.contentDocument as Document;
    this.doc.open();
    this.doc.write(
      '<!doctype html><html lang="en"><head><meta charset="utf-8"></head>' +
        '<body style="margin:0"><main id="card-page"></main></body></html>',
    );
    this.doc.close();

    showCardPage(this.doc, {
      allowedOrigins: [APP],
      parent: this.parentWindow,
    });
  }

  send(data: unknown): void {
    window.dispatchEvent(
      new MessageEvent('message', {
        data,
        origin: APP,
        source: this.parentWindow,
      }),
    );
  }

  start(extra: Data = {}): void {
    this.send(initMessage(extra));
  }

  tokenize(id: string | number): void {
    this.send({ v: 1, type: 'tokenize', id });
  }

  messages(): Data[] {
    return this.post.calls.allArgs().map((args: unknown[]) => args[0] as Data);
  }

  ofType(type: string): Data[] {
    return this.messages().filter((m) => m.type === type);
  }

  answerTo(id: string | number): Data | undefined {
    return this.messages().filter(
      (m) => (m.type === 'result' || m.type === 'error') && m.id === id,
    )[0];
  }

  box(id: string): HTMLInputElement & HTMLSelectElement {
    return this.doc.getElementById(id) as HTMLInputElement & HTMLSelectElement;
  }

  errorText(id: string): string {
    const error = this.doc.getElementById(id + '-error');
    return error && !error.hidden ? (error.textContent as string) : '';
  }

  fill(id: string, value: string): void {
    const box = this.box(id);
    box.value = value;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.dispatchEvent(new Event('change', { bubbles: true }));
    box.dispatchEvent(new FocusEvent('blur'));
  }

  fillCard(): void {
    this.fill('cardNumber', VISA);
    this.fill('expiryMonth', '12');
    this.fill('expiryYear', '2027');
    this.fill('cvv', '123');
  }

  // Every --card-* custom property set on the page's root (or the top document's root).
  cardProperties(): { [name: string]: string } {
    const found: { [name: string]: string } = {};
    [this.doc, document].forEach((doc) => {
      const style = doc.documentElement.style;
      for (let i = 0; i < style.length; i++) {
        const name = style[i];
        if (name.indexOf('--card-') === 0) {
          found[name] = style.getPropertyValue(name).trim();
        }
      }
    });
    return found;
  }

  remove(): void {
    [this.pageFrame, this.parentFrame].forEach((frame) => {
      if (frame.parentNode) {
        frame.parentNode.removeChild(frame);
      }
    });
  }
}

function clearTopCardProperties(): void {
  const style = document.documentElement.style;
  const names: string[] = [];
  for (let i = 0; i < style.length; i++) {
    if (style[i].indexOf('--card-') === 0) {
      names.push(style[i]);
    }
  }
  names.forEach((name) => style.removeProperty(name));
}

function valuesOf(properties: { [name: string]: string }): string[] {
  return Object.keys(properties).map((name) =>
    properties[name].replace(/\s+/g, '').toLowerCase(),
  );
}

describe('EP-2343 answer key: card page contract', () => {
  let page: TestPage | undefined;
  let encryptSpy: jasmine.Spy;

  function open(): TestPage {
    page = new TestPage();
    return page;
  }

  beforeEach(() => {
    jasmine.clock().mockDate(new Date(2026, 5, 16));
    clearTopCardProperties();
    spyOn(tsys, 'init');
    encryptSpy = spyOn(tsys, 'encrypt').and.returnValue(Observable.of(TSYS_OK));
  });

  afterEach(() => {
    if (page) {
      page.remove();
      page = undefined;
    }
    clearTopCardProperties();
    jasmine.clock().uninstall();
  });

  // Criterion 5 (page side)
  it('with empty boxes, answers invalid and shows the errors', () => {
    const p = open();
    p.start();
    p.tokenize(1);
    expect(p.answerTo(1)).toEqual({
      v: 1,
      type: 'error',
      id: 1,
      code: 'invalid',
    });
    expect(p.errorText('cardNumber')).not.toBe('');
    expect(p.errorText('cvv')).not.toBe('');
    expect(encryptSpy).not.toHaveBeenCalled();
  });

  // Criterion 6 (page side)
  it('answers a second tokenize with busy while the first is still working', async () => {
    const answer = new Subject<unknown>();
    encryptSpy.and.returnValue(answer);
    const p = open();
    p.start();
    p.fillCard();

    p.tokenize(1);
    p.tokenize(2);
    expect(p.answerTo(1)).toBeUndefined();
    expect(p.answerTo(2)).toEqual({ v: 1, type: 'error', id: 2, code: 'busy' });

    answer.next(TSYS_OK);
    answer.complete();
    await waitFor(() => !!p.answerTo(1));
    expect(p.answerTo(1)).toEqual(
      jasmine.objectContaining({ type: 'result', id: 1 }),
    );
    expect(encryptSpy).toHaveBeenCalledTimes(1);
  });

  // Criterion 12 (page side)
  describe('the look', () => {
    it('keeps the good style values in parseInit and drops the bad ones', () => {
      const init = parseInit(
        initMessage({
          style: {
            fontFamily: 'system',
            fontSize: 18,
            textColor: '#123456',
            focusColor: 'rgb(1,2,3)',
            borderRadius: 4,
            inputHeight: 44,
            labelColor: 'red',
            errorColor: 'url(x)',
            backgroundColor: '#fff;x',
            borderColor: 'var(--a)',
            placeholderColor: 'rgba(1,2,3,0.5)',
            position: 'fixed',
          },
        }),
      ) as unknown as Data | null;
      expect(init).not.toBeNull();
      expect(init && init.style).toEqual({
        fontFamily: 'system',
        fontSize: 18,
        textColor: '#123456',
        focusColor: 'rgb(1,2,3)',
        borderRadius: 4,
        inputHeight: 44,
        placeholderColor: 'rgba(1,2,3,0.5)',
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
      it(`parseInit drops ${key}: ${JSON.stringify(value)} and keeps the rest`, () => {
        const good = key === 'textColor' ? 'labelColor' : 'textColor';
        const style: Data = {};
        style[good] = '#333333';
        style[key] = value;
        const init = parseInit(
          initMessage({ style }),
        ) as unknown as Data | null;
        expect(init).not.toBeNull();
        const kept = (init && init.style) as Data | undefined;
        expect(Object.keys(kept || {})).not.toContain(key);
        const expected: Data = {};
        expected[good] = '#333333';
        expect(kept).toEqual(expected);
      });
    });

    [
      { fontFamily: 'Comic Sans' },
      { fontSize: 11 },
      { fontSize: '16px' },
      { inputHeight: 99 },
      { textColor: 'red' },
      { extra: 'x' },
      'color: red',
      42,
    ].forEach((style) => {
      it(`still starts with the bad look ${JSON.stringify(style)}`, () => {
        expect(parseInit(initMessage({ style }))).not.toBeNull();
        const p = open();
        p.start({ style });
        expect(p.ofType('ready').length).toBe(1);
        expect(p.ofType('error').length).toBe(0);
        expect(p.doc.querySelectorAll('input, select').length).toBe(4);
      });
    });

    it('applies the good values as --card-* properties and ignores the bad ones', () => {
      const p = open();
      p.start({
        style: {
          textColor: '#123456',
          focusColor: '#0a0b0c',
          borderColor: 'rgb(7,8,9)',
          fontSize: 18,
          borderRadius: 7,
          inputHeight: 47,
          labelColor: 'red',
          backgroundColor: 'url(x)',
        },
      });
      expect(p.ofType('ready').length).toBe(1);

      const values = valuesOf(p.cardProperties());
      ['#123456', '#0a0b0c', 'rgb(7,8,9)'].forEach((value) =>
        expect(values).toContain(value),
      );
      // Sizes may be stored with or without their px unit.
      [18, 7, 47].forEach((size) => {
        const held = values.filter(
          (value) => value === size + 'px' || value === String(size),
        );
        expect(held.length).toBeGreaterThan(0);
      });
      values.forEach((value) => {
        expect(value).not.toBe('red');
        expect(value).not.toContain('url(');
      });
    });

    it('uses the app error color for the focused error border too', () => {
      const p = open();
      p.start({ style: { errorColor: '#112233' } });
      const properties = p.cardProperties();
      expect(properties['--card-error-focus-color']).toBe('#112233');
    });

    it('applies the look only through setProperty on --card-* names, never a style attribute or <style>', () => {
      const p = open();
      const pageWindow = p.pageFrame.contentWindow as Window &
        typeof globalThis;
      // The page's own elements belong to its frame's window; the top document's to this one.
      const setAttributeSpies = [
        spyOn(Element.prototype, 'setAttribute').and.callThrough(),
        spyOn(pageWindow.Element.prototype, 'setAttribute').and.callThrough(),
      ];
      const setPropertySpies = [
        spyOn(CSSStyleDeclaration.prototype, 'setProperty').and.callThrough(),
        spyOn(
          pageWindow.CSSStyleDeclaration.prototype,
          'setProperty',
        ).and.callThrough(),
      ];

      p.start({ style: { textColor: '#123456', fontSize: 18 } });
      expect(p.ofType('ready').length).toBe(1);

      setAttributeSpies.forEach((spy) =>
        spy.calls
          .allArgs()
          .forEach((args: unknown[]) =>
            expect(String(args[0]).toLowerCase()).not.toBe('style'),
          ),
      );
      const cardNames = setPropertySpies
        .map((spy) => spy.calls.allArgs())
        .reduce((all, calls) => all.concat(calls), [] as unknown[][])
        .map((args) => String(args[0]))
        .filter((name) => name.indexOf('--card-') === 0);
      expect(cardNames.length).toBeGreaterThan(0);
      expect(p.doc.querySelectorAll('style').length).toBe(0);
      expect(p.doc.querySelectorAll('input[style], select[style]').length).toBe(
        0,
      );
    });

    // Criterion 12: the font is chosen by name, and the page turns it into a full stack.
    it('turns fontFamily inter into a stack with Inter and a fallback', () => {
      const p = open();
      p.start({ style: { fontFamily: 'inter' } });
      const withInter = valuesOf(p.cardProperties()).filter(
        (value) => value.indexOf('inter') !== -1,
      );
      expect(withInter.length).toBeGreaterThan(0);
      withInter.forEach((value) => expect(value).toContain(','));
    });

    it('uses no Inter for fontFamily system', () => {
      const p = open();
      p.start({ style: { fontFamily: 'system' } });
      expect(p.ofType('ready').length).toBe(1);
      valuesOf(p.cardProperties()).forEach((value) =>
        expect(value).not.toContain('inter'),
      );
    });
  });

  // Criterion 15
  describe('layouts', () => {
    ['give', 'mmyy', 'Give', 7, null, undefined].forEach((layout) => {
      it(`starts in Give's layout for layout ${JSON.stringify(layout)}`, () => {
        const init = parseInit(
          initMessage({ layout }),
        ) as unknown as Data | null;
        expect(init).not.toBeNull();
        expect(init && init.layout).toBe('give');

        const p = open();
        p.start({ layout });
        expect(p.ofType('ready').length).toBe(1);
        expect(p.ofType('error').length).toBe(0);
        ['cardNumber', 'expiryMonth', 'expiryYear', 'cvv'].forEach((id) =>
          expect(p.box(id)).not.toBeNull(),
        );
      });
    });
  });

  // Criterion 20 (page side). TSYS's encrypt is spied on, so this works whichever module
  // the page's tokenize calls it through.
  describe('tsysCode on tokenize-failed', () => {
    async function answerFor(tsysError: unknown): Promise<Data | undefined> {
      encryptSpy.and.returnValue(Observable.throw(tsysError));
      const p = open();
      p.start();
      p.fillCard();
      p.tokenize(1);
      await waitFor(() => !!p.answerTo(1));
      return p.answerTo(1);
    }

    function expectNoTsysDetail(answer: Data | undefined): void {
      const message = answer || {};
      ['message', 'status', 'data', 'body', 'responseCode'].forEach((key) =>
        expect(Object.keys(message)).not.toContain(key),
      );
      const text = JSON.stringify(message);
      [
        'Authentication Failed',
        'Tokenization error',
        'TSYS load error',
        'FAIL',
        VISA,
      ].forEach((secret) => expect(text).not.toContain(secret));
    }

    it('sends the code from a failed token reply, and nothing else from TSYS', async () => {
      const answer = await answerFor({
        message: 'Tokenization error',
        data: { status: 'FAIL', responseCode: 'TSEPERR911', message: 'x' },
      });
      expect(answer).toEqual({
        v: 1,
        type: 'error',
        id: 1,
        code: 'tokenize-failed',
        tsysCode: 'TSEPERR911',
      });
      expectNoTsysDetail(answer);
    });

    it('sends the code from a TSYS load failure', async () => {
      const answer = await answerFor({
        message: 'TSYS load error',
        data: {
          responseCode: 'TSEPERR911',
          status: 'FAIL',
          message: 'Authentication Failed',
        },
      });
      expect(answer).toEqual({
        v: 1,
        type: 'error',
        id: 1,
        code: 'tokenize-failed',
        tsysCode: 'TSEPERR911',
      });
      expectNoTsysDetail(answer);
    });

    const noCode: [string, unknown][] = [
      ["responseCode 'A0000'", 'A0000'],
      ['a code with a card number after it', 'TSEPERR911 ' + VISA],
      ['a code with a newline after it', 'TSEPERR911\n'],
      ['a lower-case code', 'tseperr911'],
      ['a card number after TSEPERR', 'TSEPERR' + VISA],
      ['the code in an array', ['TSEPERR911']],
      ['a number', 911],
    ];
    noCode.forEach(([name, responseCode]) => {
      it(`leaves the tsysCode key out for ${name}`, async () => {
        const answer = await answerFor({
          message: 'Tokenization error',
          data: { status: 'FAIL', responseCode, message: 'x' },
        });
        expect(answer).toEqual({
          v: 1,
          type: 'error',
          id: 1,
          code: 'tokenize-failed',
        });
        expect(Object.keys(answer || {})).not.toContain('tsysCode');
        expectNoTsysDetail(answer);
      });
    });

    const otherFailures: [string, unknown][] = [
      [
        'no responseCode',
        { message: 'Tokenization error', data: { status: 'FAIL' } },
      ],
      [
        'data as a string',
        { message: 'Tokenization error', data: 'TSEPERR911' },
      ],
      [
        'an HTTP error whose body holds a code',
        {
          message: 'Tokenization error',
          data: {
            status: 500,
            statusText: 'x',
            body: '{"responseCode":"TSEPERR911"}',
          },
        },
      ],
      ["credit-card's own string error", 'Credit card details invalid'],
    ];
    otherFailures.forEach(([name, tsysError]) => {
      it(`leaves the tsysCode key out for ${name}`, async () => {
        const answer = await answerFor(tsysError);
        expect(answer).toEqual({
          v: 1,
          type: 'error',
          id: 1,
          code: 'tokenize-failed',
        });
        expect(Object.keys(answer || {})).not.toContain('tsysCode');
        expectNoTsysDetail(answer);
      });
    });
  });

  // Criterion 14 (security rules part)
  it("allows fonts only from the card page's own site", () => {
    const csp = cardPageHeaders['Content-Security-Policy'];
    const fontSrc = csp
      .split(';')
      .map((part) => part.trim())
      .filter((part) => part.indexOf('font-src ') === 0);
    expect(fontSrc).toEqual(["font-src 'self'"]);
  });
});
