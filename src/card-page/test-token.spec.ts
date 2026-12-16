import * as fetchMock from 'fetch-mock';
import { Observable } from 'rxjs/Observable';
import { Subject } from 'rxjs/Subject';
import 'rxjs/add/observable/of';
import 'rxjs/add/observable/throw';
import 'rxjs/add/observable/empty';
import * as creditCard from '../credit-card/credit-card';
import { showTestTokenButton } from './test-token';
import { showCardPage } from './card-page';

const MANIFEST_URL = 'https://give-stage2.cru.org/cortex/tsys/manifest';
const FAILURE_TEXT = 'Could not get a test token.';
const TOKEN = 'aNWEmSu7RRFa1111';
const GOOD_MANIFEST = { deviceId: 'test-device', manifest: 'test-manifest' };

// Real timers, saved before any spec installs jasmine.clock().
const realSetTimeout = window.setTimeout.bind(window);

interface Page {
  doc: Document;
  button: HTMLButtonElement;
  result: HTMLElement;
}

function buildPage(withButton = true, withResult = true): Page {
  const doc = document.implementation.createHTMLDocument('card page');
  const button = doc.createElement('button');
  button.id = 'test-token-button';
  button.type = 'button';
  button.textContent = 'Get a test token';
  const result = doc.createElement('p');
  result.id = 'test-token-result';
  if (withButton) {
    doc.body.appendChild(button);
  }
  if (withResult) {
    doc.body.appendChild(result);
  }
  return { doc, button, result };
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    realSetTimeout(resolve, ms);
  });
}

// Waits until there is an answer and the button works again, or about maxMs.
// Expectations then say what broke.
async function waitForDone(page: Page, maxMs = 2000): Promise<void> {
  for (
    let i = 0;
    i < maxMs / 20 && (page.button.disabled || !page.result.textContent);
    i++
  ) {
    await wait(20);
  }
}

function manifestCalls(): number {
  return fetchMock.calls(MANIFEST_URL).length;
}

function clickAnyway(button: HTMLButtonElement): void {
  // Gets around the disabled button, as a page script or DevTools could.
  button.disabled = false;
  button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}

describe('test token button', () => {
  let consoleSpies: jasmine.Spy[];

  beforeEach(() => {
    consoleSpies = [
      spyOn(console, 'log'),
      spyOn(console, 'info'),
      spyOn(console, 'warn'),
      spyOn(console, 'error'),
      spyOn(console, 'debug'),
    ];
  });

  afterEach(() => {
    fetchMock.restore();
  });

  // The button file never writes to the console, on any path.
  function expectQuiet(): void {
    consoleSpies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
  }

  function expectFailure(page: Page): void {
    expect(page.result.textContent).toBe(FAILURE_TEXT);
    expect(page.button.disabled).toBe(false);
    expectQuiet();
  }

  describe('setup', () => {
    it('fetches nothing and calls nothing until the button is clicked', async () => {
      const fetchSpy = spyOn(window, 'fetch');
      const encryptSpy = spyOn(creditCard, 'encrypt');
      const page = buildPage();

      showTestTokenButton(page.doc);
      showCardPage(page.doc);
      await wait(50);

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(encryptSpy).not.toHaveBeenCalled();
      expect(page.button.disabled).toBe(false);
      expect(page.result.textContent).toBe('');
      expectQuiet();
    });

    it('does nothing when the result element is missing', async () => {
      const fetchSpy = spyOn(window, 'fetch');
      const page = buildPage(true, false);

      expect(() => showTestTokenButton(page.doc)).not.toThrow();
      page.button.click();
      await wait(50);

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(page.button.disabled).toBe(false);
      expectQuiet();
    });

    it('does nothing when the button is missing', () => {
      const page = buildPage(false, true);
      const before = page.doc.documentElement.outerHTML;

      expect(() => showTestTokenButton(page.doc)).not.toThrow();

      expect(page.doc.documentElement.outerHTML).toBe(before);
    });

    it('is wired up by showCardPage', async () => {
      fetchMock.mock(MANIFEST_URL, GOOD_MANIFEST);
      spyOn(creditCard, 'encrypt').and.returnValue(
        Observable.of({ tsepToken: TOKEN }),
      );
      const page = buildPage();

      showCardPage(page.doc);
      page.button.click();
      await waitForDone(page);

      expect(manifestCalls()).toBe(1);
      expect(page.result.textContent).toBe(TOKEN);
      expectQuiet();
    });
  });

  describe('success', () => {
    afterEach(() => {
      jasmine.clock().uninstall();
    });

    it('sends the test card for December next year and shows the token', async () => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2026, 11, 16));
      fetchMock.mock(MANIFEST_URL, GOOD_MANIFEST);
      const encryptSpy = spyOn(creditCard, 'encrypt').and.returnValue(
        Observable.of({ tsepToken: TOKEN, maskedCardNumber: '1111' }),
      );
      const page = buildPage();
      showTestTokenButton(page.doc);

      page.button.click();
      expect(page.button.disabled).toBe(true);
      await waitForDone(page);

      expect(encryptSpy).toHaveBeenCalledTimes(1);
      expect(encryptSpy).toHaveBeenCalledWith(
        '4111111111111111',
        '123',
        12,
        2027,
      );
      expect(page.result.textContent).toBe(TOKEN);
      expect(page.button.disabled).toBe(false);
      expectQuiet();
    });

    it('can be clicked again after an answer and clears the old answer', async () => {
      fetchMock.mock(MANIFEST_URL, GOOD_MANIFEST);
      const answer = new Subject<{ tsepToken: string }>();
      spyOn(creditCard, 'encrypt').and.returnValues(
        Observable.of({ tsepToken: TOKEN }),
        answer,
      );
      const page = buildPage();
      showTestTokenButton(page.doc);

      page.button.click();
      await waitForDone(page);
      expect(page.result.textContent).toBe(TOKEN);

      page.button.click();
      await wait(50);
      expect(manifestCalls()).toBe(2);
      expect(page.result.textContent).toBe('');
      expect(page.button.disabled).toBe(true);

      answer.next({ tsepToken: 'bbbbbbbbbbbb1111' });
      await waitForDone(page);
      expect(page.result.textContent).toBe('bbbbbbbbbbbb1111');
      expectQuiet();
    });
  });

  describe('one request at a time', () => {
    it('ignores a click while the manifest is still loading, even if disabled is bypassed', async () => {
      fetchMock.mock(MANIFEST_URL, GOOD_MANIFEST);
      const encryptSpy = spyOn(creditCard, 'encrypt').and.returnValue(
        Observable.of({ tsepToken: TOKEN }),
      );
      const page = buildPage();
      showTestTokenButton(page.doc);

      page.button.click();
      clickAnyway(page.button);
      await waitForDone(page);

      expect(manifestCalls()).toBe(1);
      expect(encryptSpy).toHaveBeenCalledTimes(1);
      expect(page.result.textContent).toBe(TOKEN);
      expectQuiet();
    });

    it('ignores a click while TSYS is still answering, even if disabled is bypassed', async () => {
      fetchMock.mock(MANIFEST_URL, GOOD_MANIFEST);
      const answer = new Subject<{ tsepToken: string }>();
      const encryptSpy = spyOn(creditCard, 'encrypt').and.returnValue(answer);
      const page = buildPage();
      showTestTokenButton(page.doc);

      page.button.click();
      await wait(50);
      expect(encryptSpy).toHaveBeenCalledTimes(1);
      expect(page.button.disabled).toBe(true);

      clickAnyway(page.button);
      await wait(50);
      expect(manifestCalls()).toBe(1);
      expect(encryptSpy).toHaveBeenCalledTimes(1);

      answer.next({ tsepToken: TOKEN });
      await waitForDone(page);
      expect(page.result.textContent).toBe(TOKEN);
      expect(page.button.disabled).toBe(false);
      expectQuiet();
    });
  });

  describe('failure from TSYS', () => {
    let encryptSpy: jasmine.Spy;

    beforeEach(() => {
      fetchMock.mock(MANIFEST_URL, GOOD_MANIFEST);
      encryptSpy = spyOn(creditCard, 'encrypt');
    });

    async function runWith(answer: Observable<unknown>): Promise<Page> {
      encryptSpy.and.returnValue(answer);
      const page = buildPage();
      showTestTokenButton(page.doc);
      page.button.click();
      await waitForDone(page);
      return page;
    }

    it('shows only the fixed text for a TSYS error with data', async () => {
      const page = await runWith(
        Observable.throw({
          message: 'Tokenization error',
          data: {
            status: 'FAIL',
            message: 'SECRET-MARKER',
            maskedCardNumber: '1111',
          },
        }),
      );

      expectFailure(page);
      expect(page.doc.body.textContent).not.toContain('SECRET-MARKER');
      expect(page.doc.body.textContent).not.toContain('Tokenization');
    });

    it('shows only the fixed text for a string error', async () => {
      const page = await runWith(
        Observable.throw('Credit card details invalid'),
      );

      expectFailure(page);
    });

    it('shows the fixed text when a success answer has no tsepToken', async () => {
      const page = await runWith(Observable.of({ status: 'PASS' }));

      expectFailure(page);
    });

    it('shows the fixed text when a success answer has an empty tsepToken', async () => {
      const page = await runWith(Observable.of({ tsepToken: '' }));

      expectFailure(page);
    });

    it('shows the fixed text when a success answer has a tsepToken that is not text', async () => {
      const page = await runWith(Observable.of({ tsepToken: 1234 }));

      expectFailure(page);
    });

    it('shows the fixed text when a success answer is null', async () => {
      const page = await runWith(Observable.of(null));

      expectFailure(page);
    });

    it('shows the fixed text when TSYS finishes with no answer', async () => {
      const page = await runWith(Observable.empty());

      expectFailure(page);
    });

    it('shows only the fixed text when encrypt throws right away', async () => {
      encryptSpy.and.throwError('boom-SECRET-MARKER');
      const page = buildPage();
      showTestTokenButton(page.doc);

      page.button.click();
      await waitForDone(page);

      expect(encryptSpy).toHaveBeenCalledTimes(1);
      expectFailure(page);
      expect(page.doc.body.textContent).not.toContain('SECRET-MARKER');
      expect(page.doc.body.textContent).not.toContain('boom');
    });
  });

  describe('failure getting the manifest', () => {
    let encryptSpy: jasmine.Spy;

    beforeEach(() => {
      encryptSpy = spyOn(creditCard, 'encrypt').and.returnValue(
        Observable.of({ tsepToken: TOKEN }),
      );
    });

    async function runWithManifest(response: unknown): Promise<{
      page: Page;
      encryptSpy: jasmine.Spy;
    }> {
      fetchMock.mock(MANIFEST_URL, response as fetchMock.MockResponse);
      const page = buildPage();
      showTestTokenButton(page.doc);
      page.button.click();
      await waitForDone(page);
      return { page, encryptSpy };
    }

    it('shows the fixed text for a 403 even with a good-looking body', async () => {
      const { page, encryptSpy } = await runWithManifest({
        status: 403,
        body: GOOD_MANIFEST,
      });

      expectFailure(page);
      expect(encryptSpy).not.toHaveBeenCalled();
    });

    it('shows the fixed text for a 500', async () => {
      const { page, encryptSpy } = await runWithManifest(500);

      expectFailure(page);
      expect(encryptSpy).not.toHaveBeenCalled();
    });

    it('shows the fixed text when the body is not JSON', async () => {
      const { page, encryptSpy } = await runWithManifest({
        body: 'SECRET-MARKER not json',
        sendAsJson: false,
      });

      expectFailure(page);
      expect(page.doc.body.textContent).not.toContain('SECRET-MARKER');
      expect(encryptSpy).not.toHaveBeenCalled();
    });

    it('shows the fixed text when deviceId is missing', async () => {
      const { page, encryptSpy } = await runWithManifest({
        body: { manifest: 'test-manifest' },
      });

      expectFailure(page);
      expect(encryptSpy).not.toHaveBeenCalled();
    });

    it('shows the fixed text when manifest is not text', async () => {
      const { page, encryptSpy } = await runWithManifest({
        body: { deviceId: 'test-device', manifest: 42 },
      });

      expectFailure(page);
      expect(encryptSpy).not.toHaveBeenCalled();
    });

    it('shows the fixed text when the body is null', async () => {
      const { page, encryptSpy } = await runWithManifest({
        body: 'null',
        sendAsJson: false,
      });

      expectFailure(page);
      expect(encryptSpy).not.toHaveBeenCalled();
    });

    it('shows the fixed text when the request cannot connect', async () => {
      const { page, encryptSpy } = await runWithManifest({
        throws: new TypeError('SECRET-MARKER Failed to fetch'),
      });

      expectFailure(page);
      expect(page.doc.body.textContent).not.toContain('SECRET-MARKER');
      expect(encryptSpy).not.toHaveBeenCalled();
    });
  });

  // Real network calls to Give Site stage and TSYS staging; needs the Referer
  // configured in karma.conf.js. Nothing is mocked here, so this is the suite's
  // proof that the button gets a real token (criterion 10).
  describe('perform live test', () => {
    it('gets a real token from TSYS staging when the button is clicked', async () => {
      (fetchMock as unknown as { _unMock: () => void })._unMock();
      const page = buildPage();
      const main = page.doc.createElement('main');
      main.id = 'card-page';
      page.doc.body.insertBefore(main, page.button);

      showCardPage(page.doc);
      page.button.click();
      expect(page.button.disabled).toBe(true);
      await waitForDone(page, 9000);

      expect(page.result.textContent).toMatch(/^[A-Za-z0-9]{16}$/);
      expect(page.result.textContent).not.toBe('4111111111111111');
      expect(page.button.disabled).toBe(false);
      expect(main.textContent).toBe('Cru card page, v1');
      expectQuiet();
    }, 10000); // Give TSYS 10s to respond
  });
});
