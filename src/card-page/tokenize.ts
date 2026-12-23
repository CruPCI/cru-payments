// Swaps the card number for a TSYS token. The full number goes only to TSYS.
// Errors carry no detail: TSYS's message and data never leave this function.
// The one exception: when TSYS's error has a reason code like TSEPERR911, the
// error is { tsysCode } with only that code, checked by tsysCodeFromError.
// CVV-only and edit with no new number never call TSYS.
import { Observable } from 'rxjs/Observable';
import 'rxjs/add/observable/of';
import { Observer } from 'rxjs/Observer';
import { Subscription } from 'rxjs/Subscription';
import { tsysCodeFromError } from '../card-messages/card-messages';
import { card, encrypt } from '../credit-card/card-rules';
import { init as initTsys } from '../payment-providers/tsys/tsys';
import { cleanInput } from '../utils/parsing';
import { InitMessage } from './messages';
import { FormValues, keepsSavedNumber, rulesFor } from './validation';

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

export function tokenize(
  values: FormValues,
  init: InitMessage,
): Observable<Record<string, unknown>> {
  if (init.mode === 'cvv-only') {
    return Observable.of<Record<string, unknown>>({
      cvv: cleanInput(values.cvv),
    });
  }
  if (keepsSavedNumber(values, rulesFor(init))) {
    // The saved card stays; only the expiry may have changed.
    return Observable.of<Record<string, unknown>>({
      unchanged: true,
      expiryMonth: values.expiryMonth,
      expiryYear: values.expiryYear,
    });
  }
  return new Observable((observer: Observer<Record<string, unknown>>) => {
    let done = false;
    let subscription: Subscription | undefined;
    const fail = (tsysCode?: string) => {
      if (!done) {
        done = true;
        observer.error(tsysCode === undefined ? undefined : { tsysCode });
      }
    };

    try {
      const number = cleanInput(values.cardNumber);
      const code = init.cvv ? cleanInput(values.cvv) : null;
      initTsys(init.env, init.deviceId, init.manifest);
      // The library's own encrypt: it checks the card first, so a bad card
      // never reaches TSYS, and its error then carries no tsysCode.
      subscription = encrypt(
        number,
        code,
        values.expiryMonth,
        values.expiryYear,
      ).subscribe(
        (response: { [key: string]: unknown } | null) => {
          if (done) {
            return;
          }
          const token = response && response.tsepToken;
          const transactionId = response && response.transactionID;
          const maskedCardNumber = response && response.maskedCardNumber;
          if (
            !isNonEmptyString(token) ||
            !isNonEmptyString(transactionId) ||
            !isNonEmptyString(maskedCardNumber)
          ) {
            fail();
            return;
          }
          const result: Record<string, unknown> = {
            tsepToken: token,
            transactionId,
            maskedCardNumber,
            bin: number.slice(0, 6),
            cardType: card.info.type(number),
            expiryMonth: values.expiryMonth,
            expiryYear: values.expiryYear,
          };
          if (code !== null) {
            result.cvv = code;
          }
          done = true;
          observer.next(result);
          observer.complete();
        },
        (error: unknown) => fail(tsysCodeFromError(error)),
        () => fail(),
      );
    } catch {
      fail();
    }

    return () => {
      if (subscription) {
        subscription.unsubscribe();
      }
    };
  });
}
