# EP-2340 Local Card Page Setup Implementation Plan

> **For agentic workers:** this repo's `/implement` skill runs this plan:
> builder agents build it, and a separate checker writes the unit tests
> afterward. **Builders do not write or edit any test, and nothing in
> `src/answer-key/`. Do not special-case inputs to make tests pass.** Steps use
> checkbox (`- [ ]`) syntax.

**Goal:** Serve a bare card page at `https://localhost.cru.org:3000/card/v1/`
with pay.cru.org's safety headers, so give-web on
`https://localhost.cru.org:9000` can frame it and other addresses can't.

**Architecture:** The card page source lives in `src/card-page/`. It gets its
own webpack config and dev server command. The existing `webpack.config.js`,
`dist/` and the npm package stay the same. The header values live in one
TypeScript data file. Both the dev server and the unit tests read that file.

**Tech Stack:** TypeScript 4 (target ES5), webpack 4.47.0, webpack-dev-server
4.15.2, Node 24.19.0, Yarn 1. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-16-EP-2340-local-card-page-setup-design.md`

## Global Constraints

- No new dependencies, and no change to `yarn.lock`.
- Don't change `webpack.config.js`, `src/index.ts`,
  `src/credit-card/credit-card.ts`, `src/bank-account/bank-account.ts`, or
  `version` in `package.json`.
- Every header value lives in `src/card-page/headers.ts`. The webpack config
  is wiring only.
- `headers.ts` uses erasable TypeScript only (type annotations; no `enum`, no
  `namespace`), because Node 24 loads it directly through type stripping.
- `index.html` has no inline script and no inline style.
- No third-party scripts, no analytics, and no `console` logging in
  `src/card-page/`.
- Code is ES5-safe (the TS target is es5): use `getElementById` and
  `textContent`.
- Don't loosen any CSP value to make something work.
- Commit messages start with `feat(EP-2340):` or `docs(EP-2340):` and end with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never use
  `--no-verify`.

## Review Focus

1. Karma loads `src/card-page/card-page.ts` on a page with no `#card-page`
   element. It must do nothing and not throw. (Task 1 guard. The checker's
   unit test pins it.)
2. If `headers.ts` uses non-erasable syntax, Node's `require` fails and the
   dev server won't start. (Task 2 Step 5 starts the server for real.)
3. If static serving points at `src/card-page/`, it exposes the `.ts` files.
   `/card/v1/card-page.ts` and `/card/v1/headers.ts` must not return 200.
   (Task 2 Step 5.)
4. The dev server's browser client opens a websocket that the CSP blocks, and
   that clutters the hand check console. Its client must be off. (Task 2
   Step 5: the served bundle has no `webpack-dev-server/client` code.)
5. Without `allowedHosts`, `https://localhost.cru.org:3000` answers "Invalid
   Host header". (Task 2 Step 5 curls that host.)

---

### Task 1: Card page source

**Files:**

- Create: `src/card-page/headers.ts`
- Create: `src/card-page/card-page.ts`
- Create: `src/card-page/public/index.html`

**Interfaces:**

- Produces: `export const cardPageHeaders: { [name: string]: string }` in
  `headers.ts`, with exactly three keys:
  - `'Content-Security-Policy'`:
    `"default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src https://gateway.transit-pass.com https://stagegw.transnox.com; style-src 'self'; font-src 'self'; frame-ancestors https://localhost.cru.org:9000; base-uri 'none'; form-action 'none'"`
  - `'Referrer-Policy'`: `'strict-origin-when-cross-origin'`
  - `'X-Content-Type-Options'`: `'nosniff'`
- Produces: `export const CARD_PAGE_TEXT = 'Cru card page, v1';` and
  `export function showCardPage(doc: Document): void` in `card-page.ts`.
  It writes `CARD_PAGE_TEXT` into `doc.getElementById('card-page')` as
  `textContent` if that element exists, and otherwise does nothing.
  At the top level the file calls `showCardPage(document)`.
- Produces: `index.html` with `<main id="card-page"></main>` (empty) and, at
  the end of `<body>`, `<script src="/card/v1/card-page.js"></script>`. Use
  `lang="en"`, `<meta charset="utf-8">` and `<title>Cru card page</title>`.

- [ ] **Step 1: Create the three files** with exactly the values above. Add a
      short comment at the top of `headers.ts` saying it is the single source of
      the card page's headers, and that the CloudFront policy (EP-2339) should
      match it.
- [ ] **Step 2: Check it**
      Run: `yarn typecheck && yarn lint && yarn format:check && TSYS_REFERRER=https://give-stage2.cru.org/ yarn test`
      Expected: all pass. The test count is the same as before (no new tests in
      this task). Karma loading `card-page.ts` throws nothing.
- [ ] **Step 3: Check Node can load the headers file**
      Run: `node -e "console.log(require('./src/card-page/headers.ts').cardPageHeaders['Referrer-Policy'])"`
      Expected: `strict-origin-when-cross-origin`.
- [ ] **Step 4: Commit**
      `git add src/card-page && git commit -m "feat(EP-2340): add the bare card page and its headers"` (with the attribution line)

### Task 2: Card page dev server

**Files:**

- Create: `webpack.card-page.config.js`
- Modify: `package.json` (`scripts` only): add
  `"start:card-page": "webpack serve --config webpack.card-page.config.js"`
- Modify: `.npmignore`: add `src/card-page` and `webpack.card-page.config.js`

**Interfaces:**

- Consumes: `cardPageHeaders` from `./src/card-page/headers.ts`
  (`require` it directly. Don't copy the values.)
- Config values (CommonJS, `module.exports = { ... }`):
  - `mode: 'development'`
  - `entry: { 'card-page': './src/card-page/card-page.ts' }`
  - `output: { filename: '[name].js', path: path.resolve(__dirname, 'card-page-dist/card/v1'), publicPath: '/card/v1/' }`
    (The dev server keeps the bundle in memory. Nothing is written to disk.)
  - `module.rules`: the same `ts-loader` rule as `webpack.config.js`
  - `resolve: { extensions: ['.ts', '.js'] }`
  - `devtool: 'source-map'`
  - `devServer`: `port: 3000`, `server: 'https'`,
    `allowedHosts: ['localhost.cru.org']`, `headers: cardPageHeaders`,
    `static: { directory: path.resolve(__dirname, 'src/card-page/public'), publicPath: '/card/v1/' }`,
    `hot: false`, `liveReload: false`, `client: false`,
    `webSocketServer: false`
  - No `library` or `libraryTarget`.

- [ ] **Step 1: Baseline, before any change in this task.** Save to the
      scratchpad (not the repo): `npm pack --dry-run --ignore-scripts 2>&1 | grep 'npm notice' | sed -E 's/^npm notice [0-9.]+[kMG]?B //' | sort > <scratch>/pack-before.txt`,
      then `yarn build && shasum -a 256 dist/* > <scratch>/dist-before.txt`.
- [ ] **Step 2: Create `webpack.card-page.config.js`, and add the
      `package.json` script and the `.npmignore` lines** as above.
- [ ] **Step 3: The package and bundles are unchanged**
      Run the same pack command into `pack-after.txt` and
      `diff pack-before.txt pack-after.txt`. Then
      `yarn build && shasum -a 256 dist/* | diff <scratch>/dist-before.txt -`.
      Expected: both diffs print nothing. Also `git diff master -- webpack.config.js` prints nothing.
- [ ] **Step 4: Static checks**
      Run: `yarn typecheck && yarn lint && yarn format:check && TSYS_REFERRER=https://give-stage2.cru.org/ yarn test`
      Expected: all pass.
- [ ] **Step 5: Serve it for real**
      Start `yarn start:card-page` in the background, wait until it listens, then:
  - `curl -skI https://localhost.cru.org:3000/card/v1/`: 200, `content-type`
    text/html, and the three headers with exactly the values from Task 1.
  - `curl -skI https://localhost.cru.org:3000/card/v1/card-page.js`: 200 and
    the same three headers.
  - `curl -sk https://localhost.cru.org:3000/card/v1/card-page.js | grep -c 'webpack-dev-server/client'`
    prints `0`.
  - `curl -sk -o /dev/null -w '%{http_code}' https://localhost.cru.org:3000/card/v1/card-page.ts`
    and the same for `headers.ts`: not `200`.
  - `curl -sk https://localhost.cru.org:3000/card/v1/`: has
    `<main id="card-page"></main>`, has the `/card/v1/card-page.js` script
    tag, has no `<style` and no inline `<script>` body, and doesn't contain
    `Cru card page, v1`.
  - Stop the server you started (by its process id), and check that port 3000
    is free again.
- [ ] **Step 6: `yarn start` still works.** Start `yarn start` in the
      background. `curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/cru-payments.js`
      prints `200`. Stop it by its process id.
- [ ] **Step 7: Commit**
      `git add webpack.card-page.config.js package.json .npmignore && git commit -m "feat(EP-2340): serve the card page locally with pay.cru.org's headers"` (with the attribution line)

### Task 3: Hand check steps

**Files:**

- Create: `docs/card-page-local-setup.md`

**Interfaces:**

- Consumes: the command `yarn start:card-page` and the address
  `https://localhost.cru.org:3000/card/v1/` from Task 2.

- [ ] **Step 1: Write the doc**, in plain words for a developer new to the
      project. Cover:
  - What the card page is, and that it's a stand-in for pay.cru.org.
  - One-time setup: the `/etc/hosts` lines from give-web's README
    (`127.0.0.1 localhost.cru.org` and `::1 localhost.cru.org`).
  - That `yarn start:card-page` and `yarn start` both use port 3000, so run
    one at a time.
  - The hand check, copied from the spec's "The hand check" section: accept
    the certificate at `https://localhost.cru.org:3000/card/v1/`, start
    give-web with `yarn start`, frame from `https://localhost.cru.org:9000/`
    with the console line (expect the text "Cru card page, v1"), then open
    `https://localhost:9000/`, accept its certificate, run the same line, and
    expect the blocked frame with the exact `frame-ancestors` console error
    from the spec.
  - That every header value is in `src/card-page/headers.ts`, and the
    guest list there has only give-web's local address.
  - Use test card numbers only, and nothing in this step touches cards.
- [ ] **Step 2: Check it**
      Run: `yarn format:check`
      Expected: pass.
- [ ] **Step 3: Commit**
      `git add docs/card-page-local-setup.md && git commit -m "docs(EP-2340): hand check steps for the local card page"` (with the attribution line)
