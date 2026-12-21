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

  const FROM = {
    sent: 'App → page',
    received: 'Page → app',
    host: 'Test page',
  };
  const MODES = {
    full: 'Full',
    'cvv-only': 'Security code only',
    edit: 'Edit saved card',
  };
  const LANGUAGES = { en: 'English', es: 'Spanish' };
  const FIELDS = {
    cardNumber: 'card number',
    expiryMonth: 'expiry month',
    expiryYear: 'expiry year',
    cvv: 'security code',
  };
  const ERRORS = {
    invalid: 'No token: some boxes have errors',
    'tokenize-failed': 'No token: TSYS failed or could not be reached',
    'bad-init': 'The card page could not use the start message',
  };

  function request(data) {
    return data.id !== undefined ? ' (request ' + data.id + ')' : '';
  }

  // One plain sentence per message, so the log reads at a glance.
  function summarize(data) {
    if (!data || typeof data !== 'object') {
      return JSON.stringify(data);
    }
    switch (data.type) {
      case 'init':
        return (
          'Start: ' +
          [
            MODES[data.mode] || data.mode,
            LANGUAGES[data.language] || data.language,
            data.cvv ? 'security code box on' : 'security code box off',
          ]
            .concat(data.numberLocked ? ['card number locked'] : [])
            .join(', ')
        );
      case 'ready':
        return 'Ready, ' + data.height + 'px tall';
      case 'resize':
        return 'Height is now ' + data.height + 'px';
      case 'change': {
        const brand = data.brand ? ' (' + data.brand + ')' : '';
        const errors = Object.keys(data.errors || {}).map(
          (field) => FIELDS[field] || field,
        );
        return (
          (data.valid ? 'All boxes valid' : 'Not complete yet') +
          brand +
          (errors.length ? '. Errors showing on: ' + errors.join(', ') : '')
        );
      }
      case 'tokenize':
        return 'Asked for a token' + request(data);
      case 'result':
        if (data.unchanged) {
          return 'Saved card kept, expiry sent' + request(data);
        }
        if (data.tsepToken) {
          return (
            'Got a token' +
            (data.maskedCardNumber ? ' for ' + data.maskedCardNumber : '') +
            request(data)
          );
        }
        return 'Got the security code, no token' + request(data);
      case 'error':
        return (
          (ERRORS[data.code] ||
            (data.code ? 'Error: ' + data.code : 'Error with no code')) +
          request(data)
        );
      default:
        if (data.start) {
          return 'Loading the card page';
        }
        if (data.manifestError) {
          return 'Could not get the TSYS setup info: ' + data.manifestError;
        }
        return JSON.stringify(data);
    }
  }

  function tone(data) {
    const type = data && data.type;
    if (type === 'result') {
      return 'ok';
    }
    if (type === 'error' || (data && data.manifestError)) {
      return 'bad';
    }
    return '';
  }

  function cell(className, text) {
    const span = document.createElement('span');
    span.className = className;
    span.textContent = text;
    return span;
  }

  function write(direction, data) {
    const row = document.createElement('li');
    row.className = [direction, tone(data)].filter(Boolean).join(' ');
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.appendChild(cell('time', new Date().toLocaleTimeString()));
    summary.appendChild(cell('dir', FROM[direction]));
    summary.appendChild(cell('summary', summarize(data)));
    summary.appendChild(
      cell(
        'type',
        (data && data.type) || (direction === 'host' ? 'note' : '?'),
      ),
    );
    const full = document.createElement('pre');
    full.textContent = JSON.stringify(data, null, 2);
    details.appendChild(summary);
    details.appendChild(full);
    row.appendChild(details);
    log.insertBefore(row, log.firstChild);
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
      cvv: byId('mode').value === 'cvv-only' || byId('cvv').checked,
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

  const MODE_HELP = {
    full: 'A new card: number, expiry and security code. Give uses this at checkout.',
    'cvv-only':
      'Paying with a saved card. The donor types only the security code.',
    edit: 'Changing a saved card. Leave the number empty to keep the saved card and change only the expiry.',
  };
  const modeSelect = byId('mode');
  const editOptions = byId('edit-options');
  const cvvOption = byId('cvv-option');
  const modeHelp = byId('mode-help');
  // Show only the settings the chosen mode uses.
  function showEditOptions() {
    editOptions.hidden = modeSelect.value !== 'edit';
    cvvOption.hidden = modeSelect.value === 'cvv-only';
    modeHelp.textContent = MODE_HELP[modeSelect.value] || '';
  }
  modeSelect.addEventListener('change', showEditOptions);
  showEditOptions();
})();
