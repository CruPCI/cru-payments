// Dev-only (EP-2342): plays the app around the card page so a developer can try every mode by hand.
// Runs in the browser on https://localhost.cru.org:3001. Use test card numbers only.
/* global window, document */
(function () {
  'use strict';

  const CARD_ORIGIN = 'https://localhost.cru.org:3000';
  const CARD_URL = CARD_ORIGIN + '/card/v1/';
  const MANIFEST_URL = 'https://give-stage2.cru.org/cortex/tsys/manifest';

  const byId = (id) => document.getElementById(id);
  const log = byId('log');
  const tokenizeButton = byId('tokenize');
  byId('savedYear').value = String(new Date().getFullYear() + 1);

  let frame = null;
  let nextId = 1;

  function write(label, data) {
    const line = label + ' ' + JSON.stringify(data) + '\n';
    log.textContent = line + log.textContent;
  }

  // The result carries card data; keep it off the on-page log.
  const CARD_FIELDS = ['cvv', 'bin', 'expiryMonth', 'expiryYear'];

  function redactCardData(data) {
    if (!data || typeof data !== 'object') {
      return data;
    }
    const copy = Object.assign({}, data);
    CARD_FIELDS.forEach((field) => {
      if (field in copy) {
        copy[field] = '[REDACTED]';
      }
    });
    return copy;
  }

  function post(message) {
    if (frame && frame.contentWindow) {
      // Always the card page's exact origin, never '*'.
      frame.contentWindow.postMessage(message, CARD_ORIGIN);
      write('sent', message);
    }
  }

  function readInit() {
    const init = {
      v: 1,
      type: 'init',
      mode: byId('mode').value,
      language: byId('language').value,
      cvv: byId('cvv').checked,
      env: 'staging',
    };
    if (init.mode === 'edit') {
      init.numberLocked = byId('numberLocked').checked;
      init.savedCard = {
        lastFour: byId('lastFour').value,
        expiryMonth: byId('savedMonth').value,
        expiryYear: byId('savedYear').value,
      };
    }
    return init;
  }

  function sendInit() {
    const init = readInit();
    window
      .fetch(MANIFEST_URL)
      .then((response) => {
        if (!response.ok) {
          throw new Error('manifest request failed: ' + response.status);
        }
        return response.json();
      })
      .then((body) => {
        init.deviceId = body && body.deviceId;
        init.manifest = body && body.manifest;
      })
      .catch((err) => {
        // cvv-only and locked edit don't need the manifest, so send init anyway.
        write('host', { manifestError: String(err && err.message) });
      })
      .then(() => {
        post(init);
        tokenizeButton.disabled = false;
      });
  }

  function setHeight(height) {
    if (frame && typeof height === 'number' && height > 0) {
      frame.style.height = height + 'px';
    }
  }

  window.addEventListener('message', (event) => {
    if (
      event.origin !== CARD_ORIGIN ||
      !frame ||
      event.source !== frame.contentWindow
    ) {
      return;
    }
    const data = event.data;
    write('received', redactCardData(data));
    if (!data || typeof data !== 'object') {
      return;
    }
    if (data.type === 'ready' || data.type === 'resize') {
      setHeight(data.height);
    }
  });

  byId('start').addEventListener('click', () => {
    const slot = byId('frame-slot');
    slot.textContent = '';
    tokenizeButton.disabled = true;
    frame = document.createElement('iframe');
    frame.title = 'Card page';
    frame.src = CARD_URL;
    frame.width = '100%';
    frame.style.border = '1px dashed #999';
    // The page answers ready only after init, so send init once the frame has loaded.
    frame.addEventListener('load', sendInit);
    slot.appendChild(frame);
    write('host', { start: CARD_URL });
  });

  tokenizeButton.addEventListener('click', () => {
    post({ v: 1, type: 'tokenize', id: nextId++ });
  });

  byId('clear-log').addEventListener('click', () => {
    log.textContent = '';
  });
})();
