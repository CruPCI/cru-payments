# EP-2341 Test Staging Token Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a test-only "Get a test token" button to the local card page that gets a real TSYS staging token, plus a command that opens the card page in a Referer-rewriting Chrome for hand testing.

**Architecture:** A new `src/card-page/test-token.ts` holds the button logic and is called from the existing `showCardPage(doc)`. It uses the public `init` and `encrypt` from `src/credit-card/credit-card.ts`. The card page CSP gains one `connect-src` host. A new `karma/open-card-page.js` launches visible Chrome with puppeteer-core and rewrites `Referer` only on requests to `stagegw.transnox.com`.

**Tech Stack:** TypeScript 4, rxjs 5, webpack 4 dev server, Karma/Jasmine, puppeteer-core 25 (already a dev dependency).

**Spec:** `docs/superpowers/specs/2026-12-16-EP-2341-test-staging-token-design.md`

## Global Constraints

- Builders do not write or edit any test, and nothing in `src/answer-key/`. The checker writes unit tests and updates existing specs. Do not special-case inputs to make tests pass.
- PCI: never log card data (no `console.*` calls in the button code at all), never store it, no module-level variables holding card data. Card data goes only to TSYS.
- Test card only: `'4111111111111111'`, CVV `'123'`, month `12`, year `new Date().getFullYear() + 1` computed at click time. These are literals inside the click handler.
- Exact names: `showTestTokenButton(doc: Document): void` in `src/card-page/test-token.ts`; element ids `test-token-button` and `test-token-result`; button text `Get a test token`; failure text exactly `Could not get a test token.`; success text exactly the `tsepToken`.
- No change to `tsys.ts`, `credit-card.ts`, `src/index.ts`, `bank-account.ts`, `webpack.config.js`, `karma.conf.js`, `karma/chrome-referer-launcher.js` or `dist/`.
- No new dependencies. `yarn.lock` untouched.
- `headers.ts` must keep erasable TypeScript syntax only (it is loaded by Node type stripping).
- No `'unsafe-inline'`; no inline script or style in `index.html`.

## Review Focus

1. A TSYS answer with no `tsepToken` (e.g. a FAIL status object) on the success channel: the page should show the failure text, not `undefined`.
2. A manifest response that is not `ok` (e.g. 403 from CloudFront): failure text, button enabled again.
3. Error objects from TSYS carry `data` with response bodies: nothing from the error may reach the page or the console.
4. Clicks while a request is in flight: no second request, even if the disabled state is bypassed (guard with an in-flight flag too).
5. The hand-test window must not change the Referer of any request other than to `stagegw.transnox.com`, including the card page itself and the manifest.

The checker covers these in its unit tests (step 7 of /implement); the builder implements them.

---

### Task 1: Allow the manifest host in the card page CSP

**Files:**

- Modify: `src/card-page/headers.ts`
- Modify: `webpack.card-page.config.js` (comment only)

**Interfaces:**

- Produces: `cardPageHeaders['Content-Security-Policy']` with `connect-src https://gateway.transit-pass.com https://stagegw.transnox.com https://give-stage2.cru.org`.

- [ ] **Step 1:** In `headers.ts`, append ` https://give-stage2.cru.org` to `connect-src`. Change nothing else in the value. Update the top comment to say `connect-src` also includes Give stage for the TSYS manifest (local testing).
- [ ] **Step 2:** In `webpack.card-page.config.js`, replace the `// Whitelisted for TSYS staging` comment on `port: 3000` with a correct one, e.g. `// Same port as yarn start; TSYS staging does not allow this origin (see EP-2341)`.
- [ ] **Step 3:** Run `yarn typecheck && yarn lint`. Expected: pass. (`headers.spec.ts` will fail its exact `connect-src` check; that spec is the checker's to update, do not touch it.)
- [ ] **Step 4:** Commit: `feat(EP-2341): let the card page fetch the TSYS manifest`.

### Task 2: The test-token button

**Files:**

- Create: `src/card-page/test-token.ts`
- Modify: `src/card-page/card-page.ts`
- Modify: `src/card-page/public/index.html`

**Interfaces:**

- Consumes: `init(env: string, deviceId: string, manifest: string)` and `encrypt(cardNumber, cvv, month, year)` (returns an rxjs 5 Observable) from `src/credit-card/credit-card.ts`.
- Produces: `export function showTestTokenButton(doc: Document): void`. `showCardPage(doc)` calls it after its text step, whether or not `#card-page` exists.

- [ ] **Step 1: Create `test-token.ts`.** Top comment: test only, sends only the TSYS test card, removed in EP-2342. `showTestTokenButton(doc)` looks up `#test-token-button` and `#test-token-result`; returns if either is missing. Adds one click listener. On click, if a request is in flight, return. Otherwise:
  1. set in-flight, `button.disabled = true`, clear the result text;
  2. `window.fetch('https://give-stage2.cru.org/cortex/tsys/manifest')`; a non-ok response is a failure; parse `{ deviceId, manifest }`;
  3. `init('staging', deviceId, manifest)`, then `encrypt('4111111111111111', '123', 12, new Date().getFullYear() + 1).subscribe(...)`;
  4. success with a string `tsepToken`: `result.textContent = tsepToken`; anything else (no token, error channel, fetch rejection, bad JSON): `result.textContent = 'Could not get a test token.'`;
  5. in every case, clear in-flight and `button.disabled = false`.
     No `console.*` calls. Nothing from an error object is rendered. No module-level state except what is needed for nothing card-related (the in-flight flag lives in the closure).
- [ ] **Step 2: Wire it in `card-page.ts`.** Import `showTestTokenButton` and call it at the end of `showCardPage(doc)`. Leave the top-level `showCardPage(document)` call as it is. `#card-page` text stays exactly `Cru card page, v1`.
- [ ] **Step 3: `index.html`.** After `<main id="card-page"></main>` and before the script tag, add `<button id="test-token-button" type="button">Get a test token</button>` and `<p id="test-token-result"></p>`. No inline script or style.
- [ ] **Step 4:** Run `yarn typecheck && yarn lint && TSYS_REFERRER=https://give-stage2.cru.org/ yarn test`. Expected: typecheck and lint pass; the only failing test is the `headers.spec.ts` `connect-src` check from Task 1.
- [ ] **Step 5:** Manual smoke check: `yarn start:card-page`, open `https://localhost.cru.org:3000/card/v1/` in normal Chrome, confirm the button shows, clicking it shows `Could not get a test token.` (TSYS refuses this Referer) and no CSP errors appear in the console. Stop the server.
- [ ] **Step 6:** Commit: `feat(EP-2341): add the test-only Get a test token button`.

### Task 3: Hand-test command and docs

**Files:**

- Create: `karma/open-card-page.js`
- Modify: `package.json` (one script line)
- Modify: `docs/card-page-local-setup.md`
- Modify: `.claude/CLAUDE.md` (command table row)

**Interfaces:**

- Produces: `yarn card-page:chrome` → `node karma/open-card-page.js`.

- [ ] **Step 1: `karma/open-card-page.js`.** Match the style of `karma/chrome-referer-launcher.js` (CommonJS, dynamic `import('puppeteer-core')`). If `process.env.TSYS_REFERRER` is unset or empty, print a clear message (e.g. `TSYS_REFERRER is not set. Run: export TSYS_REFERRER=https://give-stage2.cru.org/`) to stderr and `process.exit(1)` before launching anything. Otherwise launch with `headless: false`, `defaultViewport: null`, `acceptInsecureCerts: true`, and `executablePath: CHROME_BIN` if set else `channel: 'chrome'`. Use the first page, `setRequestInterception(true)`, and for each request: if `new URL(request.url()).host === 'stagegw.transnox.com'`, `continue({ headers: { ...request.headers(), referer: TSYS_REFERRER } })`, else `continue()`. Catch and ignore `continue()` failures the way the launcher does. Then `goto('https://localhost.cru.org:3000/card/v1/')`. If the goto fails, print that `yarn start:card-page` must be running, close the browser and exit 1. Top comment: dev-only, never loaded by the card page or the npm bundles, window is for this test only (it accepts self-signed certificates).
- [ ] **Step 2: `package.json`.** Add `"card-page:chrome": "node karma/open-card-page.js"` after `start:card-page`. No other change.
- [ ] **Step 3: Docs.** In `docs/card-page-local-setup.md`, add a "Get a test token" section: why the label is swapped (TSYS staging only allows Give stage; it is the only thing not real), steps (start `yarn start:card-page`; `export TSYS_REFERRER=https://give-stage2.cru.org/`; `yarn card-page:chrome`; click the button; expect a 16-character token), the DevTools Network check (`jsView` and `generateTsepToken` show `Referer: https://give-stage2.cru.org/`, the manifest and page requests still show `https://localhost.cru.org:3000/`), the unset-variable check, "use this window only for this test", and that TSYS allowing pay.cru.org is checked later on staging. Also update the "What the card page is" paragraph that says the page only shows one line of text.
- [ ] **Step 4: `.claude/CLAUDE.md`.** Add a command-table row after "Card page": `Card page token test` | `yarn card-page:chrome` (with `yarn start:card-page` running and `TSYS_REFERRER` set; see `docs/card-page-local-setup.md`).
- [ ] **Step 5:** Run `yarn lint && yarn format:check`. Then `env -u TSYS_REFERRER yarn card-page:chrome; echo $?` → prints the message and `1`, opens no window. Then `npm pack --dry-run --ignore-scripts` → no `karma/open-card-page.js` in the list.
- [ ] **Step 6:** Commit: `feat(EP-2341): add a Chrome command for the card page token hand test`.
