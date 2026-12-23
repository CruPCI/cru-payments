// card-rules.ts gives the card page the same card, CVV and expiry rules as
// credit-card.ts, without pulling the cardFields helper into the page (EP-2343).
import * as creditCard from '../credit-card/credit-card';
import { card, cvv, expiryDate, validate } from './card-rules';

describe('card page card rules', () => {
  beforeEach(() => {
    // 16 June 2026: 05/2026 has passed, 06/2026 has not.
    jasmine.clock().mockDate(new Date(2026, 5, 16));
  });

  afterEach(() => {
    jasmine.clock().uninstall();
  });

  it('uses the very same functions as credit-card.ts', () => {
    (
      [
        'minLength',
        'maxLength',
        'knownType',
        'typeLength',
        'checksum',
        'all',
      ] as const
    ).forEach((name) =>
      expect(card.validate[name]).toBe(creditCard.card.validate[name]),
    );
    expect(card.info.type).toBe(creditCard.card.info.type);
    expect(card.info.expectedLengthForType).toBe(
      creditCard.card.info.expectedLengthForType,
    );
    (['minLength', 'maxLength', 'cardTypeLength', 'all'] as const).forEach(
      (name) => expect(cvv.validate[name]).toBe(creditCard.cvv.validate[name]),
    );
    expect(expiryDate.validate.month).toBe(
      creditCard.expiryDate.validate.month,
    );
    expect(expiryDate.validate.year).toBe(creditCard.expiryDate.validate.year);
  });

  it('validate agrees with the check credit-card.ts runs before TSYS', () => {
    const numbers = [
      '4111111111111111',
      '4111 1111 1111 1111',
      '4111111111111112',
      '378282246310005',
      '5555555555554444',
      '',
      '41',
    ];
    const codes: (string | null)[] = ['123', '1234', '12', '', null, '12a'];
    const months = ['01', '05', '06', '12', '13', '0', ''];
    const years = ['2025', '2026', '2027', '26', ''];
    numbers.forEach((number) =>
      codes.forEach((code) =>
        months.forEach((month) =>
          years.forEach((year) => {
            expect(validate(number, code as string, month, year)).toBe(
              creditCard.validate(number, code as string, month, year),
              [number, code, month, year].join(' / '),
            );
          }),
        ),
      ),
    );
  });

  it('refuses a passed month and passes the current one', () => {
    expect(validate('4111111111111111', '123', '05', '2026')).toBe(false);
    expect(validate('4111111111111111', '123', '06', '2026')).toBe(true);
  });
});
