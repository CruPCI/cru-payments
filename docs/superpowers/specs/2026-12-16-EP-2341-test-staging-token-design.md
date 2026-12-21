# EP-2341: Get a real staging token from the card page on a laptop (gate 2)

Ticket: https://flightdeck.cru.org/cru/browse/EP-2341
Epic: https://flightdeck.cru.org/cru/projects/EP/epics/1750
Builds on: EP-2340 (PR #79), which set up the local card page.

## Why

The plan moves the card boxes into a card page that Cru hosts on its own
site. Before weeks go into building the real card page (EP-2342), we need
proof that a card page running on its own site can send a card to TSYS and
get a token back. This ticket is that proof, called gate 2. It is due in the
first week so a problem shows up early.

TSYS staging only answers a request that says it came from Give Site's stage
site. Each browser request carries a short "came from" label, and the card
page's label says it came from the card page's own address, so TSYS refuses
it. Page code can't change that label. For this test, a special Chrome window
changes the label on requests to TSYS. That label is the only thing that is
not real. The card page, its safety rules, the TSYS script, the test card and
the token are all real.

## What changes for the apps that use Cru Payments

- **Give Site, ERT and Summer Missions:** nothing. The library code they
  install from Cru Payments stays exactly the same. The package only gains
  one developer command in its settings file. No new release is needed.
- **Developers:** the local card page gets a "Get a test token" button, and
  one new command opens the card page in the special Chrome window.
- **Donors:** nothing. This only runs on a developer's laptop and in the
  automated tests.

## In scope

- A "Get a test token" button on the local card page. It always sends the
  same test card. There are no boxes to type in, so a real card can't be
  sent. When TSYS answers, the page shows the token.
- The button is clearly marked as test only. EP-2342 removes it when the real
  card form goes in.
- The card page's safety rules let it fetch the TSYS setup details from
  Give Site's stage site, where they come from today. Nothing else in the
  safety rules changes.
- A command that opens the card page in a special Chrome window that tells
  TSYS staging the requests came from Give Site's stage site.
- An automated test that clicks the button and checks that a real token
  comes back from TSYS staging. It runs with the other tests on every PR.
- Written steps for the hand test, and the developer writes the result in
  the PR.

## Out of scope

- The real card form: card boxes, card brand, error wording, Spanish, screen
  reader labels and frame height. That is EP-2342.
- Messages between the app and the card page. That is EP-2343.
- Getting TSYS to allow pay.cru.org or pay-stage.cru.org. That is up to TSYS
  (EP-2338), and it can only be checked once those sites exist.
- Hosting and the real safety rules on pay.cru.org. That is EP-2339.
- A middle server that changes the label, which the ticket suggests for hand
  testing. It would mean changing how the library loads the TSYS script,
  which every donation page uses. See Design notes.
- Showing the card page inside Give Site's frame during this test. EP-2340
  already proved the frame works.
- Any change to the library code apps install.

## Acceptance criteria

1. The local card page shows a "Get a test token" button under its line of
   text. The page has no boxes to type card details into.
2. Clicking the button sends the test card 4111 1111 1111 1111, security code
   123, expiring in December of next year, to TSYS staging, and the page
   shows the token TSYS sends back.
3. Nothing is sent to TSYS until the button is clicked.
4. While it waits for TSYS, the button can't be clicked again, so one click
   sends one request. Once TSYS answers, the button works again.
5. If getting the token fails, the page shows a short message saying it
   failed and the button works again. The message never shows card details.
6. Card details are never written to the browser console or saved anywhere
   in the browser.
7. The card page's safety rules also allow it to connect to Give Site's
   stage site, to fetch the TSYS setup details. Every other safety rule stays
   exactly the same as in EP-2340.
8. One new command opens the card page in a special Chrome window. In that
   window, requests to TSYS staging say they came from Give Site's stage
   site, and no other request's label is changed. If the Give Site stage
   address it needs isn't set, the command stops with a clear message instead
   of opening the window.
9. In that window, a developer who clicks the button sees a real token from
   TSYS staging.
10. An automated test clicks the button and checks that a real token comes
    back from TSYS staging. It runs with the rest of the tests, on every PR.
11. The button is marked in the code as test only, to be removed in EP-2342.
12. The written steps for the hand test (criterion 9) are in the repo, where a
    developer can follow them without help.
13. The library code apps install from Cru Payments is the same as before,
    the package holds the same list of files, and the existing commands still
    work as before. The only change to the package is one new developer
    command in its settings file.

Risky: yes

## Questions for the BA

None.

## Design notes

**Approaches considered (picked: A).**

- **A. Referer-rewriting Chrome, reusing the live-test approach (chosen).**
  The live tests already run in a Chrome that rewrites `Referer` through
  puppeteer-core request interception (`karma/chrome-referer-launcher.js`,
  set by `TSYS_REFERRER`). The automated test reuses that launcher as it is.
  A small new script does the same in a visible Chrome window for hand
  testing. No change to `tsys.ts` or anything that ships.
- B. Dev-only proxy for the TSYS calls (the ticket's suggestion for hand
  testing). Rejected. `tsys.ts` fetches the TSYS script from a hardcoded
  `tsepUri` (`https://stagegw.transnox.com/transit-tsep-web/jsView`), and the
  script's `getUrl()` returns `https://stagegw.transnox.com/transit-tsep-web`,
  which `encrypt()` posts to directly. A proxy would need `tsys.ts` to take a
  different host, and CLAUDE.md says not to change the TSYS hosts or how the
  TSYS script is loaded without the developer's OK. The developer chose A.
- C. Ask TSYS to allow the local address. Rejected: out of our hands, slow,
  and it still wouldn't prove pay.cru.org.

**Checked Dec 16 with curl.** The TSYS staging `jsView` returns the real
script (1346 bytes, with `getUrl` and `getKey`) only for
`Referer: https://give-stage2.cru.org/`. `https://localhost.cru.org:3000/card/v1/`,
`http://localhost:3000/`, `https://localhost:3000/` and no Referer all get a
200-byte `ErrorEvent`. So the "Whitelisted for TSYS staging" comment on
`port: 3000` is out of date. Correct it in `webpack.card-page.config.js`
(the one in `webpack.config.js` can stay, since that file isn't part of this
ticket). `https://give-stage2.cru.org/cortex/tsys/manifest` sends
`access-control-allow-origin: *`, and `generateTsepToken` allows CORS `*`.

**Files (expected).**

- `src/card-page/test-token.ts` (new): the test-only button, in its own file
  so EP-2342 can delete it cleanly. It exports
  `showTestTokenButton(doc: Document): void` (exact name). It looks up
  `#test-token-button` and `#test-token-result` in `doc`, and does nothing if
  either is missing. On click it:
  1. disables the button;
  2. fetches `https://give-stage2.cru.org/cortex/tsys/manifest` to get
     `{ deviceId, manifest }`;
  3. calls the public `init('staging', deviceId, manifest)` and
     `encrypt('4111111111111111', '123', 12, <next year>)` from
     `src/credit-card/credit-card.ts`;
  4. on success, sets the result element's text to exactly the `tsepToken`;
     on any error, sets it to exactly `Could not get a test token.` and
     nothing from the error itself;
  5. enables the button again.
     A top comment says it is test only and EP-2342 removes it. The test card
     values are literals inside the click handler, not module-level constants
     (CLAUDE.md: no module-level variables that hold card data). Nothing reads
     from the page.
- `src/card-page/card-page.ts`: the existing export `showCardPage(doc)` also
  calls `showTestTokenButton(doc)`, after the text step, whether or not
  `#card-page` exists. The top-level `showCardPage(document)` stays as it is,
  so Karma's run of every `src/**/*.ts` stays safe (none of the elements
  exist there). This makes `showCardPage(doc)` the entry point the answer
  keys use, since it exists today.
- `src/card-page/public/index.html`: add
  `<button id="test-token-button" type="button">Get a test token</button>` and
  an empty `<p id="test-token-result"></p>` (exact ids and button text; the
  tag for the result may differ). Put them outside `#card-page`, so `#card-page` still holds
  exactly "Cru card page, v1" and the EP-2340 spec still passes as it is. No
  inline script or style.
- `src/card-page/headers.ts`: add `https://give-stage2.cru.org` to
  `connect-src`. Nothing else changes. The existing `headers.spec.ts` lists
  `connect-src` exactly, so the checker updates that one expectation.
- A new hand-test script, for example `karma/open-card-page.js`, plus a
  `package.json` script, for example `card-page:chrome`. It sits in `karma/`
  next to the launcher whose approach it shares, so CODEOWNERS and
  `human_approval` already cover it. It launches visible Chrome with
  puppeteer-core (already a dev dependency, `^25.8.0`, so no new dependency)
  and opens `https://localhost.cru.org:3000/card/v1/`. It rewrites `Referer`
  to `TSYS_REFERRER`, only on requests whose host is `stagegw.transnox.com`.
  If `TSYS_REFERRER` isn't set, it exits non-zero with a clear message. The
  card page server (`yarn start:card-page`) must already be running. The
  window uses a fresh profile, so the self-signed certificate has to be
  accepted in it. The script may accept it for the developer
  (`acceptInsecureCerts`). If it does, the hand-test steps say to use the
  window only for this test.
- `docs/card-page-local-setup.md`: a "Get a test token" section. It covers
  starting the server, exporting `TSYS_REFERRER=https://give-stage2.cru.org/`,
  running the new command, clicking the button, and the expected result (a
  16-character token). It also says why the label is swapped, and that
  TSYS allowing pay.cru.org is checked later.
- `.claude/CLAUDE.md` command table: one row for the new command.

**The automated test (criterion 10).** A Karma spec in the normal suite. The
`ChromeHeadlessTsys` launcher already rewrites `Referer` on every request,
and the Karma page has no CSP, so the spec can build a test `Document` with
the button's elements, call the exported function, click, and wait for the
token. It is a live test like `perform live test` in `tsys.spec.ts`: give it
the same 10 s timeout, and don't gate it behind a flag. It does not run
against the card page server, so the CSP is checked by `headers.spec.ts` and
by the hand test. A test that the served headers match (the EP-2342 note) is
not part of this ticket.

**Watch out for.**

- PCI: never log or store the card number, CVV or expiry. Show only the
  token and a fixed error message. TSYS error objects can carry response
  bodies, so don't render `error.data`.
- Module-level state in `tsys.ts` (`env`, `deviceId`, `manifest`) is set by
  `init`. That's fine for the card page, which is its own document.
- The hand-test script must never be loaded by the card page or the npm
  bundles. `.npmignore` already leaves out the `karma` folder (checked Dec 16:
  `npm pack --dry-run --ignore-scripts` lists only `karma.conf.js`), so a new
  file in `karma/` doesn't ship.
- Port 3000 is shared with `yarn start`, as in EP-2340.

**Test inputs for the answer keys.**

- Test card `4111111111111111`, CVV `'123'`, month `12`, year
  `new Date().getFullYear() + 1`. Mock the date with
  `jasmine.clock().mockDate(...)` where the year matters.
- Live: after a click, within 10 s the result element shows a token matching
  `/^[A-Za-z0-9]{16}$/`.
- Before any click: no request to `stagegw.transnox.com` or
  `give-stage2.cru.org` is made (spy on `window.fetch`).
- Double click (live): spy on `window.fetch` with `.and.callThrough()`,
  click twice in the same tick (before TSYS answers), and check exactly one
  call each to the manifest URL, the `jsView` URL and `/generateTsepToken`.
  A second `click()` after the button is disabled fires nothing, so the two
  clicks must be back to back.
- Success path: after the token appears, the button is no longer disabled.
- Failure: with the manifest request failing (fetch-mock), the result shows
  the fixed error text, the page text contains none of `4111`, `123` or the
  expiry, and the button is enabled again.
- No console output: spy on `console.log`, `console.error` and `console.warn`
  during a run, and check that none of them gets the card number or CVV.
- Headers: `connect-src` is exactly `https://gateway.transit-pass.com`,
  `https://stagegw.transnox.com` and `https://give-stage2.cru.org`. Every
  other EP-2340 header expectation stays the same.
- The page has no `input` element.
- `#card-page` text is still exactly "Cru card page, v1".
- npm package: `npm pack --dry-run --ignore-scripts` lists the same files
  before and after, on the same checkout. `yarn build` output in `dist/`
  matches the base branch byte for byte.
- fetch-mock: failure specs call `fetchMock.restore()` in `afterEach`. Live
  specs start with `(<any>fetchMock)._unMock()`, as `perform live test` in
  `tsys.spec.ts` does, so test order can't break them.
- Criteria 8 and 9 are proven by the hand test. The developer records the
  result in the PR. The steps:
  1. Run the new command with `TSYS_REFERRER` unset. It exits non-zero with
     a clear message, and no window opens.
  2. With `yarn start:card-page` running and
     `TSYS_REFERRER=https://give-stage2.cru.org/` set, run the command. Click
     the button. A 16-character token shows on the page.
  3. In that window's DevTools Network tab, the `jsView` and
     `generateTsepToken` requests show `Referer: https://give-stage2.cru.org/`.
     The manifest request and the page's own requests still show
     `https://localhost.cru.org:3000/`.

**Branch and PR.** Branch `EP-2341-test-real-staging-token`, based on
`EP-2340-local-setup`. The PR targets `EP-2340-local-setup` and is
retargeted to `master` after #79 merges.

**Public API and version.** No change to `src/index.ts`,
`src/credit-card/credit-card.ts`, `src/bank-account/bank-account.ts`, the
`cruPayments` global or the bundle names. The npm package contents don't
change, except `package.json`, which gains one dev script line. The
package's file list is the same and `dist/` is byte-identical. No release is
needed.
