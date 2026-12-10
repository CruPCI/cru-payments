# CRUPAY-3 Reuse the CCP key after one init: Implementation Plan

> **For agentic workers:** this plan is run by the repo's /implement skill. Builders do not write or edit any test. The checker writes unit tests, and the answer keys live on branch `answer-key/CRUPAY-3`.

**Goal:** Every `bankAccount.encrypt` after one `bankAccount.init` uses the key that init downloaded, with today's backup and error behavior unchanged.

**Architecture:** In `init`, build one promise that fetches the key and reads its text once. Wrap that promise in the Observable that `encrypt` subscribes to. A settled promise replays the same value or the same reason to every subscriber, so no Response body is read twice.

**Tech Stack:** TypeScript 4, rxjs 5 (`Observable.from`, `catch`), the `es6-promise` and `whatwg-fetch` polyfills, jsencrypt.

**Spec:** docs/superpowers/specs/2026-12-10-CRUPAY-3-ccp-key-reuse-design.md

## Global Constraints

- Only `src/payment-providers/ccp/ccp.ts` changes. No other app code, and no README, package.json or yarn.lock changes.
- No host changes: keep `prodKeyUri` and `stagingKeyUri` exactly as they are.
- No new dependencies and no new rxjs operator imports.
- The error strings stay byte for byte the same: `'There was an error retrieving the key from CCP and no backup key was provided: ' + error`, `'init must be called first'` and `'Error encrypting bank account number'`. A non-ok response rejects with `response.statusText`, and a network error keeps the original `TypeError` (so the message ends in `TypeError: Failed to fetch`).
- No new `unhandledrejection` event, even when `init` fails and nothing ever subscribes, or when `init` is called again.
- Keep the `_ccpKeyObservable` and `_clear` exports working. The latest `init` wins.
- Keep it ES5-safe: no `async`/`await` and no new syntax the bundles can't target.
- Never log, store or cache account numbers or encrypted results. Only the public key text is kept, in the module, as it is today.
- Patch version. CI sets the version, so don't edit `version`.

## Review Focus

1. `init` fails and the page never encrypts (a card-only donor): there must be no `unhandledrejection`. Answer key criterion 11 covers this.
2. Two `init` calls in a row, where the first one's fetch fails: there must be no unhandled rejection from the replaced promise. Covered by criterion 11.
3. `encrypt` called while the key fetch is still in flight: it must wait and then use the key. The promise covers this. The checker's unit test should pin it.
4. A bad key text from CCP (the encryption returns `false`): every encrypt gives `'Error encrypting bank account number'`, and it is not cached as a success. Covered by criterion 8.
5. `init('production')` must still hit the prod URL. Covered by an existing ccp spec and answer key criterion 1.

---

### Task 1: Read the CCP key once, at init

**Files:**

- Modify: `src/payment-providers/ccp/ccp.ts` (the `init` function only)
- Test: none written by the builder. Verify with the answer keys and the existing suite.

**Interfaces:**

- Produces: the same exports as today, `init(env: string, backupKey?: string): void`, `encrypt(accountNumber: string): Observable<string>`, `_ccpKeyObservable`, `_clear`. No signature changes.

- [ ] **Step 1: Bring in the answer keys (don't commit them)**

Run: `git checkout answer-key/CRUPAY-3 -- src/answer-key/CRUPAY-3 && TSYS_REFERRER=https://give-stage2.cru.org/ yarn test`
Expected: FAIL on the criterion 1, 2, 3, 6, 8 (bad key from CCP) and 9 tests, with "body stream already read" or a backup-key decrypt.

- [ ] **Step 2: Change `init` in `ccp.ts`**

- Build `keyPromise = window.fetch(url).then(r => r.ok ? r.text() : Promise.reject(r.statusText))`. Use the polyfilled `Promise` already imported.
- Attach a no-op rejection handler to `keyPromise` at init, so a failure nobody subscribes to isn't unhandled.
- Set `ccpKeyObservable = Observable.from(keyPromise).catch(<today's catch, unchanged>)`.
- Remove the now-unused `mergeMap` import only if nothing else in the file uses it (`encrypt` does, so keep it).

- [ ] **Step 3: Run everything**

Run: `TSYS_REFERRER=https://give-stage2.cru.org/ yarn test && yarn lint && yarn typecheck && yarn build`
Expected: every test passes, the answer keys included. Lint shows no new errors, and the build makes all three bundles.

- [ ] **Step 4: Commit only `ccp.ts`**

Leave the answer-key files exactly as checked out. The /implement and /pr steps decide when they are committed and removed.

```bash
git commit -m "fix(CRUPAY-3): read the CCP key once at init so every encrypt reuses it" -- src/payment-providers/ccp/ccp.ts
```
