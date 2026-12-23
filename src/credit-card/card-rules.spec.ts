// EP-2343 review fix 3ad6fb2: the card rules and the call to TSYS live once, in
// card-rules.ts. credit-card.ts (what apps use) and the card page share them, and
// credit-card.ts still offers exactly what it did. Test card numbers only.
import { Observable } from 'rxjs/Observable';
import 'rxjs/add/observable/of';
import 'rxjs/add/observable/throw';
import { tokenize } from '../card-page/tokenize';
import * as tsys from '../payment-providers/tsys/tsys';
import * as rules from './card-rules';
import * as creditCard from './credit-card';

const VISA = '4111111111111111';

function errorOf(observable: Observable<unknown>): Promise<unknown> {
  return new Promise((resolve) => {
    observable.subscribe(
      (value) => {
        fail('expected an error, got ' + JSON.stringify(value));
        resolve(undefined);
      },
      (error) => resolve(error),
    );
  });
}

describe('shared card rules', () => {
  let encryptSpy: jasmine.Spy;

  beforeEach(() => {
    // 16 June 2026: 12/2027 is in the future.
    jasmine.clock().mockDate(new Date(2026, 5, 16));
    encryptSpy = spyOn(tsys, 'encrypt').and.returnValue(Observable.of('TOKEN'));
    spyOn(tsys, 'init');
  });

  afterEach(() => {
    jasmine.clock().uninstall();
  });

  it('credit-card.ts offers exactly the same names as before, plus cardFields', () => {
    expect(Object.keys(creditCard).sort()).toEqual([
      'card',
      'cardFields',
      'cvv',
      'encrypt',
      'expiryDate',
      'init',
      'validate',
    ]);
    expect(Object.keys(creditCard.card)).toEqual([
      'validate',
      'errors',
      'info',
    ]);
    expect(Object.keys(creditCard.cvv)).toEqual(['validate', 'errors']);
    expect(Object.keys(creditCard.expiryDate)).toEqual(['validate', 'errors']);
    expect(Object.keys(creditCard.expiryDate.validate)).toEqual([
      'month',
      'year',
      'all',
    ]);
    expect(creditCard.expiryDate.validate.all).toBe(
      creditCard.expiryDate.validate.month,
    );
  });

  it('credit-card.ts and the card page use the very same objects', () => {
    expect(creditCard.card).toBe(rules.card);
    expect(creditCard.cvv).toBe(rules.cvv);
    expect(creditCard.expiryDate).toBe(rules.expiryDate);
    expect(creditCard.validate).toBe(rules.validate);
    expect(creditCard.encrypt).toBe(rules.encrypt);
  });

  it('encrypt still errors with the same string for a bad card, and never calls TSYS', async () => {
    expect(
      await errorOf(creditCard.encrypt('4111111111111112', '123', 12, 2027)),
    ).toBe('Credit card details invalid');
    expect(await errorOf(creditCard.encrypt(VISA, '12', 12, 2027))).toBe(
      'Credit card details invalid',
    );
    expect(await errorOf(creditCard.encrypt(VISA, '123', 5, 2026))).toBe(
      'Credit card details invalid',
    );
    expect(encryptSpy).not.toHaveBeenCalled();
  });

  it('encrypt still sends TSYS the cleaned number and code, and the month and year as numbers', () => {
    creditCard.encrypt('4111 1111-1111 1111', ' 123 ', '12', '2027');
    creditCard.encrypt(VISA, null as unknown as string, '06', '2026');
    expect(encryptSpy.calls.allArgs()).toEqual([
      [VISA, '123', 12, 2027],
      [VISA, null, 6, 2026],
    ]);
  });

  it("passes TSYS's own error through as it is", async () => {
    const tsysError = { message: 'Tokenization error', data: { x: 1 } };
    encryptSpy.and.returnValue(Observable.throw(tsysError));
    expect(await errorOf(creditCard.encrypt(VISA, '123', 12, 2027))).toBe(
      tsysError,
    );
  });

  it('refuses a passed month and passes the current one', () => {
    expect(rules.validate(VISA, '123', '05', '2026')).toBe(false);
    expect(rules.validate(VISA, '123', '06', '2026')).toBe(true);
  });

  it("the card page's tokenize goes through the library's own encrypt", async () => {
    // A TSYS-shaped success, so tokenize ends with a result, not an error.
    encryptSpy.and.returnValue(
      Observable.of({
        status: 'PASS',
        tsepToken: 'aNWEmSu7RRFa1111',
        maskedCardNumber: '************1111',
        transactionID: 'TX-ABC',
        cardType: 'V',
        expirationDate: '12/2027',
      }),
    );
    const shared = spyOn(rules, 'encrypt').and.callThrough();
    const results: Record<string, unknown>[] = [];
    await new Promise<void>((resolve) =>
      tokenize(
        {
          cardNumber: '4111 1111 1111 1111',
          expiryMonth: '12',
          expiryYear: '2027',
          cvv: '123',
        },
        {
          v: 1,
          type: 'init',
          mode: 'full',
          language: 'en',
          cvv: true,
          env: 'staging',
          deviceId: '1',
          manifest: 'a',
        },
      ).subscribe({
        next: (result) => results.push(result),
        error: (error) => {
          fail('expected a result, got an error: ' + JSON.stringify(error));
          resolve();
        },
        complete: () => resolve(),
      }),
    );
    expect(results.length).toBe(1);
    expect(results[0].tsepToken).toBe('aNWEmSu7RRFa1111');
    expect(shared).toHaveBeenCalledWith(VISA, '123', '12', '2027');
    expect(encryptSpy).toHaveBeenCalledWith(VISA, '123', 12, 2027);
  });
});
