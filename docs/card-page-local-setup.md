# Running the card page locally

## What the card page is

The card page is a small page that will hold the card number, expiry and
security code boxes. Cru will host it on its own site, pay.cru.org, and each
app (like Give Site) will show it inside a frame. The browser keeps scripts on
the app's page from reading inside a frame from another site.

On your laptop, the card page runs at
`https://localhost.cru.org:3000/card/v1/`. It is a stand-in for pay.cru.org.
For now it shows one line of text, "Cru card page, v1", and a test-only
"Get a test token" button. The text comes from the page's own script, which
proves the page's scripts can run under its safety rules.

The page has no card boxes yet. The button always sends the same TSYS test
card (`4111111111111111`), so a real card can't be sent from it. EP-2342
removes the button when the real card form goes in. EP-2342 must land before
the page goes live on pay.cru.org (EP-2339), so the button never ships there.
If you ever need a card
number while working on the page, use test card numbers only.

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
work it has only one site: give-web's local address,
`https://localhost.cru.org:9000`.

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

   Expected: a frame shows at the top of the page with the text
   "Cru card page, v1".

3. Open `https://localhost:9000/`. This is the same Give Site, from an address
   that is not on the guest list. Accept the certificate again, because
   Chrome asks again for this host. Then run the same line in the console.

   Expected: the frame is blocked, and the console shows:

   ```
   Refused to frame 'https://localhost.cru.org:3000/' because an ancestor violates the following Content Security Policy directive: "frame-ancestors https://localhost.cru.org:9000".
   ```

When you're done, stop both servers. Write down the result of steps 2 and 3
in the PR.

## Get a test token

This checks that the card page can send the test card to TSYS staging and get
a real token back.

### Why the window is special

Every browser request carries a "came from" label (the `Referer` header).
TSYS staging only answers requests that say they came from Give Site's stage
site, `https://give-stage2.cru.org/`. The card page's label says it came from
`https://localhost.cru.org:3000/`, so TSYS refuses it, and page code can't
change that label.

`yarn card-page:chrome` opens the card page in a special Chrome window that
swaps the label to `TSYS_REFERRER`, but only on requests to TSYS staging
(`stagegw.transnox.com`). That label is the only thing that is not real. The
card page, its safety rules, the TSYS script, the test card and the token are
all real.

Use this window only for this test. It accepts self-signed certificates on
its own, so it is not safe for normal browsing.

### Steps

1. Start the card page: `yarn start:card-page`.
2. In another terminal, set the label:

   ```
   export TSYS_REFERRER=https://give-stage2.cru.org/
   ```

3. Run `yarn card-page:chrome`. A Chrome window opens on
   `https://localhost.cru.org:3000/card/v1/`.
4. Click "Get a test token".

   Expected: a 16-character token shows under the button. If the page shows
   "Could not get a test token.", check that `TSYS_REFERRER` is set and that
   TSYS staging is up.

### Check the labels

In that window, open DevTools, go to the Network tab, and click the button
again.

- The `jsView` and `generateTsepToken` requests show
  `Referer: https://give-stage2.cru.org/`.
- The manifest request (`/cortex/tsys/manifest`) and the page's own requests
  (like its script) still show the card page's own address, starting with
  `https://localhost.cru.org:3000/`. Only TSYS requests get the swapped label.

### Check the missing-label case

In a terminal where `TSYS_REFERRER` is not set, run:

```
env -u TSYS_REFERRER yarn card-page:chrome; echo $?
```

Expected: it prints `TSYS_REFERRER is not set. ...`, prints `1`, and no
window opens.

When you're done, close the window and stop the server. Write down the result
of each check in the PR.

### What this does not prove

TSYS has to allow pay.cru.org (and pay-stage.cru.org) for the real card page
to work without the label swap. That is checked later, on staging, once those
sites exist (EP-2338).
