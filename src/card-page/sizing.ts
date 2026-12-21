// Watches the page's height so the app can size its frame. Reads only layout, never input values.

// The page's content: #card-page on the real page, or the body if it has none.
function contentOf(doc: Document): HTMLElement {
  return doc.getElementById('card-page') || doc.body;
}

// The content's own height plus its margins, rounded up so the frame is never 1px short.
// Not documentElement.scrollHeight: that is never less than the frame, so the frame could never shrink.
export function measureHeight(doc: Document): number {
  const content = contentOf(doc);
  const view = doc.defaultView || window;
  const style = view.getComputedStyle(content);
  const margins =
    (parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0);
  return Math.ceil(content.getBoundingClientRect().height + margins);
}

// Calls onHeight with the new height each time it changes from the height at the time of the call.
export function watchHeight(
  doc: Document,
  onHeight: (height: number) => void,
): void {
  const view = doc.defaultView || window;
  let last = measureHeight(doc);

  const check = () => {
    const height = measureHeight(doc);
    if (height !== last) {
      last = height;
      onHeight(height);
    }
  };

  if (typeof view.ResizeObserver === 'function') {
    new view.ResizeObserver(check).observe(contentOf(doc));
    return;
  }

  // No ResizeObserver: measure again after each change to the page or the window.
  view.addEventListener('resize', check);
  if (typeof view.MutationObserver === 'function') {
    new view.MutationObserver(check).observe(doc.documentElement, {
      attributes: true,
      characterData: true,
      childList: true,
      subtree: true,
    });
  }
}
