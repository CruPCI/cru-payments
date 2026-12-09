// Rule 4: checksums behave.
// Changing any one digit of a valid test card number (Luhn) or a valid test
// routing number (ABA checksum) makes it fail validation.
import * as fc from 'fast-check';
import * as creditCard from '../credit-card/credit-card';
import * as bankAccount from '../bank-account/bank-account';

const NUM_RUNS = 500;

// Well-known test card numbers, not real cards
const testCardNumbers = [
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

// Known valid test routing numbers
const testRoutingNumbers = ['021000021', '011000015', '267084131', '021300420'];

// Pick a base number, a position in it and a new digit that is not the old one
function oneDigitChange(bases: string[]) {
  return fc
    .constantFrom(...bases)
    .chain((base) =>
      fc.record({
        base: fc.constant(base),
        position: fc.nat({ max: base.length - 1 }),
        shift: fc.integer({ min: 1, max: 9 }),
      }),
    )
    .map(({ base, position, shift }) => {
      const oldDigit = Number(base.charAt(position));
      const newDigit = String((oldDigit + shift) % 10);
      return {
        base,
        changed: base.slice(0, position) + newDigit + base.slice(position + 1),
      };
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
      fc.property(oneDigitChange(testCardNumbers), ({ base, changed }) => {
        return (
          changed !== base &&
          changed.length === base.length &&
          creditCard.card.validate.checksum(changed) === false &&
          creditCard.card.validate.all(changed) === false
        );
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('changing one digit of a routing number fails the ABA check', () => {
    fc.assert(
      fc.property(oneDigitChange(testRoutingNumbers), ({ base, changed }) => {
        return (
          changed !== base &&
          changed.length === base.length &&
          bankAccount.routingNumber.validate.checksum(changed) === false &&
          bankAccount.routingNumber.validate.all(changed) === false
        );
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
