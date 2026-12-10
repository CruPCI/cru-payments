import * as bankAccount from '../../bank-account/bank-account';
import * as ccp from '../../payment-providers/ccp/ccp';
import * as fetchMock from 'fetch-mock';
import { Promise } from 'es6-promise';
import { JSEncrypt } from 'jsencrypt';

const stagingKeyUri =
  'https://ccp-stage-aws.cru.org/api/v1/rest/client-encryption-keys/current';
const prodKeyUri =
  'https://ccp-prod-aws.cru.org/api/v1/rest/client-encryption-keys/current';

const noBackupKeyPrefix =
  'There was an error retrieving the key from CCP and no backup key was provided: ';
const serverErrorMessage = noBackupKeyPrefix + 'Internal Server Error';
const fetchFailedMessage = noBackupKeyPrefix + 'TypeError: Failed to fetch';
const badKeyMessage = 'Error encrypting bank account number';

// Made-up account numbers
const accountNumbers = ['12345678', '87654321', '11112222'];

// The repo's own typings for jsencrypt only cover encrypting. These tests also
// need to make key pairs and decrypt, which the real library can do.
interface TestKeyPair {
  getPublicKey(): string;
  decrypt(encrypted: string): string | false | null;
}
type TestKeyPairMaker = new (options: {
  default_key_size: string;
}) => TestKeyPair;
const KeyPair = JSEncrypt as unknown as TestKeyPairMaker;

// Make a new test RSA key pair. 512 bits keeps the tests fast.
function makeKeyPair(): TestKeyPair {
  const pair = new KeyPair({ default_key_size: '512' });
  pair.getPublicKey(); // builds the key
  return pair;
}

function stagingFetchCount() {
  return fetchMock.calls(stagingKeyUri).length;
}

// Encrypt each account number through the public API, one after another (each
// waits for the last). Every encrypt must succeed. On success, `check` runs
// and then `next`. If any encrypt errors, the spec fails and `stop` runs.
function encryptInOrderExpectingValues(
  numbers: string[],
  check: (results: string[]) => void,
  next: () => void,
  stop: () => void = next,
) {
  const results: string[] = [];
  const step = (i: number) => {
    if (i === numbers.length) {
      check(results);
      next();
      return;
    }
    bankAccount.encrypt(numbers[i]).subscribe(
      (value) => {
        results.push(value as string);
        step(i + 1);
      },
      (error) => {
        fail(`encrypt ${i + 1} of ${numbers.length} errored: ${error}`);
        stop();
      },
    );
  };
  step(0);
}

// Encrypt each account number through the public API, one after another (each
// waits for the last). Every encrypt must fail. On success, `check` runs and
// then `next`. If any encrypt emits a value, the spec fails and `stop` runs.
function encryptInOrderExpectingErrors(
  numbers: string[],
  check: (errors: string[]) => void,
  next: () => void,
  stop: () => void = next,
) {
  const errors: string[] = [];
  const step = (i: number) => {
    if (i === numbers.length) {
      check(errors);
      next();
      return;
    }
    bankAccount.encrypt(numbers[i]).subscribe(
      () => {
        fail(`encrypt ${i + 1} of ${numbers.length} should have errored`);
        stop();
      },
      (error) => {
        errors.push(error);
        step(i + 1);
      },
    );
  };
  step(0);
}

describe('CRUPAY-3: reusing the CCP key after one init', () => {
  let ccpKey: TestKeyPair;
  let backupKey: TestKeyPair;
  let otherCcpKey: TestKeyPair;

  // Counts unhandled promise rejections (background errors the browser reports)
  let rejections: number;
  const onRejection = () => {
    rejections++;
  };

  // Wait long enough for the browser to report any unhandled rejection, then
  // expect none
  const expectNoRejectionsSoon = (done: DoneFn) => () => {
    setTimeout(() => {
      expect(rejections).toBe(0);
      done();
    }, 300);
  };

  // Every result decrypts with `right` and not with any of `wrong`
  const expectDecryptsWith = (
    results: string[],
    numbers: string[],
    right: TestKeyPair,
    wrong: TestKeyPair[],
  ) => {
    expect(results.length).toBe(numbers.length);
    results.forEach((result, i) => {
      expect(right.decrypt(result)).toEqual(numbers[i]);
      wrong.forEach((key) => {
        expect(key.decrypt(result)).not.toEqual(numbers[i]);
      });
    });
  };

  beforeAll(() => {
    ccpKey = makeKeyPair();
    backupKey = makeKeyPair();
    otherCcpKey = makeKeyPair();
  });

  beforeEach(() => {
    fetchMock.restore();
    ccp._clear();
    rejections = 0;
    window.addEventListener('unhandledrejection', onRejection);
  });

  afterEach(() => {
    window.removeEventListener('unhandledrejection', onRejection);
    fetchMock.restore();
    ccp._clear();
  });

  describe('criteria 1 and 2: three encrypts after one init with a CCP key', () => {
    it('all succeed and each decrypts with the CCP key, not the backup key', (done) => {
      fetchMock.mock(stagingKeyUri, ccpKey.getPublicKey());
      bankAccount.init('staging', backupKey.getPublicKey());
      encryptInOrderExpectingValues(
        accountNumbers,
        (results) => {
          expectDecryptsWith(results, accountNumbers, ccpKey, [backupKey]);
          expect(stagingFetchCount()).toBe(1);
        },
        expectNoRejectionsSoon(done),
        done,
      );
    });

    it('all succeed with the production key too, and fetch it once', (done) => {
      fetchMock.mock(prodKeyUri, ccpKey.getPublicKey());
      bankAccount.init('production', backupKey.getPublicKey());
      encryptInOrderExpectingValues(
        accountNumbers,
        (results) => {
          expectDecryptsWith(results, accountNumbers, ccpKey, [backupKey]);
          expect(fetchMock.calls(prodKeyUri).length).toBe(1);
        },
        done,
      );
    });

    it('all succeed with the CCP key when no backup key was given', (done) => {
      fetchMock.mock(stagingKeyUri, ccpKey.getPublicKey());
      bankAccount.init('staging');
      encryptInOrderExpectingValues(
        accountNumbers,
        (results) => {
          expectDecryptsWith(results, accountNumbers, ccpKey, []);
        },
        done,
      );
    });

    it('the same account number encrypted twice gives two different results, both with the CCP key', (done) => {
      // RSA padding is random, so a real encrypt never repeats a result. Equal
      // results would mean account numbers or results are being kept.
      const sameNumber = [accountNumbers[0], accountNumbers[0]];
      fetchMock.mock(stagingKeyUri, ccpKey.getPublicKey());
      bankAccount.init('staging', backupKey.getPublicKey());
      encryptInOrderExpectingValues(
        sameNumber,
        (results) => {
          expectDecryptsWith(results, sameNumber, ccpKey, [backupKey]);
          expect(results[0]).not.toEqual(results[1]);
        },
        done,
      );
    });
  });

  describe('criterion 3: the key is downloaded only once, at init', () => {
    it('asks CCP for the key at init, and not again for three encrypts', (done) => {
      fetchMock.mock(stagingKeyUri, ccpKey.getPublicKey());
      bankAccount.init('staging');
      expect(stagingFetchCount()).toBe(1);
      encryptInOrderExpectingValues(
        accountNumbers,
        () => {
          expect(stagingFetchCount()).toBe(1);
        },
        done,
      );
    });
  });

  describe('criterion 4: CCP download fails and a backup key was given', () => {
    it('uses the backup key for every encrypt when CCP answers 500', (done) => {
      fetchMock.mock(stagingKeyUri, 500);
      bankAccount.init('staging', backupKey.getPublicKey());
      encryptInOrderExpectingValues(
        accountNumbers,
        (results) => {
          expectDecryptsWith(results, accountNumbers, backupKey, []);
          expect(stagingFetchCount()).toBe(1);
        },
        expectNoRejectionsSoon(done),
        done,
      );
    });

    it('uses the backup key for every encrypt when the fetch fails', (done) => {
      fetchMock.mock(stagingKeyUri, {
        throws: new TypeError('Failed to fetch'),
      });
      bankAccount.init('staging', backupKey.getPublicKey());
      encryptInOrderExpectingValues(
        accountNumbers,
        (results) => {
          expectDecryptsWith(results, accountNumbers, backupKey, []);
          expect(stagingFetchCount()).toBe(1);
        },
        expectNoRejectionsSoon(done),
        done,
      );
    });
  });

  describe('criterion 5: CCP download fails and no backup key was given', () => {
    it('fails every encrypt with the same message when CCP answers 500', (done) => {
      fetchMock.mock(stagingKeyUri, 500);
      bankAccount.init('staging');
      encryptInOrderExpectingErrors(
        accountNumbers,
        (errors) => {
          expect(errors).toEqual([
            serverErrorMessage,
            serverErrorMessage,
            serverErrorMessage,
          ]);
          errors.forEach((error) => {
            expect(String(error)).not.toContain('body stream already read');
          });
          expect(stagingFetchCount()).toBe(1);
        },
        expectNoRejectionsSoon(done),
        done,
      );
    });

    it('fails every encrypt with the same message when the fetch fails', (done) => {
      fetchMock.mock(stagingKeyUri, {
        throws: new TypeError('Failed to fetch'),
      });
      bankAccount.init('staging');
      encryptInOrderExpectingErrors(
        accountNumbers,
        (errors) => {
          expect(errors).toEqual([
            fetchFailedMessage,
            fetchFailedMessage,
            fetchFailedMessage,
          ]);
          errors.forEach((error) => {
            expect(String(error)).not.toContain('body stream already read');
          });
          expect(stagingFetchCount()).toBe(1);
        },
        expectNoRejectionsSoon(done),
        done,
      );
    });
  });

  describe('criterion 6: running init again uses the new key', () => {
    it('encrypts after the second init use the new key, not the old one', (done) => {
      fetchMock.mock(stagingKeyUri, ccpKey.getPublicKey());
      bankAccount.init('staging', backupKey.getPublicKey());
      encryptInOrderExpectingValues(
        [accountNumbers[0]],
        (results) => {
          expectDecryptsWith(results, [accountNumbers[0]], ccpKey, [backupKey]);
        },
        () => {
          // fetch-mock 5 always uses the first matching route, so clear the
          // old one before serving the new key
          fetchMock.restore();
          fetchMock.mock(stagingKeyUri, otherCcpKey.getPublicKey());
          bankAccount.init('staging', backupKey.getPublicKey());
          const numbers = [accountNumbers[1], accountNumbers[2]];
          encryptInOrderExpectingValues(
            numbers,
            (results) => {
              expectDecryptsWith(results, numbers, otherCcpKey, [
                ccpKey,
                backupKey,
              ]);
              expect(stagingFetchCount()).toBe(1);
            },
            done,
          );
        },
        done,
      );
    });

    it('two inits in a row, then encrypts use the key from the latest init', (done) => {
      fetchMock
        .once(stagingKeyUri, ccpKey.getPublicKey())
        .once(stagingKeyUri, otherCcpKey.getPublicKey());
      bankAccount.init('staging', backupKey.getPublicKey());
      bankAccount.init('staging', backupKey.getPublicKey());
      encryptInOrderExpectingValues(
        accountNumbers,
        (results) => {
          expectDecryptsWith(results, accountNumbers, otherCcpKey, [
            ccpKey,
            backupKey,
          ]);
        },
        done,
      );
    });

    it('two inits in a row use the latest init even when the first answer arrives last', (done) => {
      const slowFirstKey = new Promise<string>((resolve) => {
        setTimeout(() => resolve(ccpKey.getPublicKey()), 100);
      });
      fetchMock
        .once(stagingKeyUri, slowFirstKey)
        .once(stagingKeyUri, otherCcpKey.getPublicKey());
      bankAccount.init('staging', backupKey.getPublicKey());
      bankAccount.init('staging', backupKey.getPublicKey());
      encryptInOrderExpectingValues(
        accountNumbers,
        (results) => {
          expectDecryptsWith(results, accountNumbers, otherCcpKey, [
            ccpKey,
            backupKey,
          ]);
        },
        () => {
          // Let the slow first answer arrive, then encrypt again
          setTimeout(() => {
            encryptInOrderExpectingValues(
              accountNumbers,
              (results) => {
                expectDecryptsWith(results, accountNumbers, otherCcpKey, [
                  ccpKey,
                  backupKey,
                ]);
              },
              done,
            );
          }, 200);
        },
        done,
      );
    });

    it('failed init with a backup key, then a good init: encrypts use the new CCP key, not the backup', (done) => {
      fetchMock.mock(stagingKeyUri, 500);
      bankAccount.init('staging', backupKey.getPublicKey());
      encryptInOrderExpectingValues(
        [accountNumbers[0]],
        (results) => {
          expectDecryptsWith(results, [accountNumbers[0]], backupKey, []);
        },
        () => {
          fetchMock.restore();
          fetchMock.mock(stagingKeyUri, otherCcpKey.getPublicKey());
          bankAccount.init('staging', backupKey.getPublicKey());
          const numbers = [accountNumbers[1], accountNumbers[2]];
          encryptInOrderExpectingValues(
            numbers,
            (results) => {
              expectDecryptsWith(results, numbers, otherCcpKey, [backupKey]);
            },
            done,
          );
        },
        done,
      );
    });

    it('failed init with no backup key, then a good init: encrypts succeed with the new CCP key', (done) => {
      fetchMock.mock(stagingKeyUri, 500);
      bankAccount.init('staging');
      encryptInOrderExpectingErrors(
        [accountNumbers[0]],
        (errors) => {
          expect(errors).toEqual([serverErrorMessage]);
        },
        () => {
          fetchMock.restore();
          fetchMock.mock(stagingKeyUri, otherCcpKey.getPublicKey());
          bankAccount.init('staging');
          const numbers = [accountNumbers[1], accountNumbers[2]];
          encryptInOrderExpectingValues(
            numbers,
            (results) => {
              expectDecryptsWith(results, numbers, otherCcpKey, []);
            },
            done,
          );
        },
        done,
      );
    });

    it('good init, then a failed init with a backup key: encrypts use the backup, not the old CCP key', (done) => {
      fetchMock.mock(stagingKeyUri, ccpKey.getPublicKey());
      bankAccount.init('staging', backupKey.getPublicKey());
      encryptInOrderExpectingValues(
        [accountNumbers[0]],
        (results) => {
          expectDecryptsWith(results, [accountNumbers[0]], ccpKey, [backupKey]);
        },
        () => {
          fetchMock.restore();
          fetchMock.mock(stagingKeyUri, 500);
          bankAccount.init('staging', backupKey.getPublicKey());
          const numbers = [accountNumbers[1], accountNumbers[2]];
          encryptInOrderExpectingValues(
            numbers,
            (results) => {
              expectDecryptsWith(results, numbers, backupKey, [ccpKey]);
            },
            done,
          );
        },
        done,
      );
    });

    it('good init, then a failed init with no backup key: encrypts error, not use the old CCP key', (done) => {
      fetchMock.mock(stagingKeyUri, ccpKey.getPublicKey());
      bankAccount.init('staging');
      encryptInOrderExpectingValues(
        [accountNumbers[0]],
        (results) => {
          expectDecryptsWith(results, [accountNumbers[0]], ccpKey, []);
        },
        () => {
          fetchMock.restore();
          fetchMock.mock(stagingKeyUri, 500);
          bankAccount.init('staging');
          encryptInOrderExpectingErrors(
            [accountNumbers[1], accountNumbers[2]],
            (errors) => {
              expect(errors).toEqual([serverErrorMessage, serverErrorMessage]);
            },
            done,
          );
        },
        done,
      );
    });

    it('failed init with a backup key, then a failed init with no backup key: encrypts error, not use the old backup', (done) => {
      fetchMock.mock(stagingKeyUri, 500);
      bankAccount.init('staging', backupKey.getPublicKey());
      encryptInOrderExpectingValues(
        [accountNumbers[0]],
        (results) => {
          expectDecryptsWith(results, [accountNumbers[0]], backupKey, []);
        },
        () => {
          fetchMock.restore();
          fetchMock.mock(stagingKeyUri, 500);
          bankAccount.init('staging');
          encryptInOrderExpectingErrors(
            [accountNumbers[1], accountNumbers[2]],
            (errors) => {
              expect(errors).toEqual([serverErrorMessage, serverErrorMessage]);
            },
            done,
          );
        },
        done,
      );
    });
  });

  describe('criterion 7: encrypt before any init', () => {
    it('fails with "init must be called first"', (done) => {
      ccp._clear();
      bankAccount.encrypt(accountNumbers[0]).subscribe(
        () => {
          fail('should have errored');
          done();
        },
        (error) => {
          expect(error).toEqual('init must be called first');
          done();
        },
      );
    });
  });

  describe('criterion 8: a bad key', () => {
    it('fails every encrypt when the backup key is bad', (done) => {
      fetchMock.mock(stagingKeyUri, {
        throws: new TypeError('Failed to fetch'),
      });
      bankAccount.init('staging', '<backup key>');
      encryptInOrderExpectingErrors(
        accountNumbers,
        (errors) => {
          expect(errors).toEqual([badKeyMessage, badKeyMessage, badKeyMessage]);
        },
        expectNoRejectionsSoon(done),
        done,
      );
    });

    it('fails every encrypt when CCP sends a bad key', (done) => {
      fetchMock.mock(stagingKeyUri, 'not a key');
      bankAccount.init('staging');
      encryptInOrderExpectingErrors(
        accountNumbers,
        (errors) => {
          expect(errors).toEqual([badKeyMessage, badKeyMessage, badKeyMessage]);
        },
        expectNoRejectionsSoon(done),
        done,
      );
    });
  });

  describe('criterion 11: no background errors when init fails and nothing encrypts', () => {
    it('reports none when CCP answers 500', (done) => {
      fetchMock.mock(stagingKeyUri, 500);
      bankAccount.init('staging');
      expectNoRejectionsSoon(done)();
    });

    it('reports none when CCP answers 500 and a backup key was given', (done) => {
      fetchMock.mock(stagingKeyUri, 500);
      bankAccount.init('staging', backupKey.getPublicKey());
      expectNoRejectionsSoon(done)();
    });

    it('reports none when the fetch fails', (done) => {
      fetchMock.mock(stagingKeyUri, {
        throws: new TypeError('Failed to fetch'),
      });
      bankAccount.init('staging');
      expectNoRejectionsSoon(done)();
    });

    it('reports none when the fetch fails and a backup key was given', (done) => {
      fetchMock.mock(stagingKeyUri, {
        throws: new TypeError('Failed to fetch'),
      });
      bankAccount.init('staging', backupKey.getPublicKey());
      expectNoRejectionsSoon(done)();
    });

    it('reports none for two inits in a row that both fail', (done) => {
      fetchMock.mock(stagingKeyUri, 500);
      bankAccount.init('staging');
      bankAccount.init('staging');
      expectNoRejectionsSoon(done)();
    });

    it('reports none for two inits in a row where the first fails', (done) => {
      fetchMock
        .once(stagingKeyUri, 500)
        .once(stagingKeyUri, ccpKey.getPublicKey());
      bankAccount.init('staging');
      bankAccount.init('staging');
      expectNoRejectionsSoon(done)();
    });
  });
});
