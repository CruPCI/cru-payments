// Shared helpers for the property specs in this folder. Test only: only
// .spec.ts files import this, so it never reaches the webpack bundles.
//
// Replaying a failure: fast-check picks a new random seed on every run, so
// each run tries new inputs. When a property fails, fast-check prints the
// seed and path it used. To run that exact case again, add them to the
// failing spec's options for a moment, for example
// `fc.assert(property, { numRuns: NUM_RUNS, seed: 1234, path: '0:1' })`.
// Take them out again before you commit.
import { Observable } from 'rxjs/Observable';
import 'rxjs/add/operator/toPromise';

// Well-known test card numbers, not real cards. Each passes the Luhn check.
export const testCardNumbers = [
  '4111111111111111',
  '4012888888881881',
  '4222222222222',
  '5555555555554444',
  '5105105105105100',
  '2223000048400011',
  '378282246310005',
  '371449635398431',
  '6011111111111117',
  '30569309025904',
];

// Runs check on the Observable's value. Fails the spec if it errors instead.
export function checkValue<T>(
  observable: Observable<unknown>,
  check: (value: T) => boolean,
): Promise<boolean> {
  return observable.toPromise().then(
    (value: T) => check(value),
    () => {
      fail('should not have thrown an error');
      return false;
    },
  );
}

// Runs check on the Observable's error. Fails the spec if it emits a value instead.
export function checkError<T>(
  observable: Observable<unknown>,
  check: (error: T) => boolean,
): Promise<boolean> {
  return observable.toPromise().then(
    () => {
      fail('should have thrown an error');
      return false;
    },
    (error: T) => check(error),
  );
}
