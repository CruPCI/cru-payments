import {
  allowedOriginsFor,
  isFromParent,
  isMessageObject,
  makeSend,
  parseInit,
} from './messages';

type Data = { [key: string]: unknown };

function fullInit(extra: Data = {}): Data {
  return {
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
}

function without(data: Data, key: string): Data {
  const copy: Data = { ...data };
  delete copy[key];
  return copy;
}

const SAVED = { lastFour: '1111', expiryMonth: '12', expiryYear: '2027' };

describe('card page messages', () => {
  describe('allowedOriginsFor', () => {
    it('lets local Give Site and the local test host talk to the local page', () => {
      expect(allowedOriginsFor('localhost.cru.org:3000')).toEqual([
        'https://localhost.cru.org:9000',
        'https://localhost.cru.org:3001',
      ]);
    });

    it('lets only Give stage talk to pay-stage, and only Give talk to pay.cru.org', () => {
      expect(allowedOriginsFor('pay-stage.cru.org')).toEqual([
        'https://give-stage2.cru.org',
      ]);
      expect(allowedOriginsFor('pay.cru.org')).toEqual([
        'https://give.cru.org',
      ]);
    });

    it('answers nobody on any other host', () => {
      [
        'localhost:9876',
        'localhost.cru.org',
        'localhost.cru.org:3001',
        'evil.example.com',
        'pay.cru.org.evil.example.com',
        'constructor',
        'hasOwnProperty',
        '__proto__',
        '',
      ].forEach((host) => expect(allowedOriginsFor(host)).toEqual([]));
    });

    it('hands out a copy, so a caller cannot change the list', () => {
      allowedOriginsFor('pay.cru.org').push('https://evil.example.com');
      expect(allowedOriginsFor('pay.cru.org')).toEqual([
        'https://give.cru.org',
      ]);
    });
  });

  describe('isMessageObject', () => {
    it('accepts only plain objects', () => {
      expect(isMessageObject({})).toBe(true);
      expect(isMessageObject({ v: 1 })).toBe(true);
      [null, undefined, 'init', 1, true, [], [{ v: 1 }]].forEach((junk) =>
        expect(isMessageObject(junk)).toBe(false),
      );
    });
  });

  describe('isFromParent', () => {
    let frame: HTMLIFrameElement;
    let other: HTMLIFrameElement;
    let parent: Window;

    beforeEach(() => {
      frame = document.createElement('iframe');
      other = document.createElement('iframe');
      document.body.appendChild(frame);
      document.body.appendChild(other);
      parent = frame.contentWindow as Window;
    });

    afterEach(() => {
      document.body.removeChild(frame);
      document.body.removeChild(other);
    });

    function event(origin: string, source: Window | null): MessageEvent {
      return new MessageEvent('message', { data: {}, origin, source });
    }

    it('accepts an allowed origin from the parent window', () => {
      expect(
        isFromParent(
          event('https://give.cru.org', parent),
          ['https://give.cru.org'],
          parent,
        ),
      ).toBe(true);
    });

    it('refuses an origin not on the list, even from the parent window', () => {
      expect(
        isFromParent(
          event('https://evil.example.com', parent),
          ['https://give.cru.org'],
          parent,
        ),
      ).toBe(false);
      expect(
        isFromParent(event('https://give.cru.org', parent), [], parent),
      ).toBe(false);
    });

    it('refuses an origin that only looks like an allowed one', () => {
      [
        'https://give.cru.org.evil.example.com',
        'http://give.cru.org',
        'https://give.cru.org:443',
        'https://give.cru.org/',
        'null',
        '',
      ].forEach((origin) =>
        expect(
          isFromParent(event(origin, parent), ['https://give.cru.org'], parent),
        ).toBe(false),
      );
    });

    it('refuses an allowed origin from any other window', () => {
      expect(
        isFromParent(
          event('https://give.cru.org', other.contentWindow),
          ['https://give.cru.org'],
          parent,
        ),
      ).toBe(false);
      expect(
        isFromParent(
          event('https://give.cru.org', null),
          ['https://give.cru.org'],
          parent,
        ),
      ).toBe(false);
    });
  });

  describe('makeSend', () => {
    it('posts with v: 1 to the one exact origin, never "*"', () => {
      const parent = { postMessage: jasmine.createSpy('postMessage') };
      const send = makeSend(
        parent as unknown as Window,
        'https://give.cru.org',
      );

      send({ type: 'ready', height: 120 });

      expect(parent.postMessage).toHaveBeenCalledTimes(1);
      expect(parent.postMessage).toHaveBeenCalledWith(
        { v: 1, type: 'ready', height: 120 },
        'https://give.cru.org',
      );
    });
  });

  describe('parseInit', () => {
    it('accepts a full start message and keeps only the known fields', () => {
      expect(parseInit(fullInit({ extra: 'ignored' }))).toEqual({
        v: 1,
        type: 'init',
        mode: 'full',
        language: 'en',
        cvv: true,
        env: 'staging',
        deviceId: '12345678901234',
        manifest: '0123456789abcdef0123456789abcdef',
        style: {},
        layout: 'give',
      });
    });

    it('accepts Spanish, production and the security code turned off', () => {
      const init = parseInit(
        fullInit({ language: 'es', env: 'production', cvv: false }),
      );
      expect(init).not.toBeNull();
      expect(init && init.language).toBe('es');
      expect(init && init.env).toBe('production');
      expect(init && init.cvv).toBe(false);
    });

    it('accepts security code only with no TSYS setup info, and drops any it gets', () => {
      expect(
        parseInit({
          v: 1,
          type: 'init',
          mode: 'cvv-only',
          language: 'en',
          cvv: true,
        }),
      ).toEqual({
        v: 1,
        type: 'init',
        mode: 'cvv-only',
        language: 'en',
        cvv: true,
        style: {},
        layout: 'give',
      });
      const withSetup = parseInit(fullInit({ mode: 'cvv-only' }));
      expect(withSetup && withSetup.deviceId).toBeUndefined();
      expect(withSetup && withSetup.savedCard).toBeUndefined();
    });

    it('ignores savedCard in full mode', () => {
      const init = parseInit(fullInit({ savedCard: SAVED }));
      expect(init && init.savedCard).toBeUndefined();
    });

    it('accepts edit with a saved card, padding a one-digit month', () => {
      const init = parseInit(
        fullInit({
          mode: 'edit',
          savedCard: { lastFour: '1111', expiryMonth: 3, expiryYear: 2027 },
        }),
      );
      expect(init && init.savedCard).toEqual({
        lastFour: '1111',
        expiryMonth: '03',
        expiryYear: '2027',
      });
      expect(init && init.numberLocked).toBe(false);
    });

    it('accepts a locked edit with no TSYS setup info', () => {
      const init = parseInit({
        v: 1,
        type: 'init',
        mode: 'edit',
        language: 'en',
        cvv: false,
        numberLocked: true,
        savedCard: SAVED,
      });
      expect(init && init.numberLocked).toBe(true);
      expect(init && init.env).toBeUndefined();
    });

    const bad: [string, unknown][] = [
      ['null', null],
      ['a string', 'init'],
      ['an array', [fullInit()]],
      ['no type', { v: 1 }],
      ['a tokenize', { v: 1, type: 'tokenize', id: 'a' }],
      ['version 2', fullInit({ v: 2 })],
      ['version "1"', fullInit({ v: '1' })],
      ['no version', without(fullInit(), 'v')],
      ['an unknown mode', fullInit({ mode: 'other' })],
      ['no mode', without(fullInit(), 'mode')],
      ['an unknown language', fullInit({ language: 'fr' })],
      ['no language', without(fullInit(), 'language')],
      ['cvv as text', fullInit({ cvv: 'true' })],
      ['no cvv', without(fullInit(), 'cvv')],
      ['numberLocked as text', fullInit({ numberLocked: 'yes' })],
      ['no manifest', without(fullInit(), 'manifest')],
      ['an empty manifest', fullInit({ manifest: '' })],
      ['no deviceId', without(fullInit(), 'deviceId')],
      ['a number deviceId', fullInit({ deviceId: 42 })],
      ['no env', without(fullInit(), 'env')],
      ['an unknown env', fullInit({ env: 'dev' })],
      [
        'cvv-only with the security code off',
        fullInit({ mode: 'cvv-only', cvv: false }),
      ],
      ['edit with no saved card', fullInit({ mode: 'edit' })],
      [
        'unlocked edit with no TSYS setup info',
        without(fullInit({ mode: 'edit', savedCard: SAVED }), 'manifest'),
      ],
      [
        'a saved card with a 3-digit last four',
        fullInit({ mode: 'edit', savedCard: { ...SAVED, lastFour: '111' } }),
      ],
      [
        'a saved card with letters in the last four',
        fullInit({ mode: 'edit', savedCard: { ...SAVED, lastFour: '11a1' } }),
      ],
      [
        'a saved card with month 13',
        fullInit({ mode: 'edit', savedCard: { ...SAVED, expiryMonth: '13' } }),
      ],
      [
        'a saved card with month 0',
        fullInit({ mode: 'edit', savedCard: { ...SAVED, expiryMonth: 0 } }),
      ],
      [
        'a saved card with a 2-digit year',
        fullInit({ mode: 'edit', savedCard: { ...SAVED, expiryYear: '27' } }),
      ],
      [
        'a saved card that is not an object',
        fullInit({ mode: 'edit', savedCard: '1111' }),
      ],
    ];

    bad.forEach(([name, data]) => {
      it(`refuses ${name}`, () => {
        expect(() => parseInit(data)).not.toThrow();
        expect(parseInit(data)).toBeNull();
      });
    });

    describe('TSYS setup info format', () => {
      const badDeviceIds = [
        'x/../y',
        '123a',
        'abc',
        '12 34',
        '-1',
        '1.5',
        '123\n',
        '123&x=1',
      ];
      const badManifests = [
        'abc&deviceId=1',
        'abc?x=1',
        'ab/cd',
        '../abc',
        'abcdefg',
        'xyz',
        '0123 4567',
        'abc\n',
        '%41',
        42,
      ];
      const unlockedEdit = { mode: 'edit', savedCard: SAVED };

      badDeviceIds.forEach((deviceId) => {
        it(`refuses deviceId ${JSON.stringify(deviceId)} in full mode and in unlocked edit`, () => {
          expect(parseInit(fullInit({ deviceId }))).toBeNull();
          expect(parseInit(fullInit({ ...unlockedEdit, deviceId }))).toBeNull();
        });
      });

      badManifests.forEach((manifest) => {
        it(`refuses manifest ${JSON.stringify(manifest)} in full mode and in unlocked edit`, () => {
          expect(parseInit(fullInit({ manifest }))).toBeNull();
          expect(parseInit(fullInit({ ...unlockedEdit, manifest }))).toBeNull();
        });
      });

      it('accepts digits and hex in either case, in full mode and in unlocked edit', () => {
        [
          { deviceId: '12345678901234', manifest: '0123456789abcdef' },
          { deviceId: '0', manifest: 'ABCDEF0123456789' },
        ].forEach((setup) => {
          const full = parseInit(fullInit(setup));
          expect(full && full.deviceId).toBe(setup.deviceId);
          expect(full && full.manifest).toBe(setup.manifest);
          const edit = parseInit(fullInit({ ...unlockedEdit, ...setup }));
          expect(edit && edit.deviceId).toBe(setup.deviceId);
          expect(edit && edit.manifest).toBe(setup.manifest);
        });
      });

      it('still starts security code only and locked edit with bad setup info, and drops it', () => {
        const junk = {
          deviceId: 'x/../y',
          manifest: 'abc&x=1',
          env: 'staging',
        };
        const cvvOnly = parseInit(fullInit({ mode: 'cvv-only', ...junk }));
        expect(cvvOnly).not.toBeNull();
        expect(cvvOnly && cvvOnly.deviceId).toBeUndefined();
        expect(cvvOnly && cvvOnly.manifest).toBeUndefined();

        const locked = parseInit(
          fullInit({ ...unlockedEdit, numberLocked: true, ...junk }),
        );
        expect(locked).not.toBeNull();
        expect(locked && locked.numberLocked).toBe(true);
        expect(locked && locked.deviceId).toBeUndefined();
        expect(locked && locked.manifest).toBeUndefined();
      });
    });
  });

  // EP-2343: the optional look and layout in init.
  describe('parseInit look and layout', () => {
    it("gives an empty look and Give's layout when the app sends neither", () => {
      const init = parseInit(fullInit());
      expect(init && init.style).toEqual({});
      expect(init && init.layout).toBe('give');
    });

    it('keeps a good look as a new object, not the one it was sent', () => {
      const style = { textColor: '#123456', fontSize: 16 };
      const init = parseInit(fullInit({ style }));
      expect(init && init.style).toEqual(style);
      expect(init && init.style).not.toBe(style);
    });

    [undefined, null, 'color: red', 42, [], ['#abc'], true].forEach((style) => {
      it(`starts with an empty look for style ${JSON.stringify(style)}`, () => {
        const init = parseInit(fullInit({ style }));
        expect(init).not.toBeNull();
        expect(init && init.style).toEqual({});
      });
    });

    it('never runs a getter in the look, and never changes Object.prototype', () => {
      const getter = jasmine.createSpy('getter').and.returnValue('#abc');
      const style = JSON.parse(
        '{"__proto__": {"polluted": 1}, "fontSize": 16}',
      ) as Data;
      Object.defineProperty(style, 'textColor', {
        enumerable: true,
        get: getter,
      });
      const init = parseInit(fullInit({ style }));
      expect(init && init.style).toEqual({ fontSize: 16 });
      expect(getter).not.toHaveBeenCalled();
      expect(({} as Data).polluted).toBeUndefined();
    });

    it('a bad look never turns a refused start into an accepted one', () => {
      expect(
        parseInit(fullInit({ mode: 'everything', style: { fontSize: 16 } })),
      ).toBeNull();
    });
  });
});
