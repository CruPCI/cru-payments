// Rule 6: the validators agree with each other.
// Apps show a donor the errors list and use validate.all to decide whether to
// go on, so the two must give the same answer: for the expiry date and the
// account number, validate.all is true exactly when errors is empty, and
// exactly when every single check passes. creditCard.encrypt must refuse
// exactly the details validate rejects, so it never sends details the page
// told the donor were wrong, or the other way round.
// No live calls: TSYS is stubbed with spies.
import * as fc from 'fast-check';
import { Observable } from 'rxjs/Observable';
import 'rxjs/add/observable/of';
import * as bankAccount from '../bank-account/bank-account';
import * as creditCard from '../credit-card/credit-card';
import * as tsys from '../payment-providers/tsys/tsys';
import { anyInput, digitsArb, testCardNumbers } from './helpers';

// A failure prints a seed and path. helpers.ts says how to replay it.
const NUM_RUNS = 300;
const TIMEOUT = 60000;

// Test RSA public key, the same one tsys.spec.ts uses
const validKey =
  '-----BEGIN PUBLIC KEY-----MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCH+HoBX8drfBn88Z49gYnK7Z9FVbbBg76lXHfoEUSPHLuzQ9ws4fR3PzDcKO3VIb6/9g3VBfFvMLrdimAGRwqmm4kk/JnnDFWF/HBVmncRTtDkNPuEN15+XJSB8RcvUVQ7s8gkutCU/w2ZXzI5+7XpEyX08Ao7f2IKuncBQmDQJwIDAQAB-----END PUBLIC KEY-----';

// Random input almost never passes the first check, so mix in values that
// pass some or all of the checks: test numbers, the same numbers with one
// digit changed, and random digit strings of a likely length.
function oneDigitChanged(numbers: string[]) {
  return fc
    .tuple(
      fc.constantFrom(...numbers),
      fc.nat(),
      fc.integer({ min: 1, max: 9 }),
    )
    .map(([base, index, shift]) => {
      const position = index % base.length;
      const digit = String((Number(base.charAt(position)) + shift) % 10);
      return base.slice(0, position) + digit + base.slice(position + 1);
    });
}

const cardNumberInput: fc.Arbitrary<string | number> = fc.oneof(
  fc.constantFrom(...testCardNumbers),
  oneDigitChanged(testCardNumbers),
  digitsArb(12, 17),
  anyInput,
);

const accountNumberInput: fc.Arbitrary<string | number> = fc.oneof(
  digitsArb(0, 20),
  anyInput,
);

const cvvInput: fc.Arbitrary<string | number> = fc.oneof(
  digitsArb(2, 5),
  anyInput,
);

// Around the mocked date (April 2015), so past, current and future all show up
const monthInput: fc.Arbitrary<string | number> = fc.oneof(
  fc.integer({ min: -1, max: 14 }),
  fc.integer({ min: 1, max: 12 }).map((month) => String(month)),
  anyInput,
);
const yearInput: fc.Arbitrary<string | number> = fc.oneof(
  fc.integer({ min: 2013, max: 2018 }),
  fc.integer({ min: 2013, max: 2018 }).map((year) => String(year)),
  anyInput,
);

describe('property: validators agree with each other', () => {
  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2015, 3, 1)); // Apr 01 2015
  });

  afterEach(() => {
    jasmine.clock().uninstall();
  });

  it('expiry date: all is true exactly when errors is empty and every check passes', () => {
    fc.assert(
      fc.property(monthInput, yearInput, (month, year) => {
        const { validate, errors } = creditCard.expiryDate;
        const all = validate.all(month, year);
        const everyCheck = validate.month(month, year) && validate.year(year);
        return all === (errors(month, year).length === 0) && all === everyCheck;
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('account number: all is true exactly when errors is empty and every check passes', () => {
    fc.assert(
      fc.property(accountNumberInput, (input) => {
        const { validate, errors } = bankAccount.accountNumber;
        const all = validate.all(input);
        const everyCheck =
          validate.minLength(input) && validate.maxLength(input);
        return all === (errors(input).length === 0) && all === everyCheck;
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('property: encrypt refuses exactly what validate rejects', () => {
  // Passes check 'refused' when encrypt says the details are invalid, and
  // 'sent' when it goes on to encrypt them. Resolves to what check returns.
  function outcome(
    observable: Observable<unknown>,
    refusal: string,
    check: (result: string) => boolean,
  ): Promise<boolean> {
    return observable
      .toPromise()
      .then(
        () => 'sent',
        (error) => {
          // Any other error means encrypt went past validation
          return error === refusal ? 'refused' : 'sent';
        },
      )
      .then(check);
  }

  describe('creditCard.encrypt', () => {
    beforeEach(() => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2015, 3, 1)); // Apr 01 2015
      spyOn(tsys, '_fetchTsysData').and.returnValue(
        Observable.of({ url: '<url>', key: validKey, keyId: '<keyId>' }),
      );
      spyOn(tsys, '_makeRequest').and.returnValue(
        Observable.of({ status: 'PASS', tsepToken: 'test-token' }),
      );
      tsys.init('staging', '<deviceId>', '<manifest>');
    });

    afterEach(() => {
      jasmine.clock().uninstall();
    });

    it(
      'refuses exactly the details validate rejects',
      (done) => {
        fc.assert(
          fc.asyncProperty(
            cardNumberInput,
            cvvInput,
            monthInput,
            yearInput,
            (card, cvv, month, year) =>
              outcome(
                creditCard.encrypt(card, cvv, month, year),
                'Credit card details invalid',
                (result) =>
                  (result === 'refused') ===
                  !creditCard.validate(card, cvv, month, year),
              ),
          ),
          { numRuns: NUM_RUNS },
        ).then(done, done.fail);
      },
      TIMEOUT,
    );
  });
});
