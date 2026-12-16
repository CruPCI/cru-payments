import { showTestTokenButton } from './test-token';

const CARD_PAGE_TEXT = 'Cru card page, v1';

export function showCardPage(doc: Document): void {
  const target = doc.getElementById('card-page');
  if (target) {
    target.textContent = CARD_PAGE_TEXT;
  }
  showTestTokenButton(doc);
}

showCardPage(document);
