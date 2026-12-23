import { Mode } from './messages';
import {
  fieldErrors,
  FormRules,
  FormValues,
  keepsSavedNumber,
} from './validation';

const VISA = '4111111111111111';
const AMEX = '378282246310005';

// "Now" in these specs is 16 June 2026, so a past month this year exists.
const TODAY = new Date(2026, 5, 16);

function values(extra: Partial<FormValues> = {}): FormValues {
  return {
    cardNumber: VISA,
    expiryMonth: '12',
    expiryYear: '2027',
    cvv: '123',
    ...extra,
  };
}

function rules(mode: Mode = 'full', extra: Partial<FormRules> = {}): FormRules {
  return { mode, cvv: true, numberLocked: false, ...extra };
}

describe('card page validation', () => {
  beforeEach(() => {
    jasmine.clock().mockDate(TODAY);
  });

  afterEach(() => {
    jasmine.clock().uninstall();
  });

  describe('full mode', () => {
    it('has no errors for a good card', () => {
      expect(fieldErrors(values(), rules())).toEqual({});
    });

    it('marks every empty box as required', () => {
      expect(
        fieldErrors(
          { cardNumber: '', expiryMonth: '', expiryYear: '', cvv: '' },
          rules(),
        ),
      ).toEqual({
        cardNumber: 'required',
        expiryMonth: 'required',
        expiryYear: 'required',
        cvv: 'required',
      });
    });

    it('leaves out the security code when it is turned off', () => {
      expect(
        fieldErrors(values({ cvv: '' }), rules('full', { cvv: false })),
      ).toEqual({});
      expect(
        fieldErrors(values({ cvv: '1' }), rules('full', { cvv: false })),
      ).toEqual({});
    });
  });

  describe('card number, one error in give-web order', () => {
    const cases: [string, string, string][] = [
      ['empty', '', 'required'],
      ['only spaces', '   ', 'required'],
      // Letters and dashes are not an empty box: they fail the next check, as in give-web.
      ['only letters', 'abc', 'minLength'],
      ['only dashes', '---', 'minLength'],
      ['letters with a few digits', '4111abc', 'minLength'],
      ['too short', '4111', 'minLength'],
      ['too short even with a bad type and checksum', '9999', 'minLength'],
      ['too long', '41111111111111111111', 'maxLength'],
      ['an unknown type', '9111111111111111', 'knownType'],
      ['the wrong length for Visa', '41111111111111', 'typeLength'],
      [
        'the wrong length for Amex, with a bad checksum too',
        '3782822463100051',
        'typeLength',
      ],
      ['a mistyped Visa', '4111111111111112', 'checksum'],
    ];

    cases.forEach(([name, number, key]) => {
      it(`${name}: ${key}`, () => {
        const errors = fieldErrors(values({ cardNumber: number }), rules());
        expect(errors.cardNumber).toBe(key as never);
        expect(errors.expiryMonth).toBeUndefined();
        expect(errors.expiryYear).toBeUndefined();
      });
    });

    it('reads spaces and dashes as if they were not there', () => {
      [
        '4111 1111 1111 1111',
        '4111-1111-1111-1111',
        ' 4111111111111111 ',
      ].forEach((number) =>
        expect(fieldErrors(values({ cardNumber: number }), rules())).toEqual(
          {},
        ),
      );
      expect(
        fieldErrors(
          values({ cardNumber: '3782 822463 10005', cvv: '1234' }),
          rules(),
        ),
      ).toEqual({});
    });
  });

  describe('security code, one error in give-web order', () => {
    it('required, then too short, then too long, then wrong for the card', () => {
      const cvvError = (code: string, number = VISA) =>
        fieldErrors(values({ cardNumber: number, cvv: code }), rules()).cvv;

      expect(cvvError('')).toBe('required');
      expect(cvvError('12')).toBe('minLength');
      expect(cvvError('12', AMEX)).toBe('minLength');
      expect(cvvError('12345')).toBe('maxLength');
      expect(cvvError('12345', AMEX)).toBe('maxLength');
      expect(cvvError('1234')).toBe('cardTypeLength');
      expect(cvvError('123', AMEX)).toBe('cardTypeLength');
      expect(cvvError('123')).toBeUndefined();
      expect(cvvError('1234', AMEX)).toBeUndefined();
    });

    it('checks the code against whatever number is in the box now', () => {
      // A number change re-checks the code: the same code flips with the brand.
      expect(fieldErrors(values({ cvv: '123' }), rules()).cvv).toBeUndefined();
      expect(
        fieldErrors(values({ cardNumber: AMEX, cvv: '123' }), rules()).cvv,
      ).toBe('cardTypeLength');
      expect(
        fieldErrors(values({ cardNumber: AMEX, cvv: '1234' }), rules()).cvv,
      ).toBeUndefined();
      expect(fieldErrors(values({ cvv: '1234' }), rules()).cvv).toBe(
        'cardTypeLength',
      );
    });
  });

  describe('expiry', () => {
    it('a year chosen but no month: the month is required, not expired', () => {
      expect(
        fieldErrors(values({ expiryMonth: '', expiryYear: '2026' }), rules()),
      ).toEqual({ expiryMonth: 'required' });
    });

    it('a month chosen but no year: only the year is required', () => {
      expect(
        fieldErrors(values({ expiryMonth: '01', expiryYear: '' }), rules()),
      ).toEqual({ expiryYear: 'required' });
    });

    it('a past month this year: the month is expired, the year is fine', () => {
      expect(
        fieldErrors(values({ expiryMonth: '05', expiryYear: '2026' }), rules()),
      ).toEqual({ expiryMonth: 'expired' });
    });

    it('this month this year is not expired', () => {
      expect(
        fieldErrors(values({ expiryMonth: '06', expiryYear: '2026' }), rules()),
      ).toEqual({});
    });

    it('changing the year re-checks the month', () => {
      const month = (year: string) =>
        fieldErrors(values({ expiryMonth: '01', expiryYear: year }), rules())
          .expiryMonth;
      expect(month('')).toBeUndefined();
      expect(month('2026')).toBe('expired');
      expect(month('2027')).toBeUndefined();
    });

    it('a past year: the year is expired, and so is the month', () => {
      expect(
        fieldErrors(values({ expiryMonth: '12', expiryYear: '2025' }), rules()),
      ).toEqual({ expiryMonth: 'expired', expiryYear: 'expired' });
    });

    it('in January there is no past month this year', () => {
      jasmine.clock().mockDate(new Date(2027, 0, 1));
      expect(
        fieldErrors(values({ expiryMonth: '01', expiryYear: '2027' }), rules()),
      ).toEqual({});
      expect(
        fieldErrors(values({ expiryMonth: '12', expiryYear: '2026' }), rules()),
      ).toEqual({ expiryMonth: 'expired', expiryYear: 'expired' });
    });
  });

  describe('security code only', () => {
    it('checks only the length, never the card brand', () => {
      const cvvOnly = rules('cvv-only');
      const empty = { cardNumber: '', expiryMonth: '', expiryYear: '' };
      expect(fieldErrors({ ...empty, cvv: '' }, cvvOnly)).toEqual({
        cvv: 'required',
      });
      expect(fieldErrors({ ...empty, cvv: '12' }, cvvOnly)).toEqual({
        cvv: 'minLength',
      });
      expect(fieldErrors({ ...empty, cvv: '12345' }, cvvOnly)).toEqual({
        cvv: 'maxLength',
      });
      expect(fieldErrors({ ...empty, cvv: '123' }, cvvOnly)).toEqual({});
      expect(fieldErrors({ ...empty, cvv: '1234' }, cvvOnly)).toEqual({});
    });
  });

  describe('edit mode', () => {
    it('an empty number keeps the saved card: no number error, the code may stay empty', () => {
      expect(
        fieldErrors(values({ cardNumber: '', cvv: '' }), rules('edit')),
      ).toEqual({});
      expect(
        fieldErrors(
          values({ cardNumber: '', cvv: '' }),
          rules('edit', { cvv: false }),
        ),
      ).toEqual({});
    });

    it('letters in the number box are checked, not taken as keeping the saved card', () => {
      expect(
        fieldErrors(values({ cardNumber: 'abc', cvv: '' }), rules('edit')),
      ).toEqual({ cardNumber: 'minLength', cvv: 'required' });
      expect(
        fieldErrors(
          values({ cardNumber: 'abc', cvv: '' }),
          rules('edit', { cvv: false }),
        ),
      ).toEqual({ cardNumber: 'minLength' });
    });

    it('a typed code is still length-checked when the number is empty', () => {
      expect(
        fieldErrors(values({ cardNumber: '', cvv: '12' }), rules('edit')),
      ).toEqual({ cvv: 'minLength' });
      expect(
        fieldErrors(values({ cardNumber: '', cvv: '12345' }), rules('edit')),
      ).toEqual({ cvv: 'maxLength' });
    });

    it('a new number is checked like full mode, and then the code is required', () => {
      expect(fieldErrors(values({ cvv: '' }), rules('edit'))).toEqual({
        cvv: 'required',
      });
      expect(
        fieldErrors(values({ cardNumber: '4111111111111112' }), rules('edit')),
      ).toEqual({ cardNumber: 'checksum' });
    });

    it('the expiry is still checked', () => {
      expect(
        fieldErrors(
          values({ cardNumber: '', expiryMonth: '', expiryYear: '2025' }),
          rules('edit'),
        ),
      ).toEqual({ expiryMonth: 'required', expiryYear: 'expired' });
    });

    it('a locked number is never checked, whatever is in the box', () => {
      const locked = rules('edit', { numberLocked: true, cvv: false });
      expect(fieldErrors(values({ cardNumber: '4111' }), locked)).toEqual({});
      expect(keepsSavedNumber(values(), locked)).toBe(true);
    });

    it('keepsSavedNumber is true only in edit with an empty or locked number', () => {
      expect(keepsSavedNumber(values({ cardNumber: '' }), rules('edit'))).toBe(
        true,
      );
      expect(
        keepsSavedNumber(values({ cardNumber: '   ' }), rules('edit')),
      ).toBe(true);
      // Letters or dashes are something typed, so the saved card is not kept.
      ['abc', ' - ', 'x'].forEach((typed) =>
        expect(
          keepsSavedNumber(values({ cardNumber: typed }), rules('edit')),
        ).toBe(false),
      );
      expect(keepsSavedNumber(values(), rules('edit'))).toBe(false);
      expect(keepsSavedNumber(values({ cardNumber: '' }), rules('full'))).toBe(
        false,
      );
      expect(
        keepsSavedNumber(
          values({ cardNumber: '' }),
          rules('full', { numberLocked: true }),
        ),
      ).toBe(false);
    });
  });
});
