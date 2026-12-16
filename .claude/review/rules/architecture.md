# Architecture — Focus Areas

Generic baseline. `/agent-review:init` appends the repo-specific concerns; keep both.

**Layering & boundaries**

- Business logic lives in testable modules, not inline in entry points (route/page/controller/CLI
  handlers). Entry points compose and delegate
- Server-only code stays out of code paths that ship to a client or untrusted runtime
- Look for: domain math embedded in view code; a module reaching across layers it shouldn't know
  about; new circular dependencies

**Placement & structure**

- New files land where the existing convention says they belong; shared code goes to the shared
  location only when it is genuinely used by more than one feature
- Look for: one-off code dropped into a "shared"/"common"/"utils" bucket; parallel structures that
  duplicate an existing module instead of extending it; new top-level directories

**Pattern consistency**

- The change should look like the code around it. Deviating is fine when the existing pattern is
  what's being fixed — but then it should be fixed consistently, not forked
- Look for: a second way of doing something the codebase already does one way (data fetching, error
  handling, configuration, logging); framework features reimplemented by hand

**State & data flow**

- Cached/derived state has a clear owner, and writes invalidate or update what they affect
- Look for: the same state maintained in two places; refetching in an effect what a cache already
  owns; values threaded through three or more layers that would be better read closer to use

**Effects & lifecycle**

- Look for: effects whose dependency list omits referenced values (stale closures); work in an
  effect that belongs in an event handler or a derived value; subscriptions and timers without
  cleanup

**Concurrency & performance shape**

- Look for: sequential awaits on independent work that could run concurrently; N+1 query patterns;
  unbounded loops over remote calls; work done per-item that could be batched

**Error handling & resilience**

- Look for: swallowed errors (empty catch, error logged and ignored); failures that leave state
  half-written; missing error/loading boundaries on user-facing surfaces; retries without backoff or
  idempotency

**Technical debt**

- Weigh debt added against debt removed. A refactor that only moves code without improving clarity
  is neutral, not positive. When a convention is ambiguous, raise it as a question rather than a
  blocking finding

<!-- init: extend this file with repo-specific focus areas and evidence links -->

## Cru Payments

This is a small browser library with no server side. Every line in `src/` (except `*.spec.ts`)
ships to donor browsers on host pages. The one exception is `src/card-page/`: the pay.cru.org
card page, served by `webpack.card-page.config.js` and kept out of the npm package by
`.npmignore`. It runs on its own site inside a frame, not on host pages.

- Keep the three layers apart. Field validators (`src/credit-card/card-number/`, `cvv/`,
  `expiry-date/`, `src/bank-account/routing-number/`, `account-number/`) are pure functions.
  Network and crypto live only in `src/payment-providers/tsys/tsys.ts` and
  `src/payment-providers/ccp/ccp.ts`. The facades (`credit-card.ts`, `bank-account.ts`) only wire
  the two together. Flag fetch or `JSEncrypt` calls that show up in a validator or facade.
- Facades re-export `init` from their provider (`export {init} from '../payment-providers/...'`)
  and build `validate`/`errors`/`info` objects from module functions. New fields follow that shape
  rather than adding a new top-level export style.
- `webpack.config.js` has three entries: `src/index.ts`, `src/bank-account/bank-account.ts`,
  `src/credit-card/credit-card.ts`. The bank-only bundle must not import TSYS code, and the
  card-only bundle must not import CCP code. Flag any cross import between `credit-card/**` and
  `bank-account/**` or between the two providers.
- Shared helpers go in `src/utils/` only when both card and bank code use them (today that is just
  `parsing.ts`). Card-only helpers stay under `src/credit-card/card-number/utils/`.
- Module state is file-level `let` (`env`, `deviceId`, `manifest` in tsys.ts; `ccpKeyObservable`
  in ccp.ts) set by `init`. Changes that add more module state need a reset path for tests (like
  `_clear`) and must think about `init` being called more than once.
- Cached Observables must not cache a failure forever. `ccpKeyObservable` is built once in `init`
  and replayed on every `encrypt`; a failed key fetch is a known problem (PR #54). Any cache or
  share added here needs a retry or reset story.
- Errors come back through the Observable error channel, never by throwing synchronously out of
  `encrypt`. Look for `throw` inside `mergeMap`/`map` where `Observable.throw(...)` is the pattern.
- The TSYS loader (`fetchTsysData`) runs vendor code with `new Function` and strips
  `appendChild`. Changes there should stay inside that one function and keep global side effects
  (such as `window.onload`) out; see open PR #58.
- Polyfill setup (`es6-promise` onto `window.Promise`, `whatwg-fetch`) is repeated at the top of
  each provider. Keep it at module load, not inside functions, and do not add new global patches.
- rxjs 5 prototype patching (`rxjs/add/operator/*`) is global. Each file must import every
  operator it uses, not rely on another file having patched it.
