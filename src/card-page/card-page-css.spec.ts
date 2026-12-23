import { buildForm } from './form';
import { InitMessage } from './messages';

// The real card-page.css. karma-typescript bundles a non-script require as its text.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const CARD_PAGE_CSS: string = require('./public/card-page.css');

// "Now" in these specs is 16 June 2026.
const TODAY = new Date(2026, 5, 16);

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

function edit(extra: Partial<InitMessage> = {}): InitMessage {
  return init({
    mode: 'edit',
    savedCard: { lastFour: '1111', expiryMonth: '12', expiryYear: '2027' },
    ...extra,
  });
}

describe("card page styles: Give's required mark", () => {
  let frame: HTMLIFrameElement;
  let doc: Document;
  let root: HTMLElement;

  beforeEach(() => {
    jasmine.clock().mockDate(TODAY);
    // A real frame, so the styles are applied and getComputedStyle sees them.
    frame = document.createElement('iframe');
    frame.width = '600';
    frame.height = '400';
    document.body.appendChild(frame);
    doc = frame.contentDocument as Document;
    doc.open();
    doc.write('<!doctype html><html><head></head><body></body></html>');
    doc.close();
    const style = doc.createElement('style');
    style.textContent = CARD_PAGE_CSS;
    doc.head.appendChild(style);
    root = doc.createElement('main');
    root.id = 'card-page';
    doc.body.appendChild(root);
  });

  afterEach(() => {
    document.body.removeChild(frame);
    jasmine.clock().uninstall();
  });

  function labels(): HTMLLabelElement[] {
    return Array.prototype.slice.call(
      root.querySelectorAll('.card-field label'),
    ) as HTMLLabelElement[];
  }

  // Checks the label of each field named, and that there are no other labels.
  // true: Give's star; false: no mark at all.
  function expectStars(expected: { [field: string]: boolean }): void {
    const found = labels();
    expect(found.map((label) => label.htmlFor).sort()).toEqual(
      Object.keys(expected).sort(),
    );
    found.forEach((label) => {
      const after = (frame.contentWindow as Window).getComputedStyle(
        label,
        '::after',
      );
      // The label's `for` goes along with each value, so a failure names the field.
      if (!expected[label.htmlFor]) {
        expect([label.htmlFor, after.content]).toEqual([label.htmlFor, 'none']);
        return;
      }
      // `'*' / ''`: a visible star with empty alt text, so screen readers skip it.
      expect([label.htmlFor, after.content]).toEqual([
        label.htmlFor,
        '"*" / ""',
      ]);
      expect([label.htmlFor, after.marginLeft]).toEqual([label.htmlFor, '6px']);
      expect([label.htmlFor, after.display]).toEqual([
        label.htmlFor,
        'inline-block',
      ]);
    });
  }

  it('puts a star after every label in full mode', () => {
    buildForm(doc, root, init());
    expectStars({
      cardNumber: true,
      expiryMonth: true,
      expiryYear: true,
      cvv: true,
    });
  });

  it('puts a star after the CVV label in cvv-only mode', () => {
    buildForm(doc, root, init({ mode: 'cvv-only' }));
    expectStars({ cvv: true });
  });

  // Like Give (give-web's credit-card-cvv), the CVV may stay empty when editing a saved card,
  // so only its label has no mark there.
  it('stars the number and expiry but not the CVV in edit mode', () => {
    buildForm(doc, root, edit());
    expectStars({
      cardNumber: true,
      expiryMonth: true,
      expiryYear: true,
      cvv: false,
    });
  });

  it('stars the number and expiry but not the CVV in edit mode with the number locked', () => {
    buildForm(doc, root, edit({ numberLocked: true }));
    expectStars({
      cardNumber: true,
      expiryMonth: true,
      expiryYear: true,
      cvv: false,
    });
  });

  it('gives the star empty alt text in the stylesheet itself', () => {
    expect(CARD_PAGE_CSS).toMatch(
      /\.card-field label::after\s*\{[^}]*content:\s*'\*'\s*\/\s*'';/,
    );
  });
});
