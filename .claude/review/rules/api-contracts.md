# Public API Contract: Focus Areas

`@cruglobal/cru-payments` is a published npm library. Give Site (give-web), ERT
(conf-registration-web) and apps with vendored copies call it directly. A change in what it exports,
what it returns, or what it accepts can break donations in apps that are not in this repo. This lane
checks that the public surface stays stable, or that a break is clearly marked.

**Exported surface**

- `src/index.ts` exports `{ bankAccount, creditCard }`. The README documents every path under them:
  `creditCard.init/validate/encrypt`, `creditCard.card.validate.*`, `.errors`, `.info.type`,
  `.info.expectedLengthForType`, `creditCard.cvv.*`, `creditCard.expiryDate.*`,
  `bankAccount.init/validate/encrypt`, `bankAccount.routingNumber.*`, `bankAccount.accountNumber.*`
- Look for: a removed or renamed key; a changed argument order or count (for example
  `encrypt(cardNumber, cvv, month, year)`, `init(env, deviceId, manifest)`, `init(env, backupKey)`);
  a changed default; `_`-prefixed test exports leaking into docs or being treated as public

**Bundles and global name**

- webpack builds three UMD files into `dist/`: `cru-payments.js` (both), `cru-payments-ba.js` (bank
  only), `cru-payments-cc.js` (card only). All set the global `cruPayments`. In the single-feature
  bundles the facade is the root (`cruPayments.encrypt`, not `cruPayments.creditCard.encrypt`)
- `package.json` `main` points at `dist/cru-payments.js`
- Look for: renamed or removed entries or output files; a changed `library` or `libraryTarget`;
  changes to `main`; build target changes that drop older browsers

**Return types and error shapes**

- `encrypt` returns an rxjs 5 `Observable`. Callers `.subscribe(...)` or call `.toPromise()`, so
  the `toPromise` patch must stay imported
- Success values: TSYS gives the tokenization object (minus `cvv2`); CCP gives the encrypted string
- Errors are of two shapes today: TSYS uses `{ message, data }`; CCP and the facade checks use plain
  strings (`'Credit card details invalid'`, `'Bank account number invalid'`,
  `'init must be called first'`). Consumers may match on these
- `validate.*` returns `boolean`; `errors()` returns `string[]` whose text is shown to donors
- Look for: switching an Observable to a Promise; upgrading rxjs to 6+ (changes the type consumers
  get); changing an error from string to object or back; changing message text or adding new keys
  that change `data`

**Validation behavior is part of the contract**

- What gets accepted or rejected is behavior consumers rely on, and Cru's back end (EP) has its own
  checks. Making validation stricter can block real donors; making it looser lets bad data reach
  TSYS or EP
- Look for: changes to `card-types.ts` BIN ranges or lengths; CVV length rules; expiry year forms
  (2-digit years, PR #57); routing number rules (first digit check matches EP); empty-input handling
  (PR #63); `null` CVV meaning "optional"

**Versioning and docs**

- Breaking changes need a semver major bump and a "Breaking changes" note in `README.md` (as done
  for v1.2.3). New features are a minor bump. Versions are set from the GitHub release tag in CI
- `README.md` "API Usage" must match the code. Any change to a public name, argument, or return
  must update the README in the same PR
- Known README drift today: it documents `cvv.validate.all(cvv, cardNumber)` but the code takes a
  card type, and its examples still read `tokenObj.cvv2`, which PR #52 removed. Do not copy these

**Checklist**

- [ ] No public key under `creditCard` or `bankAccount` was removed, renamed, or had its arguments
      changed, or the PR is marked as a major release
- [ ] The three `dist/` bundles, the `cruPayments` global, and `main` are unchanged, or the change
      is called out
- [ ] `encrypt` still returns an rxjs 5 Observable with `.toPromise()` available
- [ ] Error shapes (`{message, data}` vs string) and message text are unchanged, or the change is
      called out
- [ ] Any change in what input is accepted or rejected is called out, tested, and checked against
      what EP and TSYS accept
- [ ] `README.md` API docs match the new behavior
- [ ] A breaking change has a semver major plan and a README "Breaking changes" entry

### Mined from PR history

- When a diff removes, renames or reshapes anything callers get back (a field on the `encrypt`
  result, an exported function's parameters or accepted values like `null`, the package name, the
  bundle entry, default vs `import * as`), update every README example and signature in the same PR
  and call it out as a semver decision for give-web and ERT, not a quiet patch or minor bump.
  <!-- evidence: PR #9, #12, #16, #17, #46, #49, #52 (AI-authored: removed `cvv2` from the result but left README examples reading it) -->
- For changes to endpoints, key hosts, returned data or the import surface, the PR names an npm
  prerelease (`-rc`/`-beta`) and the give-web test PR or staging check before the final version.
  Do not release new CCP or TSYS hosts until every environment's host is live, since CCP `init`
  falls back quietly to the backup key.
  <!-- evidence: PR #46, #51, #52, #69 -->
- Any change to `cvvLengths` or CVV validation updates the spec for every card type plus the
  `null`/empty case, and names which client apps rely on the old behavior.
  <!-- evidence: PR #9, #15, #16 -->
