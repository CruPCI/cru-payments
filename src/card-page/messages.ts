// The card page's half of the message contract with the app. Every message carries v: 1.
// The types both sides share live in src/card-messages/.

import {
  CardFieldsStyle,
  Language,
  Layout,
  Mode,
  validateStyle,
} from '../card-messages/card-messages';

export type { Language, Layout, Mode } from '../card-messages/card-messages';
export type Env = 'staging' | 'production';

export interface SavedCard {
  lastFour: string;
  expiryMonth: string;
  expiryYear: string;
}

export interface InitMessage {
  v: 1;
  type: 'init';
  mode: Mode;
  language: Language;
  cvv: boolean;
  env?: Env;
  deviceId?: string;
  manifest?: string;
  numberLocked?: boolean;
  savedCard?: SavedCard;
  // parseInit always sets these. Optional so an InitMessage built by hand
  // (like the specs' fixtures) still type-checks; a missing style means Give's look.
  style?: CardFieldsStyle;
  layout?: Layout;
}

export type Send = (message: { type: string; [key: string]: unknown }) => void;

type MessageData = { [key: string]: unknown };

const MODES: Mode[] = ['full', 'cvv-only', 'edit'];
const LANGUAGES: Language[] = ['en', 'es'];
const ENVS: Env[] = ['staging', 'production'];

const ALLOWED_ORIGINS: { [host: string]: string[] } = {
  'localhost.cru.org:3000': [
    'https://localhost.cru.org:9000',
    'https://localhost.cru.org:3001',
  ],
  'pay-stage.cru.org': ['https://give-stage2.cru.org'],
  'pay.cru.org': ['https://give.cru.org'],
};

export function allowedOriginsFor(host: string): string[] {
  return Object.prototype.hasOwnProperty.call(ALLOWED_ORIGINS, host)
    ? ALLOWED_ORIGINS[host].slice()
    : [];
}

export function isMessageObject(data: unknown): data is MessageData {
  return typeof data === 'object' && data !== null && !Array.isArray(data);
}

// Only the app that framed the page, from a site on the page's own list, may talk to it.
export function isFromParent(
  event: MessageEvent,
  allowedOrigins: string[],
  parent: Window,
): boolean {
  return allowedOrigins.indexOf(event.origin) !== -1 && event.source === parent;
}

// Always posts to the one exact origin recorded from the accepted init, never '*'.
export function makeSend(parent: Window, origin: string): Send {
  return (message) => {
    parent.postMessage({ v: 1, ...message }, origin);
  };
}

function matches(value: unknown, pattern: RegExp): value is string {
  return typeof value === 'string' && pattern.test(value);
}

function oneOf<T extends string>(value: unknown, list: T[]): value is T {
  return typeof value === 'string' && list.indexOf(value as T) !== -1;
}

function digits(value: unknown): string | null {
  if (typeof value === 'number' && value >= 0 && value % 1 === 0) {
    return String(value);
  }
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    return value;
  }
  return null;
}

function parseSavedCard(value: unknown): SavedCard | null {
  if (!isMessageObject(value)) {
    return null;
  }
  const lastFour = value.lastFour;
  const month = digits(value.expiryMonth);
  const year = digits(value.expiryYear);
  if (typeof lastFour !== 'string' || !/^\d{4}$/.test(lastFour)) {
    return null;
  }
  if (month === null || Number(month) < 1 || Number(month) > 12) {
    return null;
  }
  if (year === null || year.length !== 4) {
    return null;
  }
  return {
    lastFour,
    expiryMonth: month.length === 1 ? '0' + month : month,
    expiryYear: year,
  };
}

// Returns null for anything the page can't start from.
export function parseInit(data: unknown): InitMessage | null {
  if (!isMessageObject(data) || data.v !== 1 || data.type !== 'init') {
    return null;
  }
  const { mode, language, cvv, numberLocked } = data;
  if (!oneOf(mode, MODES) || !oneOf(language, LANGUAGES)) {
    return null;
  }
  if (typeof cvv !== 'boolean') {
    return null;
  }
  if (numberLocked !== undefined && typeof numberLocked !== 'boolean') {
    return null;
  }
  if (mode === 'cvv-only' && !cvv) {
    return null;
  }

  const init: InitMessage = {
    v: 1,
    type: 'init',
    mode,
    language,
    cvv,
    // A bad look value is dropped, never a reason to refuse the init.
    style: validateStyle(data.style).style,
    // Give's is the only layout so far; any other name falls back to it.
    layout: 'give',
  };

  if (mode === 'edit') {
    const savedCard = parseSavedCard(data.savedCard);
    if (!savedCard) {
      return null;
    }
    init.savedCard = savedCard;
    init.numberLocked = numberLocked === true;
  }

  // Only modes that can call TSYS need its setup info.
  const callsTsys =
    mode === 'full' || (mode === 'edit' && init.numberLocked !== true);
  if (callsTsys) {
    if (
      !oneOf(data.env, ENVS) ||
      !matches(data.deviceId, /^\d+$/) ||
      !matches(data.manifest, /^[0-9a-fA-F]+$/)
    ) {
      return null;
    }
    init.env = data.env;
    init.deviceId = data.deviceId;
    init.manifest = data.manifest;
  }

  return init;
}
