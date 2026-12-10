import * as ccp from './ccp';
import * as fetchMock from 'fetch-mock';
import { JSEncrypt } from 'jsencrypt';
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

  describe('reusing the key after one init', () => {
    const stagingKeyUri =
      'https://ccp-stage-aws.cru.org/api/v1/rest/client-encryption-keys/current';

    // The repo's typings for jsencrypt only cover encrypting. These tests also
    // make key pairs and decrypt, which the real library can do.
    interface TestKeyPair {
      getPublicKey(): string;
      decrypt(encrypted: string): string | false | null;
    }
    type TestKeyPairMaker = new (options: {
      default_key_size: string;
    }) => TestKeyPair;
    const KeyPair = JSEncrypt as unknown as TestKeyPairMaker;
    const makeKeyPair = (): TestKeyPair => {
      const pair = new KeyPair({ default_key_size: '512' });
      pair.getPublicKey(); // builds the key
      return pair;
    };

    let ccpKey: TestKeyPair;
    let otherCcpKey: TestKeyPair;
    let backupKey: TestKeyPair;

    beforeAll(() => {
      ccpKey = makeKeyPair();
      otherCcpKey = makeKeyPair();
      backupKey = makeKeyPair();
    });

    beforeEach(() => {
      fetchMock.restore();
      ccp._clear();
    });

    afterEach(() => {
      ccp._clear();
    });

    it('waits for a key fetch still in flight, then encrypts with the CCP key', (done) => {
      let sendKey: (body: string) => void;
      fetchMock.once(
        stagingKeyUri,
        new Promise<string>((resolve) => {
          sendKey = resolve;
        }),
      );
      ccp.init('staging', backupKey.getPublicKey());
      let emitted = false;
      ccp.encrypt('12345678').subscribe(
        (value) => {
          emitted = true;
          expect(ccpKey.decrypt(<string>value)).toEqual('12345678');
          expect(backupKey.decrypt(<string>value)).not.toEqual('12345678');
          done();
        },
        (error) => {
          fail(`should not have errored: ${error}`);
          done();
        },
      );
      setTimeout(() => {
        expect(emitted).toBe(false);
        sendKey(ccpKey.getPublicKey());
      }, 50);
    });

    it('reads the response text only once across five encrypts', (done) => {
      const textSpy = spyOn(Response.prototype, 'text').and.callThrough();
      fetchMock.mock(stagingKeyUri, ccpKey.getPublicKey());
      ccp.init('staging');
      const accountNumbers = [
        '12345678',
        '87654321',
        '11112222',
        '33334444',
        '55556666',
      ];
      const next = (i: number) => {
        if (i === accountNumbers.length) {
          expect(textSpy.calls.count()).toBe(1);
          done();
          return;
        }
        ccp.encrypt(accountNumbers[i]).subscribe(
          (value) => {
            expect(ccpKey.decrypt(<string>value)).toEqual(accountNumbers[i]);
            next(i + 1);
          },
          (error) => {
            fail(`encrypt ${i + 1} should not have errored: ${error}`);
            done();
          },
        );
      };
      next(0);
    });

    it('gives the same key from the API to every subscriber of _ccpKeyObservable', (done) => {
      fetchMock.mock(stagingKeyUri, '<key from api>');
      ccp.init('staging', '<backup key>');
      const keys: string[] = [];
      const next = () => {
        if (keys.length === 3) {
          expect(keys).toEqual([
            '<key from api>',
            '<key from api>',
            '<key from api>',
          ]);
          done();
          return;
        }
        ccp._ccpKeyObservable.subscribe(
          (key) => {
            keys.push(key);
            next();
          },
          (error) => {
            fail(`should not have errored: ${error}`);
            done();
          },
        );
      };
      next();
    });

    it('gives the same failure to every subscriber of _ccpKeyObservable when no backup key was given', (done) => {
      fetchMock.mock(stagingKeyUri, 500);
      ccp.init('staging');
      const errors: string[] = [];
      const next = () => {
        if (errors.length === 3) {
          const message =
            'There was an error retrieving the key from CCP and no backup key was provided: Internal Server Error';
          expect(errors).toEqual([message, message, message]);
          done();
          return;
        }
        ccp._ccpKeyObservable.subscribe(
          (key) => {
            fail(`should have errored, got key: ${key}`);
            done();
          },
          (error) => {
            errors.push(error);
            next();
          },
        );
      };
      next();
    });

    it('_ccpKeyObservable gives the key from the latest init, even when the first answer arrives last', (done) => {
      fetchMock
        .once(
          stagingKeyUri,
          new Promise<string>((resolve) =>
            setTimeout(() => resolve('<first key>'), 100),
          ),
        )
        .once(stagingKeyUri, '<second key>');
      ccp.init('staging', '<backup key>');
      const firstObservable = ccp._ccpKeyObservable;
      ccp.init('staging', '<backup key>');
      expect(ccp._ccpKeyObservable).not.toBe(firstObservable);
      // Wait until the first answer has arrived too
      setTimeout(() => {
        ccp._ccpKeyObservable.subscribe(
          (key) => {
            expect(key).toEqual('<second key>');
            done();
          },
          (error) => {
            fail(`should not have errored: ${error}`);
            done();
          },
        );
      }, 200);
    });

    it('encrypts with the key from the latest init, not the earlier one', (done) => {
      fetchMock
        .once(stagingKeyUri, ccpKey.getPublicKey())
        .once(stagingKeyUri, otherCcpKey.getPublicKey());
      ccp.init('staging');
      ccp.init('staging');
      ccp.encrypt('12345678').subscribe(
        (value) => {
          expect(otherCcpKey.decrypt(<string>value)).toEqual('12345678');
          expect(ccpKey.decrypt(<string>value)).not.toEqual('12345678');
          done();
        },
        (error) => {
          fail(`should not have errored: ${error}`);
          done();
        },
      );
    });

    describe('background errors', () => {
      let rejections: number;
      const onRejection = () => {
        rejections++;
      };

      beforeEach(() => {
        rejections = 0;
        window.addEventListener('unhandledrejection', onRejection);
      });

      afterEach(() => {
        window.removeEventListener('unhandledrejection', onRejection);
      });

      it('reports no unhandled rejection when init fails and nothing subscribes', (done) => {
        fetchMock.mock(stagingKeyUri, 500);
        ccp.init('staging');
        setTimeout(() => {
          expect(rejections).toBe(0);
          done();
        }, 300);
      });

      it('reports no unhandled rejection when the fetch throws and nothing subscribes', (done) => {
        fetchMock.mock(stagingKeyUri, {
          throws: new TypeError('Failed to fetch'),
        });
        ccp.init('staging');
        setTimeout(() => {
          expect(rejections).toBe(0);
          done();
        }, 300);
      });
    });
  });
});
