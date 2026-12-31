import type { Project } from '../engine/project';
import { Colors, Paint, READY, USUAL, contrast, paintOn, same, tidyColors } from '../engine/colors';
import { el } from './dom';

export interface ColorHost { p(): Project; dlg: HTMLDialogElement; edit(fn: () => void, merge?: string): void; back(): void }
const PARTS: [keyof Paint, string][] = [['box', 'Box'], ['edge', 'Border'], ['text', 'Writing'], ['name', 'Names and headings'], ['pick', 'Picked choice']];
const called = (c: Paint) => READY.find(r => same(r[1], c))?.[0] ?? 'Your own colors';

/** A few words on the colors, for the list of everything in the project. */
export const colorsLine = (p: Project) => { const c = p.colors; return !c ? 'Purple, as usual.' : c.menu ? `Text boxes: ${called(c.talk)}. Menus: ${called(c.menu)}.` : `${called(c.talk)}, for text boxes and menus.`; };

/** Where the colors of the game's text boxes and menus are picked. */
export function colorSheet(host: ColorHost) {
  const { dlg } = host, now = (): Colors => host.p().colors ?? { talk: USUAL };
  const put = (c: Colors, merge?: string) => host.edit(() => { const p = host.p(), t = tidyColors(c); if (t) p.colors = t; else delete p.colors; }, merge);
  const again = () => { const id = document.activeElement?.id, top = dlg.scrollTop; colorSheet(host); dlg.scrollTop = top; if (id) document.getElementById(id)?.focus({ preventScroll: true }); };

  /** One set of colors. The color inputs stay in place while they change, or the phone's color picker would close. */
  function part(k: 'talk' | 'menu', example: HTMLElement) {
    const mine = () => now()[k] ?? now().talk, set = (c: Paint, merge?: string) => { put({ ...now(), [k]: c }, merge); show(); };
    const ready = READY.map(([name, c], i) => { const swatch = el('i', { 'aria-hidden': 'true', textContent: 'A' }); paintOn(swatch, c); return el('button', { type: 'button', id: `${k}-ready${i}`, onclick: () => set(c) }, swatch, name); });
    const dyes = PARTS.map(([q, text]) => { const i = el('input', { type: 'color', id: `${k}-${q}` }); i.oninput = () => set({ ...mine(), [q]: i.value }, `color-${k}-${q}`); return { q, i, row: el('label', {}, i, text) }; });
    const bad = el('p', { className: 'bad', role: 'status' });
    function show() {
      const c = mine(); paintOn(example, c); ready.forEach((b, i) => b.setAttribute('aria-pressed', String(same(READY[i][1], c)))); for (const d of dyes) if (d.i.value !== c[d.q]) d.i.value = c[d.q];
      bad.textContent = contrast(c.text, c.box) < 4.5 ? 'The writing is hard to read on this box. Make one of them lighter or darker.' : contrast(c.name, c.box) < 3 ? 'Names and headings are hard to read on this box.' : ''; bad.hidden = !bad.textContent;
    }
    show(); return [example, bad, el('div', { className: 'palettes' }, ...ready), el('div', { className: 'dyes' }, ...dyes.map(d => d.row))];
  }
  const talk = () => el('div', {}, el('b', { textContent: 'Mira' }), el('p', { textContent: 'Welcome! The old mill is just past the bridge.' }));
  const menu = () => el('div', { className: 'rows' }, el('b', { textContent: 'Items' }), el('span', { className: 'at' }, 'Potion', el('i', { textContent: '×3' })), el('span', {}, 'Hand axe', el('i', { textContent: '×1' })));
  const sampler = (...kids: HTMLElement[]) => el('div', { className: 'sampler', role: 'img', 'aria-label': 'Example' }, ...kids);
  const apart = !!now().menu, own = el('input', { type: 'checkbox', id: 'menuown', checked: apart });
  own.onchange = () => { const { talk } = now(); put(own.checked ? { talk, menu: talk } : { talk }); again(); };
  dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: 'Text box and menu colors' }),
    ...(apart ? [el('h3', { textContent: 'Text boxes' })] : []), ...part('talk', apart ? sampler(talk()) : sampler(talk(), menu())),
    el('label', { className: 'check' }, own, 'Menus have their own colors'),
    ...(apart ? [el('h3', { textContent: 'Menus' }), ...part('menu', sampler(menu()))] : []),
    el('p', { className: 'help flat', textContent: 'Text boxes are what people say, questions with choices, and short notes. Menus are the in-game menu, shops, battles and the title screen.' }),
    el('div', { className: 'end' }, el('button', { type: 'button', className: 'go', textContent: 'Done', onclick: host.back }))));
}
