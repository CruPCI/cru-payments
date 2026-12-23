import { Observable } from 'rxjs/Observable';
import 'rxjs/add/observable/of';
import 'rxjs/add/observable/throw';
import { Subject } from 'rxjs/Subject';
import * as tsys from '../payment-providers/tsys/tsys';
import { InitMessage } from './messages';
import { tokenize } from './tokenize';
import { FormValues } from './validation';

const VISA = '4111111111111111';

const TSYS_OK = {
  status: 'PASS',
  tsepToken: 'aNWEmSu7RRFa1111',
  maskedCardNumber: '************1111',
  transactionID: 'TX-ABC',
  cardType: 'V',
  expirationDate: '12/2027',
};

function tsysOkWithout(key: string): Record<string, unknown> {
  const copy: Record<string, unknown> = {
    ...TSYS_OK,
    message: 'SECRET-MARKER',
  };
  delete copy[key];
  return copy;
}

function fullInit(extra: Partial<InitMessage> = {}): InitMessage {
  return {
    v: 1,
    type: 'init',
    mode: 'full',
    language: 'en',
    cvv: true,
    env: 'staging',
    deviceId: 'test-device',
    manifest: 'test-manifest',
    ...extra,
  };
}

function values(extra: Partial<FormValues> = {}): FormValues {
  return {
    cardNumber: VISA,
    expiryMonth: '12',
    expiryYear: '2027',
    cvv: '123',
    ...extra,
  };
}

const SAVED = { lastFour: '1111', expiryMonth: '12', expiryYear: '2027' };

// Runs tokenize to its end. The spec fails if it ends on the other channel.
function expectResult(
  observable: Observable<Record<string, unknown>>,
): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const results: Record<string, unknown>[] = [];
    observable.subscribe(
      (result) => results.push(result),
      (error) => {
        fail('expected a result, got an error: ' + JSON.stringify(error));
        resolve({});
      },
      () => {
        expect(results.length).toBe(1);
        resolve(results[0]);
      },
    );
  });
}

function expectFailure(
  observable: Observable<Record<string, unknown>>,
): Promise<unknown> {
  return new Promise((resolve) => {
    observable.subscribe(
      (result) => {
        fail('expected an error, got a result: ' + JSON.stringify(result));
        resolve(undefined);
      },
      (error) => resolve(error),
      () => {
        fail('expected an error, but it completed');
        resolve(undefined);
      },
    );
  });
}

describe('card page tokenize', () => {
  let encryptSpy: jasmine.Spy;
  let initSpy: jasmine.Spy;

  beforeEach(() => {
    // 16 June 2026: the 12/2027 test expiry is in the future. tokenize checks it.
    jasmine.clock().mockDate(new Date(2026, 5, 16));
    // tokenize checks the card itself (card-rules.ts), then calls TSYS's encrypt.
    encryptSpy = spyOn(tsys, 'encrypt').and.returnValue(Observable.of(TSYS_OK));
    initSpy = spyOn(tsys, 'init');
  });

  afterEach(() => {
    jasmine.clock().uninstall();
  });

  describe('full mode', () => {
    it('sets up TSYS with the start message, then hands back the result fields', async () => {
      const order: string[] = [];
      initSpy.and.callFake(() => order.push('init'));
      encryptSpy.and.callFake(() => {
        order.push('encrypt');
        return Observable.of(TSYS_OK);
      });
      const result = await expectResult(tokenize(values(), fullInit()));

      expect(initSpy).toHaveBeenCalledTimes(1);
      expect(initSpy).toHaveBeenCalledWith(
        'staging',
        'test-device',
        'test-manifest',
      );
      expect(encryptSpy).toHaveBeenCalledTimes(1);
      expect(encryptSpy).toHaveBeenCalledWith(VISA, '123', 12, 2027);
      expect(order).toEqual(['init', 'encrypt']);
      expect(result).toEqual({
        tsepToken: TSYS_OK.tsepToken,
        transactionId: TSYS_OK.transactionID,
        maskedCardNumber: TSYS_OK.maskedCardNumber,
        bin: '411111',
        cardType: 'Visa',
        expiryMonth: '12',
        expiryYear: '2027',
        cvv: '123',
      });
    });

    it('uses production TSYS when the start message says production', async () => {
      await expectResult(tokenize(values(), fullInit({ env: 'production' })));
      expect(initSpy).toHaveBeenCalledWith(
        'production',
        'test-device',
        'test-manifest',
      );
    });

    it('cleans spaces and dashes out of the number for encrypt, bin and brand', async () => {
      for (const typed of [
        '4111 1111 1111 1111',
        '4111-1111-1111-1111',
        ' 4111 111111111111 ',
      ]) {
        encryptSpy.calls.reset();
        const result = await expectResult(
          tokenize(values({ cardNumber: typed, cvv: ' 123 ' }), fullInit()),
        );
        expect(encryptSpy.calls.argsFor(0)[0]).toBe(VISA);
        expect(encryptSpy.calls.argsFor(0)[1]).toBe('123');
        expect(result.bin).toBe('411111');
        expect(result.cardType).toBe('Visa');
        expect(result.cvv).toBe('123');
      }
    });

    it("gives the brand from the typed number, not TSYS's code", async () => {
      encryptSpy.and.returnValue(Observable.of({ ...TSYS_OK, cardType: 'A' }));
      const result = await expectResult(
        tokenize(
          values({ cardNumber: '3782 822463 10005', cvv: '1234' }),
          fullInit(),
        ),
      );
      expect(result.cardType).toBe('American Express');
      expect(result.bin).toBe('378282');
    });

    it('passes null for the code and leaves it out when the security code is off', async () => {
      const result = await expectResult(
        tokenize(values({ cvv: '999' }), fullInit({ cvv: false })),
      );
      expect(encryptSpy.calls.argsFor(0)[1]).toBeNull();
      expect(Object.keys(result)).not.toContain('cvv');
    });

    it('never puts the full number in the result', async () => {
      const result = await expectResult(tokenize(values(), fullInit()));
      expect(JSON.stringify(result)).not.toContain(VISA);
    });
  });

  describe('TSYS failures carry no detail', () => {
    const failures: [string, () => Observable<unknown>][] = [
      ['a success with no tsepToken', () => Observable.of({ status: 'PASS' })],
      [
        'a FAIL status on the success channel',
        () =>
          Observable.of({
            status: 'FAIL',
            message: 'SECRET-MARKER',
            maskedCardNumber: '************1111',
          }),
      ],
      [
        'an empty tsepToken',
        () => Observable.of({ ...TSYS_OK, tsepToken: '' }),
      ],
      [
        'a tsepToken that is not text',
        () => Observable.of({ ...TSYS_OK, tsepToken: 42 }),
      ],
      ['a null response', () => Observable.of(null)],
      [
        'a PASS with no transactionID',
        () => Observable.of(tsysOkWithout('transactionID')),
      ],
      [
        'a PASS with an empty transactionID',
        () => Observable.of({ ...TSYS_OK, transactionID: '' }),
      ],
      [
        'a PASS with a transactionID that is not text',
        () => Observable.of({ ...TSYS_OK, transactionID: 12345 }),
      ],
      [
        'a PASS with no maskedCardNumber',
        () => Observable.of(tsysOkWithout('maskedCardNumber')),
      ],
      [
        'a PASS with an empty maskedCardNumber',
        () => Observable.of({ ...TSYS_OK, maskedCardNumber: '' }),
      ],
      [
        'a PASS with a maskedCardNumber that is not text',
        () => Observable.of({ ...TSYS_OK, maskedCardNumber: { last4: 1111 } }),
      ],
      [
        'a TSYS error',
        () =>
          Observable.throw({
            message: 'Tokenization error SECRET-MARKER',
            data: { message: 'SECRET-MARKER', cvv2: '123' },
          }),
      ],
      [
        'a validation error',
        () => Observable.throw('Credit card details invalid'),
      ],
    ];

    failures.forEach(([name, answer]) => {
      it(`${name} is a failure with no detail`, async () => {
        encryptSpy.and.returnValue(answer());
        const error = await expectFailure(tokenize(values(), fullInit()));
        expect(error).toBeUndefined();
      });
    });

    it('encrypt throwing is a failure with no detail', async () => {
      encryptSpy.and.throwError('SECRET-MARKER ' + VISA);
      const error = await expectFailure(tokenize(values(), fullInit()));
      expect(error).toBeUndefined();
    });

    it('init throwing is a failure, and encrypt is never called', async () => {
      initSpy.and.throwError('SECRET-MARKER');
      const error = await expectFailure(tokenize(values(), fullInit()));
      expect(error).toBeUndefined();
      expect(encryptSpy).not.toHaveBeenCalled();
    });

    it('a second answer after the first is ignored', async () => {
      const answer = new Subject<unknown>();
      encryptSpy.and.returnValue(answer);
      const seen: string[] = [];
      tokenize(values(), fullInit()).subscribe(
        () => seen.push('result'),
        () => seen.push('error'),
        () => seen.push('complete'),
      );
      answer.next(TSYS_OK);
      answer.error({ message: 'late' });
      expect(seen).toEqual(['result', 'complete']);
    });

    it('stops listening to TSYS when unsubscribed', () => {
      const answer = new Subject<unknown>();
      encryptSpy.and.returnValue(answer);
      const subscription = tokenize(values(), fullInit()).subscribe(
        () => fail('no result expected'),
        () => fail('no error expected'),
      );
      expect(answer.observers.length).toBe(1);
      subscription.unsubscribe();
      expect(answer.observers.length).toBe(0);
    });
  });

  // The checks credit-card.ts's encrypt ran before it called TSYS. tokenize runs them
  // itself now (card-rules.ts), so a bad card never reaches TSYS.
  describe('checks the card before TSYS, like credit-card encrypt', () => {
    const bad: [string, Partial<FormValues>][] = [
      ['a number that fails the checksum', { cardNumber: '4111111111111112' }],
      ['a number that is too short', { cardNumber: '411111111111' }],
      ['a security code too short for Visa', { cvv: '12' }],
      ['a 4-digit security code on a Visa', { cvv: '1234' }],
      ['a month that has passed', { expiryMonth: '05', expiryYear: '2026' }],
      ['a year that has passed', { expiryYear: '2025' }],
      ['month 13', { expiryMonth: '13' }],
    ];

    bad.forEach(([name, extra]) => {
      it(`${name} is a failure with no detail, and TSYS is never asked`, async () => {
        const error = await expectFailure(tokenize(values(extra), fullInit()));
        expect(error).toBeUndefined();
        expect(encryptSpy).not.toHaveBeenCalled();
      });
    });

    it('the current month still passes', async () => {
      await expectResult(
        tokenize(values({ expiryMonth: '06', expiryYear: '2026' }), fullInit()),
      );
      expect(encryptSpy).toHaveBeenCalledWith(VISA, '123', 6, 2026);
    });

    it('a security code in the box is not checked when the code is off', async () => {
      await expectResult(
        tokenize(values({ cvv: '1' }), fullInit({ cvv: false })),
      );
      expect(encryptSpy).toHaveBeenCalledWith(VISA, null, 12, 2027);
    });
  });

  // Criterion 20: only a TSEPERR reason code leaves, and nothing else from TSYS.
  describe('TSYS reason code', () => {
    const goodErrors: [string, unknown][] = [
      [
        'a token reply that failed',
        {
          message: 'Tokenization error',
          data: { status: 'FAIL', responseCode: 'TSEPERR911', message: 'x' },
        },
      ],
      [
        'the TSYS script failing to load',
        {
          message: 'TSYS load error',
          data: {
            responseCode: 'TSEPERR911',
            status: 'FAIL',
            message: 'Authentication Failed',
          },
        },
      ],
    ];

    goodErrors.forEach(([name, tsysError]) => {
      it(`${name} gives only { tsysCode }`, async () => {
        encryptSpy.and.returnValue(Observable.throw(tsysError));
        const error = await expectFailure(tokenize(values(), fullInit()));
        expect(error).toEqual({ tsysCode: 'TSEPERR911' });
      });
    });

    const badCodes: [string, unknown][] = [
      ['A0000', 'A0000'],
      ['a code with a card number after it', 'TSEPERR911 ' + VISA],
      ['a code with a new line', 'TSEPERR911\n'],
      ['lower case', 'tseperr911'],
      ['a card number as the digits', 'TSEPERR' + VISA],
      ['an array', ['TSEPERR911']],
      ['a number', 911],
      ['no code', undefined],
    ];

    badCodes.forEach(([name, responseCode]) => {
      it(`${name} gives a failure with no detail`, async () => {
        const data: Record<string, unknown> = {
          status: 'FAIL',
          message: 'SECRET-MARKER',
        };
        if (responseCode !== undefined) {
          data.responseCode = responseCode;
        }
        encryptSpy.and.returnValue(
          Observable.throw({ message: 'Tokenization error', data }),
        );
        const error = await expectFailure(tokenize(values(), fullInit()));
        expect(error).toBeUndefined();
      });
    });

    const noCodeErrors: [string, unknown][] = [
      ['data as a string', { message: 'TSYS load error', data: 'TSEPERR911' }],
      [
        'an HTTP error, whose body is never read',
        {
          message: 'Server error while performing tokenization',
          data: {
            status: 500,
            statusText: 'x',
            body: '{"responseCode":"TSEPERR911"}',
          },
        },
      ],
      ['a string error', 'Credit card details invalid'],
      ['a code at the top of the error', { responseCode: 'TSEPERR911' }],
    ];

    noCodeErrors.forEach(([name, tsysError]) => {
      it(`${name} gives a failure with no detail`, async () => {
        encryptSpy.and.returnValue(Observable.throw(tsysError));
        const error = await expectFailure(tokenize(values(), fullInit()));
        expect(error).toBeUndefined();
      });
    });

    it('a PASS with a code but no token still has no detail', async () => {
      encryptSpy.and.returnValue(
        Observable.of({ status: 'PASS', responseCode: 'TSEPERR911' }),
      );
      const error = await expectFailure(tokenize(values(), fullInit()));
      expect(error).toBeUndefined();
    });
  });

  describe('modes that never call TSYS', () => {
    it('security code only hands back only the cleaned code', async () => {
      const result = await expectResult(
        tokenize(
          values({ cardNumber: '', cvv: ' 1234 ' }),
          fullInit({
            mode: 'cvv-only',
            env: undefined,
            deviceId: undefined,
            manifest: undefined,
          }),
        ),
      );
      expect(result).toEqual({ cvv: '1234' });
      expect(initSpy).not.toHaveBeenCalled();
      expect(encryptSpy).not.toHaveBeenCalled();
    });

    it('edit with an empty number keeps the saved card and hands back only the expiry', async () => {
      const result = await expectResult(
        tokenize(
          values({ cardNumber: ' ', expiryMonth: '11', cvv: '123' }),
          fullInit({ mode: 'edit', savedCard: SAVED, numberLocked: false }),
        ),
      );
      expect(result).toEqual({
        unchanged: true,
        expiryMonth: '11',
        expiryYear: '2027',
      });
      expect(initSpy).not.toHaveBeenCalled();
      expect(encryptSpy).not.toHaveBeenCalled();
    });

    it('a locked edit is always unchanged, even with a number in the box', async () => {
      const result = await expectResult(
        tokenize(
          values({ expiryMonth: '10' }),
          fullInit({
            mode: 'edit',
            savedCard: SAVED,
            numberLocked: true,
            env: undefined,
            deviceId: undefined,
            manifest: undefined,
          }),
        ),
      );
      expect(result).toEqual({
        unchanged: true,
        expiryMonth: '10',
        expiryYear: '2027',
      });
      expect(encryptSpy).not.toHaveBeenCalled();
    });
  });

  it('edit with a new number tokenizes like full mode', async () => {
    const result = await expectResult(
      tokenize(
        values(),
        fullInit({ mode: 'edit', savedCard: SAVED, cvv: false }),
      ),
    );
    expect(encryptSpy).toHaveBeenCalledWith(VISA, null, 12, 2027);
    expect(result.tsepToken).toBe(TSYS_OK.tsepToken);
    expect(result.unchanged).toBeUndefined();
    expect(Object.keys(result)).not.toContain('cvv');
  });
});
