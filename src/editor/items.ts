import type { Project } from '../engine/project';
import { Item, Kit, acts, resale, STATS, STAT_NAMES, Spot, Stat, newItem, spotName, grown, MOST, TOP } from '../engine/items';
import { ICON_NAMES } from '../starter/icons';
import { listed } from '../engine/effects';
import { el, iconButton } from './dom';
import type { EffectScreens } from './effects';
import type { picScreens } from './pics';
import { oneEach, spotSheet } from './spots';
import { rated } from '../engine/classes';
import type { ClassScreens } from './classes';
import { weightBox } from './bag';

export interface ItemHost { p(): Project; dlg: HTMLDialogElement; edit(fn: () => void, merge?: string): void; icon(n: number): HTMLElement; back(): void; redraw(): void; effects: EffectScreens; classes: ClassScreens; pics: ReturnType<typeof picScreens>; /** Shows what happens when an item is used, in the Events panel */ steps(id: number): void }
const X = 'M6 6l12 12M18 6L6 18';
/** What an item does, in a few words. */
const ran = (i: Item) => acts(i) && 'something happens';
export const short = (i: Item, spots: Spot[]) => i.kind === 'key' ? ['Key item', ran(i)].filter(Boolean).join(', ') : i.kind === 'use' ? [i.hp && `${i.hp} HP`, i.mp && `${i.mp} MP`, i.raises && 'gets someone up', ran(i)].filter(Boolean).join(', ') || 'Does nothing yet' : [spotName(spots, i.slot), ...STATS.filter(s => i.adds[s]).map(s => `${STAT_NAMES[s]} ${i.adds[s]! > 0 ? '+' : ''}${i.adds[s]}`)].join(', ');
export function itemScreens(host: ItemHost) {
  const { dlg } = host, get = (id: number) => host.p().items.find(i => i.id === id);
  const sheet = (...kids: Node[]) => { dlg.replaceChildren(el('div', { className: 'sheet' }, ...kids)); dlg.scrollTop = 0; };
  const number = (label: string, value: number, min: number, max: number, put: (n: number) => void, merge: string) => { const i = el('input', { type: 'number', value: String(value), min: String(min), max: String(max), inputMode: min < 0 ? 'text' : 'numeric' }); i.oninput = () => { const n = Math.round(Number(i.value || 0)); if (Number.isFinite(n)) host.edit(() => put(Math.max(min, Math.min(max, n))), merge); }; return el('label', {}, label, i); };
  function add() { const id = Math.max(0, ...host.p().items.map(i => i.id)) + 1; host.edit(() => { host.p().items.push(newItem(id, 'New item', { price: 10, slot: host.p().spots[0].id })); }); return id; }

  function list() {
    sheet(el('h2', { textContent: 'Items' }), el('div', { className: 'kinds' }, ...host.p().items.map(i => el('button', { type: 'button', className: 'soft item', onclick: () => detail(i.id, list) }, host.icon(i.icon), el('b', { textContent: i.name }), el('span', { textContent: [i.kind === 'use' && !i.hp && !i.mp && !i.raises && !acts(i) && i.cures ? '' : short(i, host.p().spots), i.kind === 'gear' && i.cures ? `keeps off ${i.cures.length === 1 ? '1 effect' : `${i.cures.length} effects`}` : host.effects.brief(i)].filter(Boolean).join(', ') })))),
      ...(host.p().items.length ? [] : [el('p', { className: 'help flat', textContent: 'Potions, swords, keys and anything else the player can carry.' })]),
      el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft', textContent: 'Back', onclick: host.back }), el('button', { type: 'button', className: 'go', textContent: 'New item', onclick: () => detail(add(), list, true) })));
  }
  /** `done` is where to go afterwards. */
  function detail(id: number, done: () => void, fresh = false) {
    const i = get(id); if (!i) { done(); return; } const key = `item${id}`, set = (fn: (i: Item) => void, m?: string) => host.edit(() => { const q = get(id); if (q) fn(q); }, m && key + m);
    const name = el('input', { type: 'text', id: 'iname', value: i.name, maxLength: 40 }); name.oninput = () => set(q => { q.name = name.value.trim() || 'Item'; }, 'n');
    const about = el('input', { type: 'text', value: i.about, maxLength: 200, placeholder: 'Shown in the menu' }); about.oninput = () => set(q => { q.about = about.value; }, 'a');
    const again = () => { const t = dlg.scrollTop; detail(id, done); dlg.scrollTop = t; };
    const up = el('input', { type: 'checkbox', checked: !!i.raises }); up.onchange = () => set(q => { if (up.checked) q.raises = true; else delete q.raises; }); const raises = el('label', { className: 'check' }, up, 'Gets someone back up who fell in a battle');
    const half = el('p', { className: 'help flat' }), pays = () => { const q = get(id)!, n = resale(q); half.textContent = q.kind === 'key' ? 'Key items can be bought in a shop, but never sold.' : n ? `Shops buy it back for ${n}.` : 'At 0 a shop gives it away, and nobody buys it back.'; }; pays();
    const kinds: [Item['kind'], string][] = [['use', 'Use it up'], ['gear', 'Wear it'], ['key', 'Just have it']];
    sheet(el('h2', { textContent: fresh ? 'New item' : i.name }), el('label', {}, 'Name', name), el('label', {}, 'Description', about),
      el('div', { className: 'icons' }, ...ICON_NAMES.map((n, k) => { const b = el('button', { type: 'button', title: n, 'aria-label': n, 'aria-pressed': k === i.icon, onclick: () => { set(q => { q.icon = k; }); again(); } }, host.icon(k)); return b; })), host.pics.row(i.icon, n => set(q => { q.icon = n; }), again, { tall: 1, map: false }),
      el('div', { className: 'chips' }, ...kinds.map(([k, t]) => el('button', { type: 'button', className: 'chip', 'aria-pressed': i.kind === k, textContent: t, onclick: () => { if (k === i.kind) return; set(q => { q.kind = k; if (k === 'gear') delete q.steps; delete q.effect; delete q.odds; delete q.cures; }); again(); } }))),
      ...(i.kind === 'use' ? [el('div', { className: 'row' }, number('Gives HP', i.hp, 0, 9999, n => set(q => { q.hp = n; }, 'h'), key + 'h'), number('Gives MP', i.mp, 0, 9999, n => set(q => { q.mp = n; }, 'm'), key + 'm')), raises, ...host.effects.cures('Cures', () => get(id), again)] : []),
      ...(i.kind !== 'gear' ? [el('button', { type: 'button', className: 'soft wide', textContent: `What happens when it is used${i.steps?.length ? ` (${i.steps.length === 1 ? '1 step' : `${i.steps.length} steps`})` : '…'}`, onclick: () => host.steps(id) }), el('p', { className: 'help flat', textContent: i.kind === 'key' ? 'With steps, it can be used from the menu as often as they like.' : 'The same steps as in events, like Go to, Say or Switch. They run when it is used from the menu, not in a fight.' })] : []),
      ...(i.kind === 'gear' ? [el('div', { className: 'chips' }, ...host.p().spots.map(s => el('button', { type: 'button', className: 'chip', 'aria-pressed': i.slot === s.id, textContent: s.name, onclick: () => { set(q => { q.slot = s.id; if (s.kind !== 'weapon') { delete q.effect; delete q.odds; } oneEach(host.p()); }); again(); } })), el('button', { type: 'button', className: 'chip', textContent: 'Edit spots…', onclick: () => spotSheet({ ...host, back: () => detail(id, done) }) })), el('div', { className: 'row nums' }, ...STATS.map((s: Stat) => number(`${STAT_NAMES[s]} +`, i.adds[s] ?? 0, -999, 999, n => set(q => { if (n) q.adds[s] = n; else delete q.adds[s]; }, s), key + s))), ...(host.p().spots.find(s => s.id === i.slot)?.kind === 'weapon' ? [host.effects.lays('A blow with it can make them', () => get(id), key, again)] : []), ...host.classes.wearers(id, again), ...host.effects.cures('Keeps off', () => get(id), again)] : []),
      el('div', { className: 'row nums' }, number('Price', i.price, 0, 999999, n => { set(q => { q.price = n; }, 'c'); pays(); }, key + 'c'), ...(host.p().bag?.weight !== undefined && i.kind !== 'key' ? [el('label', {}, 'Weight', weightBox(host, id))] : [])), half,
      el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft bad', textContent: 'Remove', onclick: () => { host.edit(() => { const p = host.p(); p.items = p.items.filter(q => q.id !== id); for (const j of p.classes) j.bars = j.bars.filter(b => b !== id); for (const d of [...p.monsters, ...p.maps.flatMap(m => m.wild?.prizes ?? [])]) if (d) d.loot = d.loot.filter(l => l.item !== id); }); done(); } }), el('button', { type: 'button', className: 'go', textContent: 'Done', onclick: done })));
    if (fresh) { name.focus(); name.select(); }
  }
  /** The part of the player's panel about stats and what they start with. */
  function kit(get0: () => Kit = () => host.p().hero.kit, redraw: () => void = host.redraw, key = ''): HTMLElement[] {
    const p = host.p(), k = get0(), job = p.classes.find(j => j.id === k.job), stats = el('div', { className: 'row nums' }, number('Level', k.level, 1, TOP, n => { get0().level = n; }, key + 'kitlevel'), ...STATS.map(s => number(STAT_NAMES[s], k.stats[s], s === 'hp' ? 1 : 0, 9999, n => { get0().stats[s] = n; }, key + 'kit' + s)));
    const unfit = k.wears.filter(w => job?.bars.includes(w)).map(w => get(w)?.name ?? '').filter(Boolean);
    const rest = p.items.filter(i => !k.has.some(h => h[0] === i.id) && !k.wears.includes(i.id)), pick = el('select', { 'aria-label': 'Add something the player starts with' }, el('option', { value: '', textContent: 'Add an item…' }), ...rest.map(i => el('option', { value: String(i.id), textContent: i.name })));
    pick.onchange = () => { const id = Number(pick.value); if (id) { host.edit(() => { get0().has.push([id, 1]); }); redraw(); } };
    const rows = [...k.wears.map(id => ({ id, n: 1, on: true })), ...k.has.map(([id, n]) => ({ id, n, on: false }))].flatMap(r => { const i = get(r.id); if (!i) return [];
      const drop = () => { const q = get0(); if (r.on) q.wears = q.wears.filter(w => w !== r.id); else q.has = q.has.filter(h => h[0] !== r.id); };
      const wear = el('input', { type: 'checkbox', checked: r.on }); wear.onchange = () => { host.edit(() => { const q = get0(); if (r.on) { drop(); q.has.push([r.id, 1]); return; } const out = q.wears.find(w => get(w)?.slot === i.slot); q.wears = [...q.wears.filter(w => w !== out), r.id]; const h = q.has.find(h => h[0] === r.id)!; if (--h[1] < 1) q.has = q.has.filter(x => x !== h); if (out) { const o = q.has.find(x => x[0] === out); if (o) o[1]++; else q.has.push([out, 1]); } }); redraw(); };
      const count = el('input', { type: 'number', min: '1', max: String(MOST), value: String(r.n), inputMode: 'numeric', 'aria-label': `How many of ${i.name}` }); count.oninput = () => { const n = Math.round(Number(count.value)); if (n >= 1 && n <= MOST) host.edit(() => { const h = get0().has.find(h => h[0] === r.id); if (h) h[1] = n; }, key + 'has' + r.id); };
      return [el('div', { className: 'start' }, host.icon(i.icon), el('span', { textContent: i.name }), ...(i.kind === 'gear' ? [el('label', { className: 'check' }, wear, 'Worn')] : []), ...(r.on ? [] : [count]), iconButton(`Remove ${i.name}`, X, () => { host.edit(drop); redraw(); }))]; });
    return [host.classes.pick(get0, redraw), el('h3', { textContent: key ? 'Stats' : 'Stats at the start' }), stats, el('p', { className: 'help flat', textContent: `Each level adds a tenth. At level 10 that makes ${STATS.map(s => `${rated(grown(k.stats[s], 10), job, s)} ${STAT_NAMES[s]}`).join(', ')}${job ? `, with what being ${job.name} changes` : ''}.` }), el('h3', { textContent: key ? 'Brings along' : 'Starts with' }), ...rows, ...(unfit.length ? [el('p', { className: 'help flat', textContent: `${job!.name} can’t wear ${listed(unfit)}, so the game puts that in the bag.` })] : []), ...(rest.length ? [pick] : [])];
  }
  return { list, detail, add, kit };
}
