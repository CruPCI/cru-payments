// pay.cru.org card page: shows the card boxes in the app's frame and talks to the app only by postMessage.
// PCI: no console output, no storage, and card data never leaves except to TSYS and the result message.
import { card } from '../credit-card/credit-card';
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
import { ErrorKey, Field, fieldErrors, FIELDS, FormRules } from './validation';

export interface CardPageOptions {
  allowedOrigins?: string[];
  parent?: Window;
}

function isMessageId(id: unknown): id is string | number {
  return typeof id === 'string' || typeof id === 'number';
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
    const form = buildForm(doc, root, init);
    const rules: FormRules = {
      mode: init.mode,
      cvv: init.cvv,
      numberLocked: init.numberLocked === true,
    };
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
        () => {
          inFlight = false;
          send({ type: 'error', id, code: 'tokenize-failed' });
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
        !isMessageId(data.id)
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
