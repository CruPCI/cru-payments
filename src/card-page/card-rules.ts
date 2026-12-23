// The card page's card rules are the library's own, in
// src/credit-card/card-rules.ts. This file only passes them on for the specs
// that import it from here.
export { card, cvv, expiryDate, validate } from '../credit-card/card-rules';
