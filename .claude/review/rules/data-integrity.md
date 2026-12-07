# Data Integrity — Focus Areas

Generic baseline. This is where domain-specific data invariants belong once `/agent-review:init`
appends them; keep both.

**Access scoping at the data layer**

- Every query and mutation is scoped to the authenticated user/tenant/household. New tables,
  columns, or collections need matching access policies
- Look for: policy changes that widen a `where`/`using`/`with check` clause; queries filtered only
  in application code where a shared or admin connection bypasses the policy

**Validation at external boundaries**

- Payloads from HTTP requests, webhooks, queues, and third-party APIs are parsed against an explicit
  schema before use
- Look for: external JSON consumed without validation; fields read off an untyped/`any` value; types
  that have drifted from the actual storage shape

**Cache correctness**

- Every write that changes displayed data invalidates or updates the cache entry that serves it
- Look for: mutations with no invalidation; cache keys that omit an input which changes the result
  (filter, tenant/account id, date range), which serves stale or cross-scope data; optimistic
  updates that don't match the server's response shape or don't roll back on error

**Idempotency & retries**

- Sync jobs, webhook handlers, and queue consumers must not double-apply work on retry or replay
- Look for: blind inserts where an upsert on a stable external id is needed; no dedupe key; partial
  writes with no transaction or compensating action

**Numeric precision**

- Values where exactness matters (money, quantities, percentages) must not accumulate floating-point
  drift; round at the display boundary, never mid-calculation
- Look for: repeated rounding inside a pipeline; mixing units or currencies without conversion;
  aggregate totals recomputed differently in two places

**Date & time handling**

- Look for: non-deterministic "now" inside calculations (makes behavior untestable and
  timezone-fragile); naive local-time arithmetic across DST; inconsistent serialization formats
  across boundaries

**Null, undefined, and partial writes**

- An omitted field, an explicit null, and an empty string are three different writes. Be intentional
- Look for: whole objects spread into an insert/update without an explicit field allowlist; defaults
  applied in one code path but not another

**Aggregation over partial data**

- Look for: totals summed client-side over a paginated or filtered subset, silently ignoring rows
  beyond the page — prefer a server-computed aggregate

<!-- init: extend this file with repo-specific focus areas and evidence links -->

## Cru Payments

There is no database here. The "data" is the card and bank details a donor types, and the
correctness that matters is: does validation accept exactly the right inputs, and does the right
value get encrypted.

- Card numbers and other digits are kept as strings after `cleanInput`. Never turn a PAN, routing
  number or account number into a `Number`; it loses digits past 15 and drops leading zeros.
  Only month and year are turned into numbers (`Number(cleanInput(month))` in `credit-card.ts`).
- Empty input must fail. `luhnCheck('')` returns true today (PR #63), so any `validateAll` must
  keep its `!!cardNumber &&` guard first. Flag new validators that skip the empty check.
- Check the three "empty" cases on purpose: `null`, `undefined`, and `''`. CVV treats `null` as
  "optional, skip" in both `cvv.validateAll` and `creditCard.encrypt` (`cvv === null ? null : ...`);
  do not change that meaning by accident.
- BIN ranges and lengths in `src/credit-card/card-number/utils/card-types.ts` are the source of
  truth for card type, allowed lengths and CVV lengths. Changes must match the card networks' current
  published ranges (see PR #66) and add specs for the edges of each range.
- `validateCardTypeLength` reads `cardTypeConsts.filter(...)[0].cvvLengths`, which throws a
  TypeError for an unknown card type string (PR #56). Lookups into `cardTypeConsts` must handle a
  miss.
- Expiry dates: `validateMonth` and `validateYear` compare against `new Date()`. Two-digit years
  (`'27'`) fail today (PR #57). Any change to year handling must say which forms are accepted and be
  tested with `jasmine.clock().mockDate`.
- TSYS wants `MM/YYYY`: `encrypt` in tsys.ts zero-pads the month and joins it with the year. Check
  that changes keep a 4-digit year and padded month in `expirationDate`.
- Routing numbers: 9 digits, first digit 0 to 3 (matches EP), ABA weights `3,7,1` and a non-zero
  checksum. Keep `validateChecksum` in line with the EP validator linked in `routing-number.ts`.
- TSYS and CCP responses are typed `any`. Any new field read off a response must handle it being
  missing.

### Mined from PR history

- When a card type `prefixExpression` changes, check that every alternative stays anchored at the
  start of the number (the code wraps it in `'^(' + ... + ')'`, so a stray `|` outside a group or a
  comma inside a character class breaks it), and that the spec adds a passing and a failing number
  at each new range edge.
  <!-- evidence: PR #8, #18 -->
- When a `validate.all` rule changes, update the matching `errors()` function in the same PR, so
  `errors()` returns an empty array exactly when `validate.all` returns true, with a spec that
  checks both together.
  <!-- evidence: PR #12, #16 -->
