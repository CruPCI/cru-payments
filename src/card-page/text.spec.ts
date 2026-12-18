import { errorText, Strings, TEXT } from './text';
import { ErrorKey, Field } from './validation';

// Copied by hand from give-web src/common/app.config.js, English then Spanish.
const GIVE: { [key: string]: [string, string] } = {
  CARD_NUM_FULL: ['Card Number', 'Número de tarjeta'],
  EXP_MONTH: ['Exp. Month', 'Mes de expiración'],
  EXP_YEAR: ['Exp. Year', 'Año de expiración'],
  SEC_CODE: ['Security Code', 'Código de seguridad'],
  CARD_NUM_ERROR: [
    'You must enter a card number',
    'Debes ingresar un número de tarjeta',
  ],
  MIN_LENGTH_CARD_NUM_ERROR: [
    'This card number must contain at least 13 digits',
    'Este número de tarjeta debe contener al menos 13 dígitos',
  ],
  MAX_LENGTH_CARD_NUM_ERROR: [
    'This card number cannot contain more than 16 digits',
    'Este número de tarjeta no puede contener más de 16 dígitos.',
  ],
  CARD_TYPE_ERROR: [
    'This card type is not recognized',
    'Este tipo de tarjeta no se reconoce',
  ],
  INVALID_TYPE_ERROR: [
    'This is an invalid {{cardtype}} number. It should have {{carddigits}} digits.',
    'Este es un número no válido {{cardtype}}. Debe tener {{carddigits}} dígitos.',
  ],
  INVALID_CARD_NUM_ERROR: [
    'This card number is invalid. At least one digit was entered incorrectly.',
    'Este número de tarjeta no es válido. Al menos un dígito se ingresó incorrectamente.',
  ],
  CARD_EXP_MONTH_ERROR: [
    'You must choose an expiration month',
    'Debes elegir un mes de vencimiento',
  ],
  CARD_EXPIRED_ERROR: [
    'Your credit card is expired or you selected the wrong month or year',
    'Su tarjeta de crédito ha caducado o seleccionó el mes o año incorrecto',
  ],
  CARD_EXP_YEAR_ERROR: [
    'You must choose an expiration year',
    'Debes elegir un año de vencimiento',
  ],
  CARD_SEC_CODE_ERROR: [
    'You must enter the security code',
    'Debes ingresar el código de seguridad',
  ],
  MIN_LENGTH_CARD_SEC_CODE: [
    'The security code must be at least 3 digits',
    'El código de seguridad debe tener al menos 3 dígitos.',
  ],
  MAX_LENGTH_CARD_SEC_CODE: [
    'The security code cannot be more than 4 digits',
    'El código de seguridad no puede tener más de 4 dígitos.',
  ],
  LOCATION_OF_CODE_AMEX: [
    '4 digit code on front of card',
    'Código de 4 dígitos en el frente de la tarjeta',
  ],
  LOCATION_OF_CODE_OTHER: [
    '3 digit code on back of card',
    'Código de 3 dígitos en el reverso de la tarjeta',
  ],
};

const MONTHS_EN = [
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
];
const MONTHS_ES = [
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
];

const VISA = '4111111111111111';
const AMEX = '378282246310005';

describe('card page text', () => {
  it("has exactly give-web's English and Spanish strings", () => {
    const keys = Object.keys(GIVE);
    keys.forEach((key) => {
      expect(TEXT.en[key as keyof Strings]).toBe(GIVE[key][0], key);
      expect(TEXT.es[key as keyof Strings]).toBe(GIVE[key][1], key);
    });
    expect(Object.keys(TEXT.en).sort()).toEqual(keys.concat('MONTHS').sort());
    expect(Object.keys(TEXT.es).sort()).toEqual(keys.concat('MONTHS').sort());
  });

  it("has give-web's month names", () => {
    expect(TEXT.en.MONTHS).toEqual(MONTHS_EN);
    expect(TEXT.es.MONTHS).toEqual(MONTHS_ES);
  });

  describe('errorText', () => {
    const table: [Field, ErrorKey, keyof Strings, string][] = [
      ['cardNumber', 'required', 'CARD_NUM_ERROR', ''],
      ['cardNumber', 'minLength', 'MIN_LENGTH_CARD_NUM_ERROR', '4111'],
      ['cardNumber', 'maxLength', 'MAX_LENGTH_CARD_NUM_ERROR', VISA + '1111'],
      ['cardNumber', 'knownType', 'CARD_TYPE_ERROR', '9111111111111111'],
      ['cardNumber', 'checksum', 'INVALID_CARD_NUM_ERROR', '4111111111111112'],
      ['expiryMonth', 'required', 'CARD_EXP_MONTH_ERROR', VISA],
      ['expiryMonth', 'expired', 'CARD_EXPIRED_ERROR', VISA],
      ['expiryYear', 'required', 'CARD_EXP_YEAR_ERROR', VISA],
      ['expiryYear', 'expired', 'CARD_EXPIRED_ERROR', VISA],
      ['cvv', 'required', 'CARD_SEC_CODE_ERROR', VISA],
      ['cvv', 'minLength', 'MIN_LENGTH_CARD_SEC_CODE', VISA],
      ['cvv', 'maxLength', 'MAX_LENGTH_CARD_SEC_CODE', VISA],
      ['cvv', 'cardTypeLength', 'LOCATION_OF_CODE_OTHER', VISA],
      ['cvv', 'cardTypeLength', 'LOCATION_OF_CODE_AMEX', AMEX],
      ['cvv', 'cardTypeLength', 'LOCATION_OF_CODE_AMEX', '3782 822463 10005'],
    ];

    table.forEach(([field, key, stringKey, number]) => {
      it(`${field} ${key} shows ${stringKey} in both languages`, () => {
        expect(errorText(field, key, TEXT.en, number)).toBe(
          TEXT.en[stringKey] as string,
        );
        expect(errorText(field, key, TEXT.es, number)).toBe(
          TEXT.es[stringKey] as string,
        );
      });
    });

    it('fills in the card type and its lengths for the wrong length, as give-web does', () => {
      expect(
        errorText('cardNumber', 'typeLength', TEXT.en, '41111111111111'),
      ).toBe('This is an invalid Visa number. It should have 13 or 16 digits.');
      expect(
        errorText('cardNumber', 'typeLength', TEXT.en, '3782 8224 6310 0051'),
      ).toBe(
        'This is an invalid American Express number. It should have 15 digits.',
      );
      expect(
        errorText('cardNumber', 'typeLength', TEXT.es, '41111111111111'),
      ).toBe('Este es un número no válido Visa. Debe tener 13 or 16 dígitos.');
    });

    it('never shows the digits typed', () => {
      const typed = '41111111111111';
      expect(
        errorText('cardNumber', 'typeLength', TEXT.en, typed),
      ).not.toContain(typed);
      expect(
        errorText('cardNumber', 'typeLength', TEXT.en, typed),
      ).not.toContain('{{');
    });

    it('shows nothing for a key a box does not have', () => {
      expect(errorText('cardNumber', 'expired', TEXT.en, VISA)).toBe('');
      expect(errorText('cardNumber', 'cardTypeLength', TEXT.en, VISA)).toBe('');
      expect(errorText('cvv', 'checksum', TEXT.en, VISA)).toBe('');
    });
  });
});
