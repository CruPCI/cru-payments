// Dev-only (EP-2341, EP-2342): TSYS staging answers only Give stage's Referer, so this Chrome sets it on TSYS requests alone.
// It opens the local test host (EP-2342), which shows the card page in a frame.
// It accepts self-signed certs, so use it only for this hand test; .npmignore keeps karma/ out of the package.

const TEST_HOST_URL = 'https://localhost.cru.org:3001/';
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
    await page.goto(TEST_HOST_URL);
  } catch {
    console.error(
      `Could not open ${TEST_HOST_URL}. Is \`yarn card-page:host\` running?`,
    );
    await browser.close();
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`Failed to open Chrome: ${(err && err.stack) || err}`);
  process.exit(1);
});
