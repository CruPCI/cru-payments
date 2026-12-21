// Builds the card boxes and reads their values. Card data stays in the inputs; nothing here keeps a copy.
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
): Box {
  const wrapper = doc.createElement('div');
  wrapper.className = 'card-field card-field-' + field;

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
    boxes.push(
      addBox(doc, expiryRow, 'cvv', strings.SEC_CODE, textInput(doc, 'cc-csc')),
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
