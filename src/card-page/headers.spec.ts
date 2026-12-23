import { cardPageHeaders } from './headers';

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

describe('card page headers', () => {
  const csp = cardPageHeaders['Content-Security-Policy'];

  it('sends exactly these three headers', () => {
    expect(Object.keys(cardPageHeaders).sort()).toEqual([
      'Content-Security-Policy',
      'Referrer-Policy',
      'X-Content-Type-Options',
    ]);
  });

  it('does not send Strict-Transport-Security locally', () => {
    const names = Object.keys(cardPageHeaders).map((name) =>
      name.toLowerCase(),
    );
    expect(names).not.toContain('strict-transport-security');
  });

  it('has exactly the expected CSP directives and values', () => {
    expect(parseCsp(csp)).toEqual({
      'default-src': ["'none'"],
      'script-src': ["'self'", "'unsafe-eval'"],
      'connect-src': [
        'https://gateway.transit-pass.com',
        'https://stagegw.transnox.com',
      ],
      'style-src': ["'self'"],
      'font-src': ["'self'"],
      'frame-ancestors': [
        'https://localhost.cru.org:9000',
        'https://localhost.cru.org:3001',
      ],
      'base-uri': ["'none'"],
      'form-action': ["'none'"],
    });
  });

  it('lets only local Give Site and the local test host show the page in a frame', () => {
    expect(parseCsp(csp)['frame-ancestors']).toEqual([
      'https://localhost.cru.org:9000',
      'https://localhost.cru.org:3001',
    ]);
  });

  it('lets the page connect only to TSYS, not to Give stage', () => {
    expect(parseCsp(csp)['connect-src']).toEqual([
      'https://gateway.transit-pass.com',
      'https://stagegw.transnox.com',
    ]);
    expect(csp).not.toContain('give-stage2.cru.org');
  });

  it('never allows inline code or any wildcard', () => {
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain('*');
    expect(csp).not.toContain('data:');
  });

  it('does not send X-Frame-Options, which would block the app frame', () => {
    const names = Object.keys(cardPageHeaders).map((name) =>
      name.toLowerCase(),
    );
    expect(names).not.toContain('x-frame-options');
  });

  it('shares only the site name with other sites', () => {
    expect(cardPageHeaders['Referrer-Policy']).toBe(
      'strict-origin-when-cross-origin',
    );
  });

  it('tells the browser not to guess file types', () => {
    expect(cardPageHeaders['X-Content-Type-Options']).toBe('nosniff');
  });
});
