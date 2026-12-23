// cardFields: the app-side helper that shows the pay.cru.org card page in a
// frame, relays its events, asks it for a token and cleans up.
// PCI: no console output, no storage or cookies, and nothing from a result is
// kept after it is handed to the caller. The page never sends card digits in
// change events; the result (token, CVV, BIN, expiry) goes only to the caller.
import { Promise } from 'es6-promise';
import {
  CardFieldsStyle,
  ERROR_MESSAGES,
  ErrorCode,
  Language,
  Layout,
  Mode,
  readTsysCode,
  validateStyle,
  VERSION,
} from '../card-messages/card-messages';

export type CardFieldsEnv = 'local' | 'staging' | 'production';
export type CardFieldsEvent = 'ready' | 'change' | 'error';

export interface CardFieldsOptions {
  env: CardFieldsEnv;
  mode: Mode;
  language: Language;
  cvv?: boolean;
  deviceId?: string;
  manifest?: string;
  numberLocked?: boolean;
  savedCard?: {
    lastFour: string;
    expiryMonth: string | number;
    expiryYear: string | number;
  };
  style?: CardFieldsStyle;
  layout?: Layout;
  timeoutMs?: number;
}

export interface CardFieldsError {
  code: ErrorCode;
  message: string;
  tsysCode?: string;
}

export interface CardFieldsChange {
  valid: boolean;
  brand: string | null;
  errors: { [field: string]: string[] };
}

export interface CardFieldsTokenResult {
  tsepToken?: string;
  transactionID?: string;
  maskedCardNumber?: string;
  bin?: string;
  cardType?: string;
  expiryMonth?: string;
  expiryYear?: string;
  cvv?: string;
}

export interface CardFieldsCvvResult {
  cvv?: string;
}

export interface CardFieldsUnchangedResult {
  unchanged: true;
  expiryMonth?: string;
  expiryYear?: string;
}

export type CardFieldsResult =
  CardFieldsTokenResult | CardFieldsCvvResult | CardFieldsUnchangedResult;

export interface CardFields {
  warnings: string[];
  on(event: 'ready', handler: (data: Record<string, never>) => void): void;
  on(event: 'change', handler: (data: CardFieldsChange) => void): void;
  on(event: 'error', handler: (data: CardFieldsError) => void): void;
  tokenize(): Promise<CardFieldsResult>;
  destroy(): void;
}

type MessageData = { [key: string]: unknown };

// The only three places the frame may point. The path is always /card/v1/.
const ORIGINS: { [env in CardFieldsEnv]: string } = {
  local: 'https://localhost.cru.org:3000',
  staging: 'https://pay-stage.cru.org',
  production: 'https://pay.cru.org',
};
const PAGE_PATH = '/card/v1/';
const INIT_ENV: { [env in CardFieldsEnv]: 'staging' | 'production' } = {
  local: 'staging',
  staging: 'staging',
  production: 'production',
};
const MODES: Mode[] = ['full', 'cvv-only', 'edit'];
const LANGUAGES: Language[] = ['en', 'es'];
const TITLES: { [language in Language]: string } = {
  en: 'Card details',
  es: 'Datos de la tarjeta',
};
const PAGE_TYPES = ['ready', 'resize', 'change', 'result', 'error'];

const DEFAULT_TIMEOUT_MS = 30000;
const MIN_TIMEOUT_MS = 5000;
const MAX_TIMEOUT_MS = 120000;
const START_TIMEOUT_MS = 15000;

// Elements that hold a card page that hasn't been destroyed. Holds elements
// only, never card data. Made on the first mount, not at load: IE 10 and 11
// have no WeakSet, and the bundles must still load there. Without WeakSet it
// falls back to a plain list, and destroy takes its element back out.
interface ElementSet {
  add(element: object): unknown;
  has(element: object): boolean;
  delete(element: object): boolean;
}
declare const WeakSet: { new (): ElementSet } | undefined;
let mountedTargets: ElementSet | undefined;

function makeElementList(): ElementSet {
  const list: object[] = [];
  return {
    add(element: object) {
      if (list.indexOf(element) === -1) {
        list.push(element);
      }
    },
    has(element: object) {
      return list.indexOf(element) !== -1;
    },
    delete(element: object) {
      const index = list.indexOf(element);
      if (index === -1) {
        return false;
      }
      list.splice(index, 1);
      return true;
    },
  };
}

function getMountedTargets(): ElementSet {
  if (!mountedTargets) {
    mountedTargets =
      typeof WeakSet === 'undefined' ? makeElementList() : new WeakSet();
  }
  return mountedTargets;
}

function fail(reason: string): never {
  throw new Error('cardFields.mount: ' + reason);
}

function hasOwn(object: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function isObject(value: unknown): value is MessageData {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function oneOf<T extends string>(value: unknown, list: T[]): value is T {
  return typeof value === 'string' && list.indexOf(value as T) !== -1;
}

function matches(value: unknown, pattern: RegExp): value is string {
  return typeof value === 'string' && pattern.test(value);
}

function makeError(code: ErrorCode, tsysCode?: string): CardFieldsError {
  const error: CardFieldsError = { code, message: ERROR_MESSAGES[code] };
  if (tsysCode !== undefined) {
    error.tsysCode = tsysCode;
  }
  return error;
}

function isElement(value: unknown): value is HTMLElement {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Node).nodeType === 1 &&
    typeof (value as Node).appendChild === 'function'
  );
}

function resolveTarget(target: unknown): HTMLElement {
  let element: unknown;
  if (typeof target === 'string') {
    try {
      element = document.querySelector(target);
    } catch {
      // A selector that doesn't parse matches nothing.
      element = null;
    }
  } else {
    element = target;
  }
  if (!isElement(element)) {
    return fail('target not found');
  }
  return element;
}

function clampTimeout(value: unknown): number {
  if (typeof value !== 'number' || !isFinite(value)) {
    return DEFAULT_TIMEOUT_MS;
  }
  return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, value));
}

function readHeight(value: unknown): number | undefined {
  return typeof value === 'number' && isFinite(value) && value >= 0
    ? value
    : undefined;
}

// Copies only well-typed values into a new object. Never passes the page's object on.
function copyChange(data: MessageData): CardFieldsChange {
  const errors: { [field: string]: string[] } = {};
  if (isObject(data.errors)) {
    const source = data.errors;
    Object.keys(source).forEach((field) => {
      const list = source[field];
      if (field === '__proto__' || !Array.isArray(list)) {
        return;
      }
      errors[field] = list.filter(
        (item: unknown): item is string => typeof item === 'string',
      );
    });
  }
  return {
    valid: data.valid === true,
    brand: typeof data.brand === 'string' ? data.brand : null,
    errors,
  };
}

function copyKeys(
  data: MessageData,
  keys: Array<[string, string]>,
): { [key: string]: string } {
  const out: { [key: string]: string } = {};
  keys.forEach(([from, to]) => {
    const value = data[from];
    if (typeof value === 'string') {
      out[to] = value;
    }
  });
  return out;
}

const TOKEN_KEYS: Array<[string, string]> = [
  ['tsepToken', 'tsepToken'],
  ['transactionId', 'transactionID'],
  ['maskedCardNumber', 'maskedCardNumber'],
  ['bin', 'bin'],
  ['cardType', 'cardType'],
  ['expiryMonth', 'expiryMonth'],
  ['expiryYear', 'expiryYear'],
];
const EXPIRY_KEYS: Array<[string, string]> = [
  ['expiryMonth', 'expiryMonth'],
  ['expiryYear', 'expiryYear'],
];

function buildInit(
  options: CardFieldsOptions,
  env: CardFieldsEnv,
  cvv: boolean,
  callsTsys: boolean,
  style: CardFieldsStyle,
): MessageData {
  const init: MessageData = {
    v: VERSION,
    type: 'init',
    env: INIT_ENV[env],
    mode: options.mode,
    language: options.language,
    cvv,
    style,
    layout: 'give',
  };
  if (callsTsys) {
    init.deviceId = options.deviceId;
    init.manifest = options.manifest;
  }
  if (options.mode === 'edit') {
    if (typeof options.numberLocked === 'boolean') {
      init.numberLocked = options.numberLocked;
    }
    const saved: unknown = options.savedCard;
    if (isObject(saved)) {
      init.savedCard = {
        lastFour: saved.lastFour,
        expiryMonth: saved.expiryMonth,
        expiryYear: saved.expiryYear,
      };
    }
  }
  return init;
}

function mount(
  target: string | HTMLElement,
  options: CardFieldsOptions,
): CardFields {
  if (!isObject(options)) {
    return fail('options are required');
  }
  const env: unknown = options.env;
  if (typeof env !== 'string' || !hasOwn(ORIGINS, env)) {
    return fail('unknown env');
  }
  const cardEnv = env as CardFieldsEnv;
  if (!oneOf(options.mode, MODES)) {
    return fail('unknown mode');
  }
  if (!oneOf(options.language, LANGUAGES)) {
    return fail('unknown language');
  }
  const mode = options.mode;
  const language = options.language;
  // Same rule as the card page's parseInit: only modes that can call TSYS need its setup info.
  const callsTsys =
    mode === 'full' || (mode === 'edit' && options.numberLocked !== true);
  if (
    callsTsys &&
    (!matches(options.deviceId, /^\d+$/) ||
      !matches(options.manifest, /^[0-9a-fA-F]+$/))
  ) {
    return fail('deviceId and manifest are required for this mode');
  }
  const element = resolveTarget(target);
  if (getMountedTargets().has(element)) {
    return fail('target already has card fields');
  }

  const origin = ORIGINS[cardEnv];
  const cvv = mode === 'cvv-only' ? true : options.cvv !== false;
  const timeoutMs = clampTimeout(options.timeoutMs);
  const checked = validateStyle(options.style);
  const initMessage = buildInit(
    options,
    cardEnv,
    cvv,
    callsTsys,
    checked.style,
  );

  const handlers: {
    [event in CardFieldsEvent]: Array<(data: unknown) => void>;
  } = { ready: [], change: [], error: [] };
  let destroyed = false;
  let ready = false;
  let startTimer: ReturnType<typeof setTimeout> | undefined;
  let nextId = 0;
  let pending:
    | {
        id: number;
        promise: Promise<CardFieldsResult>;
        settle: (
          error: CardFieldsError | null,
          result?: CardFieldsResult,
        ) => void;
      }
    | undefined;

  const iframe = document.createElement('iframe');
  iframe.src = origin + PAGE_PATH;
  iframe.title = TITLES[language];
  iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin');
  iframe.style.width = '100%';
  iframe.style.border = '0';

  // Each handler gets its own payload, and one that throws doesn't stop the rest.
  const emit = (event: CardFieldsEvent, makePayload: () => unknown) => {
    const list = handlers[event].slice();
    for (const handler of list) {
      if (destroyed) {
        return;
      }
      try {
        handler(makePayload());
      } catch {
        // An app handler's error is its own; the helper keeps working.
      }
    }
  };

  const post = (message: MessageData) => {
    const frameWindow = iframe.contentWindow;
    if (frameWindow) {
      frameWindow.postMessage(message, origin);
    }
  };

  const setHeight = (value: unknown) => {
    const height = readHeight(value);
    if (height !== undefined) {
      iframe.style.height = height + 'px';
    }
  };

  const clearStartTimer = () => {
    if (startTimer !== undefined) {
      clearTimeout(startTimer);
      startTimer = undefined;
    }
  };

  const rejectPending = (code: ErrorCode) => {
    if (pending) {
      pending.settle(makeError(code));
    }
  };

  const onLoad = () => {
    if (destroyed) {
      return;
    }
    // Every load is a fresh page: it must be started again and say it is ready.
    ready = false;
    rejectPending('reloaded');
    clearStartTimer();
    startTimer = setTimeout(() => {
      startTimer = undefined;
      if (!destroyed && !ready) {
        emit('error', () => makeError('not-started'));
      }
    }, START_TIMEOUT_MS);
    post(initMessage);
  };

  const onPageError = (data: MessageData) => {
    const code = data.code;
    if (data.id === undefined) {
      // bad-init is the only error the page sends with no id. Every other
      // code is ignored here, and the helper's own codes (timeout,
      // not-started, destroyed, not-ready, reloaded) never come from the page.
      if (code === 'bad-init') {
        // The page answered and refused to start. That is the error to report,
        // so not-started must not follow it. The next load starts a new timer.
        clearStartTimer();
        emit('error', () => makeError('bad-init'));
      }
      return;
    }
    if (!pending || data.id !== pending.id) {
      return;
    }
    if (code === 'invalid' || code === 'busy') {
      pending.settle(makeError(code));
    } else if (code === 'tokenize-failed') {
      // Checked again here: the page's value is never trusted as is.
      pending.settle(makeError(code, readTsysCode(data.tsysCode)));
    }
  };

  const onResult = (data: MessageData) => {
    if (!pending || data.id !== pending.id) {
      return;
    }
    let result: CardFieldsResult;
    if (mode === 'cvv-only') {
      result = copyKeys(data, [['cvv', 'cvv']]);
    } else if (mode === 'edit' && data.unchanged === true) {
      result = { unchanged: true, ...copyKeys(data, EXPIRY_KEYS) };
    } else {
      result = copyKeys(
        data,
        cvv ? TOKEN_KEYS.concat([['cvv', 'cvv']]) : TOKEN_KEYS,
      );
    }
    pending.settle(null, result);
  };

  const onMessage = (event: MessageEvent) => {
    if (destroyed) {
      return;
    }
    const frameWindow = iframe.contentWindow;
    const data: unknown = event.data;
    if (
      event.origin !== origin ||
      !frameWindow ||
      event.source !== frameWindow ||
      !isObject(data) ||
      data.v !== VERSION ||
      PAGE_TYPES.indexOf(data.type as string) === -1
    ) {
      return;
    }
    switch (data.type) {
      case 'ready':
        clearStartTimer();
        ready = true;
        setHeight(data.height);
        emit('ready', () => ({}));
        break;
      case 'resize':
        setHeight(data.height);
        break;
      case 'change':
        emit('change', () => copyChange(data));
        break;
      case 'result':
        onResult(data);
        break;
      case 'error':
        onPageError(data);
        break;
    }
  };

  const tokenize = (): Promise<CardFieldsResult> => {
    if (destroyed) {
      return Promise.reject(makeError('destroyed'));
    }
    if (pending) {
      return pending.promise;
    }
    if (!ready) {
      return Promise.reject(makeError('not-ready'));
    }
    nextId += 1;
    const id = nextId;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let settled = false;
    let resolveFn: (result: CardFieldsResult) => void = () => undefined;
    let rejectFn: (error: CardFieldsError) => void = () => undefined;
    const promise = new Promise<CardFieldsResult>((resolve, reject) => {
      resolveFn = resolve;
      rejectFn = reject;
    });
    // Settles once, then forgets the request so nothing from it is kept.
    const settle = (
      error: CardFieldsError | null,
      result?: CardFieldsResult,
    ) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      if (pending && pending.id === id) {
        pending = undefined;
      }
      if (error) {
        rejectFn(error);
      } else {
        resolveFn(result as CardFieldsResult);
      }
    };
    pending = { id, promise, settle };
    timer = setTimeout(() => settle(makeError('timeout')), timeoutMs);
    post({ v: VERSION, type: 'tokenize', id });
    return promise;
  };

  const on = (event: CardFieldsEvent, handler: (data: never) => void) => {
    if (destroyed || typeof handler !== 'function') {
      return;
    }
    if (event === 'ready' || event === 'change' || event === 'error') {
      handlers[event].push(handler as (data: unknown) => void);
    }
  };

  const destroy = () => {
    if (destroyed) {
      return;
    }
    destroyed = true;
    window.removeEventListener('message', onMessage);
    iframe.removeEventListener('load', onLoad);
    clearStartTimer();
    handlers.ready = [];
    handlers.change = [];
    handlers.error = [];
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
    getMountedTargets().delete(element);
    rejectPending('destroyed');
  };

  getMountedTargets().add(element);
  window.addEventListener('message', onMessage);
  iframe.addEventListener('load', onLoad);
  element.appendChild(iframe);

  return {
    warnings: checked.dropped.slice(),
    on: on as CardFields['on'],
    tokenize,
    destroy,
  };
}

export const cardFields = { mount };
