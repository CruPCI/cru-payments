// Swaps the card number for a TSYS token. The full number goes only to TSYS.
// Errors carry no detail: TSYS's message and data never leave this function.
import { Observable } from 'rxjs/Observable';
import { Observer } from 'rxjs/Observer';
import { Subscription } from 'rxjs/Subscription';
import { card, encrypt, init as initTsys } from '../credit-card/credit-card';
import { cleanInput } from '../utils/parsing';
import { InitMessage } from './messages';
import { FormValues } from './validation';

export function tokenize(
  values: FormValues,
  init: InitMessage,
): Observable<Record<string, unknown>> {
  return new Observable((observer: Observer<Record<string, unknown>>) => {
    let done = false;
    let subscription: Subscription | undefined;
    const fail = () => {
      if (!done) {
        done = true;
        observer.error(undefined);
      }
    };

    try {
      const number = cleanInput(values.cardNumber);
      const code = init.cvv ? cleanInput(values.cvv) : null;
      initTsys(init.env, init.deviceId, init.manifest);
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
          if (typeof token !== 'string' || token === '') {
            fail();
            return;
          }
          const result: Record<string, unknown> = {
            tsepToken: token,
            transactionId: response.transactionID,
            maskedCardNumber: response.maskedCardNumber,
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
        fail,
        fail,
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
