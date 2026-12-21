// Local dev server values only (local give-web, the local test host on port 3001, TSYS staging):
// the CloudFront policy (EP-2339) needs its own production values.
// connect-src lists only TSYS: the app, not the page, fetches the manifest.
// Loaded by a plain require() via Node 24 type stripping: erasable syntax only (no enums, namespaces or parameter properties).
export const cardPageHeaders: { [name: string]: string } = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src https://gateway.transit-pass.com https://stagegw.transnox.com; style-src 'self'; font-src 'self'; frame-ancestors https://localhost.cru.org:9000 https://localhost.cru.org:3001; base-uri 'none'; form-action 'none'",
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Content-Type-Options': 'nosniff',
};
