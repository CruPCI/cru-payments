// EP-2342 answer key through the card page entry point (showCardPage):
// - 26: the "Get a test token" button is gone, so old button markup does nothing.
// - 4: a message from a site that isn't on the list gets no answer and changes
//   nothing. Karma runs at localhost:9876, which is not a card page host, so by
//   the spec's allowlist rules it answers nobody, not even local Give Site.
// - 24: no console output, no storage, no cookies, no address changes.
// - Design note: at import, with no #card-page element, the page answers nothing.
import * as creditCard from '../../credit-card/credit-card';
import { showCardPage } from '../../card-page/card-page';

// Real timers, saved before any spec installs jasmine.clock().
const realSetTimeout = window.setTimeout.bind(window);

const LOCAL_GIVE = 'https://localhost.cru.org:9000';
const UNKNOWN_SITE = 'https://evil.example.com';

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    realSetTimeout(resolve, ms);
  });
}

function initMessage(): { [key: string]: unknown } {
  return {
    v: 1,
    type: 'init',
    mode: 'full',
    language: 'en',
    cvv: true,
    env: 'staging',
    deviceId: 'test-device',
    manifest: 'test-manifest',
  };
}

function send(data: unknown, origin: string, source: Window | null): void {
  window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
}

function buildPage(withOldButton = false): Document {
  const doc = document.implementation.createHTMLDocument('card page');
  const main = doc.createElement('main');
  main.id = 'card-page';
  doc.body.appendChild(main);
  if (withOldButton) {
    const button = doc.createElement('button');
    button.id = 'test-token-button';
    button.type = 'button';
    button.textContent = 'Get a test token';
    const result = doc.createElement('p');
    result.id = 'test-token-result';
    doc.body.appendChild(button);
    doc.body.appendChild(result);
  }
  return doc;
}

function boxCount(doc: Document): number {
  return doc.querySelectorAll('input, select, textarea').length;
}

describe('EP-2342 answer key: card page entry', () => {
  let postSpies: jasmine.Spy[];
  let consoleSpies: jasmine.Spy[];
  let storageSpies: jasmine.Spy[];
  let historySpies: jasmine.Spy[];
  let fetchSpy: jasmine.Spy;
  let encryptSpy: jasmine.Spy;
  let hrefBefore: string;
  let cookieBefore: string;

  beforeEach(() => {
    postSpies = [spyOn(window.parent, 'postMessage')];
    if (window.parent !== window) {
      postSpies.push(spyOn(window, 'postMessage'));
    }
    consoleSpies = [
      spyOn(console, 'log'),
      spyOn(console, 'info'),
      spyOn(console, 'warn'),
      spyOn(console, 'error'),
      spyOn(console, 'debug'),
    ];
    storageSpies = [
      spyOn(Storage.prototype, 'setItem'),
      spyOn(Storage.prototype, 'removeItem'),
      spyOn(Storage.prototype, 'clear'),
    ];
    historySpies = [
      spyOn(window.history, 'pushState'),
      spyOn(window.history, 'replaceState'),
    ];
    // Never answers, so nothing reaches the network.
    fetchSpy = spyOn(window, 'fetch').and.returnValue(new Promise(() => {}));
    encryptSpy = spyOn(creditCard, 'encrypt');
    hrefBefore = window.location.href;
    cookieBefore = document.cookie;
  });

  function expectNoAnswer(): void {
    postSpies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
  }

  function expectNoTsys(): void {
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(encryptSpy).not.toHaveBeenCalled();
  }

  function expectQuietAndClean(): void {
    consoleSpies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    storageSpies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    historySpies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    expect(window.location.href).toBe(hrefBefore);
    expect(document.cookie).toBe(cookieBefore);
  }

  describe('criterion 26: the test token button is gone', () => {
    it('old button markup does nothing when clicked', async () => {
      const doc = buildPage(true);
      showCardPage(doc);
      const button = doc.getElementById(
        'test-token-button',
      ) as HTMLButtonElement;
      const result = doc.getElementById('test-token-result') as HTMLElement;

      button.click();
      await wait(50);

      expectNoTsys();
      expect(result.textContent).toBe('');
      expect(button.disabled).toBe(false);
      expectNoAnswer();
      expectQuietAndClean();
    });

    it('never contacts Give stage', async () => {
      const doc = buildPage(true);
      showCardPage(doc);
      (doc.getElementById('test-token-button') as HTMLButtonElement).click();
      send(initMessage(), LOCAL_GIVE, window.parent);
      send({ v: 1, type: 'tokenize', id: 'a1' }, LOCAL_GIVE, window.parent);
      await wait(50);

      // The page itself fetches nothing; the TSYS script is loaded by encrypt.
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('criterion 4: sites not on the list', () => {
    it('an init from an unknown site gets no answer and shows no boxes', async () => {
      const doc = buildPage();
      showCardPage(doc);
      const before = doc.documentElement.outerHTML;

      send(initMessage(), UNKNOWN_SITE, window.parent);
      await wait(50);

      expectNoAnswer();
      expect(boxCount(doc)).toBe(0);
      expect(doc.documentElement.outerHTML).toBe(before);
      expectNoTsys();
      expectQuietAndClean();
    });

    it('a tokenize from an unknown site gets no answer and contacts nothing', async () => {
      const doc = buildPage();
      showCardPage(doc);
      const before = doc.documentElement.outerHTML;

      send(initMessage(), UNKNOWN_SITE, window.parent);
      send({ v: 1, type: 'tokenize', id: 'a1' }, UNKNOWN_SITE, window.parent);
      await wait(50);

      expectNoAnswer();
      expect(doc.documentElement.outerHTML).toBe(before);
      expectNoTsys();
      expectQuietAndClean();
    });

    it('a bad init (version 2) from an unknown site still gets no answer', async () => {
      const doc = buildPage();
      showCardPage(doc);
      const before = doc.documentElement.outerHTML;
      const bad = initMessage();
      bad.v = 2;

      send(bad, UNKNOWN_SITE, window.parent);
      send({ v: 1, type: 'init' }, UNKNOWN_SITE, window.parent);
      send('not an object', UNKNOWN_SITE, window.parent);
      await wait(50);

      expectNoAnswer();
      expect(boxCount(doc)).toBe(0);
      expect(doc.documentElement.outerHTML).toBe(before);
      expectQuietAndClean();
    });

    it('a message from local Give Site that is not from the parent window gets no answer', async () => {
      const doc = buildPage();
      showCardPage(doc);
      const before = doc.documentElement.outerHTML;
      const other = document.createElement('iframe');
      document.body.appendChild(other);
      try {
        send(initMessage(), LOCAL_GIVE, other.contentWindow);
        send(initMessage(), LOCAL_GIVE, null);
        await wait(50);
      } finally {
        document.body.removeChild(other);
      }

      expectNoAnswer();
      expect(boxCount(doc)).toBe(0);
      expect(doc.documentElement.outerHTML).toBe(before);
      expectNoTsys();
      expectQuietAndClean();
    });

    it('on a host that is not a card page host (Karma), even local Give Site gets no answer', async () => {
      const doc = buildPage();
      showCardPage(doc);
      const before = doc.documentElement.outerHTML;

      send(initMessage(), LOCAL_GIVE, window.parent);
      send({ v: 1, type: 'tokenize', id: 'a1' }, LOCAL_GIVE, window.parent);
      await wait(50);

      expectNoAnswer();
      expect(boxCount(doc)).toBe(0);
      expect(doc.documentElement.outerHTML).toBe(before);
      expectNoTsys();
      expectQuietAndClean();
    });
  });

  describe('design note: loading the page script with no #card-page', () => {
    it('answers no message (the script already ran at import, here in Karma)', async () => {
      expect(document.getElementById('card-page')).toBeNull();

      send(initMessage(), LOCAL_GIVE, window.parent);
      send(initMessage(), UNKNOWN_SITE, window.parent);
      send({ v: 1, type: 'tokenize', id: 'a1' }, LOCAL_GIVE, window.parent);
      await wait(50);

      expectNoAnswer();
      expectNoTsys();
      expectQuietAndClean();
    });

    it('does nothing and does not throw for a document with no #card-page', () => {
      const doc = document.implementation.createHTMLDocument('other page');
      const before = doc.documentElement.outerHTML;

      expect(() => showCardPage(doc)).not.toThrow();

      expect(doc.documentElement.outerHTML).toBe(before);
      expectNoTsys();
      expectQuietAndClean();
    });
  });

  describe('criterion 24: no console, storage, cookies or address changes', () => {
    it('setting up the page and receiving messages leaves no trace', async () => {
      const doc = buildPage();

      showCardPage(doc);
      send(initMessage(), LOCAL_GIVE, window.parent);
      send(initMessage(), UNKNOWN_SITE, window.parent);
      send({ v: 1, type: 'tokenize', id: 'a1' }, LOCAL_GIVE, window.parent);
      await wait(50);

      expectQuietAndClean();
      expect(doc.cookie).toBe('');
    });
  });
});
