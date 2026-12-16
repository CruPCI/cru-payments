// EP-2341 answer key, criterion 13 (library code part) and the part of
// criterion 1 that keeps the card page's line of text. It pins the public API
// that Give Site, ERT and Summer Missions call, so the test-only button never
// shows up in it, and checks #card-page still gets exactly its EP-2340 text.
// It passes today on purpose and must still pass after the button is added.
// The build, dist/ and the npm file list are checked outside Karma.
import * as index from '../../index';
import * as creditCard from '../../credit-card/credit-card';
import * as bankAccount from '../../bank-account/bank-account';
import { showCardPage } from '../../card-page/card-page';

function sortedKeys(value: object): string[] {
  return Object.keys(value).sort();
}

describe('EP-2341 answer key: library apps install is unchanged', () => {
  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 16));
  });

  afterEach(() => {
    jasmine.clock().uninstall();
  });

  it('index exports only bankAccount and creditCard', () => {
    expect(sortedKeys(index)).toEqual(['bankAccount', 'creditCard']);
    expect(index.creditCard).toBe(creditCard);
    expect(index.bankAccount).toBe(bankAccount);
  });

  it('creditCard exports the same names', () => {
    expect(sortedKeys(creditCard)).toEqual([
      'card',
      'cvv',
      'encrypt',
      'expiryDate',
      'init',
      'validate',
    ]);
    expect(sortedKeys(creditCard.card)).toEqual(['errors', 'info', 'validate']);
    expect(sortedKeys(creditCard.card.validate)).toEqual([
      'all',
      'checksum',
      'knownType',
      'maxLength',
      'minLength',
      'typeLength',
    ]);
    expect(sortedKeys(creditCard.card.info)).toEqual([
      'expectedLengthForType',
      'type',
    ]);
    expect(sortedKeys(creditCard.cvv)).toEqual(['errors', 'validate']);
    expect(sortedKeys(creditCard.cvv.validate)).toEqual([
      'all',
      'cardTypeLength',
      'maxLength',
      'minLength',
    ]);
    expect(sortedKeys(creditCard.expiryDate)).toEqual(['errors', 'validate']);
    expect(sortedKeys(creditCard.expiryDate.validate)).toEqual([
      'all',
      'month',
      'year',
    ]);
    expect(typeof creditCard.init).toBe('function');
    expect(typeof creditCard.validate).toBe('function');
    expect(typeof creditCard.encrypt).toBe('function');
  });

  it('bankAccount exports the same names', () => {
    expect(sortedKeys(bankAccount)).toEqual([
      'accountNumber',
      'encrypt',
      'init',
      'routingNumber',
      'validate',
    ]);
    expect(sortedKeys(bankAccount.routingNumber)).toEqual([
      'errors',
      'validate',
    ]);
    expect(sortedKeys(bankAccount.routingNumber.validate)).toEqual([
      'all',
      'checksum',
      'length',
    ]);
    expect(sortedKeys(bankAccount.accountNumber)).toEqual([
      'errors',
      'validate',
    ]);
    expect(sortedKeys(bankAccount.accountNumber.validate)).toEqual([
      'all',
      'maxLength',
      'minLength',
    ]);
    expect(typeof bankAccount.init).toBe('function');
    expect(typeof bankAccount.validate).toBe('function');
    expect(typeof bankAccount.encrypt).toBe('function');
  });

  it('card checks still give the same answers', () => {
    expect(creditCard.card.validate.all('4111111111111111')).toBe(true);
    expect(creditCard.card.validate.all('4111111111111112')).toBe(false);
    expect(creditCard.card.info.type('4111111111111111')).toBe('Visa');
    expect(creditCard.cvv.validate.cardTypeLength('123', 'VISA')).toBe(true);
  });

  it('a bad card still fails encrypt on the error channel with the same string', (done) => {
    creditCard.encrypt('4111111111111112', '123', '12', '2099').subscribe(
      () => {
        fail('expected an error, got a value');
        done();
      },
      (error: unknown) => {
        expect(error).toBe('Credit card details invalid');
        done();
      },
    );
  });

  it('a bad bank account still fails encrypt on the error channel with the same string', (done) => {
    bankAccount.encrypt('1').subscribe(
      () => {
        fail('expected an error, got a value');
        done();
      },
      (error: unknown) => {
        expect(error).toBe('Bank account number invalid');
        done();
      },
    );
  });

  it('#card-page still holds exactly the EP-2340 line of text', () => {
    const doc = document.implementation.createHTMLDocument('card page');
    const target = doc.createElement('main');
    target.id = 'card-page';
    doc.body.appendChild(target);

    showCardPage(doc);

    expect(target.textContent).toBe('Cru card page, v1');
  });
});
