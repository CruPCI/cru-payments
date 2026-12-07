# Standards — Checklist

Generic baseline. Every item here is mandatory unless the repo's own conventions override it —
`/agent-review:init` appends the repo-specific checklist, and both layers are kept.

This is an explicit checklist: report compliance for each **bold group below** in the
`### Rule Checklist Results` section of your output (✅ / ⚠️ / ❌ / N/A), and raise anything
non-compliant as a finding at the severity its impact warrants.

**Exports & Naming**

- [ ] Export style matches the repo's convention (named vs default) — don't introduce a second style
- [ ] File and directory naming follows the existing convention (casing, suffixes, special filenames
      the framework requires)
- [ ] Public identifiers are descriptive; abbreviations match ones already used in the codebase
- [ ] Imports use the repo's alias/path convention rather than deep relative traversal

**Types**

- [ ] No escape hatches that disable type checking in new code (untyped `any`-equivalents, suppression
      comments) without an inline comment explaining why
- [ ] No non-null/force-unwrap assertions on values that can legitimately be absent — check explicitly
- [ ] Types are derived from a single source of truth rather than hand-duplicated alongside it

**Input & Forms**

- [ ] User input is validated with the repo's established validation approach, not ad-hoc checks
- [ ] Every client-side validation rule has a server-side counterpart
- [ ] Submit/confirm actions are disabled or guarded while in flight so they can't double-fire

**Data**

- [ ] Writes invalidate or update the cached data they affect
- [ ] Cache/query keys are stable, descriptive, and scoped to the resource and its inputs
- [ ] Queries rely on the real authorization boundary, not on a client-side filter

**Dates & Numbers**

- [ ] Date math uses the repo's chosen date library and format conventions, not ad-hoc arithmetic
- [ ] Numeric formatting and rounding happen at the display boundary, consistently

**Testing**

- [ ] Every new function, hook, and non-trivial component has a test in the repo's conventional
      location
- [ ] Tests use the repo's runner and mocking idioms
- [ ] Test code is typed as strictly as production code

**Code Quality**

- [ ] Lint, type-check, and format commands pass
- [ ] No debug output left behind (console/print statements, debuggers, `TODO` without a tracked issue
      reference)
- [ ] No unused imports, variables, or dead parameters
- [ ] No commented-out code blocks (delete, don't comment)
- [ ] No empty catch blocks that swallow errors silently
- [ ] Package-manager usage matches the repo's lockfile (don't mix tools)

<!-- init: extend this file with repo-specific focus areas and evidence links -->

## Cru Payments

Report these under the matching bold group above.

**Exports & Naming**

- [ ] Named exports only. No `export default` anywhere in `src/`.
- [ ] Files and folders are kebab-case, one field per folder with the spec next to it:
      `src/credit-card/expiry-date/expiry-date.ts` + `expiry-date.spec.ts`.
- [ ] Field modules export plain functions named `validateX` (`validateMinLength`,
      `validateChecksum`, `validateAll`) plus `errors(input)` that returns `string[]`.
- [ ] Facades (`credit-card.ts`, `bank-account.ts`) expose objects shaped
      `{ validate: {...}, errors, info?: {...} }` and re-export the provider `init`. New fields
      follow that shape; the public name drops the `validate` prefix (`validate.minLength`).
- [ ] Private helpers that specs need are exported at the bottom of the file under a
      `// For testing` comment with a `_` prefix (`makeRequest as _makeRequest`,
      `clear as _clear`). Do not export them under their real name.
- [ ] Inside tsys.ts, calls to spied helpers go through `exports._fetchTsysData()` /
      `exports._makeRequest(...)` (with `declare let exports : any;`) so `spyOn` works. A direct
      call to `makeRequest(...)` there breaks the specs' mocks.
- [ ] Imports are relative paths (`'../../utils/parsing'`); there are no path aliases.

**Types**

- [ ] Public inputs are typed `string|number` (callers pass either). Do not narrow to `string`.
- [ ] `noImplicitAny` is on. `(<any> window)` and `any` for TSYS responses exist today; new `any`
      needs a reason.
- [ ] Third-party type gaps go in `src/payment-providers/declarations.d.ts`, not inline.

**Input & Forms**

- [ ] Every validator runs input through `cleanInput` from `src/utils/parsing.ts` before checking
      it. No ad-hoc `.replace(/\D/g, '')` or `.trim()`.
- [ ] `validateAll` starts with `!!value &&` so empty input fails.
- [ ] `encrypt` in a facade validates first and returns `Observable.throw(...)` on failure; it never
      sends unvalidated input to a provider.

**Dates & Numbers**

- [ ] No date library. Date checks use `new Date()` directly, and specs pin it with
      `jasmine.clock().mockDate(...)`.
- [ ] Card, CVV, routing and account numbers stay strings. Only month/year become `Number`.

**rxjs 5 style**

- [ ] Import `Observable` from `'rxjs/Observable'` and patch each operator with a side-effect import
      (`import 'rxjs/add/operator/mergeMap';`, `import 'rxjs/add/observable/throw';`). No
      `pipe()`, no `rxjs/operators`, no `import {...} from 'rxjs'` (that is rxjs 6+), unless the PR
      is the rxjs upgrade itself (open PR #61).
- [ ] Every file imports each operator it uses, even if another file already patched it.
- [ ] Public `encrypt` returns an Observable. Errors go through `Observable.throw`, not `throw`.

**Testing**

- [ ] New code gets a `*.spec.ts` next to it. Jasmine 2 idioms: `describe`/`it`, `toEqual`,
      `spyOn(module, 'fn').and.callThrough()` / `.and.returnValue(Observable.of(...))`,
      async specs with `done`.
- [ ] HTTP is mocked with `fetch-mock` (`fetchMock.once(url, response)`, `fetchMock.restore()` in
      `afterEach`), or by spying on `_makeRequest` / `_fetchTsysData`.
- [ ] Each spec asserts on the function its `describe` names (copy-paste mistakes: PR #64).
- [ ] No `fit`, `fdescribe`, `xit`, `xdescribe` left in.

**Code Quality**

- [ ] Real commands on master today: `yarn lint` (ESLint 7, `eslint 'src/**'`), `yarn test` (Karma,
      headless Chrome; live TSYS specs need `TSYS_REFERRER`), `yarn build` (webpack 4 into
      `dist/`). All three run in CI.
- [ ] Coming with PR #70: ESLint 10 flat config, Prettier with single quotes, Husky + lint-staged,
      `yarn typecheck` (`tsc --noEmit`), `yarn format`, `yarn lint:fix`. Once merged, those become
      required too, and ESLint 7 style rules below stop applying.
- [ ] `no-console` and `no-debugger` are errors. No `console.*` in `src/`, in specs either.
- [ ] Semicolons required, no trailing commas (`comma-dangle: error`) while `.eslintrc.json` is in
      use.
- [ ] `// eslint-disable-next-line` only with a clear reason, as in `luhn-check.ts`.
- [ ] `eslint-suppressions.json` (from PR #70) should only get shorter. Flag any PR that adds
      entries or raises a count, unless the PR says why the error can't be fixed now.
- [ ] Yarn classic only (`yarn.lock` v1). No `package-lock.json`. Node version comes from
      `.tool-versions` (24.19.0).

### Mined from PR history

- In `.github/workflows/ci.yml`, do not install tools at `@latest` or other floating versions in
  the release job; use the npm bundled with the Node in `.tool-versions` or pin a major. Any change
  to the release trigger or publish step must say how it was proven (an rc publish or a build log
  link).
  <!-- evidence: PR #47, #48, #50, #51, #67 -->
- Any use of a TSYS endpoint, field, or function that is not in TSYS's public docs (for example
  `/generateTsepToken`, the request body shape, `getKey`) must carry a comment saying it is not
  publicly advertised and where it was taken from, like the existing comments in `tsys.ts`.
  <!-- evidence: PR #13, #19 -->
