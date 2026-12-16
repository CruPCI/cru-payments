import { showCardPage } from './card-page';

describe('card page entry', () => {
  it('writes the v1 text into #card-page when it exists', () => {
    const doc = document.implementation.createHTMLDocument('card page');
    const target = doc.createElement('main');
    target.id = 'card-page';
    doc.body.appendChild(target);

    showCardPage(doc);

    expect(target.textContent).toBe('Cru card page, v1');
  });

  it('does nothing and does not throw when #card-page is missing', () => {
    const doc = document.implementation.createHTMLDocument('other page');
    const other = doc.createElement('div');
    other.id = 'something-else';
    doc.body.appendChild(other);
    const before = doc.documentElement.outerHTML;

    expect(() => showCardPage(doc)).not.toThrow();

    expect(doc.documentElement.outerHTML).toBe(before);
    expect(other.textContent).toBe('');
  });
});
