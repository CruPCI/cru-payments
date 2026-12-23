// Builds the card boxes and reads their values. Card data stays in the inputs; nothing here keeps a copy.
import { card } from '../credit-card/card-rules';
import { stripNonDigits } from '../utils/parsing';
import { brandLogo } from './logos';
import { InitMessage } from './messages';
import { errorText, TEXT } from './text';
import { Field, FieldErrors, FormValues } from './validation';

export interface CardForm {
  values(): FormValues;
  showErrors(errors: FieldErrors, fields: Field[]): void;
  touched(): Field[];
  setBrand(brand: string): void;
  // Empties the CVV box and counts it as not yet touched.
  clearCvv(): void;
  onChange(cb: () => void): void;
}

interface Box {
  field: Field;
  input: HTMLInputElement | HTMLSelectElement;
  error: HTMLElement;
}

const YEARS_SHOWN = 20;

// give-web's creditCardNumber: how each brand's digits are grouped. Lengths come from card-types.ts.
const NUMBER_GROUPS: { [brand: string]: number[] } = {
  'American Express': [4, 6, 5],
  'Diners Club': [4, 6, 4],
};
const DEFAULT_GROUPS = [4, 4, 4, 4];

// The number spaced for its brand and cut to the brand's longest length, or null for an
// unknown brand, which is left as typed.
function groupNumber(typed: string): string | null {
  const lengths = card.info.expectedLengthForType(typed);
  if (!lengths) {
    return null;
  }
  const brand = card.info.type(typed);
  const groups = Object.prototype.hasOwnProperty.call(NUMBER_GROUPS, brand)
    ? NUMBER_GROUPS[brand]
    : DEFAULT_GROUPS;
  const digits = stripNonDigits(typed).slice(0, Math.max(...lengths));
  const parts: string[] = [];
  let start = 0;
  // Past the end of the pattern, groups of 4, so a longer length never drops digits.
  for (let index = 0; start < digits.length; index++) {
    const size = index < groups.length ? groups[index] : 4;
    parts.push(digits.slice(start, start + size));
    start += size;
  }
  return parts.join(' ');
}

// Where the caret goes in value so that the same number of digits sits before it.
function caretAfterDigits(value: string, digitCount: number): number {
  if (digitCount === 0) {
    return 0;
  }
  let seen = 0;
  for (let index = 0; index < value.length; index++) {
    if (value[index] >= '0' && value[index] <= '9') {
      seen++;
      if (seen === digitCount) {
        return index + 1;
      }
    }
  }
  return value.length;
}

// Spaces the number as the donor types and keeps the caret after the same digit.
function spaceNumberOnInput(doc: Document, input: HTMLInputElement): void {
  input.addEventListener('input', () => {
    const typed = input.value;
    const grouped = groupNumber(typed);
    if (grouped === null || grouped === typed) {
      return;
    }
    const caret = input.selectionStart;
    const digitsBeforeCaret =
      caret === null ? null : stripNonDigits(typed.slice(0, caret)).length;
    input.value = grouped;
    if (doc.activeElement === input && digitsBeforeCaret !== null) {
      const position = caretAfterDigits(grouped, digitsBeforeCaret);
      input.setSelectionRange(position, position);
    }
  });
}

// Shows the CVV as dots (stylesheet class) whenever its box isn't focused, like give-web's is-cvv-masked.
function maskCvvWhenNotFocused(input: HTMLInputElement): void {
  input.classList.add('is-cvv-masked');
  input.addEventListener('focus', () =>
    input.classList.remove('is-cvv-masked'),
  );
  input.addEventListener('blur', () => input.classList.add('is-cvv-masked'));
}

function textInput(doc: Document, autocomplete: string): HTMLInputElement {
  const input = doc.createElement('input');
  input.type = 'text';
  input.setAttribute('inputmode', 'numeric');
  input.setAttribute('autocomplete', autocomplete);
  return input;
}

function select(
  doc: Document,
  autocomplete: string,
  options: [string, string][],
): HTMLSelectElement {
  const element = doc.createElement('select');
  element.setAttribute('autocomplete', autocomplete);
  const blank = doc.createElement('option');
  blank.value = '';
  element.appendChild(blank);
  options.forEach(([value, label]) => {
    const option = doc.createElement('option');
    option.value = value;
    option.textContent = label;
    element.appendChild(option);
  });
  element.value = '';
  return element;
}

function addBox(
  doc: Document,
  row: HTMLElement,
  field: Field,
  labelText: string,
  input: HTMLInputElement | HTMLSelectElement,
  optional = false,
): Box {
  const wrapper = doc.createElement('div');
  wrapper.className =
    'card-field card-field-' + field + (optional ? ' card-field-optional' : '');

  input.id = field;
  input.name = field;
  const label = doc.createElement('label');
  label.htmlFor = field;
  label.textContent = labelText;

  const error = doc.createElement('div');
  error.id = field + '-error';
  error.className = 'card-field-error';
  error.setAttribute('role', 'alert');
  error.hidden = true;

  wrapper.appendChild(label);
  wrapper.appendChild(input);
  wrapper.appendChild(error);
  row.appendChild(wrapper);
  return { field, input, error };
}

export function buildForm(
  doc: Document,
  root: HTMLElement,
  init: InitMessage,
): CardForm {
  const strings = TEXT[init.language];
  doc.documentElement.lang = init.language;
  const boxes: Box[] = [];
  const touchedFields: Field[] = [];
  const listeners: (() => void)[] = [];

  while (root.firstChild) {
    root.removeChild(root.firstChild);
  }

  const numberRow = doc.createElement('div');
  numberRow.className = 'card-row';
  const expiryRow = doc.createElement('div');
  expiryRow.className = 'card-row';
  const savedCard = init.mode === 'edit' ? init.savedCard : undefined;
  // Set when the saved year isn't in the list (an expired card): it stays the value until the donor picks one.
  let keptYear: string | null = null;
  // Holds the number input and the brand logo, which sits inside the box on the right.
  let numberWrap: HTMLElement | null = null;
  let shownBrand = '';
  // Covers the number with **** **** **** and its last 4 while it isn't focused, like give-web's
  // maskedNumber. Its text is made from the input's value each time; no other copy is kept.
  let updateNumberMask = (): void => undefined;
  let numberHasError = false;

  if (init.mode !== 'cvv-only') {
    root.appendChild(numberRow);
    root.appendChild(expiryRow);

    const numberInput = textInput(doc, 'cc-number');
    if (savedCard) {
      numberInput.placeholder = '************' + savedCard.lastFour;
      numberInput.disabled = init.numberLocked === true;
    }
    boxes.push(
      addBox(doc, numberRow, 'cardNumber', strings.CARD_NUM_FULL, numberInput),
    );
    const wrap = doc.createElement('div');
    wrap.className = 'card-number-wrap';
    (numberInput.parentNode as HTMLElement).insertBefore(wrap, numberInput);
    wrap.appendChild(numberInput);
    numberWrap = wrap;

    spaceNumberOnInput(doc, numberInput);

    const mask = doc.createElement('span');
    mask.className = 'card-number-mask';
    mask.setAttribute('aria-hidden', 'true');
    mask.hidden = true;
    wrap.appendChild(mask);
    let numberFocused = false;
    updateNumberMask = () => {
      const value = numberInput.value;
      const show = !numberFocused && value.trim() !== '' && !numberHasError;
      numberInput.classList.toggle('is-masked', show);
      mask.textContent = show
        ? '**** **** **** ' + stripNonDigits(value).slice(-4)
        : '';
      mask.hidden = !show;
    };
    numberInput.addEventListener('focus', () => {
      numberFocused = true;
      updateNumberMask();
    });
    numberInput.addEventListener('blur', () => {
      numberFocused = false;
      updateNumberMask();
    });

    const months = strings.MONTHS.map((name, index): [string, string] => {
      const value = (index < 9 ? '0' : '') + String(index + 1);
      return [value, value + ' - ' + name];
    });
    const monthSelect = select(doc, 'cc-exp-month', months);
    boxes.push(
      addBox(doc, expiryRow, 'expiryMonth', strings.EXP_MONTH, monthSelect),
    );

    const thisYear = new Date().getFullYear();
    const years: [string, string][] = [];
    for (let year = thisYear; year < thisYear + YEARS_SHOWN; year++) {
      years.push([String(year), String(year)]);
    }
    const yearSelect = select(doc, 'cc-exp-year', years);
    boxes.push(
      addBox(doc, expiryRow, 'expiryYear', strings.EXP_YEAR, yearSelect),
    );

    if (savedCard) {
      monthSelect.value = savedCard.expiryMonth;
      yearSelect.value = savedCard.expiryYear;
      if (yearSelect.value !== savedCard.expiryYear) {
        yearSelect.value = '';
        keptYear = savedCard.expiryYear;
        const pickYear = () => {
          keptYear = null;
        };
        yearSelect.addEventListener('input', pickYear);
        yearSelect.addEventListener('change', pickYear);
      }
    }
  } else {
    root.appendChild(expiryRow);
  }

  if (init.cvv) {
    const cvvInput = textInput(doc, 'cc-csc');
    maskCvvWhenNotFocused(cvvInput);
    // Like Give, no required mark on the CVV in edit mode, though a new number still requires it.
    const optional = init.mode === 'edit';
    boxes.push(
      addBox(doc, expiryRow, 'cvv', strings.SEC_CODE, cvvInput, optional),
    );
  }

  const boxFor = (field: Field): Box | undefined =>
    boxes.filter((box) => box.field === field)[0];
  const valueOf = (field: Field): string => {
    const box = boxFor(field);
    return box ? box.input.value : '';
  };
  const notify = () => listeners.forEach((listener) => listener());

  boxes.forEach((box) => {
    box.input.addEventListener('input', notify);
    box.input.addEventListener('change', notify);
    box.input.addEventListener('blur', () => {
      if (touchedFields.indexOf(box.field) === -1) {
        touchedFields.push(box.field);
      }
      notify();
    });
  });

  return {
    values: () => ({
      cardNumber: valueOf('cardNumber'),
      expiryMonth: valueOf('expiryMonth'),
      expiryYear: keptYear !== null ? keptYear : valueOf('expiryYear'),
      cvv: valueOf('cvv'),
    }),

    showErrors: (errors, fields) => {
      const cardNumber = valueOf('cardNumber');
      // Like give-web, the mask follows whether the number is valid, shown or not.
      numberHasError = !!errors.cardNumber;
      updateNumberMask();
      boxes.forEach(({ field, input, error }) => {
        const key = fields.indexOf(field) !== -1 ? errors[field] : undefined;
        const text = key ? errorText(field, key, strings, cardNumber) : '';
        if (text) {
          // Only rewrite changed text, so screen readers don't repeat it.
          if (error.textContent !== text) {
            error.textContent = text;
          }
          error.hidden = false;
          input.setAttribute('aria-invalid', 'true');
          input.setAttribute('aria-describedby', error.id);
        } else {
          error.textContent = '';
          error.hidden = true;
          input.removeAttribute('aria-invalid');
          input.removeAttribute('aria-describedby');
        }
      });
    },

    touched: () => touchedFields.slice(),

    setBrand: (brand) => {
      const wrap = numberWrap;
      const next = brand || '';
      if (!wrap || next === shownBrand) {
        return;
      }
      shownBrand = next;
      const old = wrap.querySelector('.card-brand-logo');
      if (old && old.parentNode) {
        old.parentNode.removeChild(old);
      }
      const logo = brandLogo(doc, next);
      if (logo) {
        wrap.appendChild(logo);
      }
    },

    clearCvv: () => {
      const box = boxFor('cvv');
      if (box) {
        box.input.value = '';
        const index = touchedFields.indexOf('cvv');
        if (index !== -1) {
          touchedFields.splice(index, 1);
        }
      }
    },

    onChange: (cb) => {
      listeners.push(cb);
    },
  };
}
