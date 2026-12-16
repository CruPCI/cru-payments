import { Observable } from 'rxjs/Observable';
import 'rxjs/add/observable/from';
import 'rxjs/add/observable/of';
import 'rxjs/add/observable/throw';
import 'rxjs/add/operator/map';
import 'rxjs/add/operator/mergeMap';
import 'rxjs/add/operator/catch';

import { Promise } from 'es6-promise';
if (!(<any>window).Promise) {
  (<any>window).Promise = Promise;
}
import 'whatwg-fetch';

import { JSEncrypt } from 'jsencrypt';

const prodKeyUri =
  'https://ccp-prod-aws.cru.org/api/v1/rest/client-encryption-keys/current';
const stagingKeyUri =
  'https://ccp-stage-aws.cru.org/api/v1/rest/client-encryption-keys/current';

let ccpKeyObservable: Observable<string>;

export function init(env: string, backupKey?: string) {
  // Read the key text once, here. A promise settles once and gives the same
  // key (or the same failure) to every encrypt, so the response body is
  // never read twice.
  const keyPromise: Promise<string> = (<any>window)
    .fetch(env === 'production' ? prodKeyUri : stagingKeyUri)
    .then((response: Response) => {
      if (response.ok) {
        return response.text();
      } else {
        return Promise.reject(response.statusText);
      }
    });
  // Mark a failure as handled, so a page that never encrypts (or calls init
  // again) gets no unhandledrejection. Each encrypt still sees the failure.
  keyPromise.catch(() => undefined);

  ccpKeyObservable = Observable.from(keyPromise).catch((error) => {
    if (backupKey) {
      return Observable.of(backupKey);
    } else {
      return Observable.throw(
        'There was an error retrieving the key from CCP and no backup key was provided: ' +
          error,
      );
    }
  });
}

export function encrypt(accountNumber: string) {
  if (!ccpKeyObservable) {
    return Observable.throw('init must be called first');
  }

  return ccpKeyObservable
    .map((key) => {
      const encryptor = new JSEncrypt();
      encryptor.setKey(key);
      return encryptor.encrypt(accountNumber);
    })
    .mergeMap((encryptedNumber) => {
      if (encryptedNumber !== false) {
        return Observable.of(encryptedNumber);
      } else {
        return Observable.throw('Error encrypting bank account number');
      }
    });
}

function clear() {
  ccpKeyObservable = null;
}

// For testing
export { ccpKeyObservable as _ccpKeyObservable, clear as _clear };
