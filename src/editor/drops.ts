import type { Project } from '../engine/project';
import { Drops, noDrops, odd } from '../engine/foes';
import { MOST } from '../engine/items';
import { el, iconButton } from './dom';

export interface DropHost { p(): Project; edit(fn: () => void, merge?: string): void }
/** The money and the items that a monster or a group leaves behind, each with a chance of its own. `get` gives what there is now, `put` keeps something new when there was nothing yet. */
export function dropBox(host: DropHost, get: () => Drops | undefined, put: (d: Drops) => void, key: string, changed?: () => void): HTMLElement {
  const box = el('div', { className: 'drops' }), P = () => host.p(), name = (id: number) => P().items.find(i => i.id === id)?.name ?? 'Deleted item';
  const set = (fn: (d: Drops) => void, merge?: string) => { host.edit(() => { let d = get(); if (!d) put(d = noDrops()); fn(d); }, merge && key + merge); changed?.(); };
  const count = (label: string, about: string, value: number, low: number, high: number, fn: (n: number) => void) => { const i = el('input', { type: 'number', min: String(low), max: String(high), inputMode: 'numeric', value: String(value) }); i.setAttribute('aria-label', about); i.oninput = () => { const n = Math.round(Number(i.value || low)); if (Number.isFinite(n)) fn(Math.max(low, Math.min(high, n))); }; return el('label', {}, label, i); };
  const chance = (about: string, value: number, fn: (n: number) => void) => { const i = el('input', { type: 'number', min: '0', max: '100', step: 'any', inputMode: 'decimal', value: String(value) }); i.setAttribute('aria-label', `Chance of ${about}, in percent`); i.oninput = () => fn(odd(i.value) ?? 0); return el('label', {}, 'Chance, %', i); };
  const paint = () => {
    const d = get() ?? noDrops(), add = el('select', { 'aria-label': 'Add an item to leave behind' }, el('option', { value: '', textContent: d.loot.length ? 'Add another item…' : 'Add an item…' }), ...P().items.map(i => el('option', { value: String(i.id), textContent: i.name })));
    add.onchange = () => { const item = Number(add.value); if (item) { set(q => { q.loot.push({ item, n: 1, odds: 100 }); }); paint(); } };
    box.replaceChildren(el('div', { className: 'loot' }, el('b', { textContent: 'Coins' }), count('How many', 'Coins', d.coins, 0, 99999, n => set(q => { q.coins = n; }, 'c')), chance('coins', d.often, n => set(q => { q.often = n; }, 'o'))),
      ...d.loot.map((l, i) => el('div', { className: 'loot' }, el('b', { textContent: name(l.item) }), iconButton(`Take out ${name(l.item)}`, 'M6 6l12 12M18 6L6 18', () => { set(q => { q.loot.splice(i, 1); }); paint(); }), count('How many', `How many of ${name(l.item)}`, l.n, 1, MOST, n => set(q => { q.loot[i].n = n; }, 'n' + i)), chance(name(l.item), l.odds, n => set(q => { q.loot[i].odds = n; }, 'l' + i)))), ...(P().items.length ? [add] : []));
  };
  paint(); return box;
}
/** The same for a whole group, folded away under a line that says what is in it. */
export function groupDrops(host: DropHost, get: () => Drops | undefined, put: (d: Drops) => void, key: string): HTMLElement {
  const line = el('summary'), tell = () => {
    const d = get(), all = d ? [...(d.coins ? [`${d.coins} coins ${d.often}%`] : []), ...d.loot.map(l => `${host.p().items.find(i => i.id === l.item)?.name ?? 'Deleted item'}${l.n > 1 ? ` ×${l.n}` : ''} ${l.odds}%`)] : []; line.textContent = `Extra for beating the group: ${all.join(', ') || 'nothing'}`;
  }; tell();
  return el('details', { className: 'extra' }, line, el('p', { className: 'help flat', textContent: 'Rolled once when the whole group is beaten, on top of what each monster leaves behind.' }), dropBox(host, get, put, key, tell));
}
