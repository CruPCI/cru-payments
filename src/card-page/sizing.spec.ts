import { measureHeight, watchHeight } from './sizing';

// Real timers, saved before any spec installs jasmine.clock().
const realSetTimeout = window.setTimeout.bind(window);

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    realSetTimeout(resolve, ms);
  });
}

describe('card page sizing', () => {
  let frame: HTMLIFrameElement;
  let doc: Document;
  let box: HTMLDivElement;

  beforeEach(() => {
    frame = document.createElement('iframe');
    frame.width = '600';
    frame.height = '40';
    document.body.appendChild(frame);
    doc = frame.contentDocument as Document;
    doc.open();
    doc.write('<!doctype html><html><body style="margin:0"></body></html>');
    doc.close();
    box = doc.createElement('div');
    box.style.height = '100px';
    doc.body.appendChild(box);
  });

  afterEach(() => {
    document.body.removeChild(frame);
  });

  it('measures the whole page, not just the 40px frame', () => {
    expect(measureHeight(doc)).toBe(100);
    box.style.height = '150px';
    expect(measureHeight(doc)).toBe(150);
  });

  it('rounds a fractional height up, so the frame is never 1px short', () => {
    box.style.height = '150.2px';
    expect(measureHeight(doc)).toBe(151);
  });

  it('measures the content, not the frame, so a tall frame can shrink', () => {
    frame.height = '300';
    expect(measureHeight(doc)).toBe(100);
  });

  it('measures #card-page with its own margins when the page has one', () => {
    const root = doc.createElement('main');
    root.id = 'card-page';
    root.style.margin = '10px 0 6px';
    const inner = doc.createElement('div');
    inner.style.height = '50px';
    root.appendChild(inner);
    doc.body.appendChild(root);
    expect(measureHeight(doc)).toBe(66);
  });

  it('reports a smaller height once the content shrinks inside a frame sized to fit it', async () => {
    frame.height = '400';
    box.style.height = '400px';
    const heights: number[] = [];
    watchHeight(doc, (height) => heights.push(height));

    box.style.height = '100px';
    await wait(50);
    expect(heights).toEqual([100]);
  });

  it('reports each new height, and nothing while the height stays the same', async () => {
    const heights: number[] = [];
    watchHeight(doc, (height) => heights.push(height));

    await wait(50);
    expect(heights).toEqual([]);

    box.style.height = '180px';
    await wait(50);
    expect(heights).toEqual([180]);

    box.style.width = '50%';
    await wait(50);
    expect(heights).toEqual([180]);

    box.style.height = '120px';
    await wait(50);
    expect(heights).toEqual([180, 120]);
  });

  it('still reports a new height in a browser with no ResizeObserver', async () => {
    const view = doc.defaultView as Window & { ResizeObserver?: unknown };
    const saved = view.ResizeObserver;
    view.ResizeObserver = undefined;
    try {
      const heights: number[] = [];
      watchHeight(doc, (height) => heights.push(height));

      const error = doc.createElement('div');
      error.style.height = '30px';
      doc.body.appendChild(error);
      await wait(50);
      expect(heights).toEqual([130]);

      error.hidden = true;
      await wait(50);
      expect(heights).toEqual([130, 100]);
    } finally {
      view.ResizeObserver = saved;
    }
  });
});
