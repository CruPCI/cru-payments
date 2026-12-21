# CLAUDE.md

## Stack and commands

Cru Payments is a small browser library published to npm as `@cruglobal/cru-payments`. It checks card and bank details, swaps card numbers for a TSYS token, and encrypts bank account numbers with a key from CCP. Give Site, ERT and Summer Missions load it on their payment pages. The library has no server and no stage site of its own. The one exception is the card page in `src/card-page/` (Donor Card Safety): a small page Cru will host at pay.cru.org, which apps show in a frame. Today it runs only on a developer's laptop, and none of it ships in the npm package.

TypeScript 4, webpack 4 (three UMD bundles in `dist/`: `cru-payments.js`, `cru-payments-cc.js`, `cru-payments-ba.js`), rxjs 5, jsencrypt, Karma with Jasmine in headless Chrome. Node and Yarn 1 versions are in `.tool-versions`. Use Yarn, never npm.

| Task                 | Command                                                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Install              | `yarn install --frozen-lockfile`                                                                                                            |
| Test everything      | `TSYS_REFERRER=https://give-stage2.cru.org/ yarn test`                                                                                      |
| Lint                 | `yarn lint`, `yarn format:check`                                                                                                            |
| Typecheck            | `yarn typecheck`                                                                                                                            |
| Build                | `yarn build`                                                                                                                                |
| Dev server           | `yarn start` (serves the bundles on port 3000, which TSYS allows)                                                                           |
| Card page            | `yarn start:card-page` (https://localhost.cru.org:3000/card/v1/, also port 3000, so run one at a time; see `docs/card-page-local-setup.md`) |
| Card page token test | `yarn card-page:host`, then `yarn card-page:chrome` (with `yarn start:card-page` and `TSYS_REFERRER`; see `docs/card-page-local-setup.md`)  |

There is no way to run one test file. The whole suite takes a few seconds, so run all of it.

**Live tests:** the `perform live test` blocks in `tsys.spec.ts`, `ccp.spec.ts` and `src/card-page/card-page.spec.ts` call TSYS staging and CCP staging for real. TSYS checks the `Referer` header, so always set `TSYS_REFERRER` as above. If those tests fail, check whether staging is down before you change any code.

**Preflight:** `yarn install --frozen-lockfile && yarn typecheck && TSYS_REFERRER=https://give-stage2.cru.org/ yarn test`. If that passes, the box can build and test.

**Trying a change in an app:** there is no demo data and no app in this repo. To see a change on a real donation page, a developer builds it and loads it into a local Give Site, or an npm owner publishes a release candidate for Give Site's staging site. Agents never publish to npm.

**Demo data:** to show a developer a change by hand, run `yarn start`, open `http://localhost:3000/cru-payments.js` in Chrome, and paste this in the console: `var s = document.createElement('script'); s.src = '/cru-payments.js'; document.head.appendChild(s);`. Opening the file only shows its text, so the script has to be added this way. Then call the function, for example `cruPayments.creditCard.cvv.validate.cardTypeLength('123', 'VISA')`. Don't switch branches while the page is open: the dev server reloads the page and drops the script. Use only test card numbers.

**Full suite on a PR:** the CI workflow runs every test on every PR, including the live ones. Nothing to turn on.

**Hooks:** pre-commit runs lint-staged and the typecheck. Pre-push runs gitleaks. Do not skip them with `--no-verify`.

**Releases:** a person creates a GitHub release, and CI publishes it to npm and sets the version from the release tag. Agents never create releases, publish, deprecate or unpublish a version.

## Card and bank data (PCI)

Raw card numbers, CVVs and expiry dates pass through `src/credit-card/` and `src/payment-providers/tsys/` before TSYS tokenizes them. Bank account and routing numbers pass through `src/bank-account/` and `src/payment-providers/ccp/` before they are encrypted. A mistake here can leak card data from every donation page that uses the library.

- Never log card or bank data, or put it in an error message, a thrown error or an Observable error.
- Never store it: no `localStorage`, cookies, globals or module-level variables that outlive the call.
- Card data goes only to TSYS. Bank account numbers leave the library only after they are encrypted with the CCP key.
- One exception (EP-2342): the card page's `result` message may return the CVV, BIN and expiry to the app's allowed origin, and nowhere else. Neither side may log or store them.
- Don't change the TSYS or CCP hosts, or how the TSYS script is loaded, without the developer's OK. That script runs on our payment pages.
- Don't add or upgrade a dependency without the developer's OK. Everything in `dependencies` ships to donors' browsers.
- Tests use only test card numbers (like `4111111111111111`) and made-up account numbers.
- The repo is public. Never commit secrets. The live tests need none.

## Conventions

- Tests sit next to the file they test as `name.spec.ts` (Jasmine). `fetch-mock` stubs CCP calls. The one exception is `src/property-tests/`: `fast-check` property tests that cover several modules at once, with their shared test-only helpers in `helpers.ts` there.
- Exports that exist only for tests start with `_` (like `_clear` and `_ccpKeyObservable` in `ccp.ts`).
- `encrypt` functions return an rxjs 5 Observable, and errors come out on its error channel. Bank account and validation errors are strings. TSYS errors are `{ message, data }` objects, and TSYS response bodies go through `redactCvv2` before they reach `data`. Keep each error's shape, since the apps read it.
- The public API is what `src/index.ts`, `src/credit-card/credit-card.ts` and `src/bank-account/bank-account.ts` export, plus the `cruPayments` global and the bundle names. The apps above depend on it. Removing or renaming any of it, or changing what a function returns or throws, is a breaking change and needs a major version. Keep README.md in step with it.
- Older ESLint errors are baselined in `eslint-suppressions.json`. Don't add new ones.
- Never skip, focus or delete a test to get green: no `xit`, `xdescribe`, `fit` or `fdescribe` left in, and never gate the live TSYS or CCP tests behind a flag. Specs that touch expiry or "now" use `jasmine.clock().mockDate(...)`. An Observable spec must also fail when the wrong channel fires (call `fail()` in the other handler).

## Agent workflow

`/spec`, then `/answer-key`, then `/implement`, then `/pr`. The skills are in `.claude/skills/`.

- The builder never writes the tests it is graded by. The checker writes the unit tests and reviews; it never writes app code.
- Answer-key tests live in `src/answer-key/<KEY>/`, where Karma finds them. Never special-case inputs to make tests pass. Once the build starts, nobody edits an answer key without the developer's OK.
- The session commits.
- At each step, post one line: what is done, what is next.
- `/pr` runs `/agent-review:yolo-review` once the PR is up (config is in `.claude/review/`).

## One-way-door paths

A mistake here touches card or bank data, changes what ships to npm, or weakens the guardrails. Work that touches these uses the stricter setup in `.claude/skills/implement/SKILL.md`, and a person must approve the PR.

Almost everything in this repo is a one-way door, tests included: tests follow their folder, and every folder in `src/` is card or bank code. Only `README.md`, `.editorconfig`, `.gitignore`, `.codecov.yml`, `docs/`, the Prettier config (`.prettierrc.json`, `.prettierignore`) and `.git-blame-ignore-revs` are two-way doors.

The exact paths are `human_approval` in `.claude/review/config.yml`, and `.github/CODEOWNERS` lists the same ones. Change both files together, not here. The list covers:

- Card, bank, TSYS and CCP code and its tests: `src/`
- What ships to npm: `package.json`, `yarn.lock`, `webpack.config.js`, `tsconfig.json`, `.npmignore`, `.tool-versions`
- The live TSYS test setup: `karma.conf.js`, `karma/`
- The card page's server and the headers it sends: `webpack.card-page.config.js` (the header values are in `src/card-page/headers.ts`)
- The guardrail files: `.github/`, `.husky/`, `.claude/`, `CLAUDE.md`, `AGENTS.md`, the gitleaks files, the ESLint config and `lint-staged.config.mjs` (what the pre-commit hook checks)

## Do-not-touch list

- `yarn.lock`: change it only through `yarn add`, `yarn remove` or `yarn upgrade`, and only with the developer's OK.
- `version` in `package.json`: CI sets it from the release tag.
- `eslint-suppressions.json`: change it only through `yarn lint:prune`.
- `dist/` and `coverage/`: built output.
