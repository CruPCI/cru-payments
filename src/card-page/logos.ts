// Simple inline SVG brand logos. The CSP has no img-src, so they are built in the DOM.
// Shapes only, no text: each logo names its brand through its <title>.
const SVG_NS = 'http://www.w3.org/2000/svg';
const WIDTH = 40;
const HEIGHT = 26;

type Shape = [string, { [attribute: string]: string }];

const CARD_BACKGROUND: Shape = [
  'rect',
  { width: '40', height: '26', rx: '3', fill: '#fff', stroke: '#d9d9d9' },
];

// Keys are exactly what card.info.type returns.
const SHAPES: { [brand: string]: Shape[] } = {
  Visa: [
    ['rect', { width: '40', height: '26', rx: '3', fill: '#1a1f71' }],
    ['rect', { y: '19', width: '40', height: '4', fill: '#f7b600' }],
    ['rect', { y: '3', width: '40', height: '4', fill: '#fff' }],
  ],
  MasterCard: [
    CARD_BACKGROUND,
    ['circle', { cx: '15', cy: '13', r: '8', fill: '#eb001b' }],
    ['circle', { cx: '25', cy: '13', r: '8', fill: '#f79e1b' }],
    [
      'path',
      { d: 'M20 6.75a8 8 0 0 1 0 12.5a8 8 0 0 1 0-12.5z', fill: '#ff5f00' },
    ],
  ],
  'American Express': [
    ['rect', { width: '40', height: '26', rx: '3', fill: '#2e77bc' }],
    [
      'rect',
      { x: '7', y: '8', width: '26', height: '10', rx: '1', fill: '#fff' },
    ],
    ['rect', { x: '9', y: '10', width: '22', height: '6', fill: '#2e77bc' }],
  ],
  Discover: [
    CARD_BACKGROUND,
    ['circle', { cx: '24', cy: '13', r: '5', fill: '#ff6000' }],
    [
      'path',
      { d: 'M12 26h25a3 3 0 0 0 3-3v-8a40 40 0 0 1-28 11z', fill: '#ff6000' },
    ],
  ],
  'Diners Club': [
    CARD_BACKGROUND,
    ['circle', { cx: '20', cy: '13', r: '9', fill: '#0079be' }],
    ['circle', { cx: '20', cy: '13', r: '6.5', fill: '#fff' }],
    ['rect', { x: '19', y: '6.5', width: '2', height: '13', fill: '#0079be' }],
  ],
};

export function brandLogo(doc: Document, brand: string): SVGSVGElement | null {
  if (!Object.prototype.hasOwnProperty.call(SHAPES, brand)) {
    return null;
  }
  const svg = doc.createElementNS(SVG_NS, 'svg') as SVGSVGElement;
  svg.setAttribute('class', 'card-brand-logo');
  svg.setAttribute('role', 'img');
  svg.setAttribute('width', String(WIDTH));
  svg.setAttribute('height', String(HEIGHT));
  svg.setAttribute('viewBox', '0 0 ' + WIDTH + ' ' + HEIGHT);
  svg.setAttribute('focusable', 'false');

  const title = doc.createElementNS(SVG_NS, 'title');
  title.textContent = brand;
  svg.appendChild(title);

  SHAPES[brand].forEach(([tag, attributes]) => {
    const shape = doc.createElementNS(SVG_NS, tag);
    Object.keys(attributes).forEach((name) => {
      shape.setAttribute(name, attributes[name]);
    });
    svg.appendChild(shape);
  });
  return svg;
}
