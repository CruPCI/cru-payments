import { card, cvv, expiryDate } from '../credit-card/credit-card';
import { cleanInput } from '../utils/parsing';
import { InitMessage, Mode } from './messages';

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

// The rules the boxes are checked by, from the app's start message.
export function rulesFor(init: InitMessage): FormRules {
  return {
    mode: init.mode,
    cvv: init.cvv,
    numberLocked: init.numberLocked === true,
  };
}

export const FIELDS: Field[] = [
  'cardNumber',
  'expiryMonth',
  'expiryYear',
  'cvv',
];

// Each check returns the first failing key in give-web's ng-messages order, or null.

// The box is empty only when nothing but spaces is in it. Letters are not empty:
// they fail minLength next, as in give-web.
function isEmpty(value: string): boolean {
  return value.trim() === '';
}

// Takes the box's value as typed, so letters are not mistaken for an empty box.
function cardNumberError(typed: string): ErrorKey | null {
  if (isEmpty(typed)) {
    return 'required';
  }
  const number = cleanInput(typed);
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

function cvvLengthError(code: string): ErrorKey | null {
  if (!code) {
    return 'required';
  }
  if (!cvv.validate.minLength(code)) {
    return 'minLength';
  }
  if (!cvv.validate.maxLength(code)) {
    return 'maxLength';
  }
  return null;
}

function cvvError(code: string, number: string): ErrorKey | null {
  const lengthError = cvvLengthError(code);
  if (lengthError) {
    return lengthError;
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

// Edit mode keeps the saved card when the number box is empty (or locked).
export function keepsSavedNumber(
  values: FormValues,
  rules: FormRules,
): boolean {
  return (
    rules.mode === 'edit' && (rules.numberLocked || isEmpty(values.cardNumber))
  );
}

export function fieldErrors(values: FormValues, rules: FormRules): FieldErrors {
  const errors: FieldErrors = {};
  const code = cleanInput(values.cvv);

  if (rules.mode === 'cvv-only') {
    // Like give-web's saved-card checkout: length only, no card brand to check against.
    const key = cvvLengthError(code);
    if (key) {
      errors.cvv = key;
    }
    return errors;
  }

  const keepNumber = keepsSavedNumber(values, rules);
  const number = keepNumber ? '' : cleanInput(values.cardNumber);
  const month = values.expiryMonth.trim();
  const year = values.expiryYear.trim();

  const found: [Field, ErrorKey | null][] = [
    ['cardNumber', keepNumber ? null : cardNumberError(values.cardNumber)],
    ['expiryMonth', monthError(month, year)],
    ['expiryYear', yearError(year)],
  ];
  if (rules.cvv) {
    // In edit with no new number, the CVV may stay empty, but a typed one is still checked.
    const skipCvv = keepNumber && code === '';
    found.push(['cvv', skipCvv ? null : cvvError(code, number)]);
  }

  found.forEach(([field, key]) => {
    if (key) {
      errors[field] = key;
    }
  });
  return errors;
}
