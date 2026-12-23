// Dev-only (EP-2342): plays the app around the card page so a developer can try every mode by hand.
// Runs in the browser on https://localhost.cru.org:3001. Use test card numbers only.
// EP-2343: it uses the real cardFields helper from the built cru-payments.js, so the log shows
// the helper's events, not the raw messages. The helper hides those, and this page adds no hook to see them.
/* global window, document */
(function () {
  'use strict';

  const MANIFEST_URL = 'https://give-stage2.cru.org/cortex/tsys/manifest';

  const byId = (id) => document.getElementById(id);
  const log = byId('log');
  const holder = byId('card-frame-holder');
  const tokenizeButton = byId('tokenize');
  const removeButton = byId('remove');
  byId('savedYear').value = String(new Date().getFullYear() + 1);

  // The mounted card fields, or null. Holds no card data.
  let fields = null;
  // Counts Start clicks, so a slow manifest request from an older click mounts nothing.
  let starts = 0;

  const FROM = {
    app: 'Test page',
    helper: 'cardFields',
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
    'not-started': 'The card page did not say it was ready in time',
    timeout: 'No token: the card page took too long to answer',
    busy: 'No token: the card page is still working on an earlier request',
    reloaded: 'No token: the card page reloaded before it answered',
    destroyed: 'No token: the card fields were removed',
    'not-ready': 'No token: the card page is not ready yet',
  };

  // One plain sentence per row, so the log reads at a glance.
  function summarize(type, data) {
    switch (type) {
      case 'started':
        return (
          'Started: ' +
          [
            MODES[data.mode] || data.mode,
            LANGUAGES[data.language] || data.language,
            data.cvv ? 'security code box on' : 'security code box off',
          ]
            .concat(data.numberLocked ? ['card number locked'] : [])
            .join(', ')
        );
      case 'ready':
        return 'Ready';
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
        return 'Asked for a token';
      case 'result':
        if (data.unchanged) {
          return 'Saved card kept, expiry sent';
        }
        if (data.tsepToken) {
          return (
            'Got a token' +
            (data.maskedCardNumber ? ' for ' + data.maskedCardNumber : '')
          );
        }
        return 'Got the security code, no token';
      case 'error':
        return (
          (ERRORS[data.code] ||
            (data.code ? 'Error: ' + data.code : 'Error with no code')) +
          (data.tsysCode ? ' (TSYS code ' + data.tsysCode + ')' : '')
        );
      case 'removed':
        return 'Removed the card page';
      default:
        return data.note || JSON.stringify(data);
    }
  }

  function tone(type, data) {
    if (type === 'result') {
      return 'ok';
    }
    if (type === 'error' || (data && data.problem)) {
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

  function write(direction, type, data) {
    const row = document.createElement('li');
    row.className = [direction, tone(type, data)].filter(Boolean).join(' ');
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.appendChild(cell('time', new Date().toLocaleTimeString()));
    summary.appendChild(cell('dir', FROM[direction]));
    summary.appendChild(cell('summary', summarize(type, data)));
    summary.appendChild(cell('type', type));
    const full = document.createElement('pre');
    full.textContent = JSON.stringify(data, null, 2);
    details.appendChild(summary);
    details.appendChild(full);
    row.appendChild(details);
    log.insertBefore(row, log.firstChild);
  }

  function note(text, problem) {
    write(
      'app',
      'note',
      problem ? { note: text, problem: true } : { note: text },
    );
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

  function readOptions() {
    const options = {
      env: 'local',
      mode: byId('mode').value,
      language: byId('language').value,
      cvv: byId('mode').value === 'cvv-only' || byId('cvv').checked,
    };
    if (options.mode === 'edit') {
      options.numberLocked = byId('numberLocked').checked;
      options.savedCard = {
        lastFour: byId('lastFour').value,
        expiryMonth: byId('savedMonth').value,
        expiryYear: byId('savedYear').value,
      };
    }
    return options;
  }

  // The TSYS setup info, or {} when it can't be had. cvv-only and locked edit don't need it.
  function fetchManifest() {
    return window
      .fetch(MANIFEST_URL)
      .then((response) => {
        if (!response.ok) {
          throw new Error('manifest request failed: ' + response.status);
        }
        return response.json();
      })
      .then((body) => ({
        deviceId: body && body.deviceId,
        manifest: body && body.manifest,
      }))
      .catch((err) => {
        note(
          'Could not get the TSYS setup info: ' + String(err && err.message),
          true,
        );
        return {};
      });
  }

  function remove() {
    if (!fields) {
      return;
    }
    fields.destroy();
    fields = null;
    tokenizeButton.disabled = true;
    removeButton.disabled = true;
    write('app', 'removed', {});
  }

  function mount(options) {
    const helper = window.cruPayments && window.cruPayments.cardFields;
    if (!helper) {
      note('cru-payments.js did not load. Run yarn build, then reload.', true);
      return;
    }
    let mounted;
    try {
      mounted = helper.mount('#card-frame-holder', options);
    } catch (err) {
      note('Could not start: ' + String(err && err.message), true);
      return;
    }
    fields = mounted;
    mounted.on('ready', () => write('helper', 'ready', {}));
    mounted.on('change', (change) =>
      write('helper', 'change', {
        valid: change.valid,
        brand: change.brand,
        errors: change.errors,
      }),
    );
    mounted.on('error', (error) => write('helper', 'error', error));
    tokenizeButton.disabled = false;
    removeButton.disabled = false;
    const shown = {
      env: options.env,
      mode: options.mode,
      language: options.language,
      cvv: options.cvv,
    };
    if (options.mode === 'edit') {
      shown.numberLocked = options.numberLocked;
    }
    if (mounted.warnings && mounted.warnings.length) {
      shown.warnings = mounted.warnings.slice();
    }
    write('app', 'started', shown);
  }

  byId('start').addEventListener('click', () => {
    remove();
    holder.textContent = '';
    const start = ++starts;
    const options = readOptions();
    fetchManifest().then((setup) => {
      if (start !== starts) {
        return;
      }
      if (setup.deviceId !== undefined) {
        options.deviceId = setup.deviceId;
      }
      if (setup.manifest !== undefined) {
        options.manifest = setup.manifest;
      }
      mount(options);
    });
  });

  tokenizeButton.addEventListener('click', () => {
    if (!fields) {
      return;
    }
    write('app', 'tokenize', {});
    fields.tokenize().then(
      (result) => write('helper', 'result', redactCardData(result)),
      (error) => write('helper', 'error', error),
    );
  });

  removeButton.addEventListener('click', remove);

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
