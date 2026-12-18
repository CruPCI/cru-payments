// EP-2342 answer key, criteria 11 and 14 live: a real token from TSYS staging
// through the card page, with the test card. Unmocked: calls Give stage (for
// the TSYS setup info, as the local test host page does) and TSYS staging,
// with the Referer from karma.conf.js. Never gate this behind a flag.
import * as fetchMock from 'fetch-mock';
import { APP, Message, TestApp, VISA, digitsOf } from './page-harness';

const MANIFEST_URL = 'https://give-stage2.cru.org/cortex/tsys/manifest';

describe('EP-2342 answer key: card page', () => {
  let app: TestApp | undefined;
  let consoleSpies: jasmine.Spy[];

  beforeEach(() => {
    fetchMock.restore();
    consoleSpies = [
      spyOn(console, 'log'),
      spyOn(console, 'info'),
      spyOn(console, 'warn'),
      spyOn(console, 'error'),
      spyOn(console, 'debug'),
    ];
  });

  afterEach(() => {
    if (app) {
      app.remove();
      app = undefined;
    }
  });

  describe('perform live test', () => {
    it('gets a real token from TSYS staging and sends it only to the starting site', async () => {
      const response = await window.fetch(MANIFEST_URL);
      expect(response.ok).toBe(true);
      const setup = (await response.json()) as {
        deviceId: string;
        manifest: string;
      };

      app = new TestApp();
      await app.start({
        env: 'staging',
        deviceId: setup.deviceId,
        manifest: setup.manifest,
      });
      expect(app.ofType('ready').length).toBe(1);

      const nextYear = new Date().getFullYear() + 1;
      app.fillCard(VISA, '123');
      app.tokenize('live');
      const result = (await app.waitForAnswer('live', 9000)) as Message;

      expect(result).toBeDefined();
      expect(result.type).toBe('result');
      expect(result.v).toBe(1);
      expect(typeof result.tsepToken).toBe('string');
      expect(result.tsepToken).toMatch(/^[A-Za-z0-9]{16}$/);
      expect(result.tsepToken).not.toBe(VISA);
      expect(typeof result.transactionId).toBe('string');
      expect(result.transactionId).not.toBe('');
      expect(result.bin).toBe('411111');
      expect(digitsOf(String(result.maskedCardNumber)).slice(-4)).toBe('1111');
      expect(result.cardType).toBe('Visa');
      expect(Number(result.expiryMonth)).toBe(12);
      expect(Number(result.expiryYear)).toBe(nextYear);
      expect(result.cvv).toBe('123');
      expect(JSON.stringify(result)).not.toContain(VISA);

      app.posted().forEach((p) => expect(p.targetOrigin).toBe(APP));
      expect(app.results().length).toBe(1);
      // 14: the security code box is empty after the result.
      const cvv = app.box('Security Code') as HTMLInputElement;
      expect(cvv.value).toBe('');
      consoleSpies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    }, 10000);
  });
});
