// EP-2342 answer key, criterion 25 (the headers file part): the card page may
// connect only to TSYS (no more Give stage), the local test host may show the
// page in a frame next to local Give Site, and every other rule stays as it was.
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

describe('EP-2342 answer key: card page safety rules', () => {
  const csp = cardPageHeaders['Content-Security-Policy'];

  it('connect-src allows only TSYS, not Give stage', () => {
    const connect = parseCsp(csp)['connect-src'];
    expect(connect).not.toContain('https://give-stage2.cru.org');
    expect(connect.slice().sort()).toEqual([
      'https://gateway.transit-pass.com',
      'https://stagegw.transnox.com',
    ]);
  });

  it('frame-ancestors is local Give Site plus one local test host origin', () => {
    const ancestors = parseCsp(csp)['frame-ancestors'];
    expect(ancestors.length).toBe(2);
    expect(ancestors).toContain('https://localhost.cru.org:9000');

    const others = ancestors.filter(
      (value) => value !== 'https://localhost.cru.org:9000',
    );
    expect(others.length).toBe(1);
    const testHost = new URL(others[0]);
    // A bare origin, on its own port (not the card page's 3000 or Give's 9000).
    expect(testHost.origin).toBe(others[0]);
    expect(['http:', 'https:']).toContain(testHost.protocol);
    expect(testHost.port).not.toBe('');
    expect(testHost.port).not.toBe('3000');
    expect(testHost.port).not.toBe('9000');
  });

  it('every other CSP directive is the same as before', () => {
    const directives = parseCsp(csp);
    delete directives['connect-src'];
    delete directives['frame-ancestors'];
    expect(directives).toEqual({
      'default-src': ["'none'"],
      'script-src': ["'self'", "'unsafe-eval'"],
      'style-src': ["'self'"],
      'font-src': ["'self'"],
      'base-uri': ["'none'"],
      'form-action': ["'none'"],
    });
  });

  it('still never allows inline code or any wildcard', () => {
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain('*');
    expect(csp).not.toContain('data:');
  });

  it('sends the same three headers, and no X-Frame-Options', () => {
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
