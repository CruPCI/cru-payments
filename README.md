# Cru Payments

[![Build Status](https://travis-ci.org/CruPCI/cru-payments.svg?branch=master)](https://travis-ci.org/CruPCI/cru-payments)
[![codecov](https://codecov.io/gh/CruPCI/cru-payments/branch/master/graph/badge.svg)](https://codecov.io/gh/CruPCI/cru-payments)

## Breaking changes in v1.2.3

#### `@cruglobal/cru-payments` is the new version of `cru-payments`.

#### You will now need to import `@cruglobal/cru-payments` as a wildcard.

```
import * as cruPayments from '@cruglobal/cru-payments/dist/...';
```

instead of

```
import cruPayments from 'cru-payments/dist/...';
```

All other settings are the same.

## Importing

### Import package

Import using `yarn add @cruglobal/cru-payments` or `npm install @cruglobal/cru-payments --save`

Note: If you only need to accept one type of payment, use one of the specific builds:

- Use `dist/cru-payments.js` for credit cards and bank accounts
- Use `dist/cru-payments-ba.js` for bank accounts only
- Use `dist/cru-payments-cc.js` for credit cards only

#### Use without a module loader

1. Add `node_modules/@cruglobal/cru-payments/dist/cru-payments.js` to a script tag in your app. You may have to move the file somewhere else for it to be publicly accessible.
2. Use the global variable `cruPayments`

#### Use with a module loader

1. `import * as cruPayments from '@cruglobal/cru-payments/dist/cru-payments';`

#### Use with Internet Explorer

Credit card payments do not work in IE 9 or below
Bank account payments do not work in IE 8 or below

### Build and use locally

1. `yarn` or `npm install`
2. `yarn run build` or `npm run build`
3. Use `dist/cru-payments.js` in your app

## Example

### With observable

```js
import * as cruPayments from '@cruglobal/cru-payments/dist/cru-payments';

cruPayments.creditCard.init(
  'production',
  '00000000000000',
  '00000000000000000000',
);
cruPayments.creditCard
  .encrypt('4111111111111111', '123', '03', '2020')
  .subscribe(
    (tokenObj) => {
      console.log({
        tokenizedCardNumber: tokenObj.tsepToken,
        lastFourDigits: tokenObj.maskedCardNumber,
        expirationDate: tokenObj.expirationDate,
        cvv: tokenObj.cvv2,
        cardType: tokenObj.cardType,
        transactionId: tokenObj.transactionID,
      });
    },
    (error) => {
      console.log('Error tokenizing credit card', error);
    },
  );
```

### Converting to promise

```js
import * as cruPayments from '@cruglobal/cru-payments/dist/cru-payments';

cruPayments.creditCard.init(
  'production',
  '00000000000000',
  '00000000000000000000',
);
cruPayments.creditCard
  .encrypt('4111111111111111', '123', '03', '2020')
  .toPromise() // Relies on browser's native promise implementation by default. Will throw error on older browsers.
  .then(
    (tokenObj) => {
      console.log({
        tokenizedCardNumber: tokenObj.tsepToken,
        lastFourDigits: tokenObj.maskedCardNumber,
        expirationDate: tokenObj.expirationDate,
        cvv: tokenObj.cvv2,
        cardType: tokenObj.cardType,
        transactionId: tokenObj.transactionID,
      });
    },
    (error) => {
      console.log('Error tokenizing credit card', error);
    },
  );
```

You can pass a valid ES2015 compatible promise to `.toPromise(PromiseConstructor)` to prevent it from failing on browsers without promise implementations. Passing Angular's `$q` works. Providing a polyfill would also work. See: http://reactivex.io/rxjs/class/es6/Observable.js~Observable.html#instance-method-toPromise

## API Usage

### Credit Card

Note: Use `cruPayments` instead of `cruPayments.creditCard` if using `cru-payments-cc.js`

#### `cruPayments.creditCard.init(environment, deviceId, manifest)`

Must be called at least once before calling `cruPayments.creditCard.encrypt`. If environment is `'production'`, it will grab the code from TSYS's production servers, otherwise it will use TSYS's staging servers.

#### `cruPayments.creditCard.validate(cardNumber, cvv, month, year)`

Returns true if card number, cvv, and expiry date are all valid

#### `cruPayments.creditCard.encrypt(cardNumber, cvv, month, year)`

Returns an Observable of that emits the results of the tokenization. If a `Promise` is desired, call `.toPromise()` on this Observable. `cruPayments.creditCard.init` must have been called first.

#### Card Number

##### `cruPayments.creditCard.card.validate.minLength(cardNumber)`

Returns true if card number has a valid min length

##### `cruPayments.creditCard.card.validate.maxLength(cardNumber)`

Returns true if card number has a valid max length

##### `cruPayments.creditCard.card.validate.knownType(cardNumber)`

Returns true if card type is known by the system

##### `cruPayments.creditCard.card.validate.typeLength(cardNumber)`

Returns true if card type is known by the system and the length is valid for that type

##### `cruPayments.creditCard.card.validate.checksum(cardNumber)`

Returns true if the card number's checksum is valid

##### `cruPayments.creditCard.card.validate.all(cardNumber)`

Returns true if all of the above card validators return true

##### `cruPayments.creditCard.card.errors(cardNumber)`

Returns an array of error message strings. For each invalid validator above (excluding `all`), a string containing an error message for that validator will be added in the above order.

##### `cruPayments.creditCard.card.info.type(cardNumber)`

Returns `'Visa'`, `'MasterCard'`, `'American Express'`, `'Discover'`, `'Diners Club'`, or `''` (if the type is unknown)

##### `cruPayments.creditCard.card.info.expectedLengthForType(cardNumber)`

Returns an array containing the lengths allowed for the detected type. Could be useful in creating error messages.

#### Card CVV

##### `cruPayments.creditCard.cvv.validate.minLength(cvv)`

Returns true if card cvv has a valid min length

##### `cruPayments.creditCard.cvv.validate.maxLength(cvv)`

Returns true if card cvv has a valid max length

##### `cruPayments.creditCard.cvv.validate.cardTypeLength(cvv, cardType)`

Returns true if card cvv length matches the allowed lengths for the given card type

##### `cruPayments.creditCard.cvv.validate.all(cvv, cardNumber)`

Returns true if all of the above cvv validators return true

##### `cruPayments.creditCard.cvv.errors(cvv, cardType)`

Returns an array of error message strings. For each invalid validator above (excluding `all`), a string containing an error message for that validator will be added in the above order.

#### Card Expiry Date

##### `cruPayments.creditCard.expiryDate.validate.month(month, year)`

Returns true if the expiration date is the current month or in the future

##### `cruPayments.creditCard.expiryDate.validate.year(year)`

Returns true if the year is not in the past

##### `cruPayments.creditCard.expiryDate.validate.all(month, year)`

Alias for `cruPayments.creditCard.expiryDate.validate.month`

##### `cruPayments.creditCard.expiryDate.errors(month, year)`

Returns an array of error message strings. For each invalid validator above, a string containing an error message for that validator will be added in the above order.

### Card Fields

`cruPayments.cardFields` shows the pay.cru.org card page in a frame on your page. The donor types the card details into the frame, so scripts on your page never see the card number. The helper relays what the donor is doing, asks the card page for a token and cleans up.

It is in `cru-payments.js` and `cru-payments-cc.js` (as `cruPayments.cardFields` in both). The full file, `cru-payments.js`, also has it as `cruPayments.creditCard.cardFields`, the very same helper. It is not in `cru-payments-ba.js`. Every message the helper and the card page exchange is written down in [docs/card-page-messages.md](docs/card-page-messages.md).

**Not live yet:** the card page is not hosted at pay-stage.cru.org or pay.cru.org yet (EP-2339), so only `env: 'local'` works for now. Each card page also talks only to the app sites on its own list, and ignores every other site:

| `env`        | Sites that may show the card page                                  |
| ------------ | ------------------------------------------------------------------ |
| `local`      | `https://localhost.cru.org:9000`, `https://localhost.cru.org:3001` |
| `staging`    | `https://give-stage2.cru.org`                                      |
| `production` | `https://give.cru.org`                                             |

On any other site the frame loads but never answers, so you get only a `'not-started'` error. To add a site, change the card page's list in `src/card-page/messages.ts`.

#### `cruPayments.cardFields.mount(target, options)`

Adds the card page frame inside `target` and returns a `CardFields` object. `target` is an element or a CSS selector.

```js
const fields = cruPayments.cardFields.mount('#card-fields', {
  env: 'production',
  mode: 'full',
  language: 'en',
  deviceId: '00000000000000',
  manifest: '00000000000000000000',
});
```

Options:

| Option         | Meaning                                                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `env`          | `'local'` (`https://localhost.cru.org:3000`), `'staging'` (`https://pay-stage.cru.org`) or `'production'` (`https://pay.cru.org`). Nothing else. |
| `mode`         | `'full'` for a new card, `'cvv-only'` for a saved card's security code, or `'edit'` to edit a saved card.                                        |
| `language`     | `'en'` or `'es'`.                                                                                                                                |
| `cvv`          | Ask for the security code. Default `true`. Always `true` in `cvv-only`.                                                                          |
| `deviceId`     | TSYS device ID, digits only. Required in `full`, and in `edit` unless `numberLocked` is `true`.                                                  |
| `manifest`     | TSYS manifest, hex digits only (`0`-`9`, `a`-`f`, `A`-`F`). Required when `deviceId` is.                                                         |
| `numberLocked` | `edit` only: the card number can't be changed.                                                                                                   |
| `savedCard`    | `edit` only, required there: `{ lastFour, expiryMonth, expiryYear }`.                                                                            |
| `style`        | The look. See below. With no style, the boxes look like Give's form.                                                                             |
| `layout`       | `'give'`, the only layout so far. Any other value uses Give's.                                                                                   |
| `timeoutMs`    | How long `tokenize()` waits for an answer. Default `30000`, kept between `5000` and `120000`.                                                    |

`mount` throws an `Error` with a fixed message, and adds no frame, when `env`, `mode` or `language` is unknown, `deviceId` or `manifest` is missing where it is required, the target isn't found, or the target already holds card fields that haven't been destroyed.

`mount` does not check `savedCard`. In `edit` mode, a missing `savedCard`, or one with a bad `lastFour` (not 4 digits), `expiryMonth` (not 1 to 12) or `expiryYear` (not 4 digits), comes back later as an `'error'` event with the code `'bad-init'`.

##### `style`

Each key is optional. A value that breaks its rule is ignored, and Give's value is used.

| Key                                                                                                                                 | Rule                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `fontFamily`                                                                                                                        | `'inter'` or `'system'`                                 |
| `fontSize`                                                                                                                          | whole number of px, 12 to 20                            |
| `textColor`, `labelColor`, `backgroundColor`, `inputBackgroundColor`, `borderColor`, `focusColor`, `errorColor`, `placeholderColor` | `#rgb`, `#rrggbb`, `rgb(r,g,b)` or `rgba(r,g,b,a)` only |
| `borderRadius`                                                                                                                      | whole number of px, 0 to 12                             |
| `inputHeight`                                                                                                                       | whole number of px, 28 to 56                            |

`fields.warnings` lists the names of the style keys that were ignored, including unknown keys. It never holds their values.

#### `fields.on(event, handler)`

- `'ready'`: the card page has started. The payload is `{}`.
- `'change'`: the donor typed, left a box, or the errors changed. The payload is `{ valid, brand, errors }`: `valid` is a boolean, `brand` is the card type or `null`, and `errors` maps each field to a list of error names. It never holds card digits.
- `'error'`: the card page could not start. The payload is `{ code, message }`, and the code is only ever `'bad-init'` (it refused the start message) or `'not-started'` (no ready within 15 seconds of the frame loading). After `'bad-init'`, `'not-started'` does not follow for the same load. Token request errors come through `tokenize()`, never this event.

You can add more than one handler for an event. A handler that throws doesn't stop the others.

The frame's height follows the card page's size.

#### `fields.tokenize()`

Returns a `Promise`. Calling it again while one is waiting returns the same promise.

It resolves with:

- `full`, or `edit` with a new number: `{ tsepToken, transactionID, maskedCardNumber, bin, cardType, expiryMonth, expiryYear, cvv }`. `cvv` is left out when the `cvv` option is `false`.
- `cvv-only`: `{ cvv }`
- `edit` with the number left empty: `{ unchanged: true, expiryMonth, expiryYear }`

It rejects with `{ code, message }`, where `message` is a fixed English sentence:

| Code              | Meaning                                                                |
| ----------------- | ---------------------------------------------------------------------- |
| `invalid`         | Some boxes have errors. The card page shows them.                      |
| `tokenize-failed` | The token service failed. May also have `tsysCode` (see below).        |
| `timeout`         | No answer within `timeoutMs`.                                          |
| `busy`            | The card page is still working on an earlier request.                  |
| `reloaded`        | The card page reloaded before it answered. Ask again once it is ready. |
| `destroyed`       | `destroy()` was called before an answer came, or after it.             |
| `not-ready`       | The card page hasn't sent `ready` yet.                                 |

`tsysCode`: when the token service fails with a reason code like `TSEPERR911`, a `tokenize-failed` rejection also has `tsysCode`. It is only ever `TSEPERR` followed by digits; anything else is dropped and the key is left out. It is for developers and logs, not for donors.

The result holds card details (CVV, first six digits, expiry). Don't log or store them.

#### `fields.destroy()`

Removes the frame and its listener, rejects a waiting `tokenize()` with `destroyed`, and frees the target for another `mount`. Safe to call twice.

### Bank Account

Note: Use `cruPayments` instead of `cruPayments.bankAccount` if using `cru-payments-ba.js`

#### `cruPayments.bankAccount.init(environment, backupKey)`

Must be called at least once before calling `cruPayments.bankAccount.encrypt`. If environment is `'production'`, it will grab the encryption key from CCP's production servers, otherwise it will use CCP's staging servers. If the `backupKey` is provided, it will be used when fetching a key from CCP's servers fails.

#### `cruPayments.bankAccount.validate(routingNumber, accountNumber)`

Returns true if routing number and account number are valid

#### `cruPayments.bankAccount.encrypt(accountNumber)`

Returns an Observable of that emits the results of the account number encryption. If a `Promise` is desired, call `.toPromise()` on this Observable. `cruPayments.bankAccount.init` must have been called first.

#### Routing Number

##### `cruPayments.bankAccount.routingNumber.validate.length(routingNumber)`

Returns true if routing number has a valid length

##### `cruPayments.bankAccount.routingNumber.validate.checksum(routingNumber)`

Returns true if routing number has a valid checksum

##### `cruPayments.bankAccount.routingNumber.validate.all(routingNumber)`

Returns true if all of the above routing number validators return true

##### `cruPayments.bankAccount.routingNumber.errors(routingNumber)`

Returns an array of error message strings. For each invalid validator above (excluding `all`), a string containing an error message for that validator will be added in the above order.

#### Account Number

##### `cruPayments.bankAccount.accountNumber.validate.minLength(accountNumber)`

Returns true if account number has a valid min length

##### `cruPayments.bankAccount.accountNumber.validate.maxLength(accountNumber)`

Returns true if account number has a valid max length

##### `cruPayments.bankAccount.accountNumber.validate.all(accountNumber)`

Returns true if all of the above account number validators return true

##### `cruPayments.bankAccount.accountNumber.errors(accountNumber)`

Returns an array of error message strings. For each invalid validator above (excluding `all`), a string containing an error message for that validator will be added in the above order.

## Development

### Installing

`yarn` or `npm install`

#### Start local web server

`yarn run start` or `npm run start`

#### Build library

`yarn run build` or `npm run build`

#### Lint

`yarn run lint` or `npm run lint`

#### Run tests

`yarn run test` or `npm run test`

Tests run in headless Chrome (the system-installed Chrome, or the binary at `CHROME_BIN`). The live integration tests make real network calls to TSYS staging and CCP staging. TSYS staging validates the `Referer` header, so set `TSYS_REFERRER=https://give-stage2.cru.org/` when running the tests (CI provides it via a repository variable).

### Releasing and rolling back

See [docs/safety-nets.md](docs/safety-nets.md) for how a release ships, the smoke tests, and how to roll back a bad version.
