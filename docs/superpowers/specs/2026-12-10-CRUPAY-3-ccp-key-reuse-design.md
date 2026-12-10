# CRUPAY-3: Second bank account encrypt after one setup fails or uses the backup key

Ticket: https://flightdeck.cru.org/cru/browse/CRUPAY-3

## Why

Before Cru Payments sends a bank account number anywhere, it scrambles
(encrypts) the number with a key that it downloads from Cru's CCP server.
Only Cru's servers can unscramble it. An app first runs bank setup, which
downloads the key. Then it asks the library to encrypt each account number.

The README says setup only has to run once, before the first encrypt. The
library is built that way too: it downloads the key once, at setup. But each
encrypt tries to read that same download again, and a download can only be
read one time. So after one setup:

- The first encrypt works and uses the CCP key.
- With no backup key, every later encrypt fails with an error that ends in
  "body stream already read".
- With a backup key, every later encrypt quietly uses the backup key in
  place of the CCP key, even though CCP worked fine.

We proved this against CCP staging. Nothing in the history, tests or README
says it is on purpose.

No donor hits this today. Give Site runs setup again right before every bank
encrypt, so it always gets a fresh download. ERT only uses the card side. We
found no other app that uses the bank side, and our error tracking shows no
sign of this error in the last 90 days. So this fixes a trap that is waiting:
the next app, or a Give Site rewrite, that runs setup once would break or
quietly use the backup key. Fixing it also lets a new safety test pass.

## What changes for the apps that use Cru Payments

- **Give Site:** nothing it can see. It runs setup before every encrypt,
  which keeps working exactly as before.
- **ERT and Summer Missions:** nothing. ERT only uses the card side.
- **Any app that runs setup once and encrypts more than once:** every
  encrypt now works and uses the CCP key, as the README already promises.
- No new features, no renamed functions, no changed error messages, no new
  servers called.

## In scope

- Bank account encryption, when an app encrypts more than once after one
  setup.
- Keeping the key from setup so every later encrypt can use it.

## Out of scope

- Downloading a new key on every encrypt. The README says setup downloads
  the key, and that stays true.
- Changing when the backup key is used. It is still used only when the
  download from CCP fails.
- Changing which CCP servers are called, or how the account number is
  scrambled.
- Card payments and TSYS. They don't change.
- Changing Give Site to run setup less often.

## Acceptance criteria

1. After one setup where CCP sends back its key, three encrypts in a row
   all succeed, and each result can be unscrambled with the CCP key.
2. In criterion 1, the backup key (when one was given at setup) is never
   used. No result can be unscrambled with the backup key.
3. After one setup, three encrypts in a row ask CCP for the key only once.
4. After one setup where the CCP download fails (CCP is down, or answers with
   an error) and a backup key was given, every encrypt succeeds using the
   backup key, as today.
5. After one setup where the CCP download fails and no backup key was given,
   every encrypt fails with the same error message as today for that failure
   (for example "There was an error retrieving the key from CCP and no backup
   key was provided: Internal Server Error"). No encrypt fails with "body
   stream already read".
6. Running setup again downloads a new key, and encrypts after that use the
   new key, not the old one.
7. Encrypting before any setup still fails with "init must be called first".
8. A bad key still fails with "Error encrypting bank account number".
9. Against the real CCP staging server, one setup followed by two encrypts
   gives two results, and both succeed.
10. All the existing bank and CCP checks still pass, unchanged.
11. If setup's download fails and the page never encrypts a bank account (for
    example, the donor pays by card), the browser reports no new background
    error. Today it reports none, and that must stay true.

Criteria 1, 2, 3, 6 and 9 fail today and prove the fix. Criterion 3 fails
today because the later encrypts break, and its "only once" part guards
against a fix that downloads the key on every encrypt. Criteria 4, 5, 7, 10
and 11 already hold today. They make sure the fix doesn't break anything.
Criterion 8 holds today for a bad backup key, but fails today for a bad key
sent by CCP, because the later encrypts break first.

Risky: yes

## Questions for the BA

None.

## Design notes

**Files:** `src/payment-providers/ccp/ccp.ts` (and its spec, written by the
checker). No other app code changes. All answer keys, the live staging one
included, go in `src/answer-key/CRUPAY-3/`. Existing blocks in `ccp.spec.ts`
are not edited.

**Today:** `init(env, backupKey)` sets the module-level `ccpKeyObservable` to
`Observable.from(window.fetch(url)).mergeMap(response => response.ok ?
Observable.from(response.text()) : Observable.throw(response.statusText))
.catch(error => backupKey ? Observable.of(backupKey) :
Observable.throw('There was an error retrieving the key from CCP and no backup
key was provided: ' + error))`. `fetch` runs once, at `init`. The Observable
is cold past that point: every `encrypt` subscribes again, which runs the
`mergeMap` again and calls `response.text()` on the same, already-read
`Response`. The second call rejects with
`TypeError: Failed to execute 'text' on 'Response': body stream already read`,
and `catch` turns that into the backup key or the error string.

**Approaches considered**

- **A. Read the key text once, at `init` (chosen).** Build a promise at
  `init`: `fetch(url).then(r => r.ok ? r.text() : Promise.reject(r.statusText))`,
  and make `ccpKeyObservable` `Observable.from(thatPromise)` with the same
  `catch`. A promise settles once and replays its value to every
  subscriber, so each `encrypt` gets the same key text, and failures replay
  the same reason. No new rxjs operators. Small, and matches the README.
- B. Cache with an rxjs operator (`publishReplay(1).refCount()` or similar).
  Works, but adds operators to the bundle and has refCount edge cases.
  Rejected in favor of A.
- C. Fetch a new key on every `encrypt`. Breaks the README's "init downloads
  the key" contract and adds a network call to every save. Rejected.

**Build notes**

- The error strings must not change. `response.statusText` must still be the
  rejection reason for a non-ok response (so the message ends in
  `Internal Server Error` for a 500), and a network error must still give
  `TypeError: Failed to fetch` after the prefix. The `catch` and its message
  stay as they are.
- Keep `es6-promise` and `whatwg-fetch` as the polyfills. Use the imported
  `Promise` (or `window.Promise`), not new syntax. Keep it ES5-safe.
- `_ccpKeyObservable` and `_clear` must keep working. The existing specs
  subscribe to `_ccpKeyObservable` directly. The live binding must still
  point at the latest `init`'s Observable.
- The latest `init` wins. `encrypt` reads `ccpKeyObservable` when it is
  called, as today.
- **Unhandled rejections (required).** Approach A as written above rejects
  the promise at `init` even when nothing subscribes. That fires an
  `unhandledrejection` event (for example on a 500, or for the first of two
  `init` calls) that today's code never fires. The spec check saw this
  happen. The fix must attach a handler at `init`, for example a no-op
  `keyPromise.catch(() => undefined)` kept beside the Observable, or move the
  backup/error handling into the promise. Builder's call which one, as long as
  the messages and behavior above hold. Jasmine 2.99 doesn't fail on these
  events, so criterion 11 needs its own answer key.
- No hosts change, no dependencies are added, no data is logged or stored.
  The key text stays inside the module, as it does today. It is a public
  key, not donor data. Account numbers are never cached.

**Public API and version:** `bankAccount.init` and `bankAccount.encrypt` keep
their names, signatures, return types and error messages. Calls that used to
fail or use the wrong key now work as the README describes. That's a bug fix,
so a **patch** version.

**Test inputs for the answer keys**

- URL: `https://ccp-stage-aws.cru.org/api/v1/rest/client-encryption-keys/current`
  (and the prod URL for one case). Use `fetchMock.mock` (not `once`) where
  more than one call could happen, so a second fetch would be counted, not
  fail as unmatched. Criterion 6 is the exception (see below).
- Keys: the answer key writes its own small helper that makes two test RSA
  key pairs with `JSEncrypt` (a "CCP" pair and a "backup" pair). No such
  helper exists on this branch. For speed, 512-bit keys are fine. The
  typings take no constructor options, so cast:
  `new (JSEncrypt as any)({ default_key_size: '512' })`. The mock returns
  the CCP public key, and `init` gets the backup public key.
- Account number: made-up, for example `'12345678'`, `'87654321'`,
  `'11112222'`.
- Criteria 1 and 2: `init('staging', backupPublicKey)`, then three
  `bankAccount.encrypt` (or `ccp.encrypt`) calls one after another (each
  waiting for the last). Every result decrypts to its account number with the
  CCP private key, and to `false`/`null` with the backup private key. Fails
  today on calls 2 and 3.
- Criterion 3: the same with no backup key. `fetchMock.calls(url).length`
  is `1` after three encrypts. Today the third call errors, so the test fails
  today on the errors.
- Criterion 4: mock `500`, and separately `{ throws: new TypeError('Failed to fetch') }`.
  Use `init('staging', backupPublicKey)`. Three encrypts all decrypt with the
  backup private key.
- Criterion 5: the same mocks with no backup key. Every one of three
  encrypts errors with exactly
  `'There was an error retrieving the key from CCP and no backup key was provided: Internal Server Error'`
  or `'... TypeError: Failed to fetch'`.
- Criterion 6: mock key A, `init`, encrypt; then `fetchMock.restore()`, mock
  key B, `init` again, encrypt twice. The last two decrypt with B, not A.
  The `restore()` is needed: in fetch-mock 5 the first matching route always
  wins, so mocking B on top of A would still serve A. (Using `once` for each
  key also works.)
- Criteria 7 and 8: `_clear()` then encrypt gives `'init must be called first'`.
  `init('staging', '<backup key>')` with the fetch throwing, then encrypt,
  gives `'Error encrypting bank account number'`.
- Criterion 9: a live block in `src/answer-key/CRUPAY-3/`, in the style of
  the existing `perform live test` in `ccp.spec.ts` (no flag, no skip):
  `init('staging')`, then two encrypts in a row of a made-up number. Both
  emit a string. Fails today on the second.
- Criterion 11: add a `window` `unhandledrejection` listener, mock `500`,
  call `init('staging')` with no encrypt, wait about 300ms, and expect zero
  events. Remove the listener afterward. Repeat with a thrown fetch, and with
  two `init` calls in a row. This passes today, fails on approach A without
  a handler, and must pass after the fix.
- Every Observable spec calls `fail()` in the handler for the wrong channel.
- The stashed property test "uses the key from the latest init, whatever
  order calls come in" (branch `AIGS-44-more-property-tests`) should pass
  once this lands. It isn't part of this PR.
