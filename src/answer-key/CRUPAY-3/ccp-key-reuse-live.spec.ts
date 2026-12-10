import * as bankAccount from '../../bank-account/bank-account';
import * as ccp from '../../payment-providers/ccp/ccp';
import * as fetchMock from 'fetch-mock';

// Criterion 9: real network calls to CCP staging. No backup key is passed, so
// if CCP is down or its key is bad these fail instead of quietly falling back
// to a backup key.
describe('CRUPAY-3: perform live test', () => {
  beforeEach(() => {
    fetchMock.restore();
    ccp._clear();
  });
  afterEach(() => {
    ccp._clear();
  });

  it('one init, then two encrypts in a row, both succeed with the key from CCP staging', (done) => {
    bankAccount.init('staging');
    // Made-up account numbers
    bankAccount.encrypt('12345678').subscribe(
      (first) => {
        expect(first).toMatch(/^[A-Za-z0-9+/]{50,}={0,2}$/);
        bankAccount.encrypt('87654321').subscribe(
          (second) => {
            expect(second).toMatch(/^[A-Za-z0-9+/]{50,}={0,2}$/);
            done();
          },
          (error) => {
            fail(`second encrypt errored: ${error}`);
            done();
          },
        );
      },
      (error) => {
        fail(`first encrypt errored: ${error}`);
        done();
      },
    );
  }, 10000); // Give CCP 10s to respond
});
