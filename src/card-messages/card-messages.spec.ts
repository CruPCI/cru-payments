// The message contract both sides share (EP-2343): version, error texts and the
// TSYS reason code check (criterion 20).
import {
  ERROR_MESSAGES,
  readTsysCode,
  tsysCodeFromError,
  validateStyle,
  VERSION,
} from './card-messages';
import { validateStyle as validateStyleFromFile } from './style';

const VISA = '4111111111111111';

describe('card message contract', () => {
  it('is version 1', () => {
    expect(VERSION).toBe(1);
  });

  it('has one fixed English sentence per error code, with no data in any', () => {
    expect(Object.keys(ERROR_MESSAGES).sort()).toEqual([
      'bad-init',
      'busy',
      'destroyed',
      'invalid',
      'not-ready',
      'not-started',
      'reloaded',
      'timeout',
      'tokenize-failed',
    ]);
    Object.keys(ERROR_MESSAGES).forEach((code) => {
      const message = (ERROR_MESSAGES as { [code: string]: string })[code];
      expect(message).toMatch(/^[A-Z][^0-9{}]*\.$/);
    });
  });

  it('re-exports the one style validator', () => {
    expect(validateStyle).toBe(validateStyleFromFile);
  });

  describe('readTsysCode', () => {
    it('keeps TSEPERR followed by 1 to 6 digits', () => {
      ['TSEPERR1', 'TSEPERR911', 'TSEPERR123456'].forEach((code) =>
        expect(readTsysCode(code)).toBe(code),
      );
    });

    it('drops anything else, including arrays and objects that print as a code', () => {
      [
        'TSEPERR',
        'TSEPERR1234567',
        'TSEPERR' + VISA,
        'TSEPERR911 ' + VISA,
        'TSEPERR911\n',
        '\nTSEPERR911',
        ' TSEPERR911',
        'TSEPERR911x',
        'tseperr911',
        'A0000',
        VISA,
        '',
        ['TSEPERR911'],
        { toString: () => 'TSEPERR911' },
        911,
        null,
        undefined,
        true,
      ].forEach((value) => expect(readTsysCode(value)).toBeUndefined());
    });
  });

  describe('tsysCodeFromError', () => {
    it('reads data.responseCode from a TSYS error', () => {
      expect(
        tsysCodeFromError({
          message: 'TSYS load error',
          data: {
            responseCode: 'TSEPERR911',
            status: 'FAIL',
            message: 'Authentication Failed',
          },
        }),
      ).toBe('TSEPERR911');
    });

    it('finds nothing anywhere else', () => {
      [
        undefined,
        null,
        'TSEPERR911',
        'Credit card details invalid',
        { responseCode: 'TSEPERR911' },
        { message: 'TSEPERR911' },
        { data: 'TSEPERR911' },
        { data: null },
        { data: ['TSEPERR911'] },
        { data: { responseCode: ['TSEPERR911'] } },
        { data: { responseCode: 'A0000' } },
        { data: { responseCode: 'TSEPERR911 ' + VISA } },
        { data: { code: 'TSEPERR911' } },
        {
          data: {
            status: 500,
            statusText: 'x',
            body: '{"responseCode":"TSEPERR911"}',
          },
        },
      ].forEach((error) => expect(tsysCodeFromError(error)).toBeUndefined());
    });

    it('never runs a getter other than data and responseCode', () => {
      const message = jasmine.createSpy('message getter');
      const error = { data: { responseCode: 'TSEPERR911' } };
      Object.defineProperty(error, 'message', { get: message });
      Object.defineProperty(error.data, 'body', { get: message });
      expect(tsysCodeFromError(error)).toBe('TSEPERR911');
      expect(message).not.toHaveBeenCalled();
    });
  });
});
