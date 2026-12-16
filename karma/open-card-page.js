// Dev-only hand test for the card page's test-token button (EP-2341).
//
// Opens the local card page (https://localhost.cru.org:3000/card/v1/) in a
// visible Chrome window driven by puppeteer-core. TSYS staging only answers
// requests whose Referer is Give Site's stage site, so this window rewrites
// the Referer to TSYS_REFERRER, but only on requests to stagegw.transnox.com.
// Every other request (the card page itself, the TSYS manifest) keeps its
// real Referer.
//
// This file is never loaded by the card page or the npm bundles (.npmignore
// leaves out the karma folder). The window accepts self-signed certificates,
// so use it only for this test.
//
// Usage: with `yarn start:card-page` running,
//   export TSYS_REFERRER=https://give-stage2.cru.org/
//   yarn card-page:chrome
//
// Chrome binary: CHROME_BIN if set, otherwise the system-installed stable Chrome.

const CARD_PAGE_URL = 'https://localhost.cru.org:3000/card/v1/';
const TSYS_HOST = 'stagegw.transnox.com';

async function main() {
  const referer = process.env.TSYS_REFERRER;
  if (!referer) {
    console.error(
      'TSYS_REFERRER is not set. Run: export TSYS_REFERRER=https://give-stage2.cru.org/',
    );
    process.exit(1);
  }

  // puppeteer-core is ESM; load it lazily.
  const { default: puppeteer } = await import('puppeteer-core');

  const browser = await puppeteer.launch({
    ...(process.env.CHROME_BIN
      ? { executablePath: process.env.CHROME_BIN }
      : { channel: 'chrome' }),
    headless: false,
    defaultViewport: null,
    acceptInsecureCerts: true,
  });

  const [page] = await browser.pages();

  await page.setRequestInterception(true);
  page.on('request', (request) => {
    let host = '';
    try {
      host = new URL(request.url()).host;
    } catch {
      // Not a parseable URL (e.g. data:); leave it untouched.
    }
    const overrides =
      host === TSYS_HOST
        ? { headers: { ...request.headers(), referer } }
        : undefined;
    request.continue(overrides).catch(() => {
      // The request was already handled or the page went away; nothing to do.
    });
  });

  try {
    await page.goto(CARD_PAGE_URL);
  } catch {
    console.error(
      `Could not open ${CARD_PAGE_URL}. Is \`yarn start:card-page\` running?`,
    );
    await browser.close();
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`Failed to open Chrome: ${(err && err.stack) || err}`);
  process.exit(1);
});
