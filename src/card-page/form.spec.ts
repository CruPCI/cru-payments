import { buildForm, CardForm } from './form';
import { InitMessage, SavedCard } from './messages';

// "Now" in these specs is 16 June 2026.
const TODAY = new Date(2026, 5, 16);
const VISA = '4111111111111111';

function init(extra: Partial<InitMessage> = {}): InitMessage {
  return {
    v: 1,
    type: 'init',
    mode: 'full',
    language: 'en',
    cvv: true,
    env: 'staging',
    deviceId: 'test-device',
    manifest: 'test-manifest',
    ...extra,
  };
}

function edit(
  saved: Partial<SavedCard> = {},
  extra: Partial<InitMessage> = {},
) {
  return init({
    mode: 'edit',
    savedCard: {
      lastFour: '1111',
      expiryMonth: '12',
      expiryYear: '2027',
      ...saved,
    },
    ...extra,
  });
}

describe('card page form', () => {
  let doc: Document;
  let root: HTMLElement;

  beforeEach(() => {
    jasmine.clock().mockDate(TODAY);
    doc = document.implementation.createHTMLDocument('card page');
    root = doc.createElement('main');
    root.id = 'card-page';
    doc.body.appendChild(root);
  });

  afterEach(() => {
    jasmine.clock().uninstall();
  });

  function input(id: string): HTMLInputElement & HTMLSelectElement {
    return doc.getElementById(id) as HTMLInputElement & HTMLSelectElement;
  }

  function labelText(id: string): string {
    const label = doc.querySelector('label[for="' + id + '"]');
    return label ? (label.textContent as string) : '';
  }

  function optionTexts(id: string): string[] {
    return Array.prototype.map.call(
      input(id).options,
      (o: HTMLOptionElement) => o.textContent,
    ) as string[];
  }

  function errorOf(id: string): HTMLElement {
    return doc.getElementById(id + '-error') as HTMLElement;
  }

  function fire(el: Element, type: string): void {
    el.dispatchEvent(new Event(type, { bubbles: type !== 'blur' }));
  }

  describe('full mode', () => {
    let form: CardForm;

    beforeEach(() => {
      root.textContent = 'old content';
      form = buildForm(doc, root, init());
    });

    it('replaces what was in #card-page with four labeled boxes', () => {
      expect(root.textContent).not.toContain('old content');
      expect(
        Array.prototype.map.call(
          root.querySelectorAll('input, select'),
          (el: Element) => el.id,
        ),
      ).toEqual(['cardNumber', 'expiryMonth', 'expiryYear', 'cvv']);
      expect(labelText('cardNumber')).toBe('Card Number');
      expect(labelText('expiryMonth')).toBe('Exp. Month');
      expect(labelText('expiryYear')).toBe('Exp. Year');
      expect(labelText('cvv')).toBe('Security Code');
      expect(doc.documentElement.lang).toBe('en');
    });

    it('carries the autofill hints and number keyboards', () => {
      expect(input('cardNumber').getAttribute('autocomplete')).toBe(
        'cc-number',
      );
      expect(input('expiryMonth').getAttribute('autocomplete')).toBe(
        'cc-exp-month',
      );
      expect(input('expiryYear').getAttribute('autocomplete')).toBe(
        'cc-exp-year',
      );
      expect(input('cvv').getAttribute('autocomplete')).toBe('cc-csc');
      expect(input('cardNumber').getAttribute('inputmode')).toBe('numeric');
      expect(input('cvv').getAttribute('inputmode')).toBe('numeric');
      expect(input('cardNumber').type).toBe('text');
      expect(input('cvv').type).toBe('text');
    });

    it('lists the months as "01 - January" and so on, after a blank choice', () => {
      expect(optionTexts('expiryMonth')).toEqual([
        '',
        '01 - January',
        '02 - February',
        '03 - March',
        '04 - April',
        '05 - May',
        '06 - June',
        '07 - July',
        '08 - August',
        '09 - September',
        '10 - October',
        '11 - November',
        '12 - December',
      ]);
      expect(
        Array.prototype.map.call(
          input('expiryMonth').options,
          (o: HTMLOptionElement) => o.value,
        ),
      ).toEqual([
        '',
        '01',
        '02',
        '03',
        '04',
        '05',
        '06',
        '07',
        '08',
        '09',
        '10',
        '11',
        '12',
      ]);
    });

    it('lists this year and the next 19 years, after a blank choice', () => {
      const years = optionTexts('expiryYear');
      expect(years.length).toBe(21);
      expect(years[0]).toBe('');
      expect(years[1]).toBe('2026');
      expect(years[20]).toBe('2045');
    });

    it('starts empty, with no errors shown and nothing touched', () => {
      expect(form.values()).toEqual({
        cardNumber: '',
        expiryMonth: '',
        expiryYear: '',
        cvv: '',
      });
      expect(form.touched()).toEqual([]);
      ['cardNumber', 'expiryMonth', 'expiryYear', 'cvv'].forEach((id) => {
        expect(errorOf(id).hidden).toBe(true);
        expect(errorOf(id).textContent).toBe('');
        expect(input(id).hasAttribute('aria-invalid')).toBe(false);
      });
    });

    it('reads the values as typed', () => {
      input('cardNumber').value = '4111 1111 1111 1111';
      input('expiryMonth').value = '05';
      input('expiryYear').value = '2030';
      input('cvv').value = '123';
      expect(form.values()).toEqual({
        cardNumber: '4111 1111 1111 1111',
        expiryMonth: '05',
        expiryYear: '2030',
        cvv: '123',
      });
    });

    it('counts a box as touched when the donor leaves it, once', () => {
      fire(input('cvv'), 'input');
      expect(form.touched()).toEqual([]);
      fire(input('cvv'), 'blur');
      fire(input('cardNumber'), 'blur');
      fire(input('cvv'), 'blur');
      expect(form.touched()).toEqual(['cvv', 'cardNumber']);
    });

    it('tells its listeners about every input, change and leave', () => {
      const listener = jasmine.createSpy('listener');
      form.onChange(listener);
      fire(input('cardNumber'), 'input');
      fire(input('expiryMonth'), 'change');
      fire(input('cvv'), 'blur');
      expect(listener).toHaveBeenCalledTimes(3);
    });

    it('shows an error only for the boxes it is told to, and marks them', () => {
      input('cardNumber').value = '4111111111111112';
      form.showErrors({ cardNumber: 'checksum', cvv: 'required' }, [
        'cardNumber',
      ]);

      expect(errorOf('cardNumber').hidden).toBe(false);
      expect(errorOf('cardNumber').textContent).toBe(
        'This card number is invalid. At least one digit was entered incorrectly.',
      );
      expect(errorOf('cardNumber').getAttribute('role')).toBe('alert');
      expect(input('cardNumber').getAttribute('aria-invalid')).toBe('true');
      expect(input('cardNumber').getAttribute('aria-describedby')).toBe(
        'cardNumber-error',
      );

      expect(errorOf('cvv').hidden).toBe(true);
      expect(errorOf('cvv').textContent).toBe('');
      expect(input('cvv').hasAttribute('aria-invalid')).toBe(false);
    });

    it('clears an error once it is gone', () => {
      form.showErrors({ cvv: 'required' }, ['cvv']);
      form.showErrors({}, ['cvv']);
      expect(errorOf('cvv').hidden).toBe(true);
      expect(errorOf('cvv').textContent).toBe('');
      expect(input('cvv').hasAttribute('aria-invalid')).toBe(false);
      expect(input('cvv').hasAttribute('aria-describedby')).toBe(false);
    });

    it('picks the CVV location message from the number in the box', () => {
      input('cardNumber').value = '3782 822463 10005';
      form.showErrors({ cvv: 'cardTypeLength' }, ['cvv']);
      expect(errorOf('cvv').textContent).toBe('4 digit code on front of card');

      input('cardNumber').value = VISA;
      form.showErrors({ cvv: 'cardTypeLength' }, ['cvv']);
      expect(errorOf('cvv').textContent).toBe('3 digit code on back of card');
    });

    it('does not rewrite an error that has not changed, so it is not read twice', () => {
      form.showErrors({ cvv: 'required' }, ['cvv']);
      const text = errorOf('cvv').firstChild;
      form.showErrors({ cvv: 'required' }, ['cvv']);
      expect(errorOf('cvv').firstChild).toBe(text);
    });

    it('shows one brand logo inside the number box, swaps it and removes it', () => {
      const logos = () => root.querySelectorAll('svg');
      const wrap = input('cardNumber').parentElement as HTMLElement;

      form.setBrand('Visa');
      expect(logos().length).toBe(1);
      expect(wrap.contains(logos()[0])).toBe(true);
      expect((logos()[0].querySelector('title') as Element).textContent).toBe(
        'Visa',
      );

      form.setBrand('Visa');
      expect(logos().length).toBe(1);

      form.setBrand('American Express');
      expect(logos().length).toBe(1);
      expect((logos()[0].querySelector('title') as Element).textContent).toBe(
        'American Express',
      );

      form.setBrand('');
      expect(logos().length).toBe(0);
    });

    it('empties the security code box and nothing else', () => {
      input('cardNumber').value = VISA;
      input('cvv').value = '123';
      form.clearCvv();
      expect(input('cvv').value).toBe('');
      expect(input('cardNumber').value).toBe(VISA);
    });
  });

  it('has no security code box when it is turned off', () => {
    const form = buildForm(doc, root, init({ cvv: false }));
    expect(input('cvv')).toBeNull();
    expect(root.querySelectorAll('input, select').length).toBe(3);
    expect(form.values().cvv).toBe('');
    expect(() => form.clearCvv()).not.toThrow();
  });

  it('shows only the security code box in security code only mode', () => {
    const form = buildForm(doc, root, init({ mode: 'cvv-only' }));
    expect(
      Array.prototype.map.call(
        root.querySelectorAll('input, select'),
        (el: Element) => el.id,
      ),
    ).toEqual(['cvv']);
    expect(() => form.setBrand('Visa')).not.toThrow();
    expect(root.querySelectorAll('svg').length).toBe(0);
  });

  it("uses give-web's Spanish labels, months and errors in Spanish", () => {
    const form = buildForm(doc, root, init({ language: 'es' }));
    expect(doc.documentElement.lang).toBe('es');
    expect(labelText('cardNumber')).toBe('Número de tarjeta');
    expect(labelText('expiryMonth')).toBe('Mes de expiración');
    expect(labelText('expiryYear')).toBe('Año de expiración');
    expect(labelText('cvv')).toBe('Código de seguridad');
    expect(optionTexts('expiryMonth')[9]).toBe('09 - Septiembre');
    form.showErrors({ cardNumber: 'required' }, ['cardNumber']);
    expect(errorOf('cardNumber').textContent).toBe(
      'Debes ingresar un número de tarjeta',
    );
  });

  describe('edit mode', () => {
    it('starts with an empty number, a hint ending in the last four, and the saved expiry', () => {
      const form = buildForm(
        doc,
        root,
        edit({ lastFour: '4242', expiryMonth: '03' }),
      );
      expect(input('cardNumber').value).toBe('');
      expect(input('cardNumber').placeholder).toBe('************4242');
      expect(input('cardNumber').disabled).toBe(false);
      expect(input('expiryMonth').value).toBe('03');
      expect(input('expiryYear').value).toBe('2027');
      expect(form.values()).toEqual({
        cardNumber: '',
        expiryMonth: '03',
        expiryYear: '2027',
        cvv: '',
      });
    });

    it('locks the number box when told to', () => {
      buildForm(doc, root, edit({}, { numberLocked: true }));
      expect(input('cardNumber').disabled).toBe(true);
    });

    it('an expired saved year shows blank but stays the value until the donor picks a year', () => {
      const form = buildForm(doc, root, edit({ expiryYear: '2024' }));
      expect(input('expiryYear').value).toBe('');
      expect(optionTexts('expiryYear')).not.toContain('2024');
      expect(form.values().expiryYear).toBe('2024');

      // Something other than the year changing keeps it.
      fire(input('expiryMonth'), 'change');
      expect(form.values().expiryYear).toBe('2024');

      input('expiryYear').value = '2028';
      fire(input('expiryYear'), 'change');
      expect(form.values().expiryYear).toBe('2028');

      // Picking the blank choice afterwards means no year, not the old one.
      input('expiryYear').value = '';
      fire(input('expiryYear'), 'change');
      expect(form.values().expiryYear).toBe('');
    });

    it('a saved year in the list is just selected', () => {
      const form = buildForm(doc, root, edit({ expiryYear: '2026' }));
      expect(input('expiryYear').value).toBe('2026');
      input('expiryYear').value = '';
      fire(input('expiryYear'), 'change');
      expect(form.values().expiryYear).toBe('');
    });

    it('ignores savedCard outside edit mode', () => {
      buildForm(
        doc,
        root,
        init({
          savedCard: {
            lastFour: '1111',
            expiryMonth: '12',
            expiryYear: '2027',
          },
        }),
      );
      expect(input('cardNumber').placeholder).toBe('');
      expect(input('expiryMonth').value).toBe('');
    });
  });

  it('hides with the hidden attribute and writes no inline styles', () => {
    const form = buildForm(doc, root, init());
    form.showErrors({ cvv: 'required' }, ['cvv']);
    form.setBrand('Visa');
    expect(root.querySelectorAll('[style]').length).toBe(0);
    expect(root.querySelectorAll('style, script, img, link').length).toBe(0);
  });
});
