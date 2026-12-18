// Watches the page's height so the app can size its frame. Reads only layout, never input values.

export function measureHeight(doc: Document): number {
  return Math.ceil(doc.documentElement.scrollHeight);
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
    new view.ResizeObserver(check).observe(doc.documentElement);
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
