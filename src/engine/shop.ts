import { Effect, listed, lower } from './effects';
import { Item, MOST, STATS, STAT_NAMES, Self, Spot, resale, spotName } from './items';
import { heavy } from './bag';
import { cross } from './cross';
import { roam } from './keys';

/** One visit to a shop, as the game hands it over. */
export interface Visit {
  /** Whose shop it is, or nothing */
  name: string; look: number; goods: { item: Item; price: number }[];
  /** Whether things can be sold here too */
  sells: boolean; self: Self;
  /** What the money is called, and how much there is */
  coin: string; money(): number; pay(n: number): void;
  /** How many things were bought */
  bought: number; close(): void;
}
export interface ShopHost { root: HTMLElement; icon(n: number): HTMLElement; face(look: number): HTMLElement; sound(kind: string): void; closed(): void }
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
const signed = (n: number) => (n > 0 ? '+' : '−') + Math.abs(n);
/** What an item does, in a few words. */
const some = (ids: number[] | undefined, all: Effect[]) => { const hit = all.filter(e => ids?.includes(e.id)); return hit.length && hit.length === all.length ? 'everything' : listed(hit.map(lower)); };
export const does = (i: Item, all: Effect[], spots: Spot[]) => i.kind === 'use' ? [i.hp && `Restores ${i.hp} HP`, i.mp && `Restores ${i.mp} MP`, i.raises && 'Gets someone back up', some(i.cures, all) && `Cures: ${some(i.cures, all)}`].filter(Boolean).join(', ') : i.kind === 'gear' ? [spotName(spots, i.slot), ...STATS.filter(s => i.adds[s]).map(s => `${STAT_NAMES[s]} ${signed(i.adds[s]!)}`), ...(some(i.cures, all) ? [`Keeps you from being ${some(i.cures, all)}`] : []), ...(all.some(e => e.id === i.effect) ? [`${i.odds}%: ${lower(all.find(e => e.id === i.effect)!)}`] : [])].join(', ') : '';

/** The shop inside the game. Knows nothing about the editor, so exported games can use it too. */
export function shopScreen(host: ShopHost) {
  let v: Visit | null = null, tab: 'buy' | 'sell' = 'buy', picked = 0, count = 1, told = '', fresh = true;
  const cmds = make('div', 'cmds'), side = make('div', 'side'), body = make('div', 'body');
  host.root.append(make('div', 'box', make('div', 'left', cmds, side), body, cross(() => leave(), 'Leave'))); host.root.hidden = true;
  const button = (key: string, cls: string, fn: () => void, ...kids: (Node | string)[]) => { const b = make('button', cls, ...kids); b.type = 'button'; b.onclick = fn; b.dataset.k = key; return b; };
  const span = (cls: string, text: string) => make('span', cls, text);
  const rows = () => tab === 'buy' ? v!.goods : [...v!.self.bag].map(([id]) => v!.self.item(id)!).filter(i => i && resale(i) > 0).sort((a, b) => a.id - b.id).map(item => ({ item, price: resale(item) }));
  /** The most that can change hands at once */
  const most = (g: { item: Item; price: number }) => { const have = v!.self.bag.get(g.item.id) ?? 0; return tab === 'sell' ? have : Math.min(v!.self.room(g.item), g.price ? Math.floor(v!.money() / g.price) : MOST); };

  function draw(focus?: string) {
    if (!v) return; const q = v, me = q.self, top = body.querySelector('.list')?.scrollTop ?? 0, list = rows(), g = list.find(r => r.item.id === picked), size = me.limit('spaces'), weight = me.limit('weight'); if (!g) picked = 0;
    cmds.replaceChildren(button('buy', tab === 'buy' ? 'on' : '', () => go('buy'), 'Buy'), ...(q.sells ? [button('sell', tab === 'sell' ? 'on' : '', () => go('sell'), 'Sell')] : []), button('leave', 'out', leave, 'Leave'));
    side.replaceChildren(make('div', 'who', ...(q.look >= 0 ? [host.face(q.look)] : []), make('div', '', make('b', '', q.name || 'Shop'), span('money', `You have ${q.money()} ${q.coin}`), ...(size === undefined ? [] : [span('num', `Spaces ${me.filled}/${size}`)]), ...(weight === undefined ? [] : [span('num', `Weight ${me.load}/${weight}`)]))));
    const kids: Node[] = list.length ? [make('div', 'list one', ...list.map(r => { const b = button('i' + r.item.id, 'row' + (r === g ? ' on' : ''), () => { picked = r.item.id; count = 1; told = ''; draw('[data-k=deal]'); }, host.icon(r.item.icon), span('name', r.item.name), ...(tab === 'sell' ? [span('num', `×${me.bag.get(r.item.id)}`)] : []), span('num price', r.price ? `${r.price} ${q.coin}` : 'Free')); if (tab === 'buy' && !most(r)) b.classList.add('dear'); return b; }))] : [make('p', 'none', tab === 'buy' ? 'Nothing for sale.' : 'Nothing in the bag that anyone would buy.')];
    if (g) {
      const i = g.item, max = most(g), have = me.count(i.id), slot = i.kind === 'gear' ? i.slot : null; count = Math.max(1, Math.min(count, max));
      const step = (key: string, by: number, sign: string, name: string) => { const b = button(key, 'act step', () => { count = Math.max(1, Math.min(max, count + by)); host.sound('step'); draw(`[data-k=${key}],[data-k=deal]`); }, sign); b.setAttribute('aria-label', name); b.disabled = by < 0 ? count <= 1 : count >= max; return b; };
      const deal = button('deal', 'act', () => trade(g), tab === 'buy' ? max ? g.price ? `Buy for ${g.price * count}` : 'Take' : me.room(i) ? 'Too expensive' : me.room(i, true) ? 'Too heavy' : 'Bag is full' : `Sell for ${g.price * count}`); deal.disabled = !max;
      const folk = me.pool.all, gains = tab === 'buy' && slot ? folk.map(m => {
        if (!m.can(i)) return make('p', 'gains', folk.length > 1 ? `${m.name}: ` : '', span('down', `${m.job!.name} can’t wear it`));
        const now = m.stats(), next = m.stats({ ...m.worn, [slot]: i.id }), change = STATS.filter(s => now[s] !== next[s]), who = folk.length > 1 ? `${m.name}: ` : change.length && m.worn[slot] !== i.id ? 'If worn: ' : '';
        return make('p', 'gains', who, ...(m.worn[slot] === i.id ? [folk.length > 1 ? 'wears one' : 'You are wearing one.'] : change.length ? change.map(s => span(next[s] > now[s] ? 'up' : 'down', `${STAT_NAMES[s]} ${now[s]} ${next[s] > now[s] ? '▲' : '▼'} ${next[s]} `)) : [folk.length > 1 ? 'no change' : 'No better or worse than what you wear.']));
      }) : [];
      kids.push(make('div', 'about', make('p', '', i.about || i.name), ...(does(i, me.pool.effects, me.pool.spots) ? [make('p', 'does', does(i, me.pool.effects, me.pool.spots))] : []),
        ...gains,
        make('p', 'does', told || `You have ${have}.${weight !== undefined && heavy(i) ? ` One weighs ${heavy(i)}.` : ''}`), make('div', 'deal', ...(max > 1 ? [step('less', -1, '−', 'One less'), span('many', String(count)), step('more', 1, '+', 'One more')] : []), deal)));
    } else kids.push(make('div', 'about', make('p', 'does', told || (list.length ? 'Pick something to see what it does.' : ''))));
    body.replaceChildren(...kids); const box = body.querySelector('.list'); if (box) box.scrollTop = fresh ? 0 : top; fresh = false;
    if (focus) [...focus.split(','), '[data-k=deal]', '.row.on', '.row'].reduce<HTMLElement | null>((hit, s) => hit ?? host.root.querySelector<HTMLElement>(`${s}:not(:disabled)`), null)?.focus({ preventScroll: true });
    if (!body.contains(document.activeElement) && !cmds.contains(document.activeElement)) cmds.querySelector<HTMLElement>('.on')?.focus({ preventScroll: true });
    body.querySelector('.row.on')?.scrollIntoView({ block: 'nearest' });
  }
  function trade(g: { item: Item; price: number }) {
    const q = v!, n = count; if (n > most(g)) return;
    if (tab === 'buy') { q.pay(-g.price * n); q.self.give(g.item.id, n); q.bought += n; told = `Bought ${g.item.name}${n > 1 ? ` ×${n}` : ''}. You have ${q.self.count(g.item.id)} now.`; }
    else { q.pay(g.price * n); q.self.give(g.item.id, -n); told = `Sold ${g.item.name}${n > 1 ? ` ×${n}` : ''}.`; }
    count = 1; host.sound('coin'); draw('[data-k=deal]');
  }
  function go(to: 'buy' | 'sell') { tab = to; picked = 0; count = 1; told = ''; fresh = true; host.sound('blip'); draw('.row'); }
  function leave() { host.sound('step'); shut(); }
  function shut() { const q = v; if (!q) return; v = null; host.root.hidden = true; q.close(); host.closed(); }
  function show(q: Visit) { v = q; tab = 'buy'; picked = 0; count = 1; told = ''; host.root.hidden = false; host.sound('open'); fresh = true; draw('.row'); }
  function key(e: KeyboardEvent) {
    if (!v || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = ({ KeyW: 'ArrowUp', KeyS: 'ArrowDown', KeyA: 'ArrowLeft', KeyD: 'ArrowRight', KeyX: 'Escape', Backspace: 'Escape' } as Record<string, string>)[e.code] ?? e.key;
    if (k === 'Escape') { e.preventDefault(); if (e.repeat) return; if (picked) { const was = picked; picked = 0; told = ''; host.sound('step'); draw(`[data-k=i${was}]`); } else leave(); return; }
    if (k.startsWith('Arrow')) { roam(e, k, host.root, cmds, body, () => host.sound('step')); return; }
    if (['KeyZ', 'KeyE', 'Enter', 'Space'].includes(e.code)) { e.preventDefault(); const at = document.activeElement as HTMLElement | null; if (!e.repeat && at && host.root.contains(at)) at.click(); }
  }
  return { show, close: shut, key, get open() { return !!v; } };
}
