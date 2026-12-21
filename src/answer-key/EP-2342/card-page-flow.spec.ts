// EP-2342 answer key: the card page as an app sees it, through showCardPage
// with a test document, the test's own allowed origins and parent window
// (the spec's test seam), the page's DOM and the messages it posts.
// TSYS is replaced by a spy on encrypt here; card-page-live.spec.ts calls the
// real TSYS staging.
import { Observable } from 'rxjs/Observable';
import { Subject } from 'rxjs/Subject';
import 'rxjs/add/observable/of';
import 'rxjs/add/observable/throw';
import * as creditCard from '../../credit-card/credit-card';
// creditCard.init is a re-export that can't be spied; spying the module it
// re-exports catches the page's call and keeps fake setup out of shared state.
import * as tsys from '../../payment-providers/tsys/tsys';
import {
  AMEX,
  APP,
  Message,
  OTHER_APPROVED,
  TestApp,
  UNKNOWN_SITE,
  VISA,
  VISA_BAD_CHECKSUM,
  accessibleName,
  digitsOf,
  initMessage,
  isSelect,
  wait,
  waitFor,
  withoutVersion,
} from './page-harness';

const EN = {
  number: 'Card Number',
  month: 'Exp. Month',
  year: 'Exp. Year',
  cvv: 'Security Code',
  numberRequired: 'You must enter a card number',
  numberMin: 'This card number must contain at least 13 digits',
  numberMax: 'This card number cannot contain more than 16 digits',
  numberType: 'This card type is not recognized',
  wrongLengthForType:
    /This is an invalid \S.* number\. It should have \S.* digits\./,
  monthRequired: 'You must choose an expiration month',
  yearRequired: 'You must choose an expiration year',
  checksum:
    'This card number is invalid. At least one digit was entered incorrectly.',
  expired:
    'Your credit card is expired or you selected the wrong month or year',
  cvvRequired: 'You must enter the security code',
  cvvMin: 'The security code must be at least 3 digits',
  cvvMax: 'The security code cannot be more than 4 digits',
  amexCode: '4 digit code on front of card',
  otherCode: '3 digit code on back of card',
  months: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
};

const ES = {
  number: 'Número de tarjeta',
  month: 'Mes de expiración',
  year: 'Año de expiración',
  cvv: 'Código de seguridad',
  numberRequired: 'Debes ingresar un número de tarjeta',
  checksum:
    'Este número de tarjeta no es válido. Al menos un dígito se ingresó incorrectamente.',
  expired:
    'Su tarjeta de crédito ha caducado o seleccionó el mes o año incorrecto',
  months: [
    'Enero',
    'Febrero',
    'Marzo',
    'Abril',
    'Mayo',
    'Junio',
    'Julio',
    'Agosto',
    'Septiembre',
    'Octubre',
    'Noviembre',
    'Diciembre',
  ],
};

const ALL_EN_ERRORS = [
  EN.numberRequired,
  EN.numberMin,
  EN.numberMax,
  EN.numberType,
  EN.checksum,
  EN.monthRequired,
  EN.yearRequired,
  EN.expired,
  EN.cvvRequired,
  EN.cvvMin,
  EN.cvvMax,
  EN.amexCode,
  EN.otherCode,
];

const TSYS_OK = {
  status: 'PASS',
  tsepToken: 'aNWEmSu7RRFa1111',
  maskedCardNumber: '************1111',
  transactionID: 'TX-ABC',
  cardType: 'V',
};

// Today in these specs: 16 December 2026, so "next year" is 2027.
const TODAY = new Date(2026, 11, 16);
const NEXT_YEAR = 2027;

describe('EP-2342 answer key: card page flow', () => {
  let app: TestApp | undefined;
  let encryptSpy: jasmine.Spy;
  let initSpy: jasmine.Spy;
  let networkSpies: jasmine.Spy[];
  let replyOrigin: string;
  let otherPostSpies: jasmine.Spy[];
  let quietSpies: jasmine.Spy[];
  let hrefBefore: string;
  let cookieBefore: string;

  function open(
    options: { allowedOrigins?: string[]; width?: number } = {},
  ): TestApp {
    app = new TestApp(options);
    return app;
  }

  async function started(extra: Message = {}): Promise<TestApp> {
    const page = open();
    await page.start(extra);
    return page;
  }

  // change.errors: only boxes with an error, each with the one error it
  // shows, by give-web's ng-messages names (spec Design notes).
  async function expectErrors(
    page: TestApp,
    expected: { [field: string]: string[] },
  ): Promise<void> {
    const want = JSON.stringify(expected);
    await waitFor(() => JSON.stringify(page.changeErrors()) === want);
    expect(page.changeErrors()).toEqual(expected);
  }

  // On a tokenize with errors, the page sends a change listing every box's
  // error, then error invalid. Checks the last change between the tokenize
  // and the error, and that nothing reached TSYS.
  async function expectInvalidTokenize(
    page: TestApp,
    id: string,
    expected: { [field: string]: string[] },
  ): Promise<void> {
    const sentBefore = page.messages().length;
    page.tokenize(id);
    const answer = await page.waitForAnswer(id);
    const after = page.messages().slice(sentBefore);
    const errorAt = after.indexOf(answer as Message);

    expect(answer).toEqual(
      jasmine.objectContaining({ v: 1, type: 'error', id, code: 'invalid' }),
    );
    const changes = after
      .slice(0, errorAt < 0 ? 0 : errorAt)
      .filter((m) => m.type === 'change');
    expect(changes.length).toBeGreaterThan(0);
    const last = changes[changes.length - 1];
    expect(last && last.errors).toEqual(expected);
    expect(last && last.valid).toBe(false);
    expect(encryptSpy).not.toHaveBeenCalled();
  }

  beforeEach(() => {
    jasmine.clock().mockDate(TODAY);
    otherPostSpies = [spyOn(window.parent, 'postMessage')];
    if (window.parent !== window) {
      otherPostSpies.push(spyOn(window, 'postMessage'));
    }
    quietSpies = [
      spyOn(console, 'log'),
      spyOn(console, 'info'),
      spyOn(console, 'warn'),
      spyOn(console, 'error'),
      spyOn(console, 'debug'),
      spyOn(Storage.prototype, 'setItem'),
      spyOn(window.history, 'pushState'),
      spyOn(window.history, 'replaceState'),
    ];
    encryptSpy = spyOn(creditCard, 'encrypt').and.returnValue(
      Observable.of(TSYS_OK),
    );
    initSpy = spyOn(tsys, 'init');
    networkSpies = [
      spyOn(window, 'fetch').and.returnValue(new Promise(() => {})),
      spyOn(navigator, 'sendBeacon').and.returnValue(true),
    ];
    replyOrigin = APP;
    hrefBefore = window.location.href;
    cookieBefore = document.cookie;
  });

  // 24, and 3/11: checked after every spec in this file.
  function expectCleanFinish(): void {
    // The page talks only to the site that started it.
    otherPostSpies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    if (app) {
      app.posted().forEach((p) => {
        expect(p.targetOrigin).toBe(replyOrigin);
        // No card digits in any message, and none at all outside results.
        const json = JSON.stringify(p.message);
        [VISA, VISA_BAD_CHECKSUM, AMEX].forEach((card) =>
          expect(json).not.toContain(card),
        );
        if (p.message.type !== 'result') {
          expect(withoutVersion(p.message)).not.toMatch(/\d/);
          expect(Object.keys(p.message)).not.toContain('cvv');
        }
      });
      expect(app.doc.URL).toBe(app.urlAtStart);
      expect(app.doc.cookie).toBe(app.cookieAtStart);
      app.remove();
      app = undefined;
    }
    quietSpies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    // The page fetches nothing itself and sends no error reports.
    networkSpies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    expect(window.location.href).toBe(hrefBefore);
    expect(document.cookie).toBe(cookieBefore);
    jasmine.clock().uninstall();
  }

  afterEach(() => {
    expectCleanFinish();
  });

  describe('criterion 1: full mode boxes', () => {
    it('shows four labeled boxes: Card Number, Exp. Month, Exp. Year and Security Code', async () => {
      const page = await started();

      const names = page.boxes().map((box) => accessibleName(box));
      expect(names.length).toBe(4);
      [EN.number, EN.month, EN.year, EN.cvv].forEach((label) =>
        expect(page.box(label)).toBeDefined(),
      );
      expect(isSelect(page.box(EN.month))).toBe(true);
      expect(isSelect(page.box(EN.year))).toBe(true);
    });

    it('labels are written as Give writes them, not in capitals', async () => {
      const page = await started();

      [EN.number, EN.month, EN.year, EN.cvv].forEach((label) =>
        expect(page.text()).toContain(label),
      );
      expect(page.text()).not.toContain('CARD NUMBER');
    });

    it('the month list is "01 - January" to "12 - December"', async () => {
      const page = await started();

      const months = page
        .optionTexts(page.box(EN.month))
        .filter((t) => /^\d\d - /.test(t));
      expect(months).toEqual(
        EN.months.map((m, i) => (i < 9 ? '0' : '') + (i + 1) + ' - ' + m),
      );
    });

    it('the year list is this year and the next 19 years', async () => {
      const page = await started();

      const years = page
        .optionTexts(page.box(EN.year))
        .filter((t) => /^\d{4}$/.test(t));
      const expected: string[] = [];
      for (let y = 2026; y < 2046; y++) {
        expected.push(String(y));
      }
      expect(years).toEqual(expected);
    });
  });

  describe('criterion 2: security code turned off', () => {
    it('has no security code box, and the result has no security code', async () => {
      const page = await started({ cvv: false });

      expect(page.boxes().length).toBe(3);
      expect(page.box(EN.cvv)).toBeUndefined();

      page.fillCard(VISA);
      page.tokenize('ra');
      const answer = await page.waitForAnswer('ra');

      expect(answer && answer.type).toBe('result');
      expect(answer && Object.keys(answer)).not.toContain('cvv');
      expect(encryptSpy).toHaveBeenCalledTimes(1);
      expect(encryptSpy.calls.argsFor(0)[1]).toBeNull();
    });
  });

  describe('criterion 3: ready', () => {
    it('answers ready, version 1, to the site that started it and nobody else', async () => {
      const page = await started();

      const ready = page.ofType('ready');
      expect(ready.length).toBe(1);
      expect(ready[0].v).toBe(1);
      expect(page.posted()[0].message.type).toBe('ready');
      page.posted().forEach((p) => {
        expect(p.targetOrigin).toBe(APP);
        expect(p.message.v).toBe(1);
      });
    });

    it('ignores a second init after the first accepted one', async () => {
      const page = await started();
      const before = page.boxes().length;

      page.send(initMessage({ mode: 'cvv-only' }));
      await wait(100);

      expect(page.ofType('ready').length).toBe(1);
      expect(page.boxes().length).toBe(before);
    });
  });

  describe('criterion 4: sites not on the list', () => {
    it('an init from a site not on the list gets no answer and changes nothing', async () => {
      const page = open();
      const before = page.doc.documentElement.outerHTML;

      page.send(initMessage(), UNKNOWN_SITE);
      page.send({ v: 1, type: 'tokenize', id: 'xx' }, UNKNOWN_SITE);
      await wait(100);

      expect(page.postSpy).not.toHaveBeenCalled();
      expect(page.boxes().length).toBe(0);
      expect(page.doc.documentElement.outerHTML).toBe(before);
      expect(encryptSpy).not.toHaveBeenCalled();
    });

    it('after a good start, a tokenize from a site not on the list gets no answer', async () => {
      const page = await started();
      page.fillCard(VISA, '123');
      await wait(50);
      const count = page.posted().length;

      page.send({ v: 1, type: 'tokenize', id: 'xx' }, UNKNOWN_SITE);
      await wait(100);

      expect(page.posted().length).toBe(count);
      expect(encryptSpy).not.toHaveBeenCalled();
    });

    it('an init from an approved site but not from the parent window gets no answer', async () => {
      const page = open();
      const other = document.createElement('iframe');
      document.body.appendChild(other);
      try {
        page.send(initMessage(), APP, other.contentWindow);
        page.send(initMessage(), APP, null);
        await wait(100);
      } finally {
        document.body.removeChild(other);
      }

      expect(page.postSpy).not.toHaveBeenCalled();
      expect(page.boxes().length).toBe(0);
    });

    it('after a good start, a tokenize not from the parent window gets no answer', async () => {
      const page = await started();
      page.fillCard(VISA, '123');
      await wait(50);
      const count = page.posted().length;
      const other = document.createElement('iframe');
      document.body.appendChild(other);
      try {
        page.tokenize('xa', APP, other.contentWindow);
        page.tokenize('xb', APP, null);
        await wait(100);
      } finally {
        document.body.removeChild(other);
      }

      expect(page.posted().length).toBe(count);
      expect(encryptSpy).not.toHaveBeenCalled();
    });
  });

  describe('criteria 3 and 11: replies go to the site that started the page', () => {
    it('with two approved sites, replies go only to the one that sent init', async () => {
      const page = open({ allowedOrigins: [OTHER_APPROVED, APP] });
      await page.start();
      page.fillCard(VISA, '123');
      page.tokenize('ra');
      const result = await page.waitForAnswer('ra');

      expect(result && result.type).toBe('result');
      // The after-spec check holds every reply to APP.
      expect(page.posted().length).toBeGreaterThan(1);
    });

    it('started by the first approved site, replies go to that site', async () => {
      replyOrigin = OTHER_APPROVED;
      const page = open({ allowedOrigins: [OTHER_APPROVED, APP] });
      await page.start({}, OTHER_APPROVED);
      page.fillCard(VISA, '123');
      page.tokenize('ra', OTHER_APPROVED);
      const result = await page.waitForAnswer('ra');

      expect(page.ofType('ready').length).toBe(1);
      expect(result && result.type).toBe('result');
      // The after-spec check holds every reply to OTHER_APPROVED.
    });

    it('a tokenize from a second approved site is never answered to that site', async () => {
      const page = open({ allowedOrigins: [OTHER_APPROVED, APP] });
      await page.start();
      page.fillCard(VISA, '123');

      // The spec doesn't say whether it is ignored or answered to the
      // starter; either is fine. The after-spec check holds replies to APP.
      page.tokenize('xa', OTHER_APPROVED);
      await wait(150);

      expect(encryptSpy.calls.count()).toBeLessThan(2);
    });
  });

  describe('criterion 5: start message not usable', () => {
    const badInits: { name: string; extra: Message }[] = [
      { name: 'version 2', extra: { v: 2 } },
      { name: 'no TSYS setup info', extra: { manifest: undefined } },
      { name: 'no device id', extra: { deviceId: undefined } },
      { name: 'an unknown mode', extra: { mode: 'other' } },
      {
        name: 'cvv-only with the security code off',
        extra: { mode: 'cvv-only', cvv: false },
      },
      { name: 'edit with no saved card', extra: { mode: 'edit' } },
    ];

    badInits.forEach(({ name, extra }) => {
      it(`${name}: replies bad-init and shows no boxes`, async () => {
        const page = await started(extra);

        expect(page.ofType('ready').length).toBe(0);
        const errors = page.errors();
        expect(errors.length).toBe(1);
        expect(errors[0].code).toBe('bad-init');
        expect(errors[0].v).toBe(1);
        expect(page.boxes().length).toBe(0);
      });
    });
  });

  describe('criterion 6: updates while typing', () => {
    it('says the brand is Visa and gives the valid state, with no digits', async () => {
      const page = await started();

      page.type(page.box(EN.number), VISA);
      await waitFor(() => !!page.lastChange());
      let change = page.lastChange() as Message;
      expect(change.brand).toBe('Visa');
      expect(change.valid).toBe(false);

      page.fillCard(VISA, '123');
      await waitFor(() => (page.lastChange() as Message).valid === true);
      change = page.lastChange() as Message;
      expect(change.brand).toBe('Visa');
      expect(change.valid).toBe(true);
      expect(change.errors).toEqual({});
      expect(typeof change.errors).toBe('object');

      page.ofType('change').forEach((m) => {
        expect(m.v).toBe(1);
        expect(withoutVersion(m)).not.toMatch(/\d/);
      });
    });
  });

  describe('criterion 7: mistyped number', () => {
    it("shows Give's checksum message after leaving the box, and the update marks the number box", async () => {
      const page = await started();
      const box = page.box(EN.number);

      page.type(box, VISA_BAD_CHECKSUM);
      await wait(50);
      expect(page.text()).not.toContain(EN.checksum);

      page.leave(box);
      await waitFor(() => page.text().indexOf(EN.checksum) !== -1);

      expect(page.text()).toContain(EN.checksum);
      expect((box as Element).getAttribute('aria-invalid')).toBe('true');
      await expectErrors(page, { cardNumber: ['checksum'] });
      expect((page.lastChange() as Message).valid).toBe(false);
    });

    it("shows one message at a time, the first in Give's order", async () => {
      const page = await started();
      const box = page.box(EN.number);

      page.fill(box, '');
      await wait(50);
      expect(page.text()).toContain(EN.numberRequired);
      await expectErrors(page, { cardNumber: ['required'] });

      page.fill(box, '4111');
      await wait(50);
      expect(page.text()).toContain(EN.numberMin);
      expect(page.text()).not.toContain(EN.numberRequired);
      await expectErrors(page, { cardNumber: ['minLength'] });

      page.fill(box, '91111111111111111111');
      await wait(50);
      expect(page.text()).toContain(EN.numberMax);
      expect(page.text()).not.toContain(EN.numberMin);
      await expectErrors(page, { cardNumber: ['maxLength'] });
    });
  });

  describe("criteria 7 and 8: Give's error order", () => {
    it('an unknown card type shows only the not-recognized message', async () => {
      const page = await started();

      page.fill(page.box(EN.number), '1234567890123');
      await waitFor(() => page.text().indexOf(EN.numberType) !== -1);

      expect(page.text()).toContain(EN.numberType);
      expect(page.text()).not.toContain(EN.checksum);
      expect(page.text()).not.toMatch(EN.wrongLengthForType);
      await expectErrors(page, { cardNumber: ['knownType'] });
    });

    it('the wrong length for the card type shows only the invalid-type message', async () => {
      const page = await started();

      page.fill(page.box(EN.number), '411111111111111');
      await waitFor(() => EN.wrongLengthForType.test(page.text()));

      expect(page.text()).toMatch(EN.wrongLengthForType);
      expect(page.text()).not.toContain(EN.checksum);
      expect(page.text()).not.toContain(EN.numberType);
      await expectErrors(page, { cardNumber: ['typeLength'] });
    });

    it('a Visa with security code 12345 shows only the too-long message', async () => {
      const page = await started();
      page.fill(page.box(EN.number), VISA);

      page.fill(page.box(EN.cvv), '12345');
      await waitFor(() => page.text().indexOf(EN.cvvMax) !== -1);

      expect(page.text()).toContain(EN.cvvMax);
      expect(page.text()).not.toContain(EN.otherCode);
      await expectErrors(page, { cvv: ['maxLength'] });
    });
  });

  describe('criterion 8: security code length for the card', () => {
    it('American Express with 123 shows the front-of-card message; 1234 shows none', async () => {
      const page = await started();
      page.fill(page.box(EN.number), AMEX);

      page.fill(page.box(EN.cvv), '123');
      await waitFor(() => page.text().indexOf(EN.amexCode) !== -1);
      expect(page.text()).toContain(EN.amexCode);
      await expectErrors(page, { cvv: ['cardTypeLength'] });

      page.fill(page.box(EN.cvv), '1234');
      await wait(100);
      [EN.amexCode, EN.otherCode, EN.cvvMin, EN.cvvMax, EN.cvvRequired].forEach(
        (msg) => expect(page.text()).not.toContain(msg),
      );
    });

    it('the test card with 1234 shows the back-of-card message', async () => {
      const page = await started();
      page.fill(page.box(EN.number), VISA);

      page.fill(page.box(EN.cvv), '1234');
      await waitFor(() => page.text().indexOf(EN.otherCode) !== -1);

      expect(page.text()).toContain(EN.otherCode);
      expect(page.text()).not.toContain(EN.amexCode);
    });

    it('American Express with 12 shows only the too-short message', async () => {
      const page = await started();
      page.fill(page.box(EN.number), AMEX);

      page.fill(page.box(EN.cvv), '12');
      await waitFor(() => page.text().indexOf(EN.cvvMin) !== -1);

      expect(page.text()).toContain(EN.cvvMin);
      expect(page.text()).not.toContain(EN.amexCode);
      expect(page.text()).not.toContain(EN.otherCode);
      await expectErrors(page, { cvv: ['minLength'] });
    });
  });

  describe('criterion 9: expired', () => {
    it("a past month in the current year shows Give's expired message", async () => {
      jasmine.clock().mockDate(new Date(2026, 5, 15));
      const page = await started();
      page.fill(page.box(EN.number), VISA);

      page.choose(page.box(EN.month), '01');
      page.choose(page.box(EN.year), '2026');
      await waitFor(() => page.text().indexOf(EN.expired) !== -1);

      expect(page.text()).toContain(EN.expired);
      await expectErrors(page, { expiryMonth: ['expired'] });
    });
  });

  describe('criterion 10: brand logo', () => {
    it('shows the Visa logo for the test card and the American Express logo for Amex', async () => {
      const page = await started();
      const visa = /visa/i;
      const amex = /american[\s_-]?express|amex/i;
      expect(page.logos(visa).length).toBe(0);
      expect(page.logos(amex).length).toBe(0);

      page.type(page.box(EN.number), VISA);
      await waitFor(() => page.logos(visa).length > 0);
      expect(page.logos(visa).length).toBe(1);
      expect(page.logos(amex).length).toBe(0);

      page.type(page.box(EN.number), AMEX);
      await waitFor(() => page.logos(amex).length > 0);
      expect(page.logos(amex).length).toBe(1);
      expect(page.logos(visa).length).toBe(0);
    });
  });

  describe('criterion 11: token result (TSYS mocked; the live run is in card-page-live)', () => {
    it('sets up TSYS with the env, device id and manifest from the start message before asking for a token', async () => {
      const initCallsAtEncrypt: number[] = [];
      encryptSpy.and.callFake(() => {
        initCallsAtEncrypt.push(initSpy.calls.count());
        return Observable.of(TSYS_OK);
      });
      const page = await started();
      page.fillCard(VISA, '123');
      page.tokenize('ra');
      await page.waitForAnswer('ra');

      expect(initSpy).toHaveBeenCalledWith(
        'staging',
        'test-device',
        'test-manifest',
      );
      expect(initCallsAtEncrypt.length).toBe(1);
      expect(initCallsAtEncrypt[0]).toBeGreaterThan(0);
    });

    it('uses production when the start message says production', async () => {
      const page = await started({ env: 'production' });
      page.fillCard(VISA, '123');
      page.tokenize('ra');
      await page.waitForAnswer('ra');

      expect(initSpy).toHaveBeenCalledWith(
        'production',
        'test-device',
        'test-manifest',
      );
      initSpy.calls
        .allArgs()
        .forEach((args) => expect(args[0]).not.toBe('staging'));
    });

    it('sends the token, transaction ID, first 6, last 4, brand, expiry and security code to the starting site', async () => {
      const page = await started();
      page.fillCard(VISA, '123');
      page.tokenize('ra');
      const result = await page.waitForAnswer('ra');

      expect(encryptSpy).toHaveBeenCalledTimes(1);
      const args = encryptSpy.calls.argsFor(0);
      expect(digitsOf(String(args[0]))).toBe(VISA);
      expect(String(args[1])).toBe('123');
      expect(Number(args[2])).toBe(12);
      expect(Number(args[3])).toBe(NEXT_YEAR);

      expect(result).toEqual(
        jasmine.objectContaining({
          v: 1,
          type: 'result',
          id: 'ra',
          tsepToken: TSYS_OK.tsepToken,
          transactionId: TSYS_OK.transactionID,
          maskedCardNumber: TSYS_OK.maskedCardNumber,
          bin: '411111',
          cardType: 'Visa',
          cvv: '123',
        }),
      );
      const r = result as Message;
      expect(Number(r.expiryMonth)).toBe(12);
      expect(Number(r.expiryYear)).toBe(NEXT_YEAR);
      expect(JSON.stringify(r)).not.toContain(VISA);
      expect(page.results().length).toBe(1);
    });
  });

  describe('criterion 12: token asked for with an error', () => {
    it('does not contact TSYS, shows the errors and says the details are not valid', async () => {
      const page = await started();
      page.fillCard(VISA_BAD_CHECKSUM, '123');

      await expectInvalidTokenize(page, 'ra', { cardNumber: ['checksum'] });
      expect(page.text()).toContain(EN.checksum);
    });

    it('one bad box among good ones, not yet left: the change lists only that box', async () => {
      const page = await started();
      page.choose(page.box(EN.month), '12');
      page.choose(page.box(EN.year), String(NEXT_YEAR));
      page.fill(page.box(EN.cvv), '123');
      page.type(page.box(EN.number), VISA_BAD_CHECKSUM);

      await expectInvalidTokenize(page, 'ra', { cardNumber: ['checksum'] });
      expect(page.text()).toContain(EN.checksum);
    });

    it('a year that has passed since it was chosen shows expired for month and year', async () => {
      const page = await started();
      page.fill(page.box(EN.number), VISA);
      page.choose(page.box(EN.month), '12');
      page.choose(page.box(EN.year), '2026');
      page.fill(page.box(EN.cvv), '123');

      // The donor kept the page open past New Year.
      jasmine.clock().mockDate(new Date(2027, 0, 5));
      await expectInvalidTokenize(page, 'ra', {
        expiryMonth: ['expired'],
        expiryYear: ['expired'],
      });
      expect(page.text()).toContain(EN.expired);
    });

    it('with nothing typed, shows the missing-field errors when the app asks for a token', async () => {
      const page = await started();
      expect(page.text()).not.toContain(EN.numberRequired);

      await expectInvalidTokenize(page, 'ra', {
        cardNumber: ['required'],
        expiryMonth: ['required'],
        expiryYear: ['required'],
        cvv: ['required'],
      });
      await wait(50);

      expect(page.text()).toContain(EN.numberRequired);
      expect(page.text()).toContain(EN.monthRequired);
      expect(page.text()).toContain(EN.yearRequired);
      expect(page.text()).toContain(EN.cvvRequired);
    });
  });

  describe('criterion 13: TSYS fails', () => {
    it('tells the app it failed, with no digits or TSYS text, shows nothing, keeps the boxes, and asks TSYS again', async () => {
      encryptSpy.and.returnValue(
        Observable.throw({
          message: 'Tokenization error SECRET-MARKER',
          data: {
            status: 'FAIL',
            message: 'SECRET-MARKER',
            maskedCardNumber: '1111',
          },
        }),
      );
      const page = await started();
      page.fillCard(VISA, '123');
      await wait(50);
      const textBefore = page.text();

      page.tokenize('ra');
      const answer = await page.waitForAnswer('ra');
      await wait(50);

      expect(answer).toEqual(
        jasmine.objectContaining({
          v: 1,
          type: 'error',
          id: 'ra',
          code: 'tokenize-failed',
        }),
      );
      page.messages().forEach((m) => {
        expect(JSON.stringify(m)).not.toContain('SECRET-MARKER');
        expect(JSON.stringify(m)).not.toContain('Tokenization');
      });
      expect(withoutVersion(answer as Message)).not.toMatch(/\d/);
      expect(page.text()).toBe(textBefore);
      expect(page.text()).not.toContain('SECRET-MARKER');
      expect(digitsOf((page.box(EN.number) as HTMLInputElement).value)).toBe(
        VISA,
      );
      expect((page.box(EN.cvv) as HTMLInputElement).value).toBe('123');

      page.tokenize('rb');
      await page.waitForAnswer('rb');
      expect(encryptSpy).toHaveBeenCalledTimes(2);
    });

    it('also fails cleanly when encrypt throws or TSYS answers with no token', async () => {
      encryptSpy.and.returnValues(
        Observable.of({ status: 'PASS' }),
        Observable.throw('Credit card details invalid'),
      );
      const page = await started();
      page.fillCard(VISA, '123');

      page.tokenize('ra');
      const first = await page.waitForAnswer('ra');
      page.tokenize('rb');
      const second = await page.waitForAnswer('rb');

      expect(first && first.code).toBe('tokenize-failed');
      expect(second && second.code).toBe('tokenize-failed');
      expect(page.results().length).toBe(0);
    });

    it('fails cleanly when encrypt itself throws, and can ask TSYS again', async () => {
      encryptSpy.and.throwError('boom-SECRET-MARKER');
      const page = await started();
      page.fillCard(VISA, '123');

      page.tokenize('ra');
      const first = await page.waitForAnswer('ra');

      expect(first && first.code).toBe('tokenize-failed');
      expect(JSON.stringify(page.messages())).not.toContain('SECRET-MARKER');

      encryptSpy.and.returnValue(Observable.of(TSYS_OK));
      page.tokenize('rb');
      const second = await page.waitForAnswer('rb');

      expect(encryptSpy).toHaveBeenCalledTimes(2);
      expect(second && second.type).toBe('result');
    });
  });

  describe('criterion 14: security code cleared after a result', () => {
    it('empties the security code box, so asking again needs it typed again', async () => {
      const page = await started();
      page.fillCard(VISA, '123');
      page.tokenize('ra');
      await page.waitForAnswer('ra');
      await wait(50);

      expect((page.box(EN.cvv) as HTMLInputElement).value).toBe('');

      page.tokenize('rb');
      const again = await page.waitForAnswer('rb');
      expect(again && again.code).toBe('invalid');
      expect(encryptSpy).toHaveBeenCalledTimes(1);
      expect(page.text()).toContain(EN.cvvRequired);
    });
  });

  describe('criterion 15: Spanish', () => {
    it("labels, month names and errors use Give's Spanish text", async () => {
      jasmine.clock().mockDate(new Date(2026, 5, 15));
      const page = await started({ language: 'es' });

      [ES.number, ES.month, ES.year, ES.cvv].forEach((label) =>
        expect(page.box(label)).toBeDefined(),
      );
      expect(page.box(EN.number)).toBeUndefined();
      const months = page
        .optionTexts(page.box(ES.month))
        .filter((t) => /^\d\d - /.test(t));
      expect(months).toEqual(
        ES.months.map((m, i) => (i < 9 ? '0' : '') + (i + 1) + ' - ' + m),
      );

      page.fill(page.box(ES.number), '');
      await waitFor(() => page.text().indexOf(ES.numberRequired) !== -1);
      expect(page.text()).toContain(ES.numberRequired);

      page.fill(page.box(ES.number), VISA_BAD_CHECKSUM);
      await waitFor(() => page.text().indexOf(ES.checksum) !== -1);
      expect(page.text()).toContain(ES.checksum);

      page.fill(page.box(ES.number), VISA);
      page.choose(page.box(ES.month), '01');
      page.choose(page.box(ES.year), '2026');
      await waitFor(() => page.text().indexOf(ES.expired) !== -1);
      expect(page.text()).toContain(ES.expired);

      ALL_EN_ERRORS.forEach((msg) => expect(page.text()).not.toContain(msg));
    });
  });

  describe('criterion 16: security code only', () => {
    const cvvOnly: Message = {
      mode: 'cvv-only',
      deviceId: undefined,
      manifest: undefined,
      env: undefined,
    };

    it('shows one box, and the result holds only the security code', async () => {
      const page = await started(cvvOnly);

      expect(page.ofType('ready').length).toBe(1);
      expect(page.boxes().length).toBe(1);
      expect(page.box(EN.cvv)).toBeDefined();

      page.fill(page.box(EN.cvv), '123');
      page.tokenize('ra');
      const result = await page.waitForAnswer('ra');

      expect(encryptSpy).not.toHaveBeenCalled();
      expect(initSpy).not.toHaveBeenCalled();
      expect(result).toEqual({ v: 1, type: 'result', id: 'ra', cvv: '123' });
      await wait(50);
      expect((page.box(EN.cvv) as HTMLInputElement).value).toBe('');
    });

    it('checks only the length: 12 too short, 12345 too long, 1234 fine', async () => {
      const page = await started(cvvOnly);
      const box = page.box(EN.cvv);

      page.fill(box, '12');
      await waitFor(() => page.text().indexOf(EN.cvvMin) !== -1);
      expect(page.text()).toContain(EN.cvvMin);
      await expectErrors(page, { cvv: ['minLength'] });

      page.fill(box, '12345');
      await waitFor(() => page.text().indexOf(EN.cvvMax) !== -1);
      expect(page.text()).toContain(EN.cvvMax);
      expect(page.text()).not.toContain(EN.cvvMin);
      await expectErrors(page, { cvv: ['maxLength'] });

      page.fill(box, '1234');
      await wait(100);
      [EN.cvvMin, EN.cvvMax, EN.amexCode, EN.otherCode].forEach((msg) =>
        expect(page.text()).not.toContain(msg),
      );
      await expectErrors(page, {});
    });
  });

  describe('edit mode', () => {
    const saved = { lastFour: '1111', expiryMonth: 12, expiryYear: NEXT_YEAR };

    describe('criterion 17: security code off, number left empty', () => {
      it('starts empty with a hint ending in 1111 and the expiry filled in, with no security code box', async () => {
        const page = await started({
          mode: 'edit',
          cvv: false,
          savedCard: saved,
        });

        const number = page.box(EN.number) as HTMLInputElement;
        expect(number).toBeDefined();
        expect(number.value).toBe('');
        expect(number.placeholder).toBe('************1111');
        expect(page.selectedText(page.box(EN.month)).indexOf('12')).toBe(0);
        expect(page.selectedText(page.box(EN.year))).toBe(String(NEXT_YEAR));
        expect(page.box(EN.cvv)).toBeUndefined();
        expect(page.boxes().length).toBe(3);
      });

      it('changing only the expiry does not contact TSYS and the result says unchanged', async () => {
        const page = await started({
          mode: 'edit',
          cvv: false,
          savedCard: saved,
        });

        page.choose(page.box(EN.month), '11');
        page.tokenize('ra');
        const result = await page.waitForAnswer('ra');

        expect(encryptSpy).not.toHaveBeenCalled();
        expect(result && result.type).toBe('result');
        const r = result as Message;
        expect(r.unchanged).toBe(true);
        expect(Number(r.expiryMonth)).toBe(11);
        expect(Number(r.expiryYear)).toBe(NEXT_YEAR);
        expect(Object.keys(r).sort()).toEqual([
          'expiryMonth',
          'expiryYear',
          'id',
          'type',
          'unchanged',
          'v',
        ]);
      });
    });

    describe('expired saved card (copy Give)', () => {
      it('a saved year before this year shows blank, and a tokenize fails it as expired', async () => {
        const page = await started({
          mode: 'edit',
          cvv: false,
          savedCard: { lastFour: '1111', expiryMonth: 12, expiryYear: 2025 },
        });
        expect(page.selectedText(page.box(EN.year))).toBe('');
        const sentBefore = page.messages().length;

        page.tokenize('ra');
        const answer = await page.waitForAnswer('ra');

        expect(answer).toEqual(
          jasmine.objectContaining({
            type: 'error',
            id: 'ra',
            code: 'invalid',
          }),
        );
        const changes = page
          .messages()
          .slice(sentBefore)
          .filter((m) => m.type === 'change');
        const last = changes[changes.length - 1];
        const errors = (last && last.errors) as
          { [field: string]: string[] } | undefined;
        expect(errors && errors.expiryYear).toEqual(['expired']);
        expect(errors && Object.keys(errors)).not.toContain('cardNumber');
        expect(page.text()).not.toContain(EN.yearRequired);
        expect(encryptSpy).not.toHaveBeenCalled();
      });
    });

    describe('criterion 18: security code off, new card typed', () => {
      it('gets a token like criterion 11 but with no security code', async () => {
        const page = await started({
          mode: 'edit',
          cvv: false,
          savedCard: saved,
        });

        page.fill(page.box(EN.number), VISA);
        page.tokenize('ra');
        const result = await page.waitForAnswer('ra');

        expect(encryptSpy).toHaveBeenCalledTimes(1);
        expect(encryptSpy.calls.argsFor(0)[1]).toBeNull();
        expect(result).toEqual(
          jasmine.objectContaining({
            type: 'result',
            id: 'ra',
            tsepToken: TSYS_OK.tsepToken,
            transactionId: TSYS_OK.transactionID,
            bin: '411111',
            cardType: 'Visa',
          }),
        );
        const r = result as Message;
        expect(Object.keys(r)).not.toContain('cvv');
        expect(r.unchanged).not.toBe(true);
        expect(Number(r.expiryMonth)).toBe(12);
        expect(Number(r.expiryYear)).toBe(NEXT_YEAR);
      });
    });

    describe('criterion 19: security code on', () => {
      it('number and code both empty: no error, result unchanged', async () => {
        const page = await started({
          mode: 'edit',
          cvv: true,
          savedCard: saved,
        });
        expect(page.box(EN.cvv)).toBeDefined();

        page.leave(page.box(EN.number));
        page.leave(page.box(EN.cvv));
        page.tokenize('ra');
        const result = await page.waitForAnswer('ra');
        await wait(50);

        expect(result && result.type).toBe('result');
        expect(result && result.unchanged).toBe(true);
        expect(result && Object.keys(result)).not.toContain('cvv');
        expect(encryptSpy).not.toHaveBeenCalled();
        ALL_EN_ERRORS.forEach((msg) => expect(page.text()).not.toContain(msg));
      });

      it('new card with no code shows the missing code message; with 123 it gets a token', async () => {
        const page = await started({
          mode: 'edit',
          cvv: true,
          savedCard: saved,
        });

        page.fill(page.box(EN.number), VISA);
        page.tokenize('ra');
        const first = await page.waitForAnswer('ra');
        await wait(50);

        expect(first && first.code).toBe('invalid');
        expect(page.text()).toContain(EN.cvvRequired);
        expect(encryptSpy).not.toHaveBeenCalled();

        page.fill(page.box(EN.cvv), '123');
        page.tokenize('rb');
        const result = await page.waitForAnswer('rb');

        expect(encryptSpy).toHaveBeenCalledTimes(1);
        expect(result).toEqual(
          jasmine.objectContaining({
            type: 'result',
            id: 'rb',
            tsepToken: TSYS_OK.tsepToken,
            bin: '411111',
            cardType: 'Visa',
            cvv: '123',
          }),
        );
        await wait(50);
        expect((page.box(EN.cvv) as HTMLInputElement).value).toBe('');
      });

      it('number empty and code 1234 typed: unchanged, no security code in the result, box cleared', async () => {
        const page = await started({
          mode: 'edit',
          cvv: true,
          savedCard: saved,
        });

        page.fill(page.box(EN.cvv), '1234');
        page.tokenize('ra');
        const result = await page.waitForAnswer('ra');
        await wait(50);

        expect(encryptSpy).not.toHaveBeenCalled();
        expect(result && result.type).toBe('result');
        expect(result && result.unchanged).toBe(true);
        expect(result && Object.keys(result)).not.toContain('cvv');
        expect((page.box(EN.cvv) as HTMLInputElement).value).toBe('');
      });

      it('number empty but a short code typed: the code is still checked', async () => {
        const page = await started({
          mode: 'edit',
          cvv: true,
          savedCard: saved,
        });

        page.fill(page.box(EN.cvv), '12');
        await waitFor(() => page.text().indexOf(EN.cvvMin) !== -1);

        expect(page.text()).toContain(EN.cvvMin);
        await expectErrors(page, { cvv: ['minLength'] });
      });
    });

    describe('criterion 20: number locked', () => {
      it('the number box cannot be typed in and the result is always unchanged', async () => {
        const page = await started({
          mode: 'edit',
          cvv: false,
          numberLocked: true,
          savedCard: saved,
          deviceId: undefined,
          manifest: undefined,
          env: undefined,
        });
        expect(page.ofType('ready').length).toBe(1);

        const target = page.box(EN.number) as HTMLInputElement;
        expect(target).toBeDefined();
        expect(target.disabled || target.readOnly).toBe(true);

        // Even if a script forces a number in, the card stays unchanged.
        target.value = VISA;
        target.dispatchEvent(new Event('input', { bubbles: true }));
        page.choose(page.box(EN.month), '10');
        page.tokenize('ra');
        const result = await page.waitForAnswer('ra');

        expect(encryptSpy).not.toHaveBeenCalled();
        expect(initSpy).not.toHaveBeenCalled();
        expect(result && result.unchanged).toBe(true);
        expect(Number(result && result.expiryMonth)).toBe(10);
      });
    });
  });

  describe('criterion 21: height', () => {
    it('sends its height with ready, and again when an error makes it taller', async () => {
      const page = await started();
      const ready = page.ofType('ready')[0];
      expect(typeof ready.height).toBe('number');
      expect(ready.height as number).toBeGreaterThan(0);

      page.fill(page.box(EN.number), '');
      page.fill(page.box(EN.cvv), '');
      await waitFor(() => page.ofType('resize').length > 0);

      const resizes = page.ofType('resize');
      expect(resizes.length).toBeGreaterThan(0);
      const last = resizes[resizes.length - 1];
      expect(last.v).toBe(1);
      expect(last.height as number).toBeGreaterThan(ready.height as number);
    });
  });

  describe('criterion 22: one token request at a time', () => {
    it('two asks before TSYS answers contact TSYS once and send one result', async () => {
      const answer = new Subject<unknown>();
      encryptSpy.and.returnValue(answer);
      const page = await started();
      page.fillCard(VISA, '123');

      page.tokenize('ra');
      await wait(50);
      page.tokenize('rb');
      await wait(50);
      expect(encryptSpy).toHaveBeenCalledTimes(1);

      answer.next(TSYS_OK);
      answer.complete();
      await page.waitForAnswer('ra');
      await wait(100);

      expect(page.results().length).toBe(1);
      expect(page.messages().filter((m) => m.id === 'rb').length).toBe(0);
    });

    it('after a TSYS failure, asking again contacts TSYS again', async () => {
      encryptSpy.and.returnValues(
        Observable.throw({ message: 'Tokenization error', data: {} }),
        Observable.of(TSYS_OK),
      );
      const page = await started();
      page.fillCard(VISA, '123');

      page.tokenize('ra');
      const first = await page.waitForAnswer('ra');
      page.tokenize('rb');
      const second = await page.waitForAnswer('rb');

      expect(first && first.code).toBe('tokenize-failed');
      expect(second && second.type).toBe('result');
      expect(encryptSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe('criterion 23: screen reader and keyboard', () => {
    it('every box has a label read aloud, can be reached by keyboard and carries autofill hints', async () => {
      const page = await started();

      page.boxes().forEach((box) => {
        expect(accessibleName(box)).not.toBe('');
        expect(box.disabled).toBe(false);
        expect(box.tabIndex).toBeGreaterThan(-1);
      });
      const hints: [string, string][] = [
        [EN.number, 'cc-number'],
        [EN.month, 'cc-exp-month'],
        [EN.year, 'cc-exp-year'],
        [EN.cvv, 'cc-csc'],
      ];
      hints.forEach(([label, hint]) => {
        const box = page.box(label) as Element;
        expect((box.getAttribute('autocomplete') || '').split(/\s+/)).toContain(
          hint,
        );
      });
    });

    it('errors are announced and their boxes are marked as having a problem', async () => {
      const page = await started();
      const number = page.box(EN.number) as Element;
      const cvv = page.box(EN.cvv) as Element;

      page.fill(page.box(EN.number), VISA_BAD_CHECKSUM);
      await waitFor(() => page.text().indexOf(EN.checksum) !== -1);

      expect(number.getAttribute('aria-invalid')).toBe('true');
      expect(cvv.getAttribute('aria-invalid')).not.toBe('true');
      const holders = Array.prototype.filter.call(
        page.doc.body.querySelectorAll('*'),
        (el: Element) =>
          (el.textContent || '').trim() === EN.checksum &&
          el.children.length === 0,
      ) as Element[];
      expect(holders.length).toBeGreaterThan(0);
      const announced = holders.filter(
        (el) =>
          el.closest(
            '[role="alert"], [aria-live="polite"], [aria-live="assertive"]',
          ) !== null,
      );
      expect(announced.length).toBeGreaterThan(0);

      page.fill(page.box(EN.number), VISA);
      await waitFor(() => number.getAttribute('aria-invalid') !== 'true');
      expect(number.getAttribute('aria-invalid')).not.toBe('true');
      expect(page.text()).not.toContain(EN.checksum);
    });
  });

  describe('criterion 24: no console, storage or address changes in a whole flow', () => {
    it('a full start, typing, failure and result leave no trace (checked after each spec)', async () => {
      encryptSpy.and.returnValues(
        Observable.throw({ message: 'Tokenization error', data: {} }),
        Observable.of(TSYS_OK),
      );
      const page = await started();
      const pageUrl = page.doc.URL;
      page.fillCard(VISA, '123');
      page.tokenize('ra');
      await page.waitForAnswer('ra');
      page.tokenize('rb');
      const result = await page.waitForAnswer('rb');

      expect(result && result.type).toBe('result');
      expect(page.doc.URL).toBe(pageUrl);
    });
  });
});
