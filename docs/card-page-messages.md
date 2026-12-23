# Card page messages (v1)

The card page runs on its own site and is shown in a frame on an app's page.
The app and the card page are different sites, so they talk only with
`postMessage`. This page lists every message both ways, what each field
means, the error codes and the rules each side follows.

Most apps should not send these by hand. The `cardFields` helper in
cru-payments does it for them (see the README). This page is for developers
who work on the helper, the card page, or need to read what passes between
them.

The shared types, error codes, style rules and the `tsysCode` check live in
`src/card-messages/`. The helper is `src/card-fields/card-fields.ts`, and the
card page is `src/card-page/`.

## Version rule

- Every message has `v: 1`. A message with any other `v` is ignored.
- The version is also in the card page's path: `/card/v1/`. A change that
  breaks v1 gets a new path, `/card/v2/`, and v1 keeps working until apps move.
- Within a version, a new **optional** field or a new error code is fine. A
  side that doesn't know a field ignores it. Removing a field, renaming one,
  or changing what one means needs a new version.

## Sites

| Helper `env` | Card page                                 | `env` sent in `init` |
| ------------ | ----------------------------------------- | -------------------- |
| `local`      | `https://localhost.cru.org:3000/card/v1/` | `staging`            |
| `staging`    | `https://pay-stage.cru.org/card/v1/`      | `staging`            |
| `production` | `https://pay.cru.org/card/v1/`            | `production`         |

No other place is allowed. The `env` in `init` picks the TSYS servers, and
there are only two of those.

The card page only talks to apps on its own list, by site:

| Card page                | Apps that may use it                                                                      |
| ------------------------ | ----------------------------------------------------------------------------------------- |
| `localhost.cru.org:3000` | `https://localhost.cru.org:9000` (give-web), `https://localhost.cru.org:3001` (test host) |
| `pay-stage.cru.org`      | `https://give-stage2.cru.org`                                                             |
| `pay.cru.org`            | `https://give.cru.org`                                                                    |

The list is in `src/card-page/messages.ts`. The same sites are in the
`frame-ancestors` rule in `src/card-page/headers.ts`, so the browser won't
even show the page in a frame anywhere else.

## Origin rules

**The app (helper) side:**

- It accepts a message only when all of these hold: `event.origin` is the
  card page's exact site, `event.source` is its own frame's window, the data
  is an object with `v === 1`, and `type` is one it knows. Anything else is
  dropped without a word.
- It always posts with the card page's exact site as the target, never `'*'`.
- It ignores a `result` or `error` whose `id` it didn't send.

**The card page side:**

- It accepts a message only from its parent window (`event.source ===
window.parent`), and only from a site on its list.
- It answers only to the exact site the accepted `init` came from, never
  `'*'`. After `init`, it takes `tokenize` only from that same site.

## App to card page

### `init`

Starts the card page. The helper sends it on every `load` of the frame. The
card page's script is a plain tag at the end of its body, so its listener is
ready before `load`.

| Field          | Type                                    | Meaning                                                                                                                                                      |
| -------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `v`            | `1`                                     | Version.                                                                                                                                                     |
| `type`         | `'init'`                                |                                                                                                                                                              |
| `mode`         | `'full'`, `'cvv-only'` or `'edit'`      | A new card, only the security code for a saved card, or editing a saved card.                                                                                |
| `language`     | `'en'` or `'es'`                        | Labels and errors.                                                                                                                                           |
| `cvv`          | boolean                                 | Show the security code box. Must be `true` in `cvv-only`.                                                                                                    |
| `env`          | `'staging'` or `'production'`           | Which TSYS servers. Required when the mode can call TSYS.                                                                                                    |
| `deviceId`     | string of digits                        | TSYS device ID. Required when the mode can call TSYS.                                                                                                        |
| `manifest`     | string of hex digits                    | TSYS manifest. Required when the mode can call TSYS.                                                                                                         |
| `numberLocked` | boolean, optional                       | `edit` only: the number box can't be changed.                                                                                                                |
| `savedCard`    | `{ lastFour, expiryMonth, expiryYear }` | `edit` only, required there. `lastFour` is 4 digits, `expiryMonth` 1 to 12, `expiryYear` 4 digits. Month and year may be strings of digits or whole numbers. |
| `style`        | object, optional                        | The look. See [Style](#style). Bad values are dropped, never a reason to refuse `init`.                                                                      |
| `layout`       | string, optional                        | `'give'` is the only layout. Any other value, or none, means `'give'`.                                                                                       |

"Can call TSYS" means `full`, or `edit` without `numberLocked: true`.

The card page starts once. After a good `init`, it ignores any other `init`
until it is reloaded. If `init` breaks a rule, it answers `error` with code
`bad-init` and waits for another `init`.

### `tokenize`

Asks for a token (or the security code, or the kept saved card).

| Field  | Type             | Meaning                                                                             |
| ------ | ---------------- | ----------------------------------------------------------------------------------- |
| `v`    | `1`              |                                                                                     |
| `type` | `'tokenize'`     |                                                                                     |
| `id`   | string or number | Picked by the app. The answer carries the same `id`. The helper counts up from `1`. |

## Card page to app

### `ready`

The card page started and shows its boxes.

| Field    | Type   | Meaning                                     |
| -------- | ------ | ------------------------------------------- |
| `height` | number | The page's height in px, to size the frame. |

### `resize`

The page's height changed, for example when errors show.

| Field    | Type   | Meaning           |
| -------- | ------ | ----------------- |
| `height` | number | New height in px. |

The helper ignores a height that isn't a number of 0 or more.

### `change`

The donor typed, left a box, or the shown errors changed. It never holds card
digits.

| Field    | Type                    | Meaning                                                                                                                                                                                                           |
| -------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `valid`  | boolean                 | Every box passes.                                                                                                                                                                                                 |
| `brand`  | string or `null`        | Card type from the number, like `'Visa'`, or `null`.                                                                                                                                                              |
| `errors` | object of string arrays | For each box with an error showing (`cardNumber`, `expiryMonth`, `expiryYear`, `cvv`), the error names: `required`, `minLength`, `maxLength`, `knownType`, `typeLength`, `checksum`, `cardTypeLength`, `expired`. |

The helper copies only these three fields, with their types checked, into a
new object.

### `result`

The answer to a `tokenize`. It has the same `id`. Its fields depend on the
mode:

- `full`, or `edit` with a new number: `tsepToken`, `transactionId`,
  `maskedCardNumber`, `bin` (first 6 digits), `cardType`, `expiryMonth`,
  `expiryYear`, and `cvv` when the `cvv` box is shown.
- `cvv-only`: `cvv`.
- `edit` with the number box left empty (or locked): `unchanged: true`,
  `expiryMonth`, `expiryYear`.

The helper renames `transactionId` to `transactionID` (the spelling Give
reads today), copies only these keys into a new object, and leaves out `cvv`
when the app set `cvv: false`.

This is the one message that carries card details: the security code, the
first 6 digits and the expiry (EP-2342). It goes only to the app's exact
site. Neither side may log or store it.

### `error`

| Field      | Type                       | Meaning                                               |
| ---------- | -------------------------- | ----------------------------------------------------- |
| `code`     | string                     | See the table below.                                  |
| `id`       | string or number, optional | The `tokenize` it answers. Left out for `bad-init`.   |
| `tsysCode` | string, optional           | Only on `tokenize-failed`. See [tsysCode](#tsyscode). |

No error ever carries card details, TSYS's message, or TSYS's reply.

## Error codes

The card page sends the first four. The helper makes the rest itself. The
helper's errors are `{ code, message }`, plus `tsysCode` when there is one,
and `message` is a fixed English sentence for the code.

| Code              | From      | Meaning                                                                                                                                                 |
| ----------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `invalid`         | card page | Some boxes have errors. The page shows them all and sends a `change`.                                                                                   |
| `tokenize-failed` | card page | TSYS failed or couldn't be reached. May carry `tsysCode`.                                                                                               |
| `busy`            | card page | A `tokenize` came while an earlier one was still running. The page answers it instead of dropping it, so a retry after a helper timeout gets an answer. |
| `bad-init`        | card page | The page refused the `init`. Has no `id`. The helper raises it as an `error` event.                                                                     |
| `not-started`     | helper    | No `ready` within 15 seconds of the frame's `load` (for example the frame was blocked, a 404 or a script error). A later `ready` still works.           |
| `timeout`         | helper    | No answer to `tokenize` within the app's `timeoutMs` (30 seconds by default).                                                                           |
| `reloaded`        | helper    | The frame loaded again while a `tokenize` was waiting. The helper sends `init` again; ask again after `ready`.                                          |
| `destroyed`       | helper    | `destroy()` was called before an answer came, or `tokenize()` was called after it.                                                                      |
| `not-ready`       | helper    | `tokenize()` was called before `ready`.                                                                                                                 |

## tsysCode

When TSYS fails with a short reason code, `tokenize-failed` also carries it as
`tsysCode`, so developers can tell "TSYS refused our site" (like
`TSEPERR911`) from "TSYS is down". Donors never see it.

- It is sent only when it matches `/^TSEPERR\d{1,6}$/`, checked after
  `typeof value === 'string'`. Anything else is dropped and the key is left
  out, not sent as `undefined`.
- The card page reads it only from TSYS's error `data.responseCode`. It never
  sends TSYS's `message`, `status`, reply body, or the rest of `data`.
- The helper checks the page's value again with the same rule and copies only
  that one string.

## Style

`init.style` may hold these keys. Each is checked on its own. A value that
breaks its rule is dropped and Give's value is used. Unknown keys are
dropped. Only the object's own keys are read.

| Key                                                                                                                                 | Rule                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `fontFamily`                                                                                                                        | `'inter'` or `'system'`                                                                            |
| `fontSize`                                                                                                                          | whole number (type number) of px, 12 to 20                                                         |
| `textColor`, `labelColor`, `backgroundColor`, `inputBackgroundColor`, `borderColor`, `focusColor`, `errorColor`, `placeholderColor` | `#rgb`, `#rrggbb`, `rgb(r,g,b)` or `rgba(r,g,b,a)`, channels 0 to 255, alpha 0 to 1. Nothing else. |
| `borderRadius`                                                                                                                      | whole number of px, 0 to 12                                                                        |
| `inputHeight`                                                                                                                       | whole number of px, 28 to 56                                                                       |

The helper runs the same check before it sends, sends only the good values,
and lists the dropped key names (never values) in `warnings`. The card page
checks again and sets each value as a `--card-*` CSS custom property through
the CSSOM, so its `style-src 'self'` rule still holds.

## Order of a normal session

1. The app adds the frame. The frame fires `load`.
2. App → page: `init`.
3. Page → app: `ready` (with its height), then `resize` and `change` as the
   donor types.
4. App → page: `tokenize` with an `id`.
5. Page → app: `result` or `error` with that `id`.

If the frame loads again, the page has restarted: start over at step 2.
