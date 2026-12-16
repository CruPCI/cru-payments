// The single source of every header the card page sends. The local dev server
// reads this file directly, and the CloudFront response headers policy
// (EP-2339) should match it.
export const cardPageHeaders: { [name: string]: string } = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src https://gateway.transit-pass.com https://stagegw.transnox.com; style-src 'self'; font-src 'self'; frame-ancestors https://localhost.cru.org:9000; base-uri 'none'; form-action 'none'",
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Content-Type-Options': 'nosniff',
};
