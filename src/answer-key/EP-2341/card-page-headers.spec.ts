// EP-2341 answer key, criterion 7: the card page's safety rules also let it
// connect to Give Site's stage site (to fetch the TSYS setup details), and
// every other rule stays exactly as it was in EP-2340.
import { cardPageHeaders } from '../../card-page/headers';

function parseCsp(csp: string): { [directive: string]: string[] } {
  const directives: { [directive: string]: string[] } = {};
  csp
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .forEach((part) => {
      const [name, ...values] = part.split(/\s+/);
      expect(directives[name]).toBeUndefined();
      directives[name] = values;
    });
  return directives;
}

describe('EP-2341 answer key: card page safety rules', () => {
  const csp = cardPageHeaders['Content-Security-Policy'];

  it('connect-src allows exactly TSYS and Give Site stage', () => {
    expect(parseCsp(csp)['connect-src'].slice().sort()).toEqual([
      'https://gateway.transit-pass.com',
      'https://give-stage2.cru.org',
      'https://stagegw.transnox.com',
    ]);
  });

  it('every other CSP directive is the same as in EP-2340', () => {
    const directives = parseCsp(csp);
    delete directives['connect-src'];
    expect(directives).toEqual({
      'default-src': ["'none'"],
      'script-src': ["'self'", "'unsafe-eval'"],
      'style-src': ["'self'"],
      'font-src': ["'self'"],
      'frame-ancestors': ['https://localhost.cru.org:9000'],
      'base-uri': ["'none'"],
      'form-action': ["'none'"],
    });
  });

  it('still never allows inline code or any wildcard', () => {
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain('*');
  });

  it('the other headers are the same as in EP-2340', () => {
    expect(Object.keys(cardPageHeaders).sort()).toEqual([
      'Content-Security-Policy',
      'Referrer-Policy',
      'X-Content-Type-Options',
    ]);
    expect(cardPageHeaders['Referrer-Policy']).toBe(
      'strict-origin-when-cross-origin',
    );
    expect(cardPageHeaders['X-Content-Type-Options']).toBe('nosniff');
  });
});
