// The headers the LOCAL card page dev server sends. These values are for local
// testing only: frame-ancestors allows only the local give-web, and connect-src
// includes the TSYS staging host plus Give stage, where the card page fetches the
// TSYS manifest (local testing). The real CloudFront policy (EP-2339) needs its
// own production values, so do not copy these as they are.
//
// webpack.card-page.config.js loads this file with a plain require(), which works
// because Node 24 (.tool-versions) strips TypeScript types. Keep this file to
// erasable syntax only: no enums, namespaces or parameter properties.
export const cardPageHeaders: { [name: string]: string } = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src https://gateway.transit-pass.com https://stagegw.transnox.com https://give-stage2.cru.org; style-src 'self'; font-src 'self'; frame-ancestors https://localhost.cru.org:9000; base-uri 'none'; form-action 'none'",
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Content-Type-Options': 'nosniff',
};
