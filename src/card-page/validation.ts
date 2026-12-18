import { card, cvv, expiryDate } from '../credit-card/credit-card';
import { cleanInput } from '../utils/parsing';
import { Mode } from './messages';

export type Field = 'cardNumber' | 'expiryMonth' | 'expiryYear' | 'cvv';
export type ErrorKey =
  | 'required'
  | 'minLength'
  | 'maxLength'
  | 'knownType'
  | 'typeLength'
  | 'checksum'
  | 'cardTypeLength'
  | 'expired';

export interface FormValues {
  cardNumber: string;
  expiryMonth: string;
  expiryYear: string;
  cvv: string;
}

export interface FormRules {
  mode: Mode;
  cvv: boolean;
  numberLocked: boolean;
}

export type FieldErrors = Partial<Record<Field, ErrorKey>>;

export const FIELDS: Field[] = [
  'cardNumber',
  'expiryMonth',
  'expiryYear',
  'cvv',
];

// Each check returns the first failing key in give-web's ng-messages order, or null.

function cardNumberError(number: string): ErrorKey | null {
  if (!number) {
    return 'required';
  }
  if (!card.validate.minLength(number)) {
    return 'minLength';
  }
  if (!card.validate.maxLength(number)) {
    return 'maxLength';
  }
  if (!card.validate.knownType(number)) {
    return 'knownType';
  }
  if (!card.validate.typeLength(number)) {
    return 'typeLength';
  }
  if (!card.validate.checksum(number)) {
    return 'checksum';
  }
  return null;
}

function cvvError(code: string, number: string): ErrorKey | null {
  if (!code) {
    return 'required';
  }
  if (!cvv.validate.minLength(code)) {
    return 'minLength';
  }
  if (!cvv.validate.maxLength(code)) {
    return 'maxLength';
  }
  if (!cvv.validate.cardTypeLength(code, card.info.type(number))) {
    return 'cardTypeLength';
  }
  return null;
}

function monthError(month: string, year: string): ErrorKey | null {
  if (!month) {
    return 'required';
  }
  // Like give-web, the month can only be expired once a year is chosen.
  if (year && !expiryDate.validate.month(month, year)) {
    return 'expired';
  }
  return null;
}

function yearError(year: string): ErrorKey | null {
  if (!year) {
    return 'required';
  }
  if (!expiryDate.validate.year(year)) {
    return 'expired';
  }
  return null;
}

export function fieldErrors(values: FormValues, rules: FormRules): FieldErrors {
  const errors: FieldErrors = {};
  const number = cleanInput(values.cardNumber);
  const month = values.expiryMonth.trim();
  const year = values.expiryYear.trim();

  const found: [Field, ErrorKey | null][] = [
    ['cardNumber', cardNumberError(number)],
    ['expiryMonth', monthError(month, year)],
    ['expiryYear', yearError(year)],
  ];
  if (rules.cvv) {
    found.push(['cvv', cvvError(cleanInput(values.cvv), number)]);
  }

  found.forEach(([field, key]) => {
    if (key) {
      errors[field] = key;
    }
  });
  return errors;
}
