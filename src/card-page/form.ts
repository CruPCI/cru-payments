// Builds the card boxes and reads their values. Card data stays in the inputs; nothing here keeps a copy.
import { InitMessage } from './messages';
import { errorText, TEXT } from './text';
import { Field, FieldErrors, FormValues } from './validation';

export interface CardForm {
  values(): FormValues;
  showErrors(errors: FieldErrors, fields: Field[]): void;
  touched(): Field[];
  setBrand(brand: string): void;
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
  const strings = TEXT.en;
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
  root.appendChild(numberRow);
  root.appendChild(expiryRow);

  boxes.push(
    addBox(
      doc,
      numberRow,
      'cardNumber',
      strings.CARD_NUM_FULL,
      textInput(doc, 'cc-number'),
    ),
  );

  const months = strings.MONTHS.map((name, index): [string, string] => {
    const value = (index < 9 ? '0' : '') + String(index + 1);
    return [value, value + ' - ' + name];
  });
  boxes.push(
    addBox(
      doc,
      expiryRow,
      'expiryMonth',
      strings.EXP_MONTH,
      select(doc, 'cc-exp-month', months),
    ),
  );

  const thisYear = new Date().getFullYear();
  const years: [string, string][] = [];
  for (let year = thisYear; year < thisYear + YEARS_SHOWN; year++) {
    years.push([String(year), String(year)]);
  }
  boxes.push(
    addBox(
      doc,
      expiryRow,
      'expiryYear',
      strings.EXP_YEAR,
      select(doc, 'cc-exp-year', years),
    ),
  );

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
      expiryYear: valueOf('expiryYear'),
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

    setBrand: () => {
      // The brand logo is added with the page's look.
    },

    clearCvv: () => {
      const box = boxFor('cvv');
      if (box) {
        box.input.value = '';
      }
    },

    onChange: (cb) => {
      listeners.push(cb);
    },
  };
}
