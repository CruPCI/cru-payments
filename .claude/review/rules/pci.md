# PCI & Card Data: Focus Areas

This lane checks how card and bank data move through the library. Raw card numbers (PAN), CVV2 and
expiry pass through `src/credit-card/**` and `src/payment-providers/tsys/**`. Bank routing and
account numbers pass through `src/bank-account/**` and `src/payment-providers/ccp/**`. The library
runs in donor browsers on Give Site (give-web), ERT (conf-registration-web) and vendored copies.
Any leak here is a PCI problem for every one of those apps.

**CVV2 is never kept or returned**

- PCI-DSS forbids storing CVV2 after authorization. The library must not hand it back to callers or
  let it reach error trackers
- `stripCvv2` must run on every parsed TSYS response, on both the `PASS` path and the
  `Tokenization error` path
- `redactCvv2` must run on every raw TSYS error body that ends up in `data.body`
- Look for: a new TSYS response path that skips `stripCvv2`; returning `response` instead of
  `sanitizedResponse`; error bodies built without `redactCvv2`; a regex change in `redactCvv2` that
  misses forms like `"cvv2": 123` (number) or different spacing; CVV kept in module state
- Open PR #68 would return `cvv2` again for server-side authorization, under legal conditions. Any
  PR that returns CVV2 must name that approval, never log or store it, and be flagged for a person

**No card or bank data in errors, logs, or storage**

- Error objects are `{ message, data }` (TSYS) or plain strings (CCP and facades). None of them
  may include the PAN, CVV, expiry, routing or account number
- Look for: input values put into `message` or `data` strings (for example
  `` `invalid card ${cardNumber}` ``); `errors()` text echoing digits back (the type-length message
  shows only `cardNumber.length`, which is fine); `console.*`; `localStorage`, `sessionStorage`,
  cookies, or `window` properties holding input; the raw `Request`/`Response` object (which may hold
  the body) passed as `data`

**Card data only leaves the browser encrypted**

- The PAN is sent to TSYS only as `encCardNumber`, encrypted with `JSEncrypt` using the key from
  `getKey()`. Bank account numbers go out only as the return value of CCP `encrypt`
- `encrypt` must stop with an error if `JSEncrypt.encrypt` returns `false`; never fall back to
  plain text
- Look for: the raw `cardNumber` or `accountNumber` in any request body, URL, or query string; a
  fallback that sends plain text; new fields added to the `/generateTsepToken` body

**Front-end validation is the only guard**

- TSYS tokenizes almost anything (all zeros, wrong CVV length), so this library's validation is the
  only check before a token exists. Do not loosen or remove card number, CVV or expiry validation
  on the idea that TSYS will reject bad input. Treat any TSYS response without `status === 'PASS'`
  as an error, never a token

**TSYS script trust boundary**

- `fetchTsysData` downloads TSYS `jsView` code and runs it with `new Function`, after
  `removeAppendChild` strips `appendChild` calls so it cannot add script tags. It reads `getUrl`,
  `getKey`, `getKeyId` and may call `window.onload`
- Look for: running code from any URL not in `tsepUri`; a weaker `removeAppendChild` regex; new
  globals read from or written to `window`; code that sets or replaces host page handlers like
  `window.onload` (see open PR #58); passing more than `tsepHandler` into the function scope

**Known hosts only, always https**

- TSYS: `https://stagegw.transnox.com/transit-tsep-web/jsView` and
  `https://gateway.transit-pass.com/transit-tsep-web/jsView`, plus the `url` TSYS returns from
  `getUrl()`
- CCP: `https://ccp-prod-aws.cru.org/...` and `https://ccp-stage-aws.cru.org/...`
- Look for: `http://` URLs; new hosts; hosts built from caller input; any new third-party network
  call (analytics, error reporting, CDN loads)

**Crypto and supply chain**

- `jsencrypt` is pinned to exactly `3.1.0`. It is the only crypto library
- Look for: `^` or `~` added to `jsencrypt`; a crypto swap; new runtime `dependencies` (each one
  ships into the payment form); `resolutions` entries removed

**What ships to npm**

- The npm package and the `dist/` bundles are the PCI surface. Today there is no `files`
  allowlist, so `src/`, specs and config ship too (open PR #65); `.npmignore` only drops a few
  folders
- Look for: changes to `package.json` `files`/`main`, `.npmignore`, `webpack.config.js` entries or
  `output`, or `devtool` (source maps); test fixtures with real-looking keys or PANs that would ship;
  `karma/`, `.husky/`, `.claude/` or CI files ending up in the tarball

**Checklist**

- [ ] Every TSYS success and failure path returns `stripCvv2(...)` output, and every raw error body
      goes through `redactCvv2`
- [ ] No PAN, CVV, expiry, routing or account number in any `message`, `data`, thrown string, or log
- [ ] No `console.*`, storage APIs, or new `window` writes touch input values
- [ ] PAN and account number leave the browser only after `JSEncrypt` succeeds
- [ ] Card number, CVV and expiry validation is not loosened
- [ ] TSYS code runs only from `tsepUri` hosts, with `removeAppendChild` applied first
- [ ] All endpoints are https and on the known TSYS or CCP hosts; no new third-party calls
- [ ] `jsencrypt` stays pinned to an exact version; no new runtime deps without a stated reason
- [ ] Changes to `files`, `.npmignore`, or webpack output are reviewed for what ships
- [ ] CVV2 specs assert `cvv2` is absent on success and failure, and `[REDACTED]` in raw bodies

### Mined from PR history

- Any value returned or thrown from the TSYS layer (success result, `data` on errors, raw `body`
  text) must have `cvv2` removed or redacted, with a spec that asserts the exact object
  (`toEqual`) so extra keys fail. Put redaction where every caller passes through it (inside
  `makeRequest`), not behind an optional argument.
  <!-- evidence: PR #52 (AI-authored) -->
- Flag any change to how TSYS script text is fetched, rewritten, or run (`new Function`, regex
  stripping, DOM script injection). It must still only call the expected `getUrl`/`getKey`/
  `getKeyId` hooks, and a live staging test must prove tokenization still works.
  <!-- evidence: PR #10, #11, #13, #19 -->
- Do not loosen validation because "TSYS will catch it". Reviewers kept the front-end card rules
  because TSYS does no validation.
  <!-- evidence: PR #9, #11, #18 -->
- When a PR adds a top-level dev-only folder or file (test launchers, `.claude/`, `.husky/`, CI
  config), check that it does not ship in the npm package (`.npmignore` or a `files` allowlist).
  <!-- evidence: PR #47, #55 -->
