// EP-2341 answer key: the test-only "Get a test token" button, reached through
// the existing showCardPage(doc) entry point (criteria 1 to 6 and 10). Each spec
// builds a page with the same elements as src/card-page/public/index.html:
// #card-page, button#test-token-button and #test-token-result.
//
// The live specs call give-stage2.cru.org and TSYS staging for real, like
// "perform live test" in tsys.spec.ts, so TSYS_REFERRER must be set. Use only
// the test card 4111111111111111.
import * as fetchMock from 'fetch-mock';
import { showCardPage } from '../../card-page/card-page';

const MANIFEST_URL = 'https://give-stage2.cru.org/cortex/tsys/manifest';
const JSVIEW_URL = 'https://stagegw.transnox.com/transit-tsep-web/jsView';
const ERROR_TEXT = 'Could not get a test token.';
const TOKEN_PATTERN = /^[A-Za-z0-9]{16}$/;
const LIVE_TIMEOUT = 10000; // Give TSYS 10s to respond
// The failure specs mock the date, which also stops Karma's own timers, so
// keep their waits short. With fetch-mock the answer comes in a few ms.
const FAILURE_WAIT = 1000;
const CARD_NUMBER = '4111111111111111';

// Puts the real window.fetch back, as tsys.spec.ts does, so test order can't
// break the live specs.
function unMockFetch(): void {
  (fetchMock as unknown as { _unMock: () => void })._unMock();
}

// Real timers, saved before any spec installs jasmine.clock().
const realSetTimeout = window.setTimeout.bind(window);

interface CardPage {
  doc: Document;
  button: HTMLButtonElement;
  result: HTMLElement;
}

function buildCardPage(): CardPage {
  const doc = document.implementation.createHTMLDocument('Cru card page');
  const main = doc.createElement('main');
  main.id = 'card-page';
  const button = doc.createElement('button');
  button.id = 'test-token-button';
  button.type = 'button';
  button.textContent = 'Get a test token';
  const result = doc.createElement('p');
  result.id = 'test-token-result';
  doc.body.appendChild(main);
  doc.body.appendChild(button);
  doc.body.appendChild(result);
  return { doc, button, result };
}

function resultText(page: CardPage): string {
  return (page.result.textContent || '').trim();
}

interface Wait {
  // True if the button was ever enabled while the result was still empty,
  // that is, before TSYS (or the failure) answered.
  enabledBeforeAnswer: boolean;
}

// Waits until the result shows something and the button works again, or until
// about maxMs has passed. It counts polls, not Date.now(), because some specs
// mock the date. The spec's expectations then say what went wrong.
function waitForAnswer(page: CardPage, maxMs: number): Promise<Wait> {
  const pollMs = 50;
  let polls = Math.ceil(maxMs / pollMs);
  const seen: Wait = { enabledBeforeAnswer: false };
  return new Promise((resolve) => {
    const check = () => {
      const answered = resultText(page) !== '';
      if (!answered && !page.button.disabled) {
        seen.enabledBeforeAnswer = true;
      }
      if ((answered && !page.button.disabled) || polls <= 0) {
        resolve(seen);
      } else {
        polls -= 1;
        realSetTimeout(check, pollMs);
      }
    };
    check();
  });
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    realSetTimeout(resolve, ms);
  });
}

function urlOf(args: unknown[]): string {
  const input = args[0];
  if (typeof input === 'string') {
    return input;
  }
  if (input && typeof (input as Request).url === 'string') {
    return (input as Request).url;
  }
  return String(input);
}

function countCalls(spy: jasmine.Spy, test: (url: string) => boolean): number {
  return spy.calls
    .all()
    .filter((call: jasmine.CallInfo) => test(urlOf(call.args))).length;
}

// Makes a window.fetch spy (made in the spec) pass every call to the real
// fetch, and keeps the parsed body TSYS sends back from generateTsepToken.
function keepTsysAnswer(
  spy: jasmine.Spy,
  realFetch: typeof window.fetch,
): () => Promise<{ [field: string]: unknown } | undefined> {
  let tsysAnswer: Promise<{ [field: string]: unknown }> | undefined;
  spy.and.callFake((input: RequestInfo, init?: RequestInit) =>
    realFetch(input, init).then((response: Response) => {
      if (urlOf([input]).endsWith('/generateTsepToken')) {
        tsysAnswer = response.clone().json();
      }
      return response;
    }),
  );
  return () => (tsysAnswer ? tsysAnswer : Promise.resolve(undefined));
}

function asText(value: unknown): string {
  let text: string;
  try {
    text = typeof value === 'string' ? value : JSON.stringify(value) || '';
  } catch {
    text = '';
  }
  try {
    text = `${text} ${String(value)}`;
  } catch {
    // Some objects can't be turned into a string; the JSON above is enough.
  }
  return text;
}

function expectNoCardDataLogged(spies: jasmine.Spy[], expiry: string): void {
  spies.forEach((spy) => {
    spy.calls.all().forEach((call: jasmine.CallInfo) => {
      call.args.forEach((arg: unknown) => {
        const text = asText(arg);
        expect(text).not.toContain(CARD_NUMBER);
        expect(text).not.toContain('123');
        expect(text).not.toContain(expiry);
      });
    });
  });
}

function storageSnapshot(): string {
  const read = (storage: Storage) => {
    const entries: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i) as string;
      entries.push(`${key}=${storage.getItem(key)}`);
    }
    return entries.sort().join('\n');
  };
  return [
    read(window.localStorage),
    read(window.sessionStorage),
    document.cookie,
  ].join('\n---\n');
}

// Any window key added during the run must not hold the card number or expiry.
function expectNoCardDataInNewGlobals(
  keysBefore: string[],
  expiry: string,
): void {
  Object.keys(window)
    .filter((key) => keysBefore.indexOf(key) === -1)
    .forEach((key) => {
      const text = asText(
        (window as unknown as { [key: string]: unknown })[key],
      );
      expect(text).not.toContain(CARD_NUMBER);
      expect(text).not.toContain(expiry);
    });
}

describe('EP-2341 answer key: test token button', () => {
  describe('before any click', () => {
    it('shows the button and no boxes to type into', () => {
      const page = buildCardPage();

      showCardPage(page.doc);

      expect(page.doc.getElementById('test-token-button')).toBe(page.button);
      expect((page.button.textContent || '').trim()).toBe('Get a test token');
      expect(page.button.disabled).toBe(false);
      expect(page.doc.querySelectorAll('input').length).toBe(0);
      expect(page.doc.querySelectorAll('textarea').length).toBe(0);
      expect(page.doc.querySelectorAll('select').length).toBe(0);
      expect(page.doc.getElementById('card-page')?.textContent).toBe(
        'Cru card page, v1',
      );
    });

    it('sends nothing to TSYS or Give Site until the button is clicked', async () => {
      unMockFetch();
      const fetchSpy = spyOn(window, 'fetch').and.callThrough();
      const page = buildCardPage();

      showCardPage(page.doc);
      await wait(500);

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(resultText(page)).toBe('');
    });

    it('does nothing when the result element is missing', async () => {
      unMockFetch();
      const fetchSpy = spyOn(window, 'fetch').and.returnValue(
        new Promise(() => undefined),
      );
      const page = buildCardPage();
      page.doc.body.removeChild(page.result);

      expect(() => showCardPage(page.doc)).not.toThrow();
      page.button.click();
      await wait(500);

      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('live, against TSYS staging', () => {
    beforeEach(() => {
      unMockFetch();
    });

    it(
      'sends the test card on click and shows the real token TSYS sends back',
      async () => {
        const expiry = `12/${new Date().getFullYear() + 1}`;
        const realFetch = window.fetch.bind(window);
        const fetchSpy = spyOn(window, 'fetch');
        const tsysAnswer = keepTsysAnswer(fetchSpy, realFetch);
        const spies = [
          spyOn(console, 'log'),
          spyOn(console, 'error'),
          spyOn(console, 'warn'),
          spyOn(console, 'info'),
          spyOn(console, 'debug'),
        ];
        const storageBefore = storageSnapshot();
        const globalsBefore = Object.keys(window);
        const page = buildCardPage();
        showCardPage(page.doc);

        page.button.click();
        const seen = await waitForAnswer(page, LIVE_TIMEOUT - 1000);
        const answer = await tsysAnswer();

        expect(seen.enabledBeforeAnswer).toBe(false);
        expect(resultText(page)).toMatch(TOKEN_PATTERN);
        expect(page.button.disabled).toBe(false);
        expect(answer).toBeDefined();
        if (answer) {
          expect(answer.status).toBe('PASS');
          expect(page.result.textContent).toBe(answer.tsepToken as string);
          expect(answer.maskedCardNumber).toBe('1111');
          expect(answer.cardType).toBe('V');
        }

        const tokenCalls = fetchSpy.calls
          .all()
          .filter((call: jasmine.CallInfo) =>
            urlOf(call.args).endsWith('/generateTsepToken'),
          );
        expect(tokenCalls.length).toBe(1);
        if (tokenCalls.length === 1) {
          const init = (tokenCalls[0].args[1] || {}) as RequestInit;
          const body = JSON.parse(String(init.body));
          expect(body.cvv2).toBe('123');
          expect(body.expirationDate).toBe(expiry);
        }

        expectNoCardDataLogged(spies, expiry);
        expect(storageSnapshot()).toBe(storageBefore);
        expectNoCardDataInNewGlobals(globalsBefore, expiry);
        const text = page.doc.body.textContent || '';
        expect(text).not.toContain(CARD_NUMBER);
        expect(text).not.toContain(expiry);
      },
      LIVE_TIMEOUT,
    );

    it(
      'sends one request for two clicks back to back, then works again',
      async () => {
        const realFetch = window.fetch.bind(window);
        const fetchSpy = spyOn(window, 'fetch');
        const tsysAnswer = keepTsysAnswer(fetchSpy, realFetch);
        const page = buildCardPage();
        showCardPage(page.doc);

        page.button.click();
        expect(page.button.disabled).toBe(true);
        page.button.click();
        const seen = await waitForAnswer(page, LIVE_TIMEOUT - 1000);
        const answer = await tsysAnswer();

        expect(seen.enabledBeforeAnswer).toBe(false);
        expect(countCalls(fetchSpy, (url) => url === MANIFEST_URL)).toBe(1);
        expect(countCalls(fetchSpy, (url) => url.startsWith(JSVIEW_URL))).toBe(
          1,
        );
        expect(
          countCalls(fetchSpy, (url) => url.endsWith('/generateTsepToken')),
        ).toBe(1);
        expect(resultText(page)).toMatch(TOKEN_PATTERN);
        expect(answer).toBeDefined();
        if (answer) {
          expect(page.result.textContent).toBe(answer.tsepToken as string);
        }
        expect(page.button.disabled).toBe(false);
      },
      LIVE_TIMEOUT,
    );
  });

  describe('when getting the token fails', () => {
    // The date is mocked, so the expiry the button sends is 12/2027.
    const expiry = '12/2027';

    beforeEach(() => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2026, 11, 16));
    });

    afterEach(() => {
      jasmine.clock().uninstall();
      fetchMock.restore();
    });

    function expectFixedFailure(
      page: CardPage,
      seen: Wait,
      mustNotShow: string[] = [],
    ): void {
      expect(seen.enabledBeforeAnswer).toBe(false);
      expect(page.result.textContent).toBe(ERROR_TEXT);
      expect(page.button.disabled).toBe(false);
      const text = page.doc.body.textContent || '';
      ['4111', '123', '2027', '12/27', ...mustNotShow].forEach((part) => {
        expect(text).not.toContain(part);
      });
    }

    it('shows only the fixed message when the manifest request fails', async () => {
      fetchMock.mock(MANIFEST_URL, 500);
      const spies = [
        spyOn(console, 'log'),
        spyOn(console, 'error'),
        spyOn(console, 'warn'),
        spyOn(console, 'info'),
        spyOn(console, 'debug'),
      ];
      const storageBefore = storageSnapshot();
      const globalsBefore = Object.keys(window);
      const page = buildCardPage();
      showCardPage(page.doc);

      page.button.click();
      const seen = await waitForAnswer(page, FAILURE_WAIT);

      expectFixedFailure(page, seen);
      expectNoCardDataLogged(spies, expiry);
      expect(storageSnapshot()).toBe(storageBefore);
      expectNoCardDataInNewGlobals(globalsBefore, expiry);
    });

    it('shows only the fixed message when the manifest request cannot connect', async () => {
      fetchMock.mock(MANIFEST_URL, {
        throws: new TypeError('Failed to fetch'),
      });
      const spies = [
        spyOn(console, 'log'),
        spyOn(console, 'error'),
        spyOn(console, 'warn'),
        spyOn(console, 'info'),
        spyOn(console, 'debug'),
      ];
      const page = buildCardPage();
      showCardPage(page.doc);

      page.button.click();
      const seen = await waitForAnswer(page, FAILURE_WAIT);

      expectFixedFailure(page, seen, ['Failed to fetch']);
      expectNoCardDataLogged(spies, expiry);
    });

    it('shows only the fixed message when TSYS answers with a server error', async () => {
      const marker = 'EP2341-TSYS-SERVER-ERROR-MARKER';
      fetchMock.mock(MANIFEST_URL, { deviceId: 'test', manifest: 'm' });
      fetchMock.mock(`begin:${JSVIEW_URL}`, { status: 500, body: marker });
      const spies = [
        spyOn(console, 'log'),
        spyOn(console, 'error'),
        spyOn(console, 'warn'),
        spyOn(console, 'info'),
        spyOn(console, 'debug'),
      ];
      const page = buildCardPage();
      showCardPage(page.doc);

      page.button.click();
      const seen = await waitForAnswer(page, FAILURE_WAIT);

      expectFixedFailure(page, seen, [
        marker,
        'Server error',
        'loading TSYS library',
        '500',
      ]);
      expectNoCardDataLogged(spies, expiry);
    });

    it('shows only the fixed message when TSYS fails to load', async () => {
      const marker = 'EP2341-TSYS-LOAD-ERROR-MARKER';
      fetchMock.mock(MANIFEST_URL, { deviceId: 'test', manifest: 'm' });
      fetchMock.mock(`begin:${JSVIEW_URL}`, {
        status: 200,
        body: `tsepHandler('ErrorEvent', { responseCode: 'TSEPERR911', status: 'FAIL', message: '${marker}' });`,
      });
      const spies = [
        spyOn(console, 'log'),
        spyOn(console, 'error'),
        spyOn(console, 'warn'),
        spyOn(console, 'info'),
        spyOn(console, 'debug'),
      ];
      const page = buildCardPage();
      showCardPage(page.doc);

      page.button.click();
      const seen = await waitForAnswer(page, FAILURE_WAIT);

      expectFixedFailure(page, seen, [marker, 'TSEPERR911', 'TSYS load error']);
      expectNoCardDataLogged(spies, expiry);
    });
  });
});
