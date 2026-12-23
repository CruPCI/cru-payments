// The message contract shared by the app-side helper (src/card-fields/) and the
// card page (src/card-page/). Both sides import it, so they can't drift apart.
// Nothing here may import from src/card-page/, src/card-fields/ or rxjs.

export const VERSION = 1;

export type Mode = 'full' | 'cvv-only' | 'edit';
export type Language = 'en' | 'es';
export type Layout = 'give';

export type ErrorCode =
  | 'invalid'
  | 'tokenize-failed'
  | 'bad-init'
  | 'not-started'
  | 'timeout'
  | 'busy'
  | 'reloaded'
  | 'destroyed'
  | 'not-ready';

// Fixed English text per code. None of them carries data.
export const ERROR_MESSAGES: { [code in ErrorCode]: string } = {
  invalid: 'Some card fields have errors.',
  'tokenize-failed': 'The card could not be tokenized.',
  'bad-init': 'The card page could not start: it refused the start message.',
  'not-started': 'The card page could not start.',
  timeout: 'The card page took too long to answer.',
  busy: 'The card page is still working on an earlier request.',
  reloaded: 'The card page reloaded before it answered.',
  destroyed: 'The card fields were removed before an answer came.',
  'not-ready': 'The card page is not ready yet.',
};

export { CardFieldsStyle, validateStyle, cssVarsFor } from './style';

const TSYS_CODE = /^TSEPERR\d{1,6}$/;

function isObject(value: unknown): value is { [key: string]: unknown } {
  return typeof value === 'object' && value !== null;
}

// A TSYS reason code, like TSEPERR911, or undefined. The typeof check comes
// first because RegExp.test turns arrays and objects into strings.
export function readTsysCode(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  return TSYS_CODE.test(value) ? value : undefined;
}

// Finds the reason code in a TSYS error ({ message, data: { responseCode } }).
// Nothing else from the error is read.
export function tsysCodeFromError(error: unknown): string | undefined {
  if (!isObject(error)) {
    return undefined;
  }
  const data = error.data;
  if (!isObject(data)) {
    return undefined;
  }
  return readTsysCode(data.responseCode);
}
