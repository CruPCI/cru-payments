# CRUPAY-2: CVV check crashes on an unknown card type name

Ticket: https://flightdeck.cru.org/cru/browse/CRUPAY-2

## Why

Cru Payments checks that a card's security code (CVV) has the right number of
digits for the kind of card: 4 digits for American Express, 3 for the others.
The app tells the library which kind of card it is by name.

If an app passes a card name the library does not know, such as "VISA" in
capital letters, "Amex" or a typo, the check does not answer yes or no. It
crashes. On a payment page, that breaks the form check for the security code
field, so the donor can get stuck.

Today no app does this. Give Site and ERT always ask the library for the card
name first, and the library only ever gives back a name it knows, or nothing.
We found no sign of this crash in our error tracking for Give Site in the
last 90 days. So this is a fix for a trap that is waiting, not for something
donors hit today. It is also a small, safe change to try the new agent
workflow on.

## What changes for the apps that use Cru Payments

- **Give Site, ERT and Summer Missions:** nothing they can see. They only pass
  card names the library knows, or no name, and those work exactly as before.
- **Any app that passes an unknown card name:** the security code check stops
  crashing. It treats an unknown card name the same way it already treats a
  missing one. It skips the "right length for this kind of card" rule and
  still applies the general rules (not blank, at least 3 digits, at most 4).
- No new features, no renamed functions, no changed error messages.

## In scope

- The security code check, when it is given a card name it does not know.
- All three ways an app can ask about the security code: the "is the length
  right for this card" check, the "is the whole security code valid" check,
  and the list of error messages.

## Out of scope

- Recognising other spellings, like "VISA" or "Amex", as the real card. An
  unknown name is treated as unknown. It is not guessed at.
- The card number checks, the expiry date checks and the bank account side.
- Sending card details to TSYS. That does not change.
- The README's small mistake where it says the "whole security code" check
  takes a card number. It takes a card name. That is a separate docs fix.

## Acceptance criteria

1. Given a card name the library does not know (for example "VISA", "visa",
   "Amex", "Mastercard", "Visa " with a trailing space, or "Unknown"), the
   "is the length right for this card" check answers yes for any security
   code, and does not crash.
2. Given an unknown card name and a security code of 3 or 4 digits, the "is
   the whole security code valid" check answers yes, and does not crash.
3. Given an unknown card name and a security code that breaks a general rule
   (blank, 2 digits, or 5 digits), the "is the whole security code valid"
   check still answers no.
4. Given an unknown card name, the list of error messages has no "CVV is not
   valid for this card type" message. It still has the general messages when
   they apply. For example, 2 digits still gives "CVV must contain at least 3
   digits", and 5 digits still gives "CVV cannot contain more than 4 digits".
5. Known card names work exactly as before. For example, Visa with a 4-digit
   code is still rejected with "CVV is not valid for this card type", and
   American Express with a 4-digit code is still accepted.
6. A missing card name (none given, or an empty name) works exactly as before.
   The length-for-card check is skipped.

Risky: yes

## Questions for the BA

None.

## Design notes

**Files:** `src/credit-card/cvv/cvv.ts` (and its spec, written by the
checker). No other app code changes. The answer keys go in
`src/answer-key/CRUPAY-2/`.

**Today:** `validateCardTypeLength(input, cardType)` returns `true` when
`cardType` is falsy. Otherwise it does
`cardTypeConsts.filter(c => c.name === cardType)[0].cvvLengths`. For a name
that is not one of `Visa`, `MasterCard`, `American Express`, `Discover`,
`Diners Club` (exact, case-sensitive), `[0]` is `undefined`, and reading
`.cvvLengths` throws a `TypeError`. `validateAll` and `errors` both call it,
so they throw too. `creditCard.validate` and `creditCard.encrypt` pass
`card.info.type(cardNumber)`, which is `getCardTypeName`: always an exact
known name or `''`. So they can't reach the crash.

**Approaches considered**

- **A. Treat an unknown name like a missing one (chosen).** Look up the
  entry, and if none is found, return `true`. This is the smallest change. It
  matches the existing "no card type, so don't judge the length" rule, and it
  never blocks a donor because of an app's naming mistake.
- B. Match names ignoring case and spaces, so "VISA" checks as Visa. This adds
  behaviour nobody asked for, and still needs A for names like "Amex". Out of
  scope.
- C. Return `false` (reject) for an unknown name. This would block donors
  because an app passed a bad name, and in `errors()` it would show "CVV is
  not valid for this card type", which would be wrong. Rejected.

**Build notes**

- Keep it ES5-safe. The bundles target old browsers, so use `filter(...)[0]`
  and a check, not `Array.prototype.find`.
- Don't change any exported name, signature or message string.
- A truthy non-string card type from plain JS (like `123`) also finds no
  match, so the same guard covers it.
- No card data is logged, stored or put in an error. The fix removes a thrown
  error. It doesn't add one.

**Public API and version:** `creditCard.cvv.validate.cardTypeLength`,
`creditCard.cvv.validate.all` and `creditCard.cvv.errors` keep their names,
signatures and messages. Inputs that used to throw now return a value. That's
a bug fix, so a **patch** version.

**Test inputs for the answer keys** (through `src/credit-card/credit-card.ts`'s
`cvv` export):

- Unknown names: `'VISA'`, `'visa'`, `'Amex'`, `'Mastercard'`, `'Visa '`,
  `'Unknown'`.
- `cardTypeLength`: `'123'` and `'1234'` with each unknown name give `true`.
- `all`: `'123'` and `'1234'` with an unknown name give `true`. `''`, `'12'`
  and `'12345'` with an unknown name give `false`.
- `errors`: `('123', 'Amex')` gives `[]`. `('12', 'VISA')` gives
  `['CVV must contain at least 3 digits']`. `('12345', 'visa')` gives
  `['CVV cannot contain more than 4 digits']`. `('', 'Amex')` gives
  `['CVV cannot be blank', 'CVV must contain at least 3 digits']`.
- Note: `all('', unknown)`, `all('12', unknown)` and `all('12345', unknown)`
  already return `false` today, because the earlier checks stop before the
  card-type lookup. Keep them, but the criteria are only proven by the inputs
  that throw today (`cardTypeLength`, `all('123'/'1234', unknown)` and every
  `errors(..., unknown)` call).
- Unchanged: `errors('1234', 'Visa')` gives
  `['CVV is not valid for this card type']`.
  `cardTypeLength('1234', 'American Express')` gives `true`.
  `cardTypeLength('123', 'American Express')` gives `false`.
  `cardTypeLength('1234')` and `cardTypeLength('1234', '')` give `true`.
