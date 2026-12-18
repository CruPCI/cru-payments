// EP-2342 answer key helper (test only; .spec.ts files import it).
// Plays the part of an app: puts the card page in a rendered test frame, hands
// showCardPage a test document plus its own allowed origins and parent window
// (the spec's test seam), sends messages and records every message the page
// posts back.
import { showCardPage } from '../../card-page/card-page';

export interface CardPageOptions {
  allowedOrigins?: string[];
  parent?: Window;
}

// The second argument is new in EP-2342. This typechecks before it exists.
const startCardPage = showCardPage as (
  doc: Document,
  options?: CardPageOptions,
) => void;

// Real timers, saved before any spec installs jasmine.clock().
const realSetTimeout = window.setTimeout.bind(window);

export const APP = 'https://app.example.test';
export const OTHER_APPROVED = 'https://other-app.example.test';
export const UNKNOWN_SITE = 'https://evil.example.com';
export const VISA = '4111111111111111';
export const VISA_BAD_CHECKSUM = '4111111111111112';
export const AMEX = '378282246310005';

export function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    realSetTimeout(resolve, ms);
  });
}

export async function waitFor(
  check: () => boolean,
  maxMs = 150,
): Promise<void> {
  for (let i = 0; i < maxMs / 20 && !check(); i++) {
    await wait(20);
  }
}

export type Message = { [key: string]: unknown };

export interface Posted {
  message: Message;
  targetOrigin: unknown;
}

export function initMessage(extra: Message = {}): Message {
  const base: Message = {
    v: 1,
    type: 'init',
    mode: 'full',
    language: 'en',
    cvv: true,
    env: 'staging',
    deviceId: 'test-device',
    manifest: 'test-manifest',
  };
  Object.keys(extra).forEach((key) => {
    if (extra[key] === undefined) {
      delete base[key];
    } else {
      base[key] = extra[key];
    }
  });
  return base;
}

function normalize(data: unknown): Message {
  if (typeof data === 'string') {
    try {
      return JSON.parse(data) as Message;
    } catch {
      return { raw: data };
    }
  }
  return (data || {}) as Message;
}

function targetOriginOf(arg: unknown): unknown {
  if (arg && typeof arg === 'object') {
    return (arg as { targetOrigin?: unknown }).targetOrigin;
  }
  return arg;
}

// The page builds its elements with the frame's document, so they come from
// the frame's window. instanceof against this window's HTMLSelectElement or
// HTMLInputElement is false for them; the tag name works in any window.
export function isSelect(
  el: Element | null | undefined,
): el is HTMLSelectElement {
  return !!el && el.tagName === 'SELECT';
}

export function isInput(
  el: Element | null | undefined,
): el is HTMLInputElement {
  return !!el && el.tagName === 'INPUT';
}

function isShown(el: Element): boolean {
  if (!el.isConnected) {
    return false;
  }
  if (isInput(el) && el.type === 'hidden') {
    return false;
  }
  const view = el.ownerDocument.defaultView;
  for (let node: Element | null = el; node; node = node.parentElement) {
    if (node.hasAttribute('hidden')) {
      return false;
    }
    if (view) {
      const style = view.getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return false;
      }
    }
  }
  return true;
}

function clean(text: string | null): string {
  return (text || '').replace(/\s+/g, ' ').trim();
}

export function accessibleName(el: Element): string {
  const doc = el.ownerDocument;
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    return clean(
      labelledBy
        .split(/\s+/)
        .map((id) => {
          const ref = doc.getElementById(id);
          return ref ? ref.textContent : '';
        })
        .join(' '),
    );
  }
  const ariaLabel = el.getAttribute('aria-label');
  if (ariaLabel) {
    return clean(ariaLabel);
  }
  const labels = (el as HTMLInputElement).labels;
  if (labels && labels.length > 0) {
    return clean(
      Array.prototype.map
        .call(labels, (label: HTMLLabelElement) => label.textContent)
        .join(' '),
    );
  }
  return '';
}

export type Box = HTMLInputElement | HTMLSelectElement;

export class TestApp {
  readonly parentFrame: HTMLIFrameElement;
  readonly pageFrame: HTMLIFrameElement;
  readonly parentWindow: Window;
  readonly doc: Document;
  readonly postSpy: jasmine.Spy;
  readonly urlAtStart: string;
  readonly cookieAtStart: string;

  constructor(options: { allowedOrigins?: string[]; width?: number } = {}) {
    this.parentFrame = document.createElement('iframe');
    document.body.appendChild(this.parentFrame);
    this.parentWindow = this.parentFrame.contentWindow as Window;
    this.postSpy = spyOn(this.parentWindow, 'postMessage');

    // A rendered frame, short so the page's content is taller than the frame.
    this.pageFrame = document.createElement('iframe');
    this.pageFrame.width = String(options.width || 600);
    this.pageFrame.height = '40';
    document.body.appendChild(this.pageFrame);
    this.doc = this.pageFrame.contentDocument as Document;
    this.doc.open();
    this.doc.write(
      '<!doctype html><html lang="en"><head><meta charset="utf-8"></head>' +
        '<body><main id="card-page"></main></body></html>',
    );
    this.doc.close();

    this.urlAtStart = this.doc.URL;
    this.cookieAtStart = this.doc.cookie;

    startCardPage(this.doc, {
      allowedOrigins: options.allowedOrigins || [APP],
      parent: this.parentWindow,
    });
  }

  // Sends a message as if it came from the given site and window. The page
  // listens on its own window, which is either Karma's window or the frame's.
  send(
    data: unknown,
    origin = APP,
    source: Window | null = this.parentWindow,
  ): void {
    const targets: Window[] = [window];
    const frameWindow = this.doc.defaultView;
    if (frameWindow && frameWindow !== window) {
      targets.push(frameWindow);
    }
    targets.forEach((target) =>
      target.dispatchEvent(
        new MessageEvent('message', { data, origin, source }),
      ),
    );
  }

  async start(extra: Message = {}, origin = APP): Promise<void> {
    this.send(initMessage(extra), origin);
    await waitFor(
      () => this.ofType('ready').length > 0 || this.errors().length > 0,
    );
  }

  tokenize(
    id: string,
    origin = APP,
    source: Window | null = this.parentWindow,
  ): void {
    this.send({ v: 1, type: 'tokenize', id }, origin, source);
  }

  posted(): Posted[] {
    return this.postSpy.calls.allArgs().map((args: unknown[]) => ({
      message: normalize(args[0]),
      targetOrigin: targetOriginOf(args[1]),
    }));
  }

  messages(): Message[] {
    return this.posted().map((p) => p.message);
  }

  ofType(type: string): Message[] {
    return this.messages().filter((m) => m.type === type);
  }

  errors(): Message[] {
    return this.ofType('error');
  }

  results(): Message[] {
    return this.ofType('result');
  }

  lastChange(): Message | undefined {
    const changes = this.ofType('change');
    return changes[changes.length - 1];
  }

  async waitForAnswer(id: string, maxMs = 150): Promise<Message | undefined> {
    const find = () =>
      this.messages().filter(
        (m) => (m.type === 'result' || m.type === 'error') && m.id === id,
      )[0];
    await waitFor(() => !!find(), maxMs);
    return find();
  }

  boxes(): Box[] {
    return Array.prototype.filter.call(
      this.doc.querySelectorAll('input, select, textarea'),
      (el: Element) => isShown(el),
    ) as Box[];
  }

  box(label: string): Box | undefined {
    return this.boxes().filter(
      (el) => accessibleName(el).indexOf(label) !== -1,
    )[0];
  }

  // Visible text of the page.
  text(): string {
    return clean(this.doc.body.innerText);
  }

  type(box: Box | undefined, value: string): void {
    if (!box) {
      throw new Error('box not found');
    }
    box.focus();
    box.value = value;
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }

  leave(box: Box | undefined): void {
    if (!box) {
      throw new Error('box not found');
    }
    box.dispatchEvent(new Event('change', { bubbles: true }));
    box.blur();
    box.dispatchEvent(new FocusEvent('blur'));
    box.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  }

  fill(box: Box | undefined, value: string): void {
    this.type(box, value);
    this.leave(box);
  }

  // Picks the option whose text starts with the given text.
  choose(box: Box | undefined, optionText: string): void {
    if (!isSelect(box)) {
      throw new Error('dropdown not found');
    }
    const option = (
      Array.prototype.filter.call(
        box.options,
        (o: HTMLOptionElement) =>
          clean(o.textContent).indexOf(optionText) === 0,
      ) as HTMLOptionElement[]
    )[0];
    if (!option) {
      throw new Error('option not found: ' + optionText);
    }
    box.focus();
    box.value = option.value;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    this.leave(box);
  }

  selectedText(box: Box | undefined): string {
    if (!isSelect(box)) {
      return '';
    }
    const option = box.options[box.selectedIndex];
    return option ? clean(option.textContent) : '';
  }

  optionTexts(box: Box | undefined): string[] {
    if (!isSelect(box)) {
      return [];
    }
    return Array.prototype.map.call(box.options, (o: HTMLOptionElement) =>
      clean(o.textContent),
    ) as string[];
  }

  // Shown inline SVG logos named for the brand: a <title> in the SVG, or an
  // aria-label on the SVG or its wrapper (as the spec says).
  logos(brand: RegExp): Element[] {
    return Array.prototype.filter.call(
      this.doc.querySelectorAll('svg'),
      (svg: Element) => {
        const title = svg.querySelector('title');
        const parent = svg.parentElement;
        const names = [
          title ? clean(title.textContent) : '',
          svg.getAttribute('aria-label') || '',
          parent ? parent.getAttribute('aria-label') || '' : '',
        ];
        return (
          isShown(svg) &&
          names.filter((name) => name !== '' && brand.test(name)).length > 0
        );
      },
    ) as Element[];
  }

  // The errors in the latest change update ({} if none yet).
  changeErrors(): { [field: string]: string[] } {
    const change = this.lastChange();
    return ((change && change.errors) || {}) as {
      [field: string]: string[];
    };
  }

  // Fills the full form with the given card, December next year and a CVV.
  fillCard(number: string, cvv?: string): void {
    this.fill(this.box('Card Number'), number);
    this.choose(this.box('Exp. Month'), '12');
    this.choose(this.box('Exp. Year'), String(new Date().getFullYear() + 1));
    if (cvv !== undefined) {
      this.fill(this.box('Security Code'), cvv);
    }
  }

  remove(): void {
    [this.pageFrame, this.parentFrame].forEach((frame) => {
      if (frame.parentNode) {
        frame.parentNode.removeChild(frame);
      }
    });
  }
}

// The message without its version and height, to check it holds no digits.
export function withoutVersion(message: Message): string {
  const copy: Message = {};
  Object.keys(message).forEach((key) => {
    if (key !== 'v' && key !== 'height') {
      copy[key] = message[key];
    }
  });
  return JSON.stringify(copy);
}

export function digitsOf(value: string): string {
  return value.replace(/\D/g, '');
}
