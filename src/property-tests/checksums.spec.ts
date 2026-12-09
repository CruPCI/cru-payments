// Rule 4: checksums behave.
// Changing any one digit of a valid test card number (Luhn) or a valid test
// routing number (ABA checksum) makes it fail validation.
import * as fc from 'fast-check';
import * as creditCard from '../credit-card/credit-card';
import * as bankAccount from '../bank-account/bank-account';
import { testCardNumbers } from './helpers';

// A failure prints a seed and path. helpers.ts says how to replay it.
const NUM_RUNS = 500;

// Known valid test routing numbers
const testRoutingNumbers = ['021000021', '011000015', '267084131', '021300420'];

// Pick a base number, a position in it and a new digit that is not the old one.
// A shift of 1 to 9 always gives a different digit, so changed never equals base.
function oneDigitChange(bases: string[]) {
  return fc
    .tuple(fc.constantFrom(...bases), fc.nat(), fc.integer({ min: 1, max: 9 }))
    .map(([base, index, shift]) => {
      const position = index % base.length;
      const newDigit = String((Number(base.charAt(position)) + shift) % 10);
      return base.slice(0, position) + newDigit + base.slice(position + 1);
    });
}

describe('property: checksums behave', () => {
  it('every base test card number is valid', () => {
    testCardNumbers.forEach((cardNumber) => {
      expect(creditCard.card.validate.checksum(cardNumber)).toEqual(true);
      expect(creditCard.card.validate.all(cardNumber)).toEqual(true);
    });
  });

  it('every base test routing number is valid', () => {
    testRoutingNumbers.forEach((routingNumber) => {
      expect(
        bankAccount.routingNumber.validate.checksum(routingNumber),
      ).toEqual(true);
      expect(bankAccount.routingNumber.validate.all(routingNumber)).toEqual(
        true,
      );
    });
  });

  it('changing one digit of a card number fails the Luhn check', () => {
    fc.assert(
      fc.property(oneDigitChange(testCardNumbers), (changed) => {
        return (
          creditCard.card.validate.checksum(changed) === false &&
          creditCard.card.validate.all(changed) === false
        );
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('changing one digit of a routing number fails the ABA check', () => {
    fc.assert(
      fc.property(oneDigitChange(testRoutingNumbers), (changed) => {
        return (
          bankAccount.routingNumber.validate.checksum(changed) === false &&
          bankAccount.routingNumber.validate.all(changed) === false
        );
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
