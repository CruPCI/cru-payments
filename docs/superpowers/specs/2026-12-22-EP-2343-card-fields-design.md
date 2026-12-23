# EP-2343: Message contract and the cardFields function

Ticket: [EP-2343](https://flightdeck.cru.org/cru/browse/EP-2343) (epic: Donor card safety). Builds on EP-2342 (PR #81), which built the card page and its half of the messages.

## Why

Apps are moving the card boxes off their own pages and into the card page at pay.cru.org, shown in a frame, so scripts on the app's page can't read card numbers. The app and the card page are different websites, so they can only pass messages. Every app doing that by hand would mean five copies of tricky, security-sensitive code.

This ticket gives every app one small, safe helper in cru-payments to show the card page, hear what the donor is doing, get a token and clean up. It also lets each app pass in its look, so the card boxes match the page around them. Give is the first app to use it (EP-2344), then Branded Checkout (EP-2345), and the look must pass the Jan 29 sign-off (EP-2352): "Donors should see almost no change."

## What changes for the apps that use Cru Payments

- **Give Site, ERT and Summer Missions see no change** until they choose to use the new helper. Everything they call today works exactly as before.
- **A new helper is added** to the two files apps load for cards (the full file and the cards-only file). The bank-only file does not change.
- **When an app uses the helper:**
  - The card boxes appear in a frame on its page and grow or shrink to fit.
  - The app hears when the boxes change: whether everything is valid, the card brand, and which box has which error. It never sees the digits.
  - When the donor clicks Give, the app asks for a token and gets back the token and card details, or one plain error.
  - The app can pass its own look from a short, safe list. With no look, the boxes look like Give's.
- **Give's look is corrected** so the card boxes match Give's real form: Give's font, its blue focus border, uppercase labels, its red error border and its box height.

## In scope

1. **One helper with four actions**, for apps to:
   - show the card page in a spot on their page
   - hear changes
   - ask for a token
   - remove the card page
2. **The same three modes the card page already has:** a new card, the security code only for a saved card, and editing a saved card, including the locked-number case.
3. **Only listening to the right site.** The helper ignores any message that does not come from the card page's own site and its own frame, or that has the wrong version number.
4. **Only three places the frame can point:** the live site, the staging site, or a developer's laptop. An app can't point it anywhere else.
5. **A time limit.** If the card page doesn't answer a token request in 30 seconds, the app gets a "took too long" error. An app can choose a different limit within a set range.
6. **Plain errors only:**
   - some boxes have errors
   - the token service failed
   - the card page could not start (it refused the start message, or never said it was ready within a time limit)
   - took too long
   - still working on an earlier request
   - the card page reloaded before it answered
   - removed before an answer came
   - the card page is not ready yet

   No error ever carries card details or the token service's own reply.

   One exception, decided on this ticket's Dec 21 comment: when the token service fails, the error can also carry the token service's short reason code (like TSEPERR911), so developers can tell "the token service refused our site" from "the token service is down". It is passed along only when it is the letters TSEPERR followed by numbers. Anything else is dropped. Donors never see it.

7. **A look option.** Each value is checked, and a value that fails the check is ignored and Give's value is used instead:
   - a font, picked by name from a short list
   - text size
   - eight colors: text, labels, page background, box background, border, focus, error and placeholder
   - corner rounding
   - box height
8. **Give's look as the default, corrected to match Give**, including Give's own font, hosted on the card page's own site.
9. **Room for other layouts later.** The start message can name a layout. Only Give's layout exists now. An unknown layout name falls back to Give's and the page keeps working, so later tickets can add layouts (for example, the expiry as one MM/YY box) without breaking apps.
10. **The messages written down** in a page an app developer can read, and the new helper described in the README.
11. **The local test page switches to the new helper**, so hand tests use the real helper.

## Out of scope

- Changing any app. Give is EP-2344, Branded Checkout EP-2345, and SMT, MOA and ERT are EP-2346 to EP-2348.
- Layouts other than Give's: expiry as one MM/YY box, expiry as two text boxes, or an inline security code box. Each app's own ticket can add one.
- Any font other than Give's font and the computer's built-in fonts. Summer Missions' font and partners' own fonts fall back to a built-in font.
- Passing raw style rules, style sheet links or font links into the card page. Never allowed.
- How Give logs the token service's reason code. That is Give's ticket (EP-2344).
- Any reason code that is not TSEPERR plus numbers, and the token service's message or reply. Never sent.
- Hosting on pay-stage.cru.org and pay.cru.org (EP-2339), including adding Give's font to that site's security rules.
- Removing or changing the existing card functions apps use today.
- Screen reader, autofill and other-browser testing (EP-2353).

## Acceptance criteria

Use only test cards: Visa 4111111111111111, security code 123, expiry 12 of next year. Each criterion says how it is proved: an automated test, or a hand test with the local test page (recorded on the PR with screenshots, like EP-2342's).

1. An app that uses the helper in the new-card mode sees the card boxes in a frame on its page, and the frame's height follows the card page's size messages. _(Automated for following the size messages. Hand test for the real page fitting.)_
2. When the donor types, leaves a box, or the card page changes size, the app hears it. What it hears never contains the card number, security code or expiry. _(Automated)_
3. With valid test card details, asking for a token on the staging setup gives back the token, the masked number, the transaction ID (spelled the way Give reads it today), the first six digits, the card type, the expiry and the security code. _(Automated for the fields and spelling. Hand test for a real staging token.)_
4. In security-code-only mode, asking for a token gives back only the security code. In edit mode with the number left empty, it gives back "unchanged" plus the expiry. _(Automated)_
5. With empty boxes, asking for a token gives the "some boxes have errors" error, and the card page shows the errors. _(Automated)_
6. If the card page never answers a token request, the app gets the "took too long" error after the time limit (30 seconds by default). Asking again then gets an answer, not another long wait, because the card page says it is still working on the earlier request. _(Automated)_
7. If the app removes the card page while a token request is waiting, that request ends with the "removed" error and the frame is gone from the page. Asking for a token after that also gives the "removed" error. _(Automated)_
8. Asking for a token twice before the first answer comes back gives both callers the same single answer. The card page gets only one request. _(Automated)_
9. A message that looks like a real answer is ignored if it comes from:
   - another website
   - the right website but a different frame
   - a message with the wrong version number

   The app's token request still waits for the real answer. _(Automated. This is the ticket's "done when".)_

10. The helper only ever sends its messages to the card page's exact site, never to "any site". _(Automated)_
11. An app can only point the frame at the live site, the staging site or a laptop. Any other setting is refused with a clear message, and no frame is added. Showing the card page a second time in the same spot is refused until the first one is removed. _(Automated)_
12. An app that passes a look sees it on the card boxes: font, text size, colors, corner rounding and box height. A value outside the safe list (a color that isn't a color, a size outside the limits, a font not on the list, extra settings) is ignored and Give's value is used. The app is told which settings were ignored. The page never fails to start because of a bad look value. _(Automated for applying, ignoring and reporting. Hand test for how it looks.)_
13. With no look passed, the card boxes match Give's form:
    - Give's font (shown in a built-in font until it loads, never blank)
    - Give's blue focus border
    - uppercase labels
    - Give's red error border
    - Give's box height

    _(Hand test, side by side with Give's form, with screenshots on the PR.)_

14. The card page loads its font only from its own site, and its security rules still allow fonts only from its own site. _(Automated for the security rules. Hand test for the font loading.)_
15. A start message that names an unknown layout still starts the card page, in Give's layout. _(Automated)_
16. Everything apps call today behaves exactly as before. All existing tests pass, and the three files apps load still offer everything they did. _(Automated: a test checks the three built files still offer every existing function.)_
17. The new helper never writes card data, the security code or the token to the console, storage or cookies, and keeps nothing after the request it belongs to. _(Automated)_
18. A developer can read, in one written page, every message the app and card page exchange, what each field means, and the version rule. _(Review)_
19. If the card page reloads inside the frame, a token request that was waiting ends with the "reloaded" error, and the app can ask again once the page is ready. If the card page never says it is ready within 15 seconds of loading, the app hears "the card page could not start". _(Automated)_
20. When the token service fails with a reason code like TSEPERR911, the app's "token service failed" error carries that code. A reason code that is not TSEPERR plus numbers (for example A0000, a code with extra text after it, or a card number) is never passed along, and the token service's message and reply never are either. _(Automated, with made-up token service replies.)_

Risky: yes

## Questions for the BA

None.

## Design notes

### Version and public API

- **Minor version.** Adds a new public export. Nothing is removed or changed.
- **Exports:**
  - `src/index.ts` exports `cardFields` (global `cruPayments.cardFields` in `cru-payments.js`).
  - `src/credit-card/credit-card.ts` also exports `cardFields`, so `cru-payments-cc.js` gets `cruPayments.cardFields` too. In the full bundle that also makes `cruPayments.creditCard.cardFields`, which is acceptable.
  - `cru-payments-ba.js` does not change.
- **README:** add a `cardFields` section.

### File layout

- **New `src/card-fields/`** holds the app-side helper and its specs.
- **Shared contract code.** Message types, version constants, error codes and the **style rules** (one validator used by both sides, so they can't drift) move to a shared module (for example `src/card-messages/`). Both `src/card-fields/` and `src/card-page/` import it. `src/card-fields/` must not import from `src/card-page/`: that folder is in `.npmignore` and is card page code, not library code.
- **Keep the helper out of the card page bundle.** `card-page.ts` and `tokenize.ts` import `../credit-card/credit-card`, which will now re-export `cardFields`, and the card page build (development mode, commonjs) doesn't tree-shake. Point the card page's imports at the specific modules it needs (`credit-card/card-number/...`, `payment-providers/tsys/tsys`, and the validators), or at a small internal module that doesn't re-export `cardFields`. Check with a grep of the built `card-page.js` that the helper isn't in it.
- **`src/card-page/messages.ts`** keeps the page's allowlist and `parseInit`, and imports the shared types.
- **Bundle size.** Report the three npm bundle sizes before and after (`yarn build`) in the PR. `cru-payments-ba.js` must be byte-identical.

### API (the builder may adjust names, not behavior)

```ts
cardFields.mount(target: string | HTMLElement, options: {
  env: 'local' | 'staging' | 'production';
  mode: 'full' | 'cvv-only' | 'edit';
  language: 'en' | 'es';
  cvv?: boolean;                      // default true; forced true in cvv-only
  deviceId?: string; manifest?: string; // required when the mode can call TSYS (same rule as parseInit)
  numberLocked?: boolean;
  savedCard?: { lastFour: string; expiryMonth: string | number; expiryYear: string | number };
  style?: CardFieldsStyle;
  layout?: 'give';
  timeoutMs?: number;                 // default 30000, clamped to 5000..120000
}): CardFields

interface CardFields {
  warnings: string[];                     // names of style keys that were dropped, never their values
  on(event: 'ready' | 'change' | 'error', handler: (data) => void): void;
  tokenize(): Promise<CardFieldsResult>;  // rejects with { code, message }
  destroy(): void;
}
```

- **Error codes** (`code` on rejections and `error` events), each with a fixed English `message`: `invalid`, `tokenize-failed`, `bad-init`, `not-started`, `timeout`, `busy`, `reloaded`, `destroyed`, `not-ready`.
- **`tsysCode`** (criterion 20): a `tokenize-failed` rejection also has `tsysCode` when the page's `error` message carried one that passes the same shared check (a string, then `/^TSEPERR\d{1,6}$/`). The helper checks it again itself and never trusts the page's value as is. It copies only that one string; no other field of the page's error is copied. Rejection shape: `{ code, message, tsysCode? }`, with the key left out when there is no valid code.

- **`mount` throws synchronously** (fixed English message, no card data) for:
  - an unknown `env`, `mode` or `language`
  - a missing target element
  - missing `deviceId` or `manifest` when the mode can call TSYS
  - a target that already holds a mounted card page that hasn't been destroyed (track mounted targets in a `WeakSet` of elements, which holds no card data)
- **Origins per `env`:**
  - `local`: `https://localhost.cru.org:3000`
  - `staging`: `https://pay-stage.cru.org`
  - `production`: `https://pay.cru.org`
  - The path is always `/card/v1/`.
  - The `env` sent in `init` is `staging` for `local` and `staging`, and `production` for `production`.
- **The frame:**
  - `title` from the language: "Card details" / "Datos de la tarjeta"
  - `sandbox="allow-scripts allow-same-origin"`, so the origin stays the card page's and the frame can't navigate the top page or open forms or popups
  - width 100%, no border
  - height set from `ready.height` and `resize.height`
- **`init`** is posted on every iframe `load` event, to the exact origin. The card page's script is a plain tag at the end of its body, so its listener exists before `load`.
- **Start timer:** if no `ready` arrives within 15 seconds of a `load` (blocked by frame-ancestors, 404, script error), emit an `error` event with `not-started`. A late `ready` still works.
- **Reload:** a second `load` means the page restarted. Set not-ready, reject a pending `tokenize` with `reloaded`, send `init` again, and wait for the new `ready`.
- **Events:**
  - `ready` fires after the page's `ready`.
  - `change` copies only `valid`, `brand` and `errors` into a new object. Never pass the page's object through.
  - `error` fires for `bad-init` (the only page error accepted with no `id`) and the helper's own `not-started`. Helper-only codes are never accepted from the page (review fix, Dec 23).
- **`tokenize()`:**
  - Before `ready`, it rejects with `not-ready`.
  - It generates an increasing numeric `id`.
  - A second call while one is pending returns the same promise.
  - It resolves on a `result` with the matching `id`, and rejects on an `error` with the matching `id`: `invalid` or `tokenize-failed`.
  - It rejects with `timeout` after `timeoutMs`, and with `destroyed` on `destroy()`. After `destroy()`, every call rejects with `destroyed`.
  - It ignores `result` and `error` messages whose `id` it didn't send.
  - An `error` with code `busy` for its `id` rejects with `busy`.
- **Result mapping:**
  - full and edit with a new number: `{ tsepToken, transactionID, maskedCardNumber, bin, cardType, expiryMonth, expiryYear, cvv }`. `transactionID` is the page's `transactionId` renamed. `cvv` is present only when `cvv` is true.
  - cvv-only: `{ cvv }`
  - edit with no new number: `{ unchanged: true, expiryMonth, expiryYear }`
- **`destroy()`** removes the iframe and the `message` listener, clears timers, rejects anything pending, and is safe to call twice.
- **Message filter:** a message is accepted only when all of these hold:
  - `event.origin === cardPageOrigin`
  - `event.source === iframe.contentWindow`
  - the data is an object with `v === 1`
  - `type` is known
- **Posting:** always `postMessage(msg, cardPageOrigin)`, never `'*'`.
- **PCI:**
  - No `console.*` with message data anywhere in `src/card-fields/`.
  - No storage or cookies.
  - No module-level variables holding results.
  - The resolved result object is handed to the caller and not kept.
  - The CLAUDE.md EP-2342 exception (CVV, BIN and expiry to the allowed origin) covers this. Finding #1 on #81 still needs a code owner's PCI sign-off.
- **Promise.** Use `import { Promise } from 'es6-promise'`, as `tsys.ts` and `ccp.ts` already do (`es6-promise` is already in `dependencies`). `tsconfig.json` does not change.

### Contract changes on the card page (stay v1)

- **`init` gains optional `style` and `layout`.** Adding optional fields doesn't break v1 (EP-2343 comment, Dec 21).
- **Busy reply.** Today `card-page.ts` silently drops a `tokenize` that arrives while one is in flight, so a retry after a helper timeout would also time out. The page now answers it with `{ type: 'error', id, code: 'busy' }`. This is a new error code within v1. Apps on the helper treat it as a rejection.
- **`tsysCode` on `tokenize-failed`** (criterion 20; the proposal in the EP-2343 Dec 21 comment). Send `{ type: 'error', id, code: 'tokenize-failed', tsysCode }` only when a valid code is found; otherwise send exactly today's message and **leave the `tsysCode` key out** (not `tsysCode: undefined`, since the existing card page test uses an exact `toEqual`). Never TSYS's `message`, `status`, `body` or the rest of `data`.
  - **Where the code is.** Only two paths carry it: the TSYS load failure (`tsepHandler` `ErrorEvent`, whose whole event is the error's `data`; seen live as `{ responseCode: 'TSEPERR911', status: 'FAIL', message: 'Authentication Failed' }`), and a token reply that is HTTP 200 with status not `PASS`, when TSYS puts `responseCode` at the top of it (not yet seen live). Every other failure has no code and sends no `tsysCode`: HTTP errors (`data` is `{ status, statusText, body }`; do **not** parse the `body` string), network errors, "Encryption error", "Error parsing TSYS code", missing functions, a thrown `Error`, and credit-card's own string error `'Credit card details invalid'`.
  - **The check, in this order:** the error is a non-null object; its `data` is a non-null object; `data.responseCode` has `typeof === 'string'`; it matches `/^TSEPERR\d{1,6}$/`. The `typeof` check comes first because `RegExp.test` turns arrays and objects into strings (`['TSEPERR911']` would pass). Put this in one shared function in the shared contract module, used by the card page and the helper.
  - **`tokenize.ts`.** Today every failure calls `observer.error(undefined)`. Change only encrypt's error handler: error with `{ tsysCode }` when the check finds a valid code, and `undefined` on every other path (including PASS-but-no-token and throws), so the existing `tokenize.spec.ts` cases expecting `undefined` stay green. Update its top comment ("Errors carry no detail") to name this one exception.
  - `src/payment-providers/tsys/` doesn't change.
- **`parseInit`:**
  - Validates `style` field by field, keeps the valid ones and drops the rest. A bad style never causes `bad-init`.
  - `layout`: any value other than `'give'` becomes `'give'`.
  - Unknown extra keys anywhere in `style` are dropped.
- **Style keys and rules:**

  | Key                                                                                                                                 | Rule                                                                                                                                         |
  | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
  | `fontFamily`                                                                                                                        | `'inter'` or `'system'`. The page maps each to a full stack: `'inter'` is `Inter` plus the system stack, and `'system'` is the system stack. |
  | `fontSize`                                                                                                                          | integer px, 12 to 20                                                                                                                         |
  | `textColor`, `labelColor`, `backgroundColor`, `inputBackgroundColor`, `borderColor`, `focusColor`, `errorColor`, `placeholderColor` | `#rgb`, `#rrggbb`, `rgb(r,g,b)` or `rgba(r,g,b,a)` only. No names, no `url(`, no `var(`, no `;`.                                             |
  | `borderRadius`                                                                                                                      | integer px, 0 to 12                                                                                                                          |
  | `inputHeight`                                                                                                                       | integer px, 28 to 56                                                                                                                         |

- **How the page applies the look.**
  - It sets the matching `--card-*` custom properties with `document.documentElement.style.setProperty(...)`. This is CSSOM, so it is allowed under `style-src 'self'`. Never `setAttribute('style', ...)`, and never inject a `<style>` element.
  - The `cardFields` helper runs the same shared validator before sending, sends only the valid values, and lists the dropped key names in `warnings`. It doesn't write to the console.

### Give default (`src/card-page/public/card-page.css`)

Values come from give-web `.form-control.form-control-subtle`, compiled with the repo's sass:

- font `Inter` plus the system stack, 16px, `font-feature-settings: "calt" 0`
- text `#555`, background `#fff`, border `1px solid rgba(0,0,0,0.2)`, radius 2px
- padding `7px 12px 4px 12px`, height 39px, `box-shadow: inset 0 1px 1px rgba(0,0,0,0.075)`
- focus border `#00c0d8`, no outline ring
- invalid `border-color #a94442` plus `box-shadow inset 0 0 0 1px #a94442`; invalid and focused `#843534` (`--card-error-focus-color`). When an app sets `errorColor`, the page sets `--card-error-focus-color` to the same value, so no Give red is left over.
- disabled `#eee`
- placeholder: give-web sets none, so use `#757575` (Chrome's default) explicitly
- label 12px, weight 500, uppercase, `letter-spacing 1px`, `#000`, margin-bottom 4px
- error text `#a94442`, 85%, weight 600, `line-height 1.25rem`
- required mark: a `*` after each label, like give-web's `.is-required` (6px left margin, 115% size, hidden from screen readers). In edit mode the CVV label has no `*`, like give-web's `credit-card-cvv`, though a new card number still requires a CVV. (Added after the hand test.)

Keep every value as a `--card-*` custom property.

### Font

- Self-host the Inter variable font, latin subset, normal style, weight axis only: `inter-latin-wght-normal.woff2` (about 47 KB) from the `@fontsource-variable/inter` package (SIL OFL 1.1). The official rsms/inter release ships only the full ~340 KB file, with no subset. Copy the one file in and **don't add an npm dependency**. Record the package version and the file's sha256 in a `README` next to it. Put it in `src/card-page/public/fonts/` with `Inter-OFL.txt`. Ask the developer before adding the file, since it is a new file in the card page build.
- `@font-face` with `font-display: swap`, plus `<link rel="preload" as="font" type="font/woff2" crossorigin>` in `index.html`.
- `font-src 'self'` stays as it is in `src/card-page/headers.ts`.
- The EP-2339 terraform CSP (`default-src 'none'`, no `font-src`) will need `font-src 'self'`. Note it on EP-2339; don't change terraform here.
- Prior art: CruGlobal/clm self-hosts Inter the same way, with `font-src 'self' data:`.

### Message contract doc

- New `docs/card-page-messages.md` covering every message, both directions, each field, error codes, the optional `tsysCode` on `error` and its pattern, the version rule (`/card/vN/`, new optional fields are fine within a version), and the origin rules for both sides.
- Link it from the README.

### Test page

- `karma/test-host/` switches from hand-written `postMessage` to `cardFields` loaded from the built `dist/cru-payments.js`. `server.js` gets one new route that serves exactly that one file (no other path under `dist/`, no `..`), with a Node test proving other paths 404. The docs say to run `yarn build` first.
- **The log shows helper events only:** started, ready, each change, token request, result or error, removed. Raw messages are no longer visible, since the helper hides them. Don't add any debug hook that exposes raw messages. Keep the redaction of cvv, bin and expiry in the result row.
- The Node tests in `karma/test-host/*.test.mjs` run `test-host.js` in a vm with a **stub** `cruPayments.cardFields`. They must not read `dist/`, because CI's test job doesn't build it.
- Update `docs/card-page-local-setup.md`.

### Tests (for the checker)

- **Jasmine specs in `src/card-fields/`** use a real iframe pointed at a stub, or a fake window and event objects, to cover criteria 1 to 12 and 15.
  - **Wrong-site tests (criterion 9):**
    - origin `https://evil.example` with the right source
    - the right origin with `source` set to another window
    - `v: 2`

    For each one, assert the pending `tokenize()` is still pending and that `jasmine.clock()` timeout rejection still fires.

  - **Posting:** a spy on `contentWindow.postMessage` asserts the second argument is always the exact origin.
  - **Style validation:** a table of good and bad inputs per key, including `'red'`, `'url(x)'`, `'#fff;x'`, `'var(--a)'`, `fontSize: 11` and `21`, `fontSize: '16px'`, an unknown key, `fontFamily: 'Comic Sans'`.
  - **Timeout:** `jasmine.clock().install()` and `tick`.
- **`src/card-page/` specs:** `parseInit` with `style` and `layout`, and that a bad style still starts.
- **Live test:** one `perform live test` block through `cardFields` with `env: 'local'` is not possible in Karma, because there's no card page server. Keep the live TSYS proof in the existing card page spec, and do the hand test with the test page.
- **Look (criterion 12):** spy on `document.documentElement.style.setProperty` in the card page spec.
- **Font rule (criterion 14):** add to `karma/card-page-headers.test.mjs` that `font-src` is exactly `'self'`.
- **Existing API (criterion 16):** a spec that imports `src/index.ts` and `src/credit-card/credit-card.ts` and checks every existing export name is still present.
- **`tsysCode` (criterion 20):** page side, spy on the `encrypt` that `tokenize` imports (wherever the File layout note points it) and make it error with `{ message: 'Tokenization error', data: { status: 'FAIL', responseCode: 'TSEPERR911', message: 'x' } }`: expect `tsysCode: 'TSEPERR911'` and no other TSYS field. Also the load failure shape `{ message: 'TSYS load error', data: { responseCode: 'TSEPERR911', status: 'FAIL', message: 'Authentication Failed' } }`. No `tsysCode` key at all for `responseCode` `'A0000'`, `'TSEPERR911 4111111111111111'`, `'TSEPERR911\n'`, `'tseperr911'`, `'TSEPERR4111111111111111'`, `['TSEPERR911']`, a number, missing; for `data` as a string; for an HTTP error `{ status: 500, statusText: 'x', body: '{"responseCode":"TSEPERR911"}' }`; and for the string error `'Credit card details invalid'`. Helper side: a page error with `tsysCode: 'TSEPERR911'` gives it on the rejection; `'TSEPERR911x'`, `'TSEPERR911\n'`, `'4111111111111111'`, `['TSEPERR911']` and a number are dropped (no key); extra page fields (`message`, `data`) never reach the rejection.
- **Failure modes:** reload (fire `load` twice), no `ready` within 15s (clock), `busy` reply, mount twice on the same element, tokenize after destroy.
- **Property test:** extend `src/property-tests/card-data-never-leaks.spec.ts` or add a new one so that no `console` call, storage write or rejection from `cardFields` contains the test card number, CVV or token.

### One-way doors touched

`src/` (new folders, index.ts, credit-card.ts, card-page), `karma/test-host/`, `karma/card-page-headers.test.mjs`, and the new font file in the card page build. A person must approve the PR.
