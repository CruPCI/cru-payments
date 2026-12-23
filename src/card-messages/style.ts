// The look an app may pass to the card page, and the one set of rules both
// sides use to check it. A value that fails its rule is dropped, never fixed up.

export interface CardFieldsStyle {
  fontFamily?: 'inter' | 'system';
  fontSize?: number;
  textColor?: string;
  labelColor?: string;
  backgroundColor?: string;
  inputBackgroundColor?: string;
  borderColor?: string;
  focusColor?: string;
  errorColor?: string;
  placeholderColor?: string;
  borderRadius?: number;
  inputHeight?: number;
}

type StyleKey = keyof CardFieldsStyle;

// The same stack as the default --card-font-family in card-page.css.
const SYSTEM_STACK =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

const FONT_STACKS: { [name: string]: string } = {
  inter: 'Inter, ' + SYSTEM_STACK,
  system: SYSTEM_STACK,
};

const COLOR_KEYS: StyleKey[] = [
  'textColor',
  'labelColor',
  'backgroundColor',
  'inputBackgroundColor',
  'borderColor',
  'focusColor',
  'errorColor',
  'placeholderColor',
];

const PX_RANGES: { key: StyleKey; min: number; max: number }[] = [
  { key: 'fontSize', min: 12, max: 20 },
  { key: 'borderRadius', min: 0, max: 12 },
  { key: 'inputHeight', min: 28, max: 56 },
];

// Every key, in the order cssVarsFor sets them.
const STYLE_KEYS: StyleKey[] = [
  'fontFamily',
  'fontSize',
  'textColor',
  'labelColor',
  'backgroundColor',
  'inputBackgroundColor',
  'borderColor',
  'focusColor',
  'errorColor',
  'placeholderColor',
  'borderRadius',
  'inputHeight',
];

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
// Only ASCII spaces and tabs around the numbers. \s would also let through
// spaces a browser refuses (like U+00A0), and the fallback would be lost.
const RGB_COLOR =
  /^rgb\([ \t]*(\d{1,3})[ \t]*,[ \t]*(\d{1,3})[ \t]*,[ \t]*(\d{1,3})[ \t]*\)$/;
const RGBA_COLOR =
  /^rgba\([ \t]*(\d{1,3})[ \t]*,[ \t]*(\d{1,3})[ \t]*,[ \t]*(\d{1,3})[ \t]*,[ \t]*(\d*\.?\d+)[ \t]*\)$/;

function isChannel(value: string): boolean {
  return Number(value) <= 255;
}

function isColor(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  if (HEX_COLOR.test(value)) {
    return true;
  }
  const rgb = RGB_COLOR.exec(value);
  if (rgb) {
    return isChannel(rgb[1]) && isChannel(rgb[2]) && isChannel(rgb[3]);
  }
  const rgba = RGBA_COLOR.exec(value);
  if (rgba) {
    const alpha = Number(rgba[4]);
    return (
      isChannel(rgba[1]) &&
      isChannel(rgba[2]) &&
      isChannel(rgba[3]) &&
      alpha >= 0 &&
      alpha <= 1
    );
  }
  return false;
}

function isIntegerIn(value: unknown, min: number, max: number): boolean {
  return (
    typeof value === 'number' &&
    isFinite(value) &&
    Math.floor(value) === value &&
    value >= min &&
    value <= max
  );
}

function isValid(key: StyleKey, value: unknown): boolean {
  if (key === 'fontFamily') {
    return value === 'inter' || value === 'system';
  }
  if (COLOR_KEYS.indexOf(key) !== -1) {
    return isColor(value);
  }
  for (const range of PX_RANGES) {
    if (range.key === key) {
      return isIntegerIn(value, range.min, range.max);
    }
  }
  return false;
}

// Builds a new style from known keys only. Reads own enumerable data
// properties only, so getters never run and __proto__ or constructor are
// dropped like any other unknown key. `dropped` holds key names, never values.
export function validateStyle(input: unknown): {
  style: CardFieldsStyle;
  dropped: string[];
} {
  const style: CardFieldsStyle = {};
  const dropped: string[] = [];
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { style, dropped };
  }
  for (const key of Object.keys(input)) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    const known = STYLE_KEYS.indexOf(key as StyleKey) !== -1;
    if (!descriptor || !('value' in descriptor)) {
      dropped.push(key);
      continue;
    }
    const value: unknown = descriptor.value;
    if (known && value === undefined) {
      // An unset optional key, not a bad value.
      continue;
    }
    if (known && isValid(key as StyleKey, value)) {
      (style as { [key: string]: unknown })[key] = value;
    } else {
      dropped.push(key);
    }
  }
  return { style, dropped };
}

// The --card-* custom properties (from card-page.css) for a style.
// Checks the style again first, so only values that pass the rules are set.
export function cssVarsFor(input: CardFieldsStyle): Array<[string, string]> {
  const style = validateStyle(input).style;
  const vars: Array<[string, string]> = [];
  const px = (value: number) => value + 'px';
  if (style.fontFamily === 'inter' || style.fontFamily === 'system') {
    vars.push(['--card-font-family', FONT_STACKS[style.fontFamily]]);
  }
  if (style.fontSize !== undefined) {
    vars.push(['--card-font-size', px(style.fontSize)]);
  }
  const colors: [StyleKey, string][] = [
    ['textColor', '--card-text-color'],
    ['labelColor', '--card-label-color'],
    ['backgroundColor', '--card-background'],
    ['inputBackgroundColor', '--card-input-background'],
    ['borderColor', '--card-border-color'],
    ['focusColor', '--card-focus-color'],
    ['errorColor', '--card-error-color'],
  ];
  for (const [key, name] of colors) {
    const value = style[key];
    if (typeof value === 'string') {
      vars.push([name, value]);
    }
  }
  if (typeof style.errorColor === 'string') {
    vars.push(['--card-error-focus-color', style.errorColor]);
  }
  if (typeof style.placeholderColor === 'string') {
    vars.push(['--card-placeholder-color', style.placeholderColor]);
  }
  if (style.borderRadius !== undefined) {
    vars.push(['--card-border-radius', px(style.borderRadius)]);
  }
  if (style.inputHeight !== undefined) {
    vars.push(['--card-input-height', px(style.inputHeight)]);
  }
  return vars;
}
