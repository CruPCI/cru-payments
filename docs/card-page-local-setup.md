# Running the card page locally

## What the card page is

The card page is a small page that will hold the card number, expiry and
security code boxes. Cru will host it on its own site, pay.cru.org, and each
app (like Give Site) will show it inside a frame. The browser keeps scripts on
the app's page from reading inside a frame from another site.

On your laptop, the card page runs at
`https://localhost.cru.org:3000/card/v1/`. It is a stand-in for pay.cru.org.
It shows the card boxes only after an app sends it a start message, so
opening it on its own shows an empty page. To try it by hand, use the test
host page (below), which plays the part of the app.

If you ever need a card number while working on the page, use test card
numbers only, like `4111111111111111`.

## One-time setup

Give Site's local copy (give-web) uses the name `localhost.cru.org`. Its
README asks you to add these two lines to `/etc/hosts`:

```
127.0.0.1 localhost.cru.org
::1 localhost.cru.org
```

The card page uses the same name, so you only need to do this once.

## Start the card page

```
yarn start:card-page
```

This serves the card page at `https://localhost.cru.org:3000/card/v1/` with a
self-signed certificate.

`yarn start:card-page` and `yarn start` both use port 3000, so run only one at
a time. Stop one before you start the other.

## Where the safety rules live

Every header the card page sends is in `src/card-page/headers.ts`. The
webpack config (`webpack.card-page.config.js`) only reads that file. It has
no header values of its own.

The guest list (the `frame-ancestors` part of the `Content-Security-Policy`
header) lists the sites that may show the card page in a frame. For local
work it has two sites: give-web's local address,
`https://localhost.cru.org:9000`, and the test host,
`https://localhost.cru.org:3001`.

The card page may only connect to TSYS (`connect-src`). It does not fetch the
TSYS setup info (the manifest) itself. The app sends it in the start message.

## The hand check

This checks two things: Give Site's local copy can show the card page in a
frame, and the same Give Site page opened from an address that is not on the
guest list can't. No file in give-web changes.

You need two things running:

- The card page: `yarn start:card-page` in this repo.
- give-web: `yarn start` in your give-web folder.

Then, in Chrome:

1. Open `https://localhost.cru.org:3000/card/v1/` and accept the certificate.
   You have to do this once on its own, because a frame can't show the
   certificate warning.
2. Open `https://localhost.cru.org:9000/`. In the DevTools console, run:

   ```
   var f = document.createElement('iframe'); f.src = 'https://localhost.cru.org:3000/card/v1/'; document.body.prepend(f);
   ```

   Expected: a frame shows at the top of the page with no errors in the
   console. It stays empty, because give-web does not send a start message
   yet.

3. Open `https://localhost:9000/`. This is the same Give Site, from an address
   that is not on the guest list. Accept the certificate again, because
   Chrome asks again for this host. Then run the same line in the console.

   Expected: the frame is blocked, and the console shows:

   ```
   Refused to frame 'https://localhost.cru.org:3000/' because an ancestor violates the following Content Security Policy directive: "frame-ancestors https://localhost.cru.org:9000 https://localhost.cru.org:3001".
   ```

When you're done, stop both servers. Write down the result of steps 2 and 3
in the PR.

## Try each mode with the test host

The test host is a small local page at `https://localhost.cru.org:3001/`. It
plays the part of the app, the same way a real app would: it loads the built
`cru-payments.js` and calls `cruPayments.cardFields.mount` with `env: 'local'`.
The helper shows the card page in a frame, sends the start message and asks
for tokens. The page lists what the helper tells it as a plain sentence,
newest first: started, ready, each change, each token request, the result or
error (with the TSYS code when there is one), and removed. Click a row to see
the details. The log hides the security code, first 6 digits and expiry.

The raw messages between the helper and the card page don't show here, since
the helper hides them. They are all written down in
[card-page-messages.md](card-page-messages.md).

It lives in `karma/test-host/` and never ships. The server serves only its own
files plus one built file, `dist/cru-payments.js`, at `/cru-payments.js`. If
that file isn't built, the page logs `cru-payments.js did not load` when you
click Start, so run `yarn build` first (and again after you change the
helper).

The test host uses https with the same self-signed certificate as the card
page. webpack-dev-server makes that certificate the first time
`yarn start:card-page` runs, so run that once before `yarn card-page:host`.
If you open the test host in a normal browser, it may ask you to accept the
certificate for port 3001.

### Why the window is special

Every browser request carries a "came from" label (the `Referer` header).
TSYS staging only answers requests that say they came from Give Site's stage
site, `https://give-stage2.cru.org/`. The card page's label says it came from
`https://localhost.cru.org:3000/`, so TSYS refuses it, and page code can't
change that label.

`yarn card-page:chrome` opens the test host in a special Chrome window that
swaps the label to `TSYS_REFERRER`, but only on requests to TSYS staging
(`stagegw.transnox.com`). That label is the only thing that is not real. The
card page, its safety rules, the TSYS script and the token are all real.

Use this window only for this test. It accepts self-signed certificates on
its own, so it is not safe for normal browsing.

### Steps

1. Build the helper: `yarn build`. Then start the card page:
   `yarn start:card-page`.
2. In a second terminal, start the test host: `yarn card-page:host`.
3. In a third terminal, set the label and open the window:

   ```
   export TSYS_REFERRER=https://give-stage2.cru.org/
   yarn card-page:chrome
   ```

   A Chrome window opens on `https://localhost.cru.org:3001/`.

4. Pick a mode, a language and the other options, then click "Start". The
   test host gets the TSYS staging manifest, then mounts the helper. The log
   shows `started`, the card page loads in the frame, and the log shows
   `ready`.
5. Type a test card and click "Get token". Try each mode:

   - **Full:** type `4111111111111111`, pick a month and a year in the future,
     and type CVV `123`. Expected: a green `result` row with a `tsepToken`
     that is not the card number, a `transactionID` and a `maskedCardNumber`
     ending in `1111`. The `bin`, `cvv` and expiry show as `[REDACTED]`.
   - **Security code only:** type `123`. Expected: a `result` with only
     `cvv` (shown as `[REDACTED]`) and no token.
   - **Edit saved card:** the "Saved card" settings appear. Leave the number
     empty. Expected: a `result` with `unchanged: true` and the saved month
     and year. Then type a new test card
     and click "Get token" again. Expected: a `result` with a token, like
     full mode.
   - **Edit saved card with "Lock card number":** you can't type in the
     number box, and the `result` is always `unchanged: true`.
   - **Spanish:** pick Spanish and click "Start". The labels and errors are in
     Spanish.
   - **Errors:** click "Get token" with empty boxes. Expected: every box shows
     its error, then a `change` row and a red `error` row with code
     `invalid`. The frame grows to fit the errors.
   - **Remove:** click "Get token", then "Remove" right away. Expected: the
     frame is gone, a `removed` row, and an `error` row with code `destroyed`
     (unless the answer came first).
   - **Not ready:** click "Get token" right after "Start", before `ready`.
     Expected: an `error` row with code `not-ready`.

If a `tokenize` gives `error` with code `tokenize-failed`, check that
`TSYS_REFERRER` is set and that TSYS staging is up. If TSYS sent a reason
code, the row shows it, like `(TSYS code TSEPERR911)`.

If "Start" logs `Could not start: cardFields.mount: deviceId and manifest are
required for this mode`, the manifest request failed. Full and unlocked edit
need it. Security code only and locked edit don't.

### Check the labels

In that window, open DevTools, go to the Network tab, and get a token again.

- The `jsView` and `generateTsepToken` requests show
  `Referer: https://give-stage2.cru.org/`.
- The manifest request (`/cortex/tsys/manifest`) comes from the test host, and
  the card page's own requests (like its script) still show the card page's
  own address, starting with `https://localhost.cru.org:3000/`. Only TSYS
  requests get the swapped label.

### Check the missing-label case

In a terminal where `TSYS_REFERRER` is not set, run:

```
env -u TSYS_REFERRER yarn card-page:chrome; echo $?
```

Expected: it prints `TSYS_REFERRER is not set. ...`, prints `1`, and no
window opens.

When you're done, close the window and stop both servers. Write down the
result of each check in the PR.

### What this does not prove

TSYS has to allow pay.cru.org (and pay-stage.cru.org) for the real card page
to work without the label swap. That is checked later, on staging, once those
sites exist (EP-2338).
