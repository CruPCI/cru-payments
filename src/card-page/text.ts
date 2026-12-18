// Every string the page shows, copied verbatim from give-web src/common/app.config.js.
import { card } from '../credit-card/credit-card';
import { ErrorKey, Field } from './validation';

export interface Strings {
  CARD_NUM_FULL: string;
  EXP_MONTH: string;
  EXP_YEAR: string;
  SEC_CODE: string;
  MONTHS: string[];
  CARD_NUM_ERROR: string;
  MIN_LENGTH_CARD_NUM_ERROR: string;
  MAX_LENGTH_CARD_NUM_ERROR: string;
  CARD_TYPE_ERROR: string;
  INVALID_TYPE_ERROR: string;
  INVALID_CARD_NUM_ERROR: string;
  CARD_EXP_MONTH_ERROR: string;
  CARD_EXPIRED_ERROR: string;
  CARD_EXP_YEAR_ERROR: string;
  CARD_SEC_CODE_ERROR: string;
  MIN_LENGTH_CARD_SEC_CODE: string;
  MAX_LENGTH_CARD_SEC_CODE: string;
  LOCATION_OF_CODE_AMEX: string;
  LOCATION_OF_CODE_OTHER: string;
}

const en: Strings = {
  CARD_NUM_FULL: 'Card Number',
  EXP_MONTH: 'Exp. Month',
  EXP_YEAR: 'Exp. Year',
  SEC_CODE: 'Security Code',
  MONTHS: [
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
  ],
  CARD_NUM_ERROR: 'You must enter a card number',
  MIN_LENGTH_CARD_NUM_ERROR: 'This card number must contain at least 13 digits',
  MAX_LENGTH_CARD_NUM_ERROR:
    'This card number cannot contain more than 16 digits',
  CARD_TYPE_ERROR: 'This card type is not recognized',
  INVALID_TYPE_ERROR:
    'This is an invalid {{cardtype}} number. It should have {{carddigits}} digits.',
  INVALID_CARD_NUM_ERROR:
    'This card number is invalid. At least one digit was entered incorrectly.',
  CARD_EXP_MONTH_ERROR: 'You must choose an expiration month',
  CARD_EXPIRED_ERROR:
    'Your credit card is expired or you selected the wrong month or year',
  CARD_EXP_YEAR_ERROR: 'You must choose an expiration year',
  CARD_SEC_CODE_ERROR: 'You must enter the security code',
  MIN_LENGTH_CARD_SEC_CODE: 'The security code must be at least 3 digits',
  MAX_LENGTH_CARD_SEC_CODE: 'The security code cannot be more than 4 digits',
  LOCATION_OF_CODE_AMEX: '4 digit code on front of card',
  LOCATION_OF_CODE_OTHER: '3 digit code on back of card',
};

export const TEXT: { en: Strings } = { en };

// Fills give-web's {{cardtype}} and {{carddigits}} the way creditCardForm.tpl.html does.
function invalidTypeText(strings: Strings, cardNumber: string): string {
  const lengths = card.info.expectedLengthForType(cardNumber) || [];
  return strings.INVALID_TYPE_ERROR.replace(
    '{{cardtype}}',
    card.info.type(cardNumber),
  ).replace('{{carddigits}}', lengths.join(' or '));
}

export function errorText(
  field: Field,
  key: ErrorKey,
  strings: Strings,
  cardNumber: string,
): string {
  switch (field) {
    case 'cardNumber':
      switch (key) {
        case 'required':
          return strings.CARD_NUM_ERROR;
        case 'minLength':
          return strings.MIN_LENGTH_CARD_NUM_ERROR;
        case 'maxLength':
          return strings.MAX_LENGTH_CARD_NUM_ERROR;
        case 'knownType':
          return strings.CARD_TYPE_ERROR;
        case 'typeLength':
          return invalidTypeText(strings, cardNumber);
        case 'checksum':
          return strings.INVALID_CARD_NUM_ERROR;
      }
      break;
    case 'expiryMonth':
      return key === 'required'
        ? strings.CARD_EXP_MONTH_ERROR
        : strings.CARD_EXPIRED_ERROR;
    case 'expiryYear':
      return key === 'required'
        ? strings.CARD_EXP_YEAR_ERROR
        : strings.CARD_EXPIRED_ERROR;
    case 'cvv':
      switch (key) {
        case 'required':
          return strings.CARD_SEC_CODE_ERROR;
        case 'minLength':
          return strings.MIN_LENGTH_CARD_SEC_CODE;
        case 'maxLength':
          return strings.MAX_LENGTH_CARD_SEC_CODE;
        case 'cardTypeLength':
          return card.info.type(cardNumber) === 'American Express'
            ? strings.LOCATION_OF_CODE_AMEX
            : strings.LOCATION_OF_CODE_OTHER;
      }
      break;
  }
  return '';
}
