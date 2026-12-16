// Local dev server values only (local give-web, TSYS staging, Give stage manifest):
// the CloudFront policy (EP-2339) needs its own production values.
// Loaded by a plain require() via Node 24 type stripping: erasable syntax only (no enums, namespaces or parameter properties).
export const cardPageHeaders: { [name: string]: string } = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src https://gateway.transit-pass.com https://stagegw.transnox.com https://give-stage2.cru.org; style-src 'self'; font-src 'self'; frame-ancestors https://localhost.cru.org:9000; base-uri 'none'; form-action 'none'",
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Content-Type-Options': 'nosniff',
};
