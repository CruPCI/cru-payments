# Running the card page locally

## What the card page is

The card page is a small page that will hold the card number, expiry and
security code boxes. Cru will host it on its own site, pay.cru.org, and each
app (like Give Site) will show it inside a frame. The browser keeps scripts on
the app's page from reading inside a frame from another site.

On your laptop, the card page runs at
`https://localhost.cru.org:3000/card/v1/`. It is a stand-in for pay.cru.org.
For now it only shows one line of text, "Cru card page, v1". That text comes
from the page's own script, which proves the page's scripts can run under its
safety rules.

Nothing on this page touches cards yet. If you ever need a card number while
working on it, use test card numbers only (like `4111111111111111`).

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
