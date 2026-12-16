# EP-2340: Local setup, card page and give-web as two local sites

Ticket: https://flightdeck.cru.org/cru/browse/EP-2340
Epic: https://flightdeck.cru.org/cru/projects/EP/epics/1750
Plan: Donor Card Safety Handbook, https://claude.ai/artifact/7xF2jo3oYTwsJAFjJ7xoBx

## Why

Today every Cru app draws the card number, expiry and security code boxes on
its own page, where any other script on that page can read what a donor
types. The plan is to move those boxes into a small card page that Cru hosts
on its own site (pay.cru.org), shown inside a frame on each app's page. The
browser keeps scripts on the app's page from reading inside a frame from
another site.

This ticket is the first step: get the two sites running side by side on a
developer's laptop. The card page is a stand-in for pay.cru.org, and Give
Site's own local copy stands in for give.cru.org. Nothing about cards happens
yet. The point is to prove the base works before anything is built on it:
the card page loads inside Give Site, it sends the same safety rules
pay.cru.org will send, and its list of sites that may show it really keeps
other sites out.

Every later ticket in the epic builds on this: getting a card token, the real
card page, and the messages between the page and the app.

## What changes for the apps that use Cru Payments

- **Give Site, ERT and Summer Missions:** nothing. The files they install
  from Cru Payments stay exactly the same, and nothing new is added to what
  they install. No new release is needed.
- **Developers:** one new command starts the local card page. The existing
  commands work as before.
- **Donors:** nothing. This only runs on a developer's laptop. Nothing goes
  to staging or production.

## In scope

- A bare card page that shows a short line of text saying it is the card
  page. The text is put there by the card page's own script, which proves the
  page's own scripts are allowed to run under its safety rules.
- A command that serves the card page on the developer's laptop at a
  versioned address, the way pay.cru.org will (version 1).
- The card page is served securely (https), like pay.cru.org will be.
- The card page sends the same safety rules pay.cru.org will send: which
  sites may show it in a frame (the guest list), which scripts and
  connections it allows, and how much of its address it shares with other
  sites.
- For local work, the guest list has exactly one site on it: Give Site's
  local copy.
- Written steps for a developer to check by hand that:
  - Give Site's local copy shows the card page in a frame, and
  - the same Give Site page, opened from an address that is not on the guest
    list, is blocked from showing it.

## Out of scope

- Any card boxes, card checks or anything that talks to TSYS. That is
  EP-2341 (getting a token) and EP-2342 (the real card page).
- Messages between the app and the card page, and the new function apps will
  call. That is EP-2343.
- Any change to Give Site's code. The check uses Give Site as it is today,
  and nothing in Give Site is committed.
- Hosting pay.cru.org or pay-stage.cru.org, deploys, and the real guest list
  of Cru and partner sites. Those are EP-2339 and EP-2350.
- An automated test that a site off the guest list is blocked. The developer
  chose a hand check for now.
- A production build of the card page. Later tickets add it when it is ready
  to deploy.

## Acceptance criteria

1. One new command starts the card page on the developer's laptop, and the
   page opens at the card page's local address, under version 1 (Design
   notes give the exact address).
2. The page shows a short line of text saying it is the Cru card page, and
   that text comes from the page's own script, not from the page's fixed
   text.
3. Every page and file the local card page serves carries the safety rules
   pay.cru.org will use:
   - only Give Site's local copy may show it in a frame;
   - it may load only its own scripts and styles, and nothing else unless
     listed;
   - it may connect only to TSYS's staging and production addresses;
   - it may not be told to send forms anywhere or change its base address;
   - the browser must not guess file types;
   - it shares only its site name, not the full address, with other sites.
4. When Give Site's local copy adds a frame pointing at the card page, the
   card page and its line of text show inside Give Site.
5. When the same Give Site page is opened from an address that is not on the
   guest list and adds the same frame, the browser refuses to show the card
   page, and the browser's console says it was blocked by the guest list.
6. The files apps install from Cru Payments are the same as before: the three
   library files are built the same way, and nothing from the card page, its
   code or its build, is added to the package apps install.
7. The existing commands still work as before: running the tests, building the
   library, checking types and lint, and starting the existing local server
   for the library files.
8. The written steps for the hand check (criteria 4 and 5) are in the repo,
   where a developer can follow them without help.

Risky: yes

## Questions for the BA

None.

## Design notes

**Approaches considered (picked: A).**

- **A. Hand check of the frame and the guest list (chosen).** Automated tests
  check that the card page's settings carry the right header values. The
  frame and the block are checked by hand in a browser. Smaller, and matches
  the ticket.
- B. Also add a stand-in host page and an automated browser test that a site
  off the guest list is blocked. Rejected for now. EP-2343's "wrong site is
  ignored" check is a unit test that doesn't need a second server, and B can
  be added later.
- Rejected outright: putting the card page in `dist/` or as a fourth entry in
  the existing `webpack.config.js`. That config builds the UMD bundles and
  the `cruPayments` global for npm. The card page must not change them.
- Rejected outright: a separate repo. The card page has to reuse
  `src/payment-providers/tsys/` and `src/credit-card/` (EP-2342), and the
  handbook and EP-2339 assume this repo builds and deploys it.

**Where the code goes.** The card page lives in `src/card-page/`, the folder
name the developer approved. Later tickets add `src/card-fields/` (the host
side, shipped in npm) and `src/card-messages/` (the message contract, used by
both). They are not part of this ticket. Keeping the card page under `src/`
means it is already a one-way-door path (CODEOWNERS and `human_approval` in
`.claude/review/config.yml` cover `src/`), and Karma, typecheck and ESLint
already cover it.

**Files (expected).**

- `src/card-page/public/index.html`: the page, in its own folder so the dev
  server's static serving can't expose the `.ts` files next to it (pointed at
  `src/card-page/`, it served `card-page.ts` and `headers.ts` with a 200). No
  inline script and no inline style (CSP has no `'unsafe-inline'`). It loads
  the bundled script from the same origin under `/card/v1/`.
- `src/card-page/card-page.ts`: the entry. It exports a function, for example
  `showCardPage(doc: Document)`, that writes the line of text (for example
  "Cru card page, v1") into the target element if it exists. At the top
  level it calls `showCardPage(document)`. Karma runs top-level code
  (karma-typescript's `entrypoints` default is `/.*/`), so the guard keeps
  the test run safe, and the export lets the checker test the behaviour.
- `src/card-page/headers.ts`: the single source of every header value, as
  plain data, so it can be unit tested and later reused for the CloudFront
  response headers policy (EP-2339). Use type annotations only, with no
  `enum` and no `namespace`. The webpack config `require`s this file
  directly, through Node 24's built-in type stripping (`.tool-versions` pins
  Node 24.19.0, and there's no ts-node). Don't copy the values into the
  config, or the unit test checks a copy instead of what is served.
- A `*.spec.ts` next to the headers file and one next to `card-page.ts`
  (written by the checker).
- A separate webpack config for the card page, for example
  `webpack.card-page.config.js`. It is wiring only, with no header values in
  it. The existing `webpack.config.js` is not changed.
- `package.json`: one new script, for example `start:card-page`. No new
  dependencies. Everything needed is already installed (webpack 4.47.0,
  webpack-dev-server 4.15.2).
- `.npmignore`: add `src/card-page/` and the new webpack config, so the npm
  package doesn't change.
- `docs/card-page-local-setup.md` (or a section in README.md): the hand check
  steps.

**Today.** `package.json` has no `files` field, so `npm pack` ships
everything `.npmignore` doesn't exclude. `src/` already ships (35 `src`
files, 58 in total, in `npm pack --dry-run --ignore-scripts`), and so do
`webpack.config.js` and `karma.conf.js`. So the new config also needs a
`.npmignore` entry. `webpack.config.js` builds three UMD bundles into
`dist/` with `library: 'cruPayments'`, and its dev server runs on port 3000
(`yarn start`). Karma loads `src/**/*.ts` through karma-typescript.

**Local addresses.**

- Give Site's dev server (give-web `webpack.config.js`): webpack-dev-server
  3.11.3, `https: true`, port 9000, `public: 'localhost.cru.org:9000'`.
  give-web's README asks developers to map `localhost.cru.org` to 127.0.0.1
  and ::1 in `/etc/hosts`, and to use `https://localhost.cru.org:9000`.
- Card page: `https://localhost.cru.org:3000/card/v1/`. It uses https because
  an https page can't frame an http page (mixed content), and because
  pay.cru.org is https only. The same host on a different port is
  cross-origin but same-site, which matches give.cru.org and pay.cru.org in
  production.
- Port 3000 is the port `yarn start` already uses, so the two servers can't
  run at the same time. That's fine for this ticket. The `webpack.config.js`
  comment says 3000 is "Whitelisted for TSYS staging", which may matter for
  EP-2341, so keep 3000.
- The dev server needs `server: 'https'` (self-signed is fine) and
  `allowedHosts: ['localhost.cru.org']`, because webpack-dev-server 4's
  `'auto'` only allows `localhost`, `*.localhost`, IPs and `host`.
- Serving: `devServer.static` with `directory` set to `src/card-page/public`
  and `publicPath: '/card/v1/'`, and `output.publicPath: '/card/v1/'` for the
  bundle. There's no html-webpack-plugin or copy plugin, and none should be
  added.
- Set `mode: 'development'` explicitly. Turn off the dev server's browser
  client: `hot: false`, `liveReload: false`, `client: false`,
  `webSocketServer: false`. With the defaults, Chrome logged a
  `connect-src` violation for the dev server's websocket, which would
  clutter the hand check console. Don't loosen `connect-src` instead.
- `devtool: 'source-map'`, to match the existing build. (`eval` source maps
  would also run, since the CSP allows `'unsafe-eval'`, but there's no reason
  to differ.)
- The developer has to open `https://localhost.cru.org:3000/card/v1/`
  directly once and accept the self-signed certificate. A frame can't show
  the certificate warning. Put this in the hand check steps.

**Headers (every page and file the card page server serves with a 200: the
HTML and the script).** The dev server's 404 replies get Express's own plain
CSP, and replies that fail the host check get no custom headers. Neither one
matters here. From the handbook's "Hosting and safety" section, with the
local frame ancestor:

```
Content-Security-Policy: default-src 'none';
  script-src 'self' 'unsafe-eval';
  connect-src https://gateway.transit-pass.com https://stagegw.transnox.com;
  style-src 'self'; font-src 'self';
  frame-ancestors https://localhost.cru.org:9000;
  base-uri 'none'; form-action 'none'
Referrer-Policy: strict-origin-when-cross-origin
X-Content-Type-Options: nosniff
```

- `'unsafe-eval'` is kept because EP-2341 runs TSYS's script with
  `new Function` (see `src/payment-providers/tsys/tsys.ts`). Keeping it now
  means the local headers already match production.
- `connect-src` lists exactly the two `tsepUri` hosts in `tsys.ts`.
- Leave out `Strict-Transport-Security` locally. Browsers ignore it on a
  self-signed certificate, and it belongs in the CloudFront policy
  (EP-2339).
- Don't use `Referrer-Policy: no-referrer`. TSYS checks the Referer, so it
  would break every token.

**The hand check (criteria 4 and 5).** No file in give-web changes. With
give-web running (`yarn start` in give-web) and the card page running:

1. Open `https://localhost.cru.org:3000/card/v1/` and accept the
   certificate.
2. Open `https://localhost.cru.org:9000/`. In the DevTools console, run:
   `var f = document.createElement('iframe'); f.src = 'https://localhost.cru.org:3000/card/v1/'; document.body.prepend(f);`
   The frame shows the card page's line of text.
3. Open `https://localhost:9000/` (the same Give Site, from an address not on
   the guest list). Accept the certificate again, because Chrome asks again
   for this host. Then run the same line. The frame is blocked, and the
   console shows "Refused to frame 'https://localhost.cru.org:3000/' because
   an ancestor violates the following Content Security Policy directive:
   "frame-ancestors https://localhost.cru.org:9000"."

A reviewer checked this flow on Dec 16 in headless Chrome, with a stand-in
host page on port 9000 and the card page on a test port. Both the frame and
the block behaved as described. give-web's webpack-dev-server 3 host check
always allows `localhost`, so `https://localhost:9000` loads, and give-web's
`index.html` has no CSP that would block the frame.

**Watch out for.**

- Karma loads every file in `src/**/*.ts`. `card-page.ts` must not break the
  test run when Karma loads it: do the DOM work only if the target element
  exists, or keep it out of the Karma file list in a way that doesn't touch
  the live TSYS setup. Prefer the first, since `karma.conf.js` is a guarded
  file.
- Open PR #65 adds a `files` field to `package.json`, and open PR #62 moves to
  webpack 5. Neither has merged. Build for today's setup. If either merges
  first, update `.npmignore` or the webpack config to match.
- The new webpack config isn't a one-way-door path. CODEOWNERS and
  `human_approval` list only `webpack.config.js`. This PR is still gated,
  because it touches `src/`, `package.json` and `.npmignore`. Keeping every
  header value in `src/card-page/headers.ts` keeps the headers gated later
  too. Adding the new config to both lists is a follow-up for the developer,
  not part of this ticket.
- The card page must have no third-party scripts and no analytics.
- No card data is involved in this ticket.

**Test inputs for the answer keys.**

- The header values: `frame-ancestors` is exactly
  `https://localhost.cru.org:9000`. `script-src` is `'self' 'unsafe-eval'`.
  `connect-src` is exactly the two TSYS hosts. `default-src`, `base-uri` and
  `form-action` are `'none'`. `Referrer-Policy` is
  `strict-origin-when-cross-origin`. `X-Content-Type-Options` is `nosniff`.
  There's no `'unsafe-inline'` and no `*` anywhere in the CSP.
- The card page entry (through its exported function, with a test
  `Document`): given a page with the target element, it writes the version 1
  text into it. Given a page without it, it does nothing and doesn't throw.
- npm package: on the same working tree, `npm pack --dry-run --ignore-scripts`
  lists the same files before and after the change: nothing under
  `src/card-page/`, and no card page webpack config. Untracked local files
  like `.vscode/` and `dist/` show up in a local pack, so compare on one
  checkout, not master against branch on different checkouts.
- Library build: `yarn build` output in `dist/` matches master byte for byte.
- Criteria 1, 4 and 5 are proven by the hand check, and the developer
  records the result in the PR.

**Public API and version.** No change to `src/index.ts`,
`src/credit-card/credit-card.ts`, `src/bank-account/bank-account.ts`, the
`cruPayments` global or the bundle names. The npm package contents don't
change. No release is needed. If one is made for other reasons, this change
adds nothing to it.
