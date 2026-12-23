// pay.cru.org card page: shows the card boxes in the app's frame and talks to the app only by postMessage.
// PCI: no console output, no storage, and card data never leaves except to TSYS and the result message.
import { cssVarsFor, readTsysCode } from '../card-messages/card-messages';
import { card } from '../credit-card/card-rules';
import { buildForm } from './form';
import {
  allowedOriginsFor,
  InitMessage,
  isFromParent,
  isMessageObject,
  makeSend,
  parseInit,
  Send,
} from './messages';
import { measureHeight, watchHeight } from './sizing';
import { tokenize } from './tokenize';
import { ErrorKey, Field, fieldErrors, FIELDS, rulesFor } from './validation';

export interface CardPageOptions {
  allowedOrigins?: string[];
  parent?: Window;
}

export function showCardPage(doc: Document, options?: CardPageOptions): void {
  const root = doc.getElementById('card-page');
  if (!root) {
    return;
  }
  // Nothing an app sends can change these.
  const allowedOrigins =
    options && options.allowedOrigins
      ? options.allowedOrigins.slice()
      : allowedOriginsFor(window.location.host);
  const parent = options && options.parent ? options.parent : window.parent;

  let started = false;

  const start = (init: InitMessage, origin: string, send: Send) => {
    started = true;
    // The app's look, set through the CSSOM so style-src 'self' still holds.
    cssVarsFor(init.style || {}).forEach(([name, value]) => {
      doc.documentElement.style.setProperty(name, value);
    });
    const form = buildForm(doc, root, init);
    const rules = rulesFor(init);
    let showAll = false;
    let inFlight = false;

    const sendChange = () => {
      const values = form.values();
      const errors = fieldErrors(values, rules);
      const shownFields: Field[] = showAll ? FIELDS : form.touched();
      const brand = card.info.type(values.cardNumber);
      form.showErrors(errors, shownFields);
      form.setBrand(brand);

      const shown: { [field: string]: ErrorKey[] } = {};
      shownFields.forEach((field) => {
        const key = errors[field];
        if (key) {
          shown[field] = [key];
        }
      });
      send({
        type: 'change',
        valid: Object.keys(errors).length === 0,
        brand,
        errors: shown,
      });
    };

    const runTokenize = (id: string | number) => {
      if (inFlight) {
        // Answer, so an app that timed out and asks again isn't left waiting.
        send({ type: 'error', id, code: 'busy' });
        return;
      }
      const values = form.values();
      if (Object.keys(fieldErrors(values, rules)).length > 0) {
        showAll = true;
        sendChange();
        send({ type: 'error', id, code: 'invalid' });
        return;
      }
      inFlight = true;
      tokenize(values, init).subscribe(
        (result) => {
          inFlight = false;
          send({ type: 'result', id, ...result });
          // The emptied CVV box starts fresh: no error shows until the donor leaves it or the
          // app asks again. The change tells the app the page may no longer be valid.
          form.clearCvv();
          showAll = false;
          sendChange();
        },
        (error: unknown) => {
          inFlight = false;
          // Only TSYS's reason code may go back, and only when it passes the check.
          const tsysCode = readTsysCode(
            typeof error === 'object' && error !== null
              ? (error as { tsysCode?: unknown }).tsysCode
              : undefined,
          );
          const message: { type: string; [key: string]: unknown } = {
            type: 'error',
            id,
            code: 'tokenize-failed',
          };
          if (tsysCode !== undefined) {
            message.tsysCode = tsysCode;
          }
          send(message);
        },
      );
    };

    form.onChange(sendChange);

    window.addEventListener('message', (event: MessageEvent) => {
      const data: unknown = event.data;
      if (
        event.origin !== origin ||
        !isFromParent(event, allowedOrigins, parent) ||
        !isMessageObject(data) ||
        data.v !== 1 ||
        data.type !== 'tokenize' ||
        (typeof data.id !== 'string' && typeof data.id !== 'number')
      ) {
        return;
      }
      runTokenize(data.id);
    });

    send({ type: 'ready', height: measureHeight(doc) });
    watchHeight(doc, (height) => send({ type: 'resize', height }));
  };

  const onInit = (event: MessageEvent) => {
    if (started || !isFromParent(event, allowedOrigins, parent)) {
      return;
    }
    const data: unknown = event.data;
    if (!isMessageObject(data) || data.type !== 'init') {
      return;
    }
    const send = makeSend(parent, event.origin);
    const init = parseInit(data);
    if (!init) {
      send({ type: 'error', code: 'bad-init' });
      return;
    }
    window.removeEventListener('message', onInit);
    start(init, event.origin, send);
  };

  window.addEventListener('message', onInit);
}

showCardPage(document);
