// The one set of look rules both the helper and the card page use (EP-2343).
import { CardFieldsStyle, cssVarsFor, validateStyle } from './style';

type Data = { [key: string]: unknown };

const SYSTEM_STACK =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

const COLOR_KEYS = [
  'textColor',
  'labelColor',
  'backgroundColor',
  'inputBackgroundColor',
  'borderColor',
  'focusColor',
  'errorColor',
  'placeholderColor',
];

function only(key: string, value: unknown) {
  const input: Data = {};
  input[key] = value;
  return validateStyle(input);
}

function expectKept(key: string, value: unknown): void {
  const checked = only(key, value);
  const expected: Data = {};
  expected[key] = value;
  expect(checked.style).toEqual(expected as CardFieldsStyle);
  expect(checked.dropped).toEqual([]);
}

function expectDropped(key: string, value: unknown): void {
  const checked = only(key, value);
  expect(checked.style).toEqual({});
  expect(checked.dropped).toEqual([key]);
}

describe('card look rules', () => {
  describe('colors', () => {
    const good = [
      '#abc',
      '#ABC',
      '#a1b2c3',
      '#A1B2C3',
      'rgb(0,0,0)',
      'rgb(255,255,255)',
      'rgb( 1 , 2 , 3 )',
      'rgba(0,0,0,0)',
      'rgba(0,0,0,1)',
      'rgba(0,0,0,0.075)',
      'rgba(0,0,0,.5)',
      'rgba( 10, 20, 30, 0.2 )',
    ];
    const bad: unknown[] = [
      'red',
      'transparent',
      'currentColor',
      'inherit',
      '',
      ' #abc',
      '#abc ',
      '#ab',
      '#abcd',
      '#12345',
      '#1234567',
      '#ggg',
      'abc',
      '#fff;x',
      '#fff\n',
      'url(x)',
      'var(--a)',
      'expression(alert(1))',
      'rgb(256,0,0)',
      'rgb(0,0,999)',
      'rgb(-1,0,0)',
      'rgb(0,0)',
      'rgb(0,0,0,0)',
      'rgb(1.5,0,0)',
      'rgb(0,0,0);background:url(x)',
      'RGB(0,0,0)',
      'rgba(0,0,0)',
      'rgba(0,0,0,1.5)',
      'rgba(0,0,0,2)',
      'rgba(0,0,0,-0.5)',
      'rgba(0,0,0,50%)',
      'hsl(0,0%,0%)',
      42,
      null,
      true,
      ['#abc'],
      { toString: () => '#abc' },
    ];

    COLOR_KEYS.forEach((key) => {
      it(`${key} keeps #rgb, #rrggbb, rgb() and rgba() colors`, () => {
        good.forEach((value) => expectKept(key, value));
      });

      it(`${key} drops anything else`, () => {
        bad.forEach((value) => expectDropped(key, value));
      });
    });
  });

  // Review fix ff38ac0: only ASCII spaces and tabs inside rgb() and rgba(). A
  // browser refuses other spaces, so the value would be lost instead of Give's.
  describe('spaces inside rgb() and rgba()', () => {
    it('keeps plain spaces and tabs', () => {
      ['rgb( 1 ,\t2 , 3 )', 'rgba(\t1, 2, 3, 0.5 )'].forEach((value) =>
        expectKept('textColor', value),
      );
    });

    [
      ['a no-break space', '\u00a0'],
      ['an em space', '\u2003'],
      ['a new line', '\n'],
      ['a form feed', '\f'],
      ['a vertical tab', '\v'],
      ['a byte order mark', '\ufeff'],
    ].forEach(([name, space]) => {
      it(`drops a color with ${name} in it`, () => {
        expectDropped('textColor', 'rgb(1,' + space + '2,3)');
        expectDropped('textColor', 'rgba(1,2,3,' + space + '0.5)');
      });
    });
  });

  describe('sizes', () => {
    const ranges: [string, number, number][] = [
      ['fontSize', 12, 20],
      ['borderRadius', 0, 12],
      ['inputHeight', 28, 56],
    ];

    ranges.forEach(([key, min, max]) => {
      it(`${key} keeps whole numbers from ${min} to ${max}`, () => {
        for (let value = min; value <= max; value++) {
          expectKept(key, value);
        }
      });

      it(`${key} drops numbers outside ${min} to ${max}, fractions and anything not a number`, () => {
        [
          min - 1,
          max + 1,
          min + 0.5,
          NaN,
          Infinity,
          -Infinity,
          String(min),
          min + 'px',
          null,
          true,
          [min],
        ].forEach((value) => expectDropped(key, value));
      });
    });
  });

  describe('font', () => {
    it("keeps 'inter' and 'system' only", () => {
      expectKept('fontFamily', 'inter');
      expectKept('fontFamily', 'system');
      [
        'Inter',
        'SYSTEM',
        ' inter',
        'Comic Sans',
        'Inter, sans-serif',
        "inter'; x",
        '',
        1,
        null,
      ].forEach((value) => expectDropped('fontFamily', value));
    });
  });

  describe('what it reads', () => {
    it('gives an empty look and no warnings for anything that is not a plain object', () => {
      [undefined, null, 'color: red', 42, true, ['#abc'], () => 1].forEach(
        (input) => {
          expect(validateStyle(input)).toEqual({ style: {}, dropped: [] });
        },
      );
    });

    it('drops unknown keys and names them', () => {
      const checked = validateStyle({
        fontSize: 16,
        position: 'fixed',
        'background-image': 'url(x)',
      });
      expect(checked.style).toEqual({ fontSize: 16 });
      expect(checked.dropped.slice().sort()).toEqual([
        'background-image',
        'position',
      ]);
    });

    it('skips a known key that is undefined, without a warning', () => {
      expect(validateStyle({ fontSize: undefined, textColor: '#abc' })).toEqual(
        {
          style: { textColor: '#abc' },
          dropped: [],
        },
      );
    });

    it('names keys only, never values', () => {
      const checked = validateStyle({
        textColor: '4111111111111111',
        cardNumber: '4111111111111111',
      });
      expect(JSON.stringify(checked)).not.toContain('4111111111111111');
    });

    // Review Focus 5
    it('drops __proto__ and constructor keys and never changes Object.prototype', () => {
      const input = JSON.parse(
        '{"__proto__": {"fontSize": 16, "polluted": 1}, "constructor": {"prototype": {"polluted": 1}}, "textColor": "#abc"}',
      );
      const checked = validateStyle(input);
      expect(checked.style).toEqual({ textColor: '#abc' });
      expect(Object.getPrototypeOf(checked.style)).toBe(Object.prototype);
      expect(checked.dropped.slice().sort()).toEqual([
        '__proto__',
        'constructor',
      ]);
      expect(({} as Data).polluted).toBeUndefined();
      expect((checked.style as Data).fontSize).toBeUndefined();
    });

    it('never runs a getter, and drops the key', () => {
      const getter = jasmine.createSpy('getter').and.returnValue(16);
      const input = { textColor: '#abc' };
      Object.defineProperty(input, 'fontSize', {
        enumerable: true,
        get: getter,
      });
      const checked = validateStyle(input);
      expect(getter).not.toHaveBeenCalled();
      expect(checked.style).toEqual({ textColor: '#abc' });
      expect(checked.dropped).toEqual(['fontSize']);
    });

    it('ignores inherited and non-enumerable keys', () => {
      const input = Object.create({ fontSize: 16 }) as Data;
      Object.defineProperty(input, 'borderRadius', {
        enumerable: false,
        value: 4,
      });
      input.textColor = '#abc';
      expect(validateStyle(input)).toEqual({
        style: { textColor: '#abc' },
        dropped: [],
      });
    });

    it('builds a new object, never the one it was given', () => {
      const input = { textColor: '#abc' };
      const checked = validateStyle(input);
      expect(checked.style).not.toBe(input as CardFieldsStyle);
      input.textColor = 'red';
      expect(checked.style).toEqual({ textColor: '#abc' });
    });
  });

  describe('cssVarsFor', () => {
    it('maps every key to its --card-* property, with px on the sizes', () => {
      expect(
        cssVarsFor({
          fontFamily: 'system',
          fontSize: 18,
          textColor: '#111',
          labelColor: '#222',
          backgroundColor: '#333',
          inputBackgroundColor: '#444',
          borderColor: '#555',
          focusColor: '#666',
          errorColor: '#777',
          placeholderColor: '#888',
          borderRadius: 4,
          inputHeight: 44,
        }),
      ).toEqual([
        ['--card-font-family', SYSTEM_STACK],
        ['--card-font-size', '18px'],
        ['--card-text-color', '#111'],
        ['--card-label-color', '#222'],
        ['--card-background', '#333'],
        ['--card-input-background', '#444'],
        ['--card-border-color', '#555'],
        ['--card-focus-color', '#666'],
        ['--card-error-color', '#777'],
        ['--card-error-focus-color', '#777'],
        ['--card-placeholder-color', '#888'],
        ['--card-border-radius', '4px'],
        ['--card-input-height', '44px'],
      ]);
    });

    it("gives Inter with the system fonts behind it for 'inter'", () => {
      expect(cssVarsFor({ fontFamily: 'inter' })).toEqual([
        ['--card-font-family', 'Inter, ' + SYSTEM_STACK],
      ]);
    });

    it('sets the focused error border with the error color, so no Give red is left', () => {
      expect(cssVarsFor({ errorColor: 'rgb(1,2,3)' })).toEqual([
        ['--card-error-color', 'rgb(1,2,3)'],
        ['--card-error-focus-color', 'rgb(1,2,3)'],
      ]);
    });

    it('sets nothing for no look', () => {
      expect(cssVarsFor({})).toEqual([]);
    });

    it('checks the look again, so a bad value never becomes a property', () => {
      const bad = {
        textColor: 'red;x',
        fontSize: 99,
        fontFamily: 'Comic Sans',
        borderRadius: '4px',
        focusColor: '#abc',
        position: 'fixed',
      } as unknown as CardFieldsStyle;
      expect(cssVarsFor(bad)).toEqual([['--card-focus-color', '#abc']]);
    });

    it('sets only --card-* names with values that carry no CSS syntax', () => {
      cssVarsFor({
        fontFamily: 'inter',
        textColor: 'rgba(1, 2, 3, 0.5)',
        inputHeight: 30,
      }).forEach(([name, value]) => {
        expect(name).toMatch(/^--card-[a-z-]+$/);
        expect(value).not.toMatch(/[;{}<>\\]|url\(|var\(|expression/);
      });
    });
  });
});
