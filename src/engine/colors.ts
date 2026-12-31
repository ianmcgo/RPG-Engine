/** The colors of the game's own text boxes and menus. */
export interface Paint {
  /** Inside of the box */ box: string;
  /** Border */ edge: string;
  text: string;
  /** Names of people, headings and money */ name: string;
  /** Behind whatever is picked */ pick: string;
}
/** `menu` is only there when menus differ from text boxes. A project without colors has the usual ones. */
export interface Colors { talk: Paint; menu?: Paint }
export const USUAL: Paint = { box: '#33285c', edge: '#f0e9ff', text: '#ffffff', name: '#ffdf7a', pick: '#6a53c8' };
export const READY: [string, Paint][] = [
  ['Purple', USUAL],
  ['Blue', { box: '#1b3a7a', edge: '#e6efff', text: '#ffffff', name: '#ffe07a', pick: '#3f74d6' }],
  ['Forest', { box: '#1f4634', edge: '#e4f2d8', text: '#ffffff', name: '#ffe07a', pick: '#3c8358' }],
  ['Crimson', { box: '#5a1b2c', edge: '#ffe6d8', text: '#ffffff', name: '#ffd27a', pick: '#a83a4c' }],
  ['Black', { box: '#17171c', edge: '#d8d8e0', text: '#ffffff', name: '#ffd75e', pick: '#50505e' }],
  ['Parchment', { box: '#f0dfb8', edge: '#7a4e2c', text: '#3a2418', name: '#9a3412', pick: '#a8683a' }],
  ['White', { box: '#f7f7fb', edge: '#3d4460', text: '#23273a', name: '#a1362f', pick: '#3f5fc0' }],
  ['Pink', { box: '#fbdfe9', edge: '#a8486e', text: '#4a1c32', name: '#9c2458', pick: '#b8507c' }],
];
const PARTS = Object.keys(USUAL) as (keyof Paint)[];
export const same = (a: Paint, b: Paint) => PARTS.every(k => a[k] === b[k]);
const tidyPaint = (d: unknown): Paint => Object.fromEntries(PARTS.map(k => { const v = (d as Paint | undefined)?.[k]; return [k, typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : USUAL[k]]; })) as unknown as Paint;
/** Nothing when these are the usual colors, so that such projects stay as they were. */
export function tidyColors(d: unknown): Colors | undefined {
  if (!d || typeof d !== 'object') return; const c = d as Partial<Colors>, talk = tidyPaint(c.talk), menu = c.menu ? tidyPaint(c.menu) : undefined;
  return menu ? { talk, menu } : same(talk, USUAL) ? undefined : { talk };
}

const parts = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
export const mix = (a: string, b: string, much: number) => { const q = parts(b); return '#' + parts(a).map((v, i) => Math.round(v + (q[i] - v) * much).toString(16).padStart(2, '0')).join(''); };
export const light = (c: string) => { const [r, g, b] = parts(c).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
/** How well one color can be read on another, from 1 to 21. Writing wants 4.5, or 3 when it is large. */
export const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
export const clearest = (on: string, ...from: string[]) => from.reduce((a, b) => contrast(b, on) > contrast(a, on) ? b : a);
/** Every shade that style.css uses, worked out from the five that a person picks. */
export function shades(c: Paint): Record<string, string> {
  if (same(c, USUAL)) return {};
  const good = (b: string) => clearest(b, '#8be67a', '#17641f'), bad = (b: string) => clearest(b, '#ff9a8c', '#a01c26');
  const on = contrast(c.text, c.pick) >= 4.5 ? c.text : clearest(c.pick, c.text, '#ffffff', '#1c1433');
  return { box: c.box, edge: c.edge, rim: mix(c.box, '#000000', light(c.box) > .4 ? .7 : .45), text: c.text, name: c.name, ring: c.name, pick: c.pick, hover: mix(c.box, c.pick, .3), bright: mix(c.pick, light(on) > light(c.pick) ? '#000000' : '#ffffff', .2),
    soft: mix(c.text, c.box, .22), line: mix(c.box, c.text, .2), dim: mix(c.text, c.box, .42), good: good(c.box), bad: bad(c.box), note: c.box + 'eb',
    on, 'on-soft': mix(on, c.pick, .12), 'on-name': contrast(c.name, c.pick) >= 4.5 ? c.name : on, 'on-good': good(c.pick), 'on-bad': bad(c.pick) };
}
const NAMES = Object.keys(shades({ ...USUAL, box: '#000000' }));
/** Puts colors on a part of the page and everything in it. */
export function paintOn(e: HTMLElement, c: Paint = USUAL) { const all = shades(c); for (const k of NAMES) if (all[k]) e.style.setProperty('--w-' + k, all[k]); else e.style.removeProperty('--w-' + k); }
