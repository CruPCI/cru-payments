# EP-2342: Build the pay.cru.org card page

Ticket: EP-2342, "Card safety P1a: Build the pay.cru.org card page" (epic: Donor card safety).

## Why

Today the card boxes sit on each app's own page. Every other script on that page (analytics, tag manager, cookie banner, chat) can read them. If any of those scripts gets hacked, it can copy every card number as donors type. This is called skimming.

This ticket builds the card boxes as their own small page, which Cru will host on its own site (pay-stage.cru.org, then pay.cru.org). Apps show it in a frame. A browser does not let one site look inside a frame from another site, so a hacked script on the app's page can no longer read what the donor types. The full card number goes from the card page straight to TSYS and never reaches the app.

This ticket builds the page and proves it works on a developer's laptop. Hosting it (EP-2339, EP-2350), the helper that apps call (EP-2343) and moving each app over (EP-2344 and later) are separate tickets.

## What changes for the apps that use Cru Payments

Nothing changes for Give Site, ERT or Summer Missions yet. They keep using today's card checks and token functions, which this ticket does not change. Nothing new ships to npm.

When an app moves to the card page in a later ticket, this is what it will see:

- It shows the card page in a frame and sends it a start message. The message says which mode to use, which language, whether to ask for the security code, and the TSYS setup info the app gets from its own server.
- The page answers "ready", then sends short updates while the donor types: whether the card is complete and valid, the card brand, and which boxes have errors. It never sends any digits while the donor types.
- When the donor submits, the app asks the page for a token. The page sends back the token, the transaction ID, the first 6 and last 4 digits, the card brand, the expiry month and year, and the security code. It sends them only to the site that showed the page, once for each time the app asks. The page clears the security code after each result, so if the app asks again, the donor has to type the security code again.
- The page tells the app how tall it is, so the app can size the frame.

## In scope

**The page and its look**

- One page with three modes:
  - **Full:** card number, expiry month, expiry year and security code. The app can turn the security code off. Give does this when a donor adds or edits a card in their profile.
  - **Security code only:** for paying with a saved card at checkout.
  - **Edit:** for changing a saved card. The card number box starts empty and shows the saved card's last 4 digits as a hint, and the expiry starts filled in. If the donor leaves the number empty, the saved card is kept and only the expiry changes. It covers both places Give edits a card. In the profile, there is no security code box. At checkout, the app turns the security code box on, and it is needed only if the donor types a new number. The app can also lock the number box so only the expiry can change, as Give does at checkout for older saved cards.
- A new, simple layout that suits every app, based on how well-known payment forms look (chosen from examples on Mobbin). There's no designer on the project, so this is the design to match:

  ```
  Card Number
  [ 4111 1111 1111 1111                VISA ]
  Exp. Month          Exp. Year          Security Code
  [ 01 - January  v]  [ 2027         v]  [ 123          ]
  ```

  - The card number fills the whole width, with the card brand's logo inside the box on the right. It appears as the donor types, for Visa, Mastercard, American Express, Discover and Diners Club.
  - Expiry month, expiry year and security code share the next row. On a narrow screen they wrap onto more rows.
  - Labels sit above each box, written as Give writes them (not in all capital letters).
  - If the security code is the wrong length for the card, the error under the box says where to find it: "3 digit code on back of card", or "4 digit code on front of card" for American Express. This is Give's text, shown only as an error, the same as Give today.
  - Each error shows in red, right under its box.

- Expiry stays as two dropdowns, like Give today, so no new wording is needed and nothing can be mistyped. The month list shows "01 - January" and so on. The year list shows this year and the next 19 years (20 years in all).
- The labels and error messages use Give's exact wording.
- The look (font, colors, borders, label style) is kept in one small set of values, all set to Give's look for now. No app can change them yet. That comes later, once Cru decides between one shared look and per-app looks.
- It uses the plain font already on the donor's device. It doesn't load Give's own font yet.
- English and Spanish, chosen by the start message. Every label, month name and error message has a Spanish version, taken from Give's Spanish text.
- Screen reader support. Every box has a label that is read aloud, errors are announced when they appear, and boxes with errors are marked as having a problem. The whole form works with a keyboard alone. Each box carries the hints browsers use to autofill saved cards.

**Errors**

- It checks the card with the same rules cru-payments uses today and shows the same messages Give shows: missing, too short, too long, unknown card type, wrong length for the card type, a mistyped number, missing or past expiry, and a missing or wrong-length security code.
- Errors show after the donor leaves a box, or when the app asks for a token, the same as Give today.
- Each box shows only one message at a time, the first problem in Give's order: missing, too short, too long, unknown card type, wrong length for the card type, then a mistyped number. For example, a 2-digit security code shows only "too short".
- If TSYS fails or can't be reached, the page doesn't show a message of its own. It tells the app it failed, and the app shows its own message, as Give does today. What the page tells the app never includes card details or TSYS's own reply. The boxes keep what the donor typed, so they can try again.
- If the app asks for a token while one is already being fetched, the page ignores the second request. After a result or a failure, the app can ask again, and the page uses whatever is in the boxes at that moment.
- The page sends no error reports anywhere. Its safety rules only let it talk to TSYS, and the only errors it gives the app are a few fixed codes, never page or card data.

**Talking to the app**

- This ticket builds the card page's half of the messages, including its check on which sites may talk to it. The helper apps call, and the app's own checks, stay in EP-2343. (Agreed with the developer.)

- The page talks to the app only through messages. Every message carries the version number 1.
- The page has its own list of sites that may use it. It ignores any message from a site that isn't on the list. On the laptop, that's local Give Site, plus the local test page below. On pay-stage it's Give's staging site, and on pay.cru.org it's Give's live site. These match the hosting rules in EP-2339.
- The page sends its messages only to the site that started it.
- If the start message is missing something it needs, or has the wrong version, the page shows no boxes and tells the app the start message was not usable.

**Card data safety**

- The full card number never leaves the page, except to TSYS.
- The security code and card number are kept only in the page's memory. They are never saved anywhere, never written to the browser's developer console, and never put in the page address. After the result is sent, the page clears the security code.
- The page loads nothing from other sites (no scripts, fonts or images), apart from what the card check itself needs from TSYS.

**Clean-up and checks**

- Remove the test-only "Get a test token" button from EP-2341, and stop allowing the page to contact Give's staging site.
- Add a check that the local card page server really sends its security headers (requested in a comment on this ticket).
- Add a local-only test page that plays the part of an app. It shows the card page in a frame, sends it the start message, asks for a token, and shows what comes back, so a developer can try every mode by hand.
- Keep one live test that gets a real token from TSYS staging through the new page, the way EP-2341's test did through the button.
- Update the local setup guide to match.

## Out of scope

- The helper that apps call to show the page and talk to it (EP-2343).
- Changing Give Site, ERT, Summer Missions or any other app to use the page (EP-2344 to EP-2348).
- Letting an app change the page's look, and shipping Give's own font. Both wait on the styling decision.
- Name on card and billing address. They stay in each app.
- Hosting and deploying the page (EP-2339, EP-2350).
- Testing across browsers, card autofill and screen readers (EP-2353). This ticket builds the support and checks it by hand in one browser.
- Any change to today's npm functions or bundles.

## Acceptance criteria

Unless a criterion says otherwise, the page is started in full mode, in English, with the security code on, from an approved site. "Test card" means the Visa test card 4111 1111 1111 1111.

1. In full mode, the donor sees four labeled boxes: Card Number, Exp. Month, Exp. Year and Security Code.
2. With the security code turned off, there is no security code box, and the result has no security code.
3. After an approved site sends a usable start message, the page answers "ready" to that site, and nobody else.
4. A message from a site that isn't on the list gets no answer and changes nothing on the page.
5. A start message with version 2, or with no TSYS setup info, gets a "start message not usable" reply, and no boxes are shown.
6. While the donor types the test card, the updates say the brand is Visa and give its valid state. No update ever contains any part of the card number or security code.
7. Typing 4111 1111 1111 1112 and leaving the box shows Give's "This card number is invalid. At least one digit was entered incorrectly." message. The update marks the card number box as having an error.
8. With the American Express test card 3782 8224 6310 005, typing security code 123 and leaving the box shows Give's "4 digit code on front of card" message. Security code 1234 shows no error. With the test card, security code 1234 shows "3 digit code on back of card". With the American Express card, security code 12 shows only "The security code must be at least 3 digits".
9. Choosing a past month in the current year shows Give's "Your credit card is expired or you selected the wrong month or year" message.
10. The Visa logo shows after the test card is typed, and the American Express logo shows after the American Express test card is typed.
11. With the test card, a future expiry and security code 123, asking for a token gets a real token from TSYS staging. The result holds the token, a transaction ID, first 6 "411111", last 4 "1111", brand Visa, the expiry chosen and security code "123". It goes only to the site that started the page.
12. Asking for a token while a box has an error doesn't contact TSYS. It shows the errors and tells the app the details aren't valid.
13. When TSYS fails (for example, with the token request made to fail in the test), the page tells the app it failed and shows no message of its own. What it tells the app contains no digit typed and no text from TSYS's reply. The boxes keep what was typed, and asking again contacts TSYS again.
14. After a result is sent, the security code box is empty.
15. Started in Spanish, every label, month name and error from criteria 1, 7 and 9 shows Give's Spanish text (for example "Número de tarjeta" and "Debes ingresar un número de tarjeta").
16. In security code only mode, only one box shows. A result holds only the security code. Code 12 shows "The security code must be at least 3 digits", and code 12345 shows "The security code cannot be more than 4 digits". Like Give, this mode checks only the length, not the card brand.
17. In edit mode with saved last 4 "1111" and expiry 12 / next year, the number box is empty with a hint ending in 1111, and the expiry is filled in. With the security code turned off, there is no security code box. Changing only the expiry and asking for a token doesn't contact TSYS, and the result holds the new expiry and says the card is unchanged.
18. In edit mode with the security code turned off, typing a new test card and asking for a token gets a TSYS token, like criterion 11, but with no security code.
19. In edit mode with the security code turned on, leaving the number empty and the security code empty gives no error, and the result says the card is unchanged. Typing a new test card with an empty security code shows Give's "You must enter the security code" message. With security code 123 added, the result is like criterion 11.
20. In edit mode with the number box locked, the donor can't type in the number box, and the result always says the card is unchanged.
21. The page tells the app its height when it says "ready", and again whenever its height changes, for example when an error appears.
22. Asking for a token twice in a row, before TSYS answers, contacts TSYS once and sends one result. After a TSYS failure, asking again contacts TSYS again.
23. Every box has a label a screen reader reads aloud. Errors are announced when they appear. Boxes with errors are marked as having a problem. The form can be filled and submitted with a keyboard alone.
24. The page never writes to the browser's developer console, never saves anything in the browser, and never changes its own address.
25. Opening the local card page returns the security headers from EP-2340, and the check fails if they're missing. The allowed connections no longer include Give's staging site.
26. The "Get a test token" button is gone.
27. On the local test page, a developer can start each mode, in both languages, with the security code on or off. They can ask for a token and see what comes back.
28. Checked by hand, the page matches the layout sketch above: card number with the logo inside on its own row, then month, year and security code on one row when the frame is 600 pixels wide, and wrapped onto more rows when it is 375 pixels wide (a phone). The labels are not in all capital letters, and each error sits under its box.

Risky: yes

## Questions for the BA

None. The styling question (one shared look or per-app looks) and whether Give's font may be used on pay.cru.org are open. They don't block this ticket, though: the page uses Give's colors, borders and label wording in the new layout, with a plain font, until they're decided, and both should be settled before Summer Missions and ERT move over (EP-2346 to EP-2348).

## Design notes

For the agents. Not public API; no npm release or version bump, because nothing in `src/index.ts`, `src/credit-card/credit-card.ts`, `src/bank-account/bank-account.ts`, the `cruPayments` global or the three `dist/` bundles changes. The card page is built only by `webpack.card-page.config.js` into `card-page-dist/`.

**Decisions made in conversation**

- One PR for the whole ticket, built as one commit per step (page and full mode, other modes, errors and Spanish, logos and look, sizing, clean-up) so the reviewer can read it commit by commit. The developer accepts overriding pr-guard's 800-line limit.
- Design: no designer is assigned, so the developer chose a layout from Mobbin examples (stacked: number full width, then expiry and CVV in a row; for example Duolingo, Vercel, Featurebase and Spotify web checkouts), keeping Give's two expiry dropdowns and Give's text (Daniel's "fewest changes" approach). Brand logo inside the number input on the right (inline SVG). The developer chose "a fix, not a redesign": no new text at all. No always-visible CVV hint, no line naming the saved card, and no TSYS failure message on the page. Responsive: the row wraps under about 480px frame width (builder's call).
- Approach A: plain TypeScript and DOM, no UI library, no new dependency. Rejected: Preact or Lit (a new dependency on the most sensitive page, needs approval), and reusing give-web's AngularJS form (far too large, pulls in Give's stack).
- Generic structure with Give's look as default: all look values are CSS custom properties in one stylesheet served from `'self'`. Nothing reads a style from the start message yet.
- The result includes `bin` (first 6). The handbook's message contract includes it, and cortex_gateway passes it to reCAPTCHA Enterprise as `card_bin` (`app/controllers/concerns/recaptcha.rb`). give-web only sends `security-code` when it also has `card-bin` (`order.service.js` `submit`), so dropping it would break Give later.
- Name on card stays in the app.
- EP-2342 owns the page's half of the message contract (shapes, `v: 1`, the page's origin allowlist). EP-2343 keeps the `cardFields` helper and the app-side origin and source checks. The developer agreed to this split.
- Deliberate exception to CLAUDE.md's "Card data goes only to TSYS": the `result` message hands the CVV, `bin`, last four and expiry to the approved parent origin at submit, as the ticket ("hands it over only at submit") and the handbook's contract require. The full number still goes only to TSYS. After review, CLAUDE.md names this one exception (the developer agreed). Raise it in the PR for the human approver.
- No error reporting is added. The CSP `connect-src` allows only the TSYS host, and the only errors are the fixed `error` codes sent to the parent.

**Files (expected)**

- `src/card-page/card-page.ts`: entry point. Replaces the placeholder text and the `showTestTokenButton` call. `showCardPage(doc: Document, options?: { allowedOrigins?: string[]; parent?: Window })`: with no options (the real page), `allowedOrigins` comes from the page's own `location.host` (list below) and `parent` is `window.parent`. Tests pass a test document plus their own origin list and parent window, the same way EP-2340 and EP-2341 tests handed `showCardPage` a test document; this is how Karma specs, including the live TSYS staging test, drive the whole message flow. Nothing an app sends can change these options. (Developer's decision after the answer key: option A, not a puppeteer end-to-end suite.)
- New modules under `src/card-page/` with one job each, for example messages (parse, validate, origin check, send), form (build boxes per mode, read values), validation (wraps the `creditCard.card`, `cvv` and `expiryDate` validators from `src/credit-card/credit-card.ts`), text (English and Spanish strings), brand logos (inline SVG in the DOM, since the CSP has no `img-src`), and sizing (`ResizeObserver` and a `resize` message). Each gets a `.spec.ts` next to it.
- `src/card-page/public/index.html`: page shell, a `<link>` to a stylesheet in `public/`, no inline style or script.
- `src/card-page/headers.ts` and `headers.spec.ts`: remove `https://give-stage2.cru.org` from `connect-src`. Add the local test host's origin to `frame-ancestors` (local only).
- Delete `src/card-page/test-token.ts` and `test-token.spec.ts`. Move the live TSYS staging test into the new specs.
- Local test host page: a static page served on one extra origin of the builder's choice (a port other than 3000 and 9000; it is the only extra local `frame-ancestors` entry), configured inside `webpack.card-page.config.js` (for example a second configuration in an exported array) or under `karma/`. Both are already human-approval paths. Do not add a new root config file; if one is unavoidable, add it to `.github/CODEOWNERS` and `.claude/review/config.yml` `human_approval` in the same PR. The page fetches the manifest from `https://give-stage2.cru.org/cortex/tsys/manifest` (its CORS allows `*`) and sends it in `init`. It's local only and never part of what deploys.
- Header check: a test that starts the card page server and asserts the response headers of `/card/v1/` (CSP including `frame-ancestors`, `Referrer-Policy`, `X-Content-Type-Options`, and no `X-Frame-Options`). Karma runs in the browser and can't read the headers, so this runs in Node: a `node:test` script outside `src/` (Karma loads `src/**/*.ts`), with no new dependency. It starts the card page server on a free port (not 3000, which may be in use by `yarn start`), sends `Host: localhost.cru.org` (CI has no `/etc/hosts` entry, and `allowedHosts` requires it), and stops the server afterwards. The server uses webpack-dev-server's self-signed certificate, so the check accepts that certificate for its own request only (for example `rejectUnauthorized: false` on that one request). Never turn off certificate checks for the whole process (`NODE_TLS_REJECT_UNAUTHORIZED`). `package.json` `test` runs it as well as Karma, so CI (`ci.yml`, `live-smoke-test.yml`, both `yarn test`) picks it up. Cru examples: esign `e2e/api/views_signing.spec.ts`, summer_missions `spec/models/payment_page_content_security_policy_spec.rb`.
- `docs/card-page-local-setup.md`: replace the button steps with the test host steps. `.claude/CLAUDE.md`: update the live-test file name and the "Card page token test" command row so they describe the test host instead of the button (guardrail file, so it needs human approval).
- `karma/open-card-page.js` and `yarn card-page:chrome` stay. TSYS staging still needs the Give stage Referer for local hand tests. Point it at the test host page instead of the card page.

**Messages (page side; the app-side helper is EP-2343)**

Shape follows the handbook's contract. Every message is `{ v: 1, type, id?, ... }`.

- App to page:
  - `init { v, type: 'init', mode: 'full' | 'cvv-only' | 'edit', language: 'en' | 'es', cvv: boolean, env: 'staging' | 'production', deviceId, manifest, numberLocked?: boolean, savedCard?: { lastFour, expiryMonth, expiryYear } }`. `savedCard` is required for edit. In edit, `cvv: true` shows the CVV box, required only when a new number is typed (give-web `creditCardForm` `minLength` validator and `creditCardCvv` `ng-required`); `numberLocked` disables the number input (give-web `disableCardNumber`) and the result is always `unchanged`. `savedCard` is ignored for full and cvv-only. cvv-only checks required, `cvv.validate.minLength` and `maxLength`, with no `cardTypeLength`, like give-web's `existingPaymentMethods`. `deviceId`, `manifest` and `env` are required for full and edit (unless `numberLocked`), and ignored for cvv-only and locked edit, which never call TSYS. `cvv: false` with `mode: 'cvv-only'` is a `bad-init`. In edit with no new number, a typed CVV is still length-checked ("12" shows too short), and the `unchanged` result leaves it out.
  - `tokenize { v, type: 'tokenize', id }`
- Page to app:
  - `ready { v, type: 'ready', height }`
  - `change { v, type: 'change', valid, brand, errors: { field: errorKey[] } }`. No digits. (Names chosen by the developer, so EP-2343's helper can read them.)
    - `field` is one of `cardNumber`, `expiryMonth`, `expiryYear`, `cvv`. Only boxes with an error appear. A box the mode doesn't show never appears.
    - `errorKey` is give-web's ng-messages name for the check that failed: `required`, `minLength`, `maxLength`, `knownType`, `typeLength`, `checksum` (cardNumber); `required`, `minLength`, `maxLength`, `cardTypeLength` (cvv); `required`, `expired` (expiryMonth); `required`, `expired` (expiryYear). These match give-web `creditCardForm`: the year's `expired` is `expiryDate.validate.year`, and the month's is `expiryDate.validate.month` once a year is chosen.
    - Each array holds only the one error the box shows: the first failing check in the order above. Example: `errors: { cardNumber: ['checksum'] }`.
  - `resize { v, type: 'resize', height }`
  - `result { v, type: 'result', id, tsepToken, transactionId, maskedCardNumber, bin, cardType, expiryMonth, expiryYear, cvv }`. For cvv-only it holds only `cvv`. For edit with no new number it holds `{ unchanged: true, expiryMonth, expiryYear }`. With `cvv: false`, `cvv` is omitted.
  - `error { v, type: 'error', id?, code: 'bad-init' | 'invalid' | 'tokenize-failed' }`. Fixed codes only, never TSYS's `data`.
- `tsepToken`, `maskedCardNumber` and `transactionId` come from the TSYS success response (`tsepToken`, `maskedCardNumber`, `transactionID`). `cardType` and `brand` come from `creditCard.card.info.type` of the typed number (for example `'Visa'`), as give-web does, not from TSYS's `cardType` (a code such as `'V'`). `expiryMonth` and `expiryYear` come from the form, not TSYS's `expirationDate`. `bin` is the first 6 of the cleaned typed number.
- Expired saved card in edit (developer's decision: copy give-web): if `savedCard.expiryYear` is before this year, it is not in the year list (this year plus the next 19). The year dropdown shows blank, but the page keeps the saved year as the value, so the year box fails `expired`, not `required` (give-web keeps the model value that `ng-options` can't show). As usual, the error shows once the box is touched or a `tokenize` arrives. Choosing a year from the list replaces it.
- Number spacing and masking (developer's decision after review: copy give-web, a fix not a redesign):
  - Spacing: as the donor types and the brand is known, strip non-digits, cut the number to its brand's length and group it like give-web's `creditCardNumber.directive.js`: Visa, MasterCard and Discover 4-4-4-4 (16), American Express 4-6-5 (15), Diners Club 4-6-4 (14). An unknown brand is left as typed. `required` (and, in edit, keeping the saved card) means the box is truly empty: letters typed into it are not empty, so they fail the next check (`minLength`), as in give-web.
  - Number mask: when the number box isn't focused, has a value and has no error, show `**** **** **** ` plus the last 4 in an `aria-hidden` element over the box and make the box's own text invisible, like give-web's `maskedNumber.directive.js`. Focus shows the real digits again. The real number stays only in the input's value: no copy is kept anywhere else.
  - CVV mask: when the CVV box isn't focused, show its characters as dots (give-web's `is-cvv-masked`, `-webkit-text-security: disc` or equivalent in the stylesheet). The value is unchanged.
- Not in this ticket (developer's decision): a time limit when TSYS never answers. give-web has none. EP-2343's app-side helper owns a timeout, since the app shows the message.
- Tokenize with errors (developer's decision): when a `tokenize` finds any box invalid, the page shows every box's error, sends a `change` listing them (same shape as above, so empty boxes the donor never touched appear as `required`), then sends `error { id, code: 'invalid' }`. It never contacts TSYS.
- Tokenize: ignore a `tokenize` while one is in flight. After a `result` or `error`, a new `tokenize` runs again with the current field values.
- Origin check: `event.origin` must be in the page's allowlist for its own `location.host` (any other host gets an empty allowlist, so it answers nobody):
  - `localhost.cru.org:3000`: `https://localhost.cru.org:9000` and the test host origin
  - `pay-stage.cru.org`: `https://give-stage2.cru.org`
  - `pay.cru.org`: `https://give.cru.org`
  - Also require `event.source` to be the `parent` window (by default `window.parent`). Every `postMessage` targets the exact origin recorded from the accepted `init`, never `'*'`. Ignore `init` after the first accepted one.
- Token: call `init(env, deviceId, manifest)` and `encrypt(...)` from `src/credit-card/credit-card.ts`, passing `null` for CVV when `cvv: false` (as give-web does). `encrypt` already validates and redacts `cvv2`.

**Text**

Copy strings verbatim from give-web `src/common/app.config.js` (English block starts about line 186, `CARD_NUM_FULL` at 425; Spanish block about line 518, `CARD_NUM_FULL` at 760): `CARD_NUM_FULL`, `EXP_MONTH`, `EXP_YEAR`, `SEC_CODE`, `MONTHS.*`, `CARD_NUM_ERROR`, `MIN_LENGTH_CARD_NUM_ERROR`, `MAX_LENGTH_CARD_NUM_ERROR`, `CARD_TYPE_ERROR`, `INVALID_TYPE_ERROR` (fills in card type and digits), `INVALID_CARD_NUM_ERROR`, `CARD_EXP_MONTH_ERROR`, `CARD_EXPIRED_ERROR`, `CARD_EXP_YEAR_ERROR`, `CARD_SEC_CODE_ERROR`, `MIN_LENGTH_CARD_SEC_CODE`, `MAX_LENGTH_CARD_SEC_CODE`, `LOCATION_OF_CODE_AMEX` and `LOCATION_OF_CODE_OTHER` (give-web uses them only as the wrong-length-for-card-type error, picked by card type in `creditCardCvv.directive.js`; the same here: error only, never a hint). Show one message per field: the first failing check in give-web's ng-messages order (required, minLength, maxLength, knownType, typeLength, checksum for the number; required, minLength, maxLength, cardTypeLength for the CVV; required, expired for the month and for the year). The page adds no text of its own: every string comes from give-web. The edit-mode number placeholder is give-web's `************` plus `savedCard.lastFour` (`creditCardForm.tpl.html`). On a TSYS failure it shows nothing and sends `error { code: 'tokenize-failed' }`, keeps the field values, and leaves the message to the app.

**Rules the code must keep (CSP from cru-terraform PR 14226 `locals.tf`)**

- The CSP is `default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src <TSYS host>; style-src 'self'; font-src 'self'; frame-ancestors <list>; base-uri 'none'; form-action 'none'`.
- That means no inline `<style>` and no `style=""` attributes. Setting styles from script through CSSOM is allowed. There are no `<img>` files or `data:` images, so logos are inline SVG elements, and there are no web fonts beyond `'self'`.
- `'unsafe-eval'` is needed because `src/payment-providers/tsys/tsys.ts` runs TSYS's script with `new Function`.
- Font: a system font stack in the stylesheet; no font file.
- Hide things (inactive errors, the brand logo, boxes a mode doesn't use) by removing them or with the `hidden` attribute, never with a stylesheet class alone. Screen readers then skip them too, and Karma, which doesn't load the stylesheet, sees the same thing a donor does.
- Each brand logo names its brand in the page itself: a `<title>` in the SVG or an `aria-label` on it or its wrapper (for example "Visa"). Screen readers read it, and tests use it to tell the logos apart.
- `card-page.ts` runs at import inside Karma too: with no `#card-page` element it must do nothing and attach no listeners that answer messages.
- No `console.*`, no storage APIs, no cookies, no `history` or `location` writes. The CVV and card number live only in DOM input values and local variables during tokenize. Clear the CVV input after the result is sent.

**Test inputs**

- Visa 4111111111111111 (good), 4111111111111112 (bad checksum).
- American Express 378282246310005 (4-digit CVV).
- CVV 123, 12 (too short), 12345 (too long).
- Expiry: next year for good input. For "expired", the current year with the month before now, using `jasmine.clock().mockDate(...)` (not in January; the mock date must make a past month exist).
- Message specs dispatch `MessageEvent`s with a chosen `origin` and `source`, and assert no reply for unknown origins. Observable specs `fail()` on the wrong channel.
- The live spec stays unmocked against TSYS staging with `TSYS_REFERRER` from `karma.conf.js`. It asserts the result's `tsepToken` is not the card number and `bin`/`maskedCardNumber` match the test card.
