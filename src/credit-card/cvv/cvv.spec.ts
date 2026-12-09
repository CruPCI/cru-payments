import * as cvv from './cvv';
import * as parsing from '../../utils/parsing';
import * as creditCard from '../credit-card';

describe('cvv', () => {
  describe('validateMinLength', () => {
    it('should clean input', () => {
      spyOn(parsing, 'cleanInput').and.callThrough();
      cvv.validateMinLength(123);
      expect(parsing.cleanInput).toHaveBeenCalledWith(123);
    });
    it('should return false if length is less than 3', () => {
      expect(cvv.validateMinLength(undefined)).toEqual(false);
      expect(cvv.validateMinLength(null)).toEqual(false);
      expect(cvv.validateMinLength('')).toEqual(false);
      expect(cvv.validateMinLength(1)).toEqual(false);
      expect(cvv.validateMinLength(12)).toEqual(false);
      expect(cvv.validateMinLength('12')).toEqual(false);
    });
    it('should return true if length is at least 3', () => {
      expect(cvv.validateMinLength(123)).toEqual(true);
      expect(cvv.validateMinLength('1234')).toEqual(true);
      expect(cvv.validateMinLength('12345')).toEqual(true);
    });
  });
  describe('validateMaxLength', () => {
    it('should clean input', () => {
      spyOn(parsing, 'cleanInput').and.callThrough();
      cvv.validateMaxLength(123);
      expect(parsing.cleanInput).toHaveBeenCalledWith(123);
    });
    it('should return true if length is at most 4', () => {
      expect(cvv.validateMaxLength(undefined)).toEqual(true);
      expect(cvv.validateMaxLength(null)).toEqual(true);
      expect(cvv.validateMaxLength('')).toEqual(true);
      expect(cvv.validateMaxLength(1)).toEqual(true);
      expect(cvv.validateMaxLength(12)).toEqual(true);
      expect(cvv.validateMaxLength('123')).toEqual(true);
      expect(cvv.validateMaxLength('1234')).toEqual(true);
      expect(cvv.validateMaxLength(1234)).toEqual(true);
    });
    it('should return false if length greater than 4', () => {
      expect(cvv.validateMaxLength(12345)).toEqual(false);
      expect(cvv.validateMaxLength('12345')).toEqual(false);
      expect(cvv.validateMaxLength('123456')).toEqual(false);
      expect(cvv.validateMaxLength(1234567)).toEqual(false);
    });
  });
  describe('validateCardTypeLength', () => {
    it('should clean input', () => {
      spyOn(parsing, 'cleanInput').and.callThrough();
      cvv.validateCardTypeLength(123, 'Visa');
      expect(parsing.cleanInput).toHaveBeenCalledWith(123);
    });
    it('should return true if cardType is not set', () => {
      expect(cvv.validateCardTypeLength(123)).toEqual(true);
      expect(cvv.validateCardTypeLength(1234)).toEqual(true);
    });
    it('should return true if cvv length is correct for the given card type', () => {
      expect(cvv.validateCardTypeLength(123, 'Visa')).toEqual(true);
      expect(cvv.validateCardTypeLength(123, 'MasterCard')).toEqual(true);
      expect(cvv.validateCardTypeLength(1234, 'American Express')).toEqual(
        true,
      );
      expect(cvv.validateCardTypeLength(123, 'Discover')).toEqual(true);
      expect(cvv.validateCardTypeLength(123, 'Diners Club')).toEqual(true);
    });
    it('should return false if cvv length is incorrect for the given card type', () => {
      expect(cvv.validateCardTypeLength(12, 'Visa')).toEqual(false);
      expect(cvv.validateCardTypeLength(1234, 'Visa')).toEqual(false);
      expect(cvv.validateCardTypeLength(12345, 'Visa')).toEqual(false);
      expect(cvv.validateCardTypeLength(12, 'MasterCard')).toEqual(false);
      expect(cvv.validateCardTypeLength(1234, 'MasterCard')).toEqual(false);
      expect(cvv.validateCardTypeLength(12345, 'MasterCard')).toEqual(false);
      expect(cvv.validateCardTypeLength(123, 'American Express')).toEqual(
        false,
      );
      expect(cvv.validateCardTypeLength(12345, 'American Express')).toEqual(
        false,
      );
      expect(cvv.validateCardTypeLength(12, 'Discover')).toEqual(false);
      expect(cvv.validateCardTypeLength(1234, 'Discover')).toEqual(false);
      expect(cvv.validateCardTypeLength(12345, 'Discover')).toEqual(false);
      expect(cvv.validateCardTypeLength(12, 'Diners Club')).toEqual(false);
      expect(cvv.validateCardTypeLength(1234, 'Diners Club')).toEqual(false);
      expect(cvv.validateCardTypeLength(12345, 'Diners Club')).toEqual(false);
    });
  });
  describe('validateAll', () => {
    it('should return true if cvv is valid', () => {
      expect(cvv.validateAll(123)).toEqual(true);
      expect(cvv.validateAll(1234)).toEqual(true);
      expect(cvv.validateAll('123')).toEqual(true);
      expect(cvv.validateAll('1234')).toEqual(true);
      expect(cvv.validateAll(9876)).toEqual(true);
      expect(cvv.validateAll('987')).toEqual(true);
      expect(cvv.validateCardTypeLength(1234, 'American Express')).toEqual(
        true,
      );
      expect(cvv.validateCardTypeLength(123, 'Visa')).toEqual(true);
    });
    it('should return false if cvv is invalid', () => {
      expect(cvv.validateAll(undefined)).toEqual(false);
      expect(cvv.validateAll('')).toEqual(false);
      expect(cvv.validateAll(1)).toEqual(false);
      expect(cvv.validateAll(12)).toEqual(false);
      expect(cvv.validateAll('12')).toEqual(false);
      expect(cvv.validateAll(12345)).toEqual(false);
      expect(cvv.validateAll('12345')).toEqual(false);
      expect(cvv.validateAll('123456')).toEqual(false);
      expect(cvv.validateAll(1234567)).toEqual(false);
      expect(cvv.validateCardTypeLength(123, 'American Express')).toEqual(
        false,
      );
      expect(cvv.validateCardTypeLength(1234, 'Visa')).toEqual(false);
    });
  });
  describe('errors', () => {
    it('should return errors for an empty cvv', () => {
      expect(cvv.errors('')).toEqual([
        'CVV cannot be blank',
        'CVV must contain at least 3 digits',
      ]);
    });
    it('should return errors for a cvv without enough digits', () => {
      expect(cvv.errors('12')).toEqual(['CVV must contain at least 3 digits']);
    });
    it('should return errors for a cvv with too many digits', () => {
      expect(cvv.errors('12345')).toEqual([
        'CVV cannot contain more than 4 digits',
      ]);
    });
    it('should return errors for a cvv that is invalid for a card type', () => {
      expect(cvv.errors('123', 'American Express')).toEqual([
        'CVV is not valid for this card type',
      ]);
    });
    it('should return an empty array for a valid cvv', () => {
      expect(cvv.errors('123', 'MasterCard')).toEqual([]);
    });
    it('should return true if cvv is null which indicates that the cvv is optional', () => {
      expect(cvv.validateAll(null)).toEqual(true);
    });
  });
  describe('unknown card types (CRUPAY-2)', () => {
    // Names that exist on every JS object, so a map lookup would find them
    const prototypeNames = [
      'toString',
      'constructor',
      '__proto__',
      'hasOwnProperty',
      'valueOf',
    ];
    // A truthy card type that is not a string, as plain JS could pass it
    const nonStringCardType = 123 as unknown as string;

    it('validateCardTypeLength should return true for any length when the card type is a name found on every object', () => {
      prototypeNames.forEach((cardType) => {
        expect(cvv.validateCardTypeLength('12', cardType)).toEqual(true);
        expect(cvv.validateCardTypeLength('123', cardType)).toEqual(true);
        expect(cvv.validateCardTypeLength('1234', cardType)).toEqual(true);
        expect(cvv.validateCardTypeLength('12345', cardType)).toEqual(true);
      });
    });
    it('validateCardTypeLength should return true when the card type is a truthy non-string', () => {
      expect(cvv.validateCardTypeLength('123', nonStringCardType)).toEqual(
        true,
      );
      expect(cvv.validateCardTypeLength('1234', nonStringCardType)).toEqual(
        true,
      );
    });
    it('validateCardTypeLength should still reject wrong lengths for known names checked next to unknown ones', () => {
      expect(cvv.validateCardTypeLength('1234', 'VISA')).toEqual(true);
      expect(cvv.validateCardTypeLength('1234', 'Visa')).toEqual(false);
      expect(cvv.validateCardTypeLength('1234', 'toString')).toEqual(true);
      expect(cvv.validateCardTypeLength('1234', 'MasterCard')).toEqual(false);
      expect(cvv.validateCardTypeLength('1234', nonStringCardType)).toEqual(
        true,
      );
      expect(cvv.validateCardTypeLength('1234', 'Discover')).toEqual(false);
      expect(cvv.validateCardTypeLength('123', 'Amex')).toEqual(true);
      expect(cvv.validateCardTypeLength('123', 'American Express')).toEqual(
        false,
      );
      expect(cvv.validateCardTypeLength('1234', 'Diners Club')).toEqual(false);
    });
    it('validateCardTypeLength should not rely on Array.prototype.find, which old browsers lack', () => {
      spyOn(
        Array.prototype as unknown as { find: () => void },
        'find',
      ).and.throwError('Array.prototype.find is not ES5');
      expect(cvv.validateCardTypeLength('1234', 'Unknown')).toEqual(true);
      expect(cvv.validateCardTypeLength('1234', 'Visa')).toEqual(false);
      expect(cvv.validateCardTypeLength('1234', 'American Express')).toEqual(
        true,
      );
    });
    it('validateAll should apply only the general rules for an unknown card type', () => {
      prototypeNames.concat([nonStringCardType]).forEach((cardType) => {
        expect(cvv.validateAll('123', cardType)).toEqual(true);
        expect(cvv.validateAll('1234', cardType)).toEqual(true);
        expect(cvv.validateAll('', cardType)).toEqual(false);
        expect(cvv.validateAll('12', cardType)).toEqual(false);
        expect(cvv.validateAll('12345', cardType)).toEqual(false);
      });
    });
    it('errors should return no card type error for an unknown card type', () => {
      prototypeNames.concat([nonStringCardType]).forEach((cardType) => {
        expect(cvv.errors('123', cardType)).toEqual([]);
        expect(cvv.errors('1234', cardType)).toEqual([]);
        expect(cvv.errors('12345', cardType)).toEqual([
          'CVV cannot contain more than 4 digits',
        ]);
      });
    });
    it('errors should return the blank and min length errors for a blank cvv with an unknown card type', () => {
      ['Amex', 'VISA', 'toString', '__proto__', nonStringCardType].forEach(
        (cardType) => {
          expect(cvv.errors('', cardType)).toEqual([
            'CVV cannot be blank',
            'CVV must contain at least 3 digits',
          ]);
        },
      );
    });
  });
  describe('card type from creditCard.validate (CRUPAY-2)', () => {
    beforeEach(function () {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2015, 3, 1)); // Apr 01 2015
    });
    afterEach(function () {
      jasmine.clock().uninstall();
    });
    it('card.info.type should give only a known name or an empty string', () => {
      expect(creditCard.card.info.type('4111111111111111')).toEqual('Visa');
      expect(creditCard.card.info.type('378282246310005')).toEqual(
        'American Express',
      );
      expect(creditCard.card.info.type('9111111111111111')).toEqual('');
    });
    it('validate should still check the cvv length for the card type', () => {
      expect(creditCard.validate('4111111111111111', '123', 4, 2015)).toEqual(
        true,
      );
      expect(creditCard.validate('4111111111111111', '1234', 4, 2015)).toEqual(
        false,
      );
      expect(creditCard.validate('378282246310005', '1234', 4, 2015)).toEqual(
        true,
      );
      expect(creditCard.validate('378282246310005', '123', 4, 2015)).toEqual(
        false,
      );
    });
  });
});
