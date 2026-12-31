import { clearest, contrast, light, mix } from '../engine/colors';
import { el } from './dom';
import { read, write } from './updates';

/** The colors of the editor itself. A person picks these four and the rest is worked out. */
interface Skin { back: string; box: string; text: string; button: string }
const KEY = 'tile-rpg-maker-skin';
const PARTS: [keyof Skin, string][] = [['box', 'Boxes'], ['text', 'Writing'], ['button', 'Buttons'], ['back', 'Background']];
const LIGHT: Skin = { back: '#e3dfec', box: '#f4f2f8', text: '#251c36', button: '#5a45b0' }, DARK: Skin = { back: '#211b2e', box: '#2c253c', text: '#f1edf8', button: '#8b75e6' };
/** The usual colors are none at all: style.css then follows the device's light or dark mode. */
const READY: [string, Skin | null][] = [
  ['Usual', null], ['Light', LIGHT], ['Dark', DARK],
  ['Gray', { back: '#1f2023', box: '#2b2d31', text: '#eceef2', button: '#7f9cf5' }],
  ['Black', { back: '#000000', box: '#121214', text: '#f2f2f5', button: '#ffcf5a' }],
  ['Blue', { back: '#10203d', box: '#182d54', text: '#eaf1ff', button: '#6db1ff' }],
  ['Forest', { back: '#14261d', box: '#1d3529', text: '#e9f5ec', button: '#79cf8d' }],
  ['Crimson', { back: '#2a1016', box: '#3b1820', text: '#ffeceb', button: '#ff8f8a' }],
  ['Parchment', { back: '#e2cfa3', box: '#f3e6c6', text: '#3a2418', button: '#8a4a1f' }],
  ['White', { back: '#e6e8ee', box: '#ffffff', text: '#1d2230', button: '#2f5bd0' }],
];
const same = (a: Skin | null, b: Skin | null) => a === b || !!a && !!b && PARTS.every(([k]) => a[k] === b[k]);

function remembered(): Skin | null {
  try { const d = JSON.parse(read(() => localStorage, KEY) ?? 'null'); return d && PARTS.every(([k]) => /^#[0-9a-f]{6}$/i.test(d[k])) ? { back: d.back, box: d.box, text: d.text, button: d.button } : null; } catch { return null; }
}
/** Moves a color towards another until it can be read on a third, or as far as it goes. */
const until = (c: string, to: string, on: string, want: number) => { for (let i = 0; i < 10; i++) { const m = mix(c, to, i / 10); if (contrast(m, on) >= want) return m; } return to; };
function shades(s: Skin): Record<string, string> {
  const bright = light(s.box) > .18, onBack = contrast(s.text, s.back) >= 4.5 ? s.text : clearest(s.back, '#ffffff', '#000000');
  const step = mix(s.box, s.text, .07);
  return { bg: s.back, panel: s.box, ink: s.text, go: s.button, onGo: clearest(s.button, '#ffffff', '#14101f'), onBack,
    line: mix(s.box, s.text, .24), soft: until(mix(s.text, s.box, .3), s.text, step, 4.5), softBack: until(mix(onBack, s.back, .3), onBack, s.back, 4.5),
    link: until(s.button, s.text, step, 4.5), pick: until(mix(s.box, s.button, .32), s.box, s.text, 4.5), field: mix(s.box, bright ? '#ffffff' : '#000000', bright ? .65 : .3), step, well: mix(s.back, '#000000', bright ? .06 : .2) };
}
const NAMES = Object.keys(shades(LIGHT));

/** Puts the colors this browser remembers on the editor. Shared games never come here. */
export function skin(host: { dlg: HTMLDialogElement; close(): void }) {
  let now = remembered(); const root = document.documentElement;
  function wear() {
    const all = now && shades(now); for (const k of NAMES) if (all) root.style.setProperty('--' + k, all[k]); else root.style.removeProperty('--' + k);
    // Scroll bars, lists and the warning colors come in a light and a dark kind.
    root.style.colorScheme = now ? light(now.box) > .18 ? 'light' : 'dark' : '';
  }
  wear();
  function sheet() {
    /** What the color inputs start from while the usual colors are on. */
    const usual = () => { const t = root.dataset.theme; return t === 'dark' || t !== 'light' && matchMedia('(prefers-color-scheme:dark)').matches ? DARK : LIGHT; }, shown = () => now ?? usual();
    const set = (s: Skin | null) => { now = s; write(() => localStorage, KEY, JSON.stringify(s)); wear(); show(); };
    const ready = READY.map(([name, s], i) => { const c = s ?? usual(); return el('button', { type: 'button', id: `skin${i}`, onclick: () => set(s) }, el('i', { className: 'skin', 'aria-hidden': 'true', textContent: 'A', style: `background:${c.box};color:${c.text};border-color:${c.button}` }), name); });
    const dyes = PARTS.map(([k, text]) => { const i = el('input', { type: 'color', id: `skin-${k}` }); i.oninput = () => set({ ...shown(), [k]: i.value }); return { k, i, row: el('label', {}, i, text) }; });
    // In colors of its own, so that it can always be read.
    const bad = el('div', { className: 'unread', role: 'status' }, el('span', { textContent: 'The writing is hard to read on these boxes.' }), el('button', { type: 'button', id: 'readable', textContent: 'Fix the writing', onclick: () => set({ ...shown(), text: clearest(shown().box, '#ffffff', '#000000') }) }));
    function show() {
      const c = shown(); ready.forEach((b, i) => b.setAttribute('aria-pressed', String(same(READY[i][1], now)))); for (const d of dyes) if (d.i.value !== c[d.k]) d.i.value = c[d.k];
      bad.hidden = contrast(c.text, c.box) >= 4.5;
    }
    show();
    host.dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: 'Editor colors' }), bad, el('div', { className: 'palettes' }, ...ready), el('div', { className: 'dyes' }, ...dyes.map(d => d.row)),
      el('p', { className: 'help flat', textContent: 'Only for the editor, and remembered in this browser. Usual follows your device’s light or dark mode. For the boxes inside your game, tap the map name, then Edit colors.' }),
      el('div', { className: 'end' }, el('button', { type: 'button', className: 'go', textContent: 'Done', onclick: host.close }))));
    if (!host.dlg.open) host.dlg.showModal(); host.dlg.scrollTop = 0;
  }
  return { sheet };
}
