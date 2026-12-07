# Security — Focus Areas

Generic baseline. `/agent-review:init` appends the repo-specific concerns; keep both.

**Authentication & authorization boundaries**

- Every server endpoint, background job, and privileged action independently verifies the caller's
  identity — never trusts a user id, tenant id, or role passed in from the client
- Authorization is enforced at the data layer (row/tenant scoping, ACL check), not only by hiding UI
- Look for: endpoints added without a session/permission check; ownership checks that compare
  against client-supplied identifiers; policy changes that widen who can read or write a record

**Privileged clients & credentials**

- Admin/service-level clients that bypass normal access control must stay server-only and must never
  be importable from browser or otherwise untrusted code
- Look for: privileged clients imported into client-side modules; secrets read in code that ships to
  the browser; credentials committed to the repo or baked into build artifacts

**Secrets exposure**

- Server-only environment variables must not be exposed through client-visible prefixes, build-time
  inlining, or error payloads
- Look for: new environment-variable references; API keys or tokens in logs, error messages, HTTP
  responses, or analytics events

**Input validation & injection**

- Untrusted input (request bodies, query params, headers, webhooks, third-party payloads, file
  uploads) is validated against an explicit schema before use
- Look for: raw string interpolation into SQL/shell/HTML/templates; parsers fed unvalidated JSON;
  client-side validation with no server-side counterpart; unbounded sizes and counts

**Cross-site and browser-surface risks**

- Look for: raw-HTML injection sinks; unsanitized user content rendered as markup; open redirects
  where a redirect target comes from a query parameter without an allowlist check; missing CSRF
  protection on state-changing requests; weakened CSP or security headers

**Session & cookie handling**

- Look for: session cookies missing `HttpOnly`/`Secure`/`SameSite`; tokens stored where scripts can
  read them; sessions that are not invalidated on logout, password change, or privilege change;
  long-lived or non-rotating credentials

**Webhooks & third-party integrations**

- Look for: webhook handlers that parse and act on a payload before verifying the signature against
  the raw body; missing replay protection; secrets or tokens forwarded to the client

**Supply chain & CI**

- Look for: new dependencies (who maintains them, what they pull in); CI workflow changes that widen
  permission scopes, echo secrets, or let untrusted contributors trigger privileged jobs; changes to
  the review configuration itself that weaken risk scoring or strip checks

<!-- init: extend this file with repo-specific focus areas and evidence links -->

## Cru Payments

Card and bank data rules (CVV2, PAN, redaction, hosts) live in `pci.md`. This section covers the
rest of the security surface.

- Everything in `dist/` runs on host pages (give-web, ERT, vendored copies). Treat host page globals
  as untrusted, and do not add new reads or writes of `window.*` beyond the existing
  `window.fetch` / `window.Promise` polyfill checks.
- `new Function(...)` in `fetchTsysData` runs code fetched from TSYS. It is allowed only for the
  TSYS `jsView` URLs in `tsepUri`. Flag any new `eval`, `new Function`, `setTimeout(string)` or
  script injection. `no-eval`, `no-new-func` and `no-implied-eval` are turned off in
  `.eslintrc.json`, so lint will not catch these.
- The `deviceId` and `manifest` passed to `tsys.init` go straight into the TSYS URL
  (`${uri}/${deviceId}?${manifest}`). Changes must not let other input reach that URL.
- No secrets belong in this repo. `deviceId`, `manifest` and the CCP `backupKey` come from the
  caller at runtime. Flag hard-coded keys, tokens or device IDs in `src/` (fake values in specs are
  fine).
- Dependencies: `jsencrypt` is pinned to `3.1.0` on purpose. Flag loosening it to a range, swapping
  it, or adding any new runtime dependency to `dependencies`. `resolutions` in `package.json` pins
  transitive versions for known CVEs; do not remove entries without a reason.
- CI (`.github/workflows/ci.yml`): the `deploy` job publishes to npm with OIDC trusted publishing
  and runs only on `release`, using the release tag as the version. Flag changes that let it run on
  `pull_request` or `push`, or add `NPM_TOKEN`-style secrets. Today the top-level `permissions`
  block gives every job `id-token: write` and `contents: write`; open PR #53 narrows that to the
  deploy job. Flag any change that keeps or widens those grants for lint, test or build.
- `TSYS_REFERRER` is a repo variable, not a secret, and is only for tests. It must never be read by
  code in `src/` that ships.
- `karma/chrome-referer-launcher.js` rewrites the Referer for tests only. Keep it out of the
  webpack build and the npm package.
- This repo is public. Review reports post as public PR comments. A finding that describes an
  exploitable hole should say so, so the fix can move to a private security advisory.
