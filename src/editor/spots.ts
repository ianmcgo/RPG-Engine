import type { Project } from '../engine/project';
import { MOST_SPOTS, Spot, SpotKind } from '../engine/items';
import { el, iconButton } from './dom';

export interface SpotHost { p(): Project; dlg: HTMLDialogElement; edit(fn: () => void, merge?: string): void; back(): void }

const KINDS: [SpotKind, string][] = [['weapon', 'Weapons'], ['armor', 'Armor'], ['other', 'Anything else']];
/** Nobody starts with two things in one spot: the first stays on and the rest goes in the bag. */
export function oneEach(p: Project) {
  for (const { kit } of [p.hero, ...p.friends]) {
    const full = new Set<string>();
    kit.wears = kit.wears.filter(id => {
      const i = p.items.find(q => q.id === id); if (i?.kind !== 'gear') return true; if (!full.has(i.slot)) { full.add(i.slot); return true; }
      const h = kit.has.find(q => q[0] === id); if (h) h[1]++; else kit.has.push([id, 1]); return false;
    });
  }
}
/** What sat in a spot moves to another one, and the spot goes. */
export function dropSpot(p: Project, id: string, to: string) {
  const arms = p.spots.find(s => s.id === to)?.kind === 'weapon';
  for (const i of p.items) if (i.slot === id) { i.slot = to; if (!arms) { delete i.effect; delete i.odds; } }
  p.spots = p.spots.filter(s => s.id !== id); oneEach(p);
}
/** Never one that was there before, because saved games hold them. */
const newId = () => 'spot-' + Math.random().toString(36).slice(2, 10);

/** The places where equipment can be worn: names, order, new ones and fewer. `leaving` is the one about to go. */
export function spotSheet(host: SpotHost, leaving = '', focus = '') {
  const { dlg } = host, p = host.p(), top = dlg.querySelector('#spots') ? dlg.scrollTop : 0, again = (id = '', f = '') => spotSheet(host, id, f);
  const get = (id: string) => host.p().spots.find(s => s.id === id), help = (textContent: string) => el('p', { className: 'help flat', textContent });
  const row = (s: Spot, n: number) => {
    const there = p.items.filter(i => i.kind === 'gear' && i.slot === s.id), count = there.length === 1 ? '1 item goes here' : `${there.length} items go here`, others = p.spots.filter(o => o.id !== s.id);
    const name = el('input', { type: 'text', id: 'at-' + s.id, value: s.name, maxLength: 20, 'aria-label': 'Name of the spot' }); name.oninput = () => { host.edit(() => { const q = get(s.id); if (q) q.name = name.value.trim() || 'Spot'; }, 'spot' + s.id); for (const b of [up, away]) b.title = b.ariaLabel = `${b === up ? 'Move' : 'Remove'} ${get(s.id)!.name}${b === up ? ' up' : ''}`; };
    const up = iconButton(`Move ${s.name} up`, 'M12 19V5M6 11l6-6 6 6', () => { host.edit(() => { const l = [...host.p().spots]; [l[n - 1], l[n]] = [l[n], l[n - 1]]; host.p().spots = l; }); again(); });
    const away = iconButton(`Remove ${s.name}`, 'M6 6l12 12M18 6L6 18', () => { if (there.length) again(s.id, 'spotto'); else go(others[0].id); });
    const kind = el('select', { 'aria-label': `What ${s.name} is for` }, ...KINDS.map(([k, t]) => el('option', { value: k, textContent: t, selected: k === s.kind })));
    kind.onchange = () => { host.edit(() => { const q = get(s.id)!; q.kind = kind.value as SpotKind; if (q.kind !== 'weapon') for (const i of host.p().items) if (i.slot === s.id) { delete i.effect; delete i.odds; } }); again(); };
    const go = (to: string) => { host.edit(() => dropSpot(host.p(), s.id, to)); again(); };
    const to = el('select', { id: 'spotto' }, ...others.map(o => el('option', { value: o.id, textContent: o.name })));
    return el('div', { className: 'spot' }, el('div', { className: 'answer' }, name,
      ...(n ? [up] : []), ...(others.length ? [away] : [])),
      ...(leaving === s.id && others.length ? [el('label', {}, `${count}. Move ${there.length === 1 ? 'it' : 'them'} to`, to), el('div', { className: 'row' }, el('button', { type: 'button', className: 'soft bad', textContent: `Remove ${s.name}`, onclick: () => go(to.value) }), el('button', { type: 'button', className: 'soft', textContent: 'Keep it', onclick: () => again() }))]
        : [el('label', {}, 'For', kind), help(there.length ? `${count}.` : 'Nothing goes here yet.')]));
  };
  dlg.replaceChildren(el('div', { className: 'sheet', id: 'spots' }, el('h2', { textContent: 'Equipment spots' }), help('Where the player and the party can wear things. The Equip page of the in-game menu shows them in this order, and every item you can wear goes in one of them.'),
    ...p.spots.map(row), help('Weapons can give monsters an effect when they hit, like poison. Making a spot something else takes those effects off its items. Armor is what the step “Destroy armor” destroys.'),
    el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft', textContent: 'New spot', disabled: p.spots.length >= MOST_SPOTS, onclick: () => { const id = newId(); host.edit(() => { host.p().spots = [...host.p().spots, { id, name: 'New spot', kind: 'armor' }]; }); again('', 'at-' + id); } }), el('button', { type: 'button', className: 'go', textContent: 'Done', onclick: host.back }))));
  dlg.scrollTop = top; const f = focus && document.getElementById(focus); if (f) { f.focus(); if (f instanceof HTMLInputElement) f.select(); f.scrollIntoView({ block: 'center' }); }
}
