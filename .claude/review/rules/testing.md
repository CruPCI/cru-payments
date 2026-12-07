# Testing — Focus Areas

Generic baseline. `/agent-review:init` appends this repo's test conventions (runner, layout,
mocking idioms); keep both.

**Prefer pure-function unit tests**

- Business and domain logic should be extracted out of UI/handler code into plain functions and
  tested directly, rather than asserted through a rendered surface or an HTTP round trip
- Look for: new logic that is only reachable through a component or endpoint, with no seam to test

**Use the repo's existing test framework and idioms**

- Match the repo's test runner, assertion style, mocking helpers, and import conventions. Do not
  assume a framework, rendering harness, or helper library that the repo does not already depend on
- Look for: tests introducing a second runner or harness; imports of libraries absent from the
  manifest

**Mock at module/external boundaries**

- External services (databases, third-party APIs, mail, payments, LLMs) are mocked at the module
  boundary, not by patching global network primitives ad hoc
- Look for: real network or filesystem access in unit tests; mocks that drift from the real
  signature; over-mocking that leaves the logic under test unexercised

**Determinism**

- Time-dependent logic uses the runner's fake-timer/clock control rather than real system time.
  Random values are seeded or injected
- Look for: tests that depend on the current date, timezone, ordering of a map/set, or on another
  test having run first

**Coverage of the shape of the input**

- Every new test should exercise: empty, zero / one / many, boundary values, and at least one happy
  path
- Look for: tests that only assert the happy path; parameters whose invalid values are never tested

**Error paths**

- Validation rejections, rejected promises, timeouts, and the failure branches of domain functions
  are tested, not just success
- Look for: `catch` branches with no covering test

**Test placement and naming**

- Follow the repo's convention for where tests live and how they're named
- Test names describe the behavior asserted, not the function name alone

**Quality gates**

- The repo's test, type-check, lint, and format commands must all pass
- Look for: skipped or `.only` tests left behind; loosely-typed mocks that defeat type checking;
  assertions that can never fail (e.g. asserting on the mock's own return)

<!-- init: extend this file with repo-specific focus areas and evidence links -->

## Cru Payments

- Runner: Karma + Jasmine 2 via `karma-typescript`, in headless Chrome through the custom launcher
  `karma/chrome-referer-launcher.js` (puppeteer-core). Run with `yarn test`. `karma.conf.js` loads
  every `src/**/*.ts`, so a spec is picked up just by sitting next to its source as `*.spec.ts`.
- Live tests: part of `src/payment-providers/tsys/tsys.spec.ts` calls TSYS staging and
  give-stage2.cru.org for real and needs `TSYS_REFERRER` set. New specs must not add more live
  calls; mock instead. If a live spec fails, check the referrer and TSYS staging before blaming the
  diff.
- HTTP mocks: `fetch-mock` 5 (`fetchMock.once(url, body | new Response(...))`, then
  `fetchMock.restore()` in `afterEach`). For tsys.ts logic, `spyOn(tsys, '_makeRequest')` or
  `spyOn(tsys, '_fetchTsysData')` and return `Observable.of(...)`. That only works if the source
  calls through `exports._...`.
- Dates: specs that touch expiry or "now" use `jasmine.clock().install()` and
  `jasmine.clock().mockDate(new Date(...))`, with `uninstall()` in `afterEach`. Flag any date spec
  that relies on the real date (it will break next year).
- Each validator spec covers `undefined`, `null`, `''`, too short, too long, the exact boundary,
  and a happy path. Where the existing spec already checks that `cleanInput` is called
  (`spyOn(parsing, 'cleanInput').and.callThrough()`, as in `card-number.spec.ts` and
  `cvv.spec.ts`), keep that check.
- Card and bank edge cases worth a spec when touched: empty string to Luhn (PR #63), 2-digit years
  (PR #57), unknown card type string to CVV (PR #56), first and last number of each BIN range in
  `card-types.ts` (PR #66), routing number starting with 4+.
- `errors()` specs check the exact message strings, since consumers show them to donors.
- Async Observable specs use `done` and must also fail when the wrong channel fires (for example,
  an error spec should `fail()` in the `next` handler). A spec that only has assertions inside
  `subscribe(next)` passes quietly if the Observable errors.
- Specs for CVV2 handling must assert `cvv2` is absent from both the success value and the error
  `data`, and that a raw error body has it as `[REDACTED]`.
- Module state (`ccpKeyObservable`, tsys `env`/`deviceId`/`manifest`) carries across specs. New
  specs that depend on it should set it up themselves (call `init`, or `ccp._clear()` for the
  "not initialized" case) so the order specs run in does not matter.
- Spec files use fake data, not real card data. Use known test PANs (`4111111111111111`) and fake
  keys only.

### Mined from PR history

- Reject diffs that skip, gate behind an opt-in flag, or delete the live TSYS staging specs (or drop
  `TSYS_REFERRER` from CI) unless the PR says how the same coverage is kept. A tooling swap must
  keep proving that real tokenization works.
  <!-- evidence: PR #55 (AI-authored: the first commit made the live tests opt-in to get green; a later commit restored them) -->
- Live TSYS spec changes use an explicit, generous Jasmine timeout and assert only fields TSYS
  documents or that were observed (`status`, `responseCode`, masked card), not guessed token
  formats with tight bounds.
  <!-- evidence: PR #20, #25 -->
