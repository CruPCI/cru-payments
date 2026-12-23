// The card, CVV and expiry rules the card page uses, in the same shapes as
// credit-card.ts. The page imports these instead of credit-card.ts, which also
// exports the app-side card fields helper, so the helper stays out of this bundle.
import * as cardNumberModule from '../credit-card/card-number/card-number';
import {
  validateAll as cvvValidateAll,
  validateCardTypeLength as cvvValidateCardTypeLength,
  validateMaxLength as cvvValidateMaxLength,
  validateMinLength as cvvValidateMinLength,
} from '../credit-card/cvv/cvv';
import {
  validateMonth,
  validateYear,
} from '../credit-card/expiry-date/expiry-date';

export const card = {
  validate: {
    minLength: cardNumberModule.validateMinLength,
    maxLength: cardNumberModule.validateMaxLength,
    knownType: cardNumberModule.validateKnownType,
    typeLength: cardNumberModule.validateTypeLength,
    checksum: cardNumberModule.validateChecksum,
    all: cardNumberModule.validateAll,
  },
  info: {
    type: cardNumberModule.getCardType,
    expectedLengthForType: cardNumberModule.expectedLengthForType,
  },
};

export const cvv = {
  validate: {
    minLength: cvvValidateMinLength,
    maxLength: cvvValidateMaxLength,
    cardTypeLength: cvvValidateCardTypeLength,
    all: cvvValidateAll,
  },
};

export const expiryDate = {
  validate: {
    month: validateMonth,
    year: validateYear,
  },
};

// The same check credit-card.ts's encrypt runs before it calls TSYS.
export function validate(
  cardNumber: string | number,
  cvvInput: string | number,
  month: string | number,
  year: string | number,
): boolean {
  return (
    card.validate.all(cardNumber) &&
    cvv.validate.all(cvvInput, card.info.type(cardNumber)) &&
    validateMonth(month, year)
  );
}
