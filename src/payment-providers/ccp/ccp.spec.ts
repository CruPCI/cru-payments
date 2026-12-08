import * as ccp from './ccp';
import * as fetchMock from 'fetch-mock';
let validKey: string = '';

describe('ccp', () => {
  afterEach(() => {
    fetchMock.restore();
  });

  describe('init', () => {
    it("should use the backup key provided if there's a network error while fetching the key", (done) => {
      fetchMock.once(
        'https://ccp-stage-aws.cru.org/api/v1/rest/client-encryption-keys/current',
        { throws: new TypeError('Failed to fetch') },
      );
      ccp.init('staging', '<backup key>');
      ccp._ccpKeyObservable.subscribe(
        (key) => {
          expect(key).toEqual('<backup key>');
          done();
        },
        () => done.fail('should not have thrown an error'),
      );
    });
    it('should use the backup key provided if the api returns a non-ok status code while fetching the key', (done) => {
      fetchMock.once(
        'https://ccp-stage-aws.cru.org/api/v1/rest/client-encryption-keys/current',
        500,
      );
      ccp.init('staging', '<backup key>');
      ccp._ccpKeyObservable.subscribe(
        (key) => {
          expect(key).toEqual('<backup key>');
          done();
        },
        () => done.fail('should not have thrown an error'),
      );
    });
    it('should throw an error if no backup key was provided and there was a network error fetching the key from the api', (done) => {
      fetchMock.once(
        'https://ccp-stage-aws.cru.org/api/v1/rest/client-encryption-keys/current',
        { throws: new TypeError('Failed to fetch') },
      );
      ccp.init('staging');
      ccp._ccpKeyObservable.subscribe(
        () => done.fail('should not have thrown an error'),
        (error) => {
          expect(error).toEqual(
            'There was an error retrieving the key from CCP and no backup key was provided: TypeError: Failed to fetch',
          );
          done();
        },
      );
    });
    it('should throw an error if no backup key was provided and there was a server error fetching the key from the api', (done) => {
      fetchMock.once(
        'https://ccp-stage-aws.cru.org/api/v1/rest/client-encryption-keys/current',
        500,
      );
      ccp.init('staging');
      ccp._ccpKeyObservable.subscribe(
        () => done.fail('should not have thrown an error'),
        (error) => {
          expect(error).toEqual(
            'There was an error retrieving the key from CCP and no backup key was provided: Internal Server Error',
          );
          done();
        },
      );
    });
    it('should use the key returned by the api', (done) => {
      fetchMock.once(
        'https://ccp-stage-aws.cru.org/api/v1/rest/client-encryption-keys/current',
        '<key from api>',
      );
      ccp.init('staging', '<backup key>');
      ccp._ccpKeyObservable.subscribe(
        (key) => {
          expect(key).toEqual('<key from api>');
          done();
        },
        () => done.fail('should not have thrown an error'),
      );
    });
    it('should use the key returned by the production api', (done) => {
      fetchMock.once(
        'https://ccp-prod-aws.cru.org/api/v1/rest/client-encryption-keys/current',
        '<key from api>',
      );
      ccp.init('production', '<backup key>');
      ccp._ccpKeyObservable.subscribe(
        (key) => {
          expect(key).toEqual('<key from api>');
          done();
        },
        () => done.fail('should not have thrown an error'),
      );
    });
  });
  describe('encrypt', () => {
    beforeEach(() => {
      // Setup ccp to use provided backup key
      fetchMock.once(
        'https://ccp-stage-aws.cru.org/api/v1/rest/client-encryption-keys/current',
        500,
      );
      validKey = `-----BEGIN PUBLIC KEY-----
MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCqGKukO1De7zhZj6+H0qtjTkVxwTCpvKe4eCZ0
FPqri0cb2JZfXJ/DgYSF6vUpwmJG8wVQZKjeGcjDOL5UlsuusFncCzWBQ7RKNUSesmQRMSGkVb1/
3j+skZ6UtW+5u09lHNsj6tQ51s1SPrCBkedbNf0Tp0GbMJDyR4e9T04ZZwIDAQAB
-----END PUBLIC KEY-----`;
    });
    it('should throw an error if init has not been called', (done) => {
      ccp._clear();
      ccp.encrypt('1234567890123456').subscribe(
        () => done.fail('should have thrown an error'),
        (error) => {
          expect(error).toEqual('init must be called first');
          done();
        },
      );
    });
    it('should throw an error if the key is invalid', (done) => {
      ccp.init('staging', '<backup key>');
      ccp.encrypt('1234567890123456').subscribe(
        () => {
          done.fail('should have thrown an error');
        },
        (error) => {
          expect(error).toEqual('Error encrypting bank account number');
          done();
        },
      );
    });
    it('should return the encrypted account number', (done) => {
      ccp.init('staging', validKey);
      ccp.encrypt('1234567890123456').subscribe(
        (value) => {
          expect((<string>value).length).toBeGreaterThan(50);
          done();
        },
        () => done.fail('should not have thrown an error'),
      );
    });
  });

  // Real network calls to CCP staging. No backup key is passed, so if CCP is down or
  // its key is bad these fail instead of quietly falling back to a backup key.
  describe('perform live test', () => {
    beforeEach(() => {
      fetchMock.restore();
      ccp.init('staging');
    });
    afterEach(() => {
      ccp._clear();
    });
    it('should fetch the public key from CCP staging', (done) => {
      ccp._ccpKeyObservable.subscribe(
        (key) => {
          expect(key).toContain('-----BEGIN PUBLIC KEY-----');
          done();
        },
        (error) => done.fail(error),
      );
    }, 10000); // Give CCP 10s to respond
    it('should encrypt an account number with the key from CCP staging', (done) => {
      ccp.encrypt('1234567890123456').subscribe(
        (value) => {
          expect(value).toMatch(/^[A-Za-z0-9+/]{50,}={0,2}$/);
          done();
        },
        (error) => done.fail(error),
      );
    }, 10000); // Give CCP 10s to respond
  });
});
