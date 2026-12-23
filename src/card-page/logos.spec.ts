import { card } from '../credit-card/credit-card';
import { brandLogo } from './logos';

const SVG_NS = 'http://www.w3.org/2000/svg';

// One test card per brand, so the brand names come from card.info.type itself.
const TEST_CARDS = [
  '4111111111111111',
  '5555555555554444',
  '378282246310005',
  '6011111111111117',
  '30569309025904',
];

describe('card page brand logos', () => {
  let doc: Document;

  beforeEach(() => {
    doc = document.implementation.createHTMLDocument('logos');
  });

  it('has a logo for every brand card.info.type names', () => {
    const brands = TEST_CARDS.map((number) => card.info.type(number));
    expect(brands).toEqual([
      'Visa',
      'MasterCard',
      'American Express',
      'Discover',
      'Diners Club',
    ]);
    brands.forEach((brand) => expect(brandLogo(doc, brand)).not.toBeNull());
  });

  it('names its brand in a <title> and is an inline SVG image', () => {
    [
      'Visa',
      'MasterCard',
      'American Express',
      'Discover',
      'Diners Club',
    ].forEach((brand) => {
      const logo = brandLogo(doc, brand) as SVGSVGElement;
      expect(logo.namespaceURI).toBe(SVG_NS);
      expect(logo.tagName.toLowerCase()).toBe('svg');
      expect(logo.getAttribute('role')).toBe('img');
      expect(logo.getAttribute('aria-hidden')).toBeNull();
      expect(logo.hasAttribute('hidden')).toBe(false);
      const title = logo.querySelector('title');
      expect(title && title.textContent).toBe(brand);
      expect(logo.firstElementChild).toBe(title);
      expect(logo.querySelectorAll('title').length).toBe(1);
    });
  });

  it('gives each brand its own picture', () => {
    const shapes = [
      'Visa',
      'MasterCard',
      'American Express',
      'Discover',
      'Diners Club',
    ].map((brand) => {
      const logo = brandLogo(doc, brand) as SVGSVGElement;
      (logo.querySelector('title') as Element).remove();
      return logo.innerHTML;
    });
    shapes.forEach((shape, i) =>
      expect(shapes.indexOf(shape)).toBe(i, 'shapes repeat'),
    );
  });

  it('loads nothing: no images, links, scripts, styles or text beyond the title', () => {
    [
      'Visa',
      'MasterCard',
      'American Express',
      'Discover',
      'Diners Club',
    ].forEach((brand) => {
      const logo = brandLogo(doc, brand) as SVGSVGElement;
      expect(
        logo.querySelector('image, use, a, script, style, foreignObject, text'),
      ).toBeNull();
      expect(logo.hasAttribute('style')).toBe(false);
      Array.prototype.forEach.call(
        logo.querySelectorAll('*'),
        (el: Element) => {
          expect(el.hasAttribute('style')).toBe(false);
          Array.prototype.forEach.call(el.attributes, (attr: Attr) => {
            expect(attr.name).not.toMatch(/^on|href$/i);
            expect(attr.value).not.toMatch(/url\(|data:|https?:/i);
          });
        },
      );
    });
  });

  it('has no logo for an unknown brand or no brand', () => {
    ['', 'visa', 'Amex', 'JCB', 'constructor', 'toString', '__proto__'].forEach(
      (brand) => expect(brandLogo(doc, brand)).toBeNull(),
    );
  });

  it('builds a new element each time, in the document it is given', () => {
    const first = brandLogo(doc, 'Visa') as SVGSVGElement;
    const second = brandLogo(doc, 'Visa') as SVGSVGElement;
    expect(first).not.toBe(second);
    expect(first.ownerDocument).toBe(doc);
  });
});
