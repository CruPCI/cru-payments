// TEST ONLY (EP-2341). This button proves the card page can get a real token
// from TSYS staging. It sends only the TSYS test card, never anything typed in,
// and EP-2342 removes it when the real card form goes in.
//
// PCI: no console output here, nothing is stored, and nothing from an error is
// ever shown on the page.
import { init, encrypt } from '../credit-card/credit-card';

const MANIFEST_URL = 'https://give-stage2.cru.org/cortex/tsys/manifest';
const FAILURE_TEXT = 'Could not get a test token.';

export function showTestTokenButton(doc: Document): void {
  const button = doc.getElementById('test-token-button') as HTMLButtonElement;
  const result = doc.getElementById('test-token-result');
  if (!button || !result) {
    return;
  }

  let inFlight = false;

  const finish = (text: string) => {
    result.textContent = text;
    inFlight = false;
    button.disabled = false;
  };

  button.addEventListener('click', () => {
    if (inFlight) {
      return;
    }
    inFlight = true;
    button.disabled = true;
    result.textContent = '';

    window
      .fetch(MANIFEST_URL)
      .then((response) => {
        if (!response.ok) {
          throw new Error('manifest request failed');
        }
        return response.json();
      })
      .then((body: { deviceId?: unknown; manifest?: unknown }) => {
        if (
          !body ||
          typeof body.deviceId !== 'string' ||
          typeof body.manifest !== 'string'
        ) {
          throw new Error('manifest response invalid');
        }
        init('staging', body.deviceId, body.manifest);
        encrypt(
          '4111111111111111',
          '123',
          12,
          new Date().getFullYear() + 1,
        ).subscribe(
          (data: { tsepToken?: unknown } | null) => {
            const token = data && data.tsepToken;
            finish(
              typeof token === 'string' && token !== '' ? token : FAILURE_TEXT,
            );
          },
          () => finish(FAILURE_TEXT),
          () => {
            // Completed with no answer: still a failure.
            if (inFlight) {
              finish(FAILURE_TEXT);
            }
          },
        );
      })
      .catch(() => finish(FAILURE_TEXT));
  });
}
