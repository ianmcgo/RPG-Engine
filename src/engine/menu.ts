import type { Game, Saved } from './play';
import { Item, SLOTS, SLOT_NAMES, STATS, STAT_NAMES, Slot, Stats, needed, TOP } from './items';

export interface MenuHost {
  root: HTMLElement; game(): Game | null; icon(n: number): HTMLElement; face(look: number): HTMLElement; sound(kind: string): void;
  saves(): Promise<(Saved | null)[]>; save(slot: number, s: Saved): Promise<boolean>; load(s: Saved): void; closed(): void; /** Leaves the game for the title screen */ quit(): void;
}
type Tab = 'items' | 'equip' | 'status' | 'save';
const TABS: [Tab, string][] = [['items', 'Items'], ['equip', 'Equip'], ['status', 'Status'], ['save', 'Save']];
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
const span = (cls: string, text: string) => make('span', cls, text);
export const clock = (sec: number) => `${Math.floor(sec / 3600)}:${String(Math.floor(sec / 60) % 60).padStart(2, '0')}`;

/** The menu inside the game. Knows nothing about the editor, so exported games can use it too. */
export function gameMenu(host: MenuHost) {
  let open = false, tab: Tab = 'items', slot: Slot | null = null, picked: number | null = null, slots: (Saved | null)[] = [], sure = -1, told = '';
  const cmds = make('div', 'cmds'), side = make('div', 'side'), body = make('div', 'body'), box = make('div', 'box', make('div', 'left', cmds, side), body);
  host.root.append(box); host.root.hidden = true;
  const button = (cls: string, fn: () => void, ...kids: (Node | string)[]) => { const b = make('button', cls, ...kids); b.type = 'button'; b.onclick = fn; return b; };
  const bar = (name: string, now: number, most: number, cls: string) => { const fill = make('i'); fill.style.width = `${most ? Math.max(0, Math.min(100, now / most * 100)) : 0}%`; return make('div', 'bar ' + cls, span('', name), make('div', 'track', fill), span('num', `${now}/${most}`)); };
  const signed = (n: number) => (n > 0 ? '+' : '−') + Math.abs(n);
  const does = (i: Item) => i.kind === 'use' ? [i.hp && `Restores ${i.hp} HP`, i.mp && `Restores ${i.mp} MP`].filter(Boolean).join(', ') : i.kind === 'gear' ? [SLOT_NAMES[i.slot], ...STATS.filter(s => i.adds[s]).map(s => `${STAT_NAMES[s]} ${signed(i.adds[s]!)}`)].join(', ') : '';
  const about = (i: Item, ...more: Node[]) => make('div', 'about', make('p', '', i.about || i.name), ...(does(i) ? [make('p', 'does', does(i))] : []), ...more);
  const row = (i: Item | undefined, name: string, end: string, fn: () => void, on = false) => { const b = button('row' + (on ? ' on' : ''), fn, i ? host.icon(i.icon) : make('span', 'noicon'), span('name', name), span('num', end)); return b; };

  function draw(focus?: string) {
    const g = host.game(); if (!g || !open) return; const me = g.self, t = me.stats(), top = body.scrollTop;
    cmds.replaceChildren(...TABS.map(([k, n]) => { const b = button(tab === k ? 'on' : '', () => go(k), n); b.dataset.k = 'tab-' + k; return b; }), button('', close, 'Close'));
    const money = g.money();
    side.replaceChildren(make('div', 'who', host.face(g.hero.look), make('div', '', make('b', '', g.name), span('', `Level ${me.level}`))), bar('HP', me.hp, t.hp, 'hp'), bar('MP', me.mp, t.mp, 'mp'),
      make('dl', '', ...([...(money ? [[money[0], String(money[1])]] : []), ['Place', g.map.name], ['Time', clock(g.time)]] as [string, string][]).flatMap(([a, b]) => [make('dt', '', a), make('dd', '', b)])));
    body.replaceChildren(...({ items: drawItems, equip: drawEquip, status: drawStatus, save: drawSave })[tab](g)); body.scrollTop = top;
    if (focus) (host.root.querySelector<HTMLElement>(`:is(${focus}):not(:disabled)`) ?? body.querySelector<HTMLElement>('.row.on') ?? body.querySelector<HTMLElement>('button') ?? cmds.querySelector<HTMLElement>('.on'))?.focus({ preventScroll: true });
  }
  function drawItems(g: Game) {
    const me = g.self, list = [...me.bag].map(([id, n]) => [me.item(id)!, n] as const).sort((a, b) => 'usegearkey'.indexOf(a[0].kind) - 'usegearkey'.indexOf(b[0].kind) || a[0].id - b[0].id);
    if (!list.length) return [make('p', 'none', 'Nothing in the bag.')];
    if (!list.some(([i]) => i.id === picked)) picked = null;
    const now = picked === null ? null : me.item(picked)!;
    const rows = list.map(([i, n]) => { const b = row(i, i.name, `×${n}`, () => { picked = i.id; draw(i.kind === 'key' ? `[data-k="i${i.id}"]` : '.act'); }, i.id === picked); b.dataset.k = 'i' + i.id; return b; });
    const act = now && now.kind !== 'key' ? button('act', () => { if (now.kind === 'gear') { me.wear(now.slot, now.id); host.sound('blip'); picked = null; draw('.row'); } else if (me.use(now)) { host.sound('good'); draw('.act'); } else { host.sound('bad'); } }, now.kind === 'gear' ? 'Wear it' : me.useful(now) ? 'Use it' : 'No need now') : null;
    if (act && now!.kind === 'use') act.disabled = !me.useful(now!);
    return [make('div', 'list', ...rows), now ? about(now, ...(act ? [act] : [])) : make('div', 'about', make('p', 'does', 'Pick something to see what it does.'))];
  }
  /** Stats now, and what they would become. */
  const compare = (now: Stats, next: Stats) => make('div', 'stats', ...STATS.map(s => make('div', '', span('', STAT_NAMES[s]), make('b', '', String(now[s])), span(next[s] > now[s] ? 'up' : next[s] < now[s] ? 'down' : 'same', next[s] === now[s] ? '' : `${next[s] > now[s] ? '▲' : '▼'} ${next[s]}`))));
  function drawEquip(g: Game): Node[] {
    const me = g.self, now = me.stats(), sheet = make('div', 'sheet2', compare(now, now));
    if (slot) {
      const s = slot, fits = [...me.bag].map(([id]) => me.item(id)!).filter(i => i.kind === 'gear' && i.slot === s), worn = me.item(me.worn[s]);
      const choose = (id: number) => { me.wear(s, id); host.sound(id ? 'blip' : 'step'); slot = null; draw(`[data-k="${s}"]`); };
      const show = (b: HTMLElement, i: Item | null) => { const look = () => sheet.replaceChildren(compare(now, me.stats({ ...me.worn, [s]: i?.id }))); b.onfocus = look; b.onpointerenter = look; return b; };
      return [make('h3', '', SLOT_NAMES[s]), make('div', 'list one', ...fits.map(i => { const b = row(i, i.name, '', () => choose(i.id)); b.append(span('gain', STATS.filter(k => i.adds[k]).map(k => `${STAT_NAMES[k]} ${signed(i.adds[k]!)}`).join(', '))); return show(b, i); }), ...(worn ? [show(row(undefined, `Take off ${worn.name}`, '', () => choose(0)), null)] : []), row(undefined, 'Back', '', () => { slot = null; draw(`[data-k="${s}"]`); })), ...(fits.length ? [] : [make('p', 'none', 'Nothing else fits here.')]), sheet];
    }
    return [make('div', 'list one', ...SLOTS.map(s => { const i = me.item(me.worn[s]), b = row(i, i?.name ?? 'Nothing', SLOT_NAMES[s], () => { slot = s; draw('.body button'); }); if (!i) b.classList.add('empty'); b.dataset.k = s; return b; })), sheet];
  }
  function drawStatus(g: Game) {
    const me = g.self, t = me.stats(), need = needed(me.level);
    return [make('div', 'portrait', host.face(g.hero.look), make('div', '', make('h3', '', g.name), make('p', '', `Level ${me.level}`), bar('HP', me.hp, t.hp, 'hp'), bar('MP', me.mp, t.mp, 'mp'), me.level >= TOP ? make('p', 'does', 'Highest level') : bar('XP', me.xp, need, 'xp'))),
      make('div', 'stats', ...STATS.slice(2).map(s => { const plain = t[s] - Object.values(me.worn).reduce((n, id) => n + (me.item(id)?.adds[s] ?? 0), 0); return make('div', '', span('', STAT_NAMES[s]), make('b', '', String(t[s])), span('same', t[s] === plain ? '' : `${plain} ${signed(t[s] - plain)}`)); })),
      ...(me.known.length ? [make('div', 'skills', make('h3', '', 'Skills'), ...me.known.map(k => {
        const kids = () => [span('name', k.name), span('note', k.about), span('num', `${k.mp} MP`)]; if (k.kind !== 'heal') return make('div', 'row', ...kids());
        const b = button('row', () => { if (me.cure(k)) { host.sound('good'); draw(`[data-k="k${k.id}"]`); } }, ...kids()); b.dataset.k = 'k' + k.id; b.disabled = !me.curable(k); return b;
      }))] : []),
      make('div', 'wearing', ...SLOTS.map(s => { const i = me.item(me.worn[s]); return make('div', i ? '' : 'empty', i ? host.icon(i.icon) : make('span', 'noicon'), span('name', i?.name ?? 'Nothing'), span('num', SLOT_NAMES[s])); }))];
  }
  function quit() { const b = button('row', () => { if (sure !== 9) { sure = 9; draw('[data-k="quit"]'); return; } host.sound('open'); shut(); host.quit(); }, sure === 9 ? 'Anything not saved is lost. Leave?' : 'Back to the title screen'); b.dataset.k = 'quit'; return b; }
  function drawSave(g: Game) {
    const when = (s: Saved) => new Date(s.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    return [make('div', 'list one', ...slots.map((s, n) => {
      const put = button('act', async () => { if (s && sure !== n) { sure = n; draw(`[data-k="s${n}"]`); return; } sure = -1; const v = g.snapshot(); if (await host.save(n, v)) { slots[n] = v; host.sound('good'); told = 'Saved.'; } else { host.sound('bad'); told = 'This browser is blocking storage, so it was not saved.'; } draw(`[data-k="s${n}"]`); }, s && sure === n ? 'Replace it?' : 'Save'); put.dataset.k = 's' + n;
      return make('div', 'slot', make('div', '', make('b', '', s ? `${s.place}, level ${s.level}` : `Slot ${n + 1} is empty`), span('', s ? `${clock(s.time)} played, ${when(s)}` : '')), ...(s ? [button('act', () => { host.sound('open'); shut(); host.load(s); }, 'Load')] : []), put);
    })), make('p', 'does', told || 'Saves are kept in this browser.'), quit()];
  }
  function go(k: Tab) { tab = k; slot = null; picked = null; sure = -1; told = ''; body.scrollTop = 0; host.sound('blip'); draw(k === 'status' ? `[data-k="tab-${k}"]` : '.body button'); }
  function shut() { open = false; host.root.hidden = true; const g = host.game(); if (g) g.halted = false; host.closed(); }
  function close() { host.sound('step'); shut(); }
  function show() {
    const g = host.game(); if (!g || open || !g.calm) return false;
    open = true; tab = 'items'; slot = null; picked = null; told = ''; sure = -1; g.halt(); host.root.hidden = false; host.sound('open'); draw('[data-k="tab-items"]');
    host.saves().then(s => { slots = s; if (tab === 'save') draw(); }); return true;
  }
  /** One step back, and out of the menu from the list of commands. */
  function back() {
    const inBody = body.contains(document.activeElement);
    if (slot) { const s = slot; slot = null; draw(`[data-k="${s}"]`); }
    else if (inBody && picked !== null && document.activeElement?.classList.contains('act')) draw(`[data-k="i${picked}"]`);
    else if (inBody) cmds.querySelector<HTMLElement>('.on')?.focus(); else close();
  }
  function key(e: KeyboardEvent) {
    if (!open) return false;
    const k = ({ KeyW: 'ArrowUp', KeyS: 'ArrowDown', KeyA: 'ArrowLeft', KeyD: 'ArrowRight', KeyX: 'Escape', Backspace: 'Escape' } as Record<string, string>)[e.code] ?? e.key;
    if (k === 'Escape') { e.preventDefault(); if (!e.repeat) back(); return true; }
    if (!k.startsWith('Arrow')) { if (['KeyZ', 'KeyE'].includes(e.code) && !e.repeat) { e.preventDefault(); (document.activeElement as HTMLElement)?.click?.(); } return true; }
    e.preventDefault();
    const at = document.activeElement as HTMLElement, inBody = body.contains(at), all = [...(inBody ? body : cmds).querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    if (!all.length || !host.root.contains(at)) { cmds.querySelector<HTMLElement>('.on')?.focus(); return true; }
    // Goes to the nearest button that way, so rows, columns and the strip on phones all work.
    const pool = [...cmds.querySelectorAll<HTMLButtonElement>('button'), ...body.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')], r = at.getBoundingClientRect(), up = k === 'ArrowUp' || k === 'ArrowDown', way = k === 'ArrowDown' || k === 'ArrowRight' ? 1 : -1;
    const mid = (q: DOMRect) => [q.left + q.width / 2, q.top + q.height / 2], [x, y] = mid(r); let best: HTMLElement | null = null, far = 1e9;
    for (const b of pool) { if (b === at) continue; const q = b.getBoundingClientRect(), [bx, by] = mid(q), ahead = (up ? (way > 0 ? q.top - r.bottom : r.top - q.bottom) : (way > 0 ? q.left - r.right : r.left - q.right)); if (ahead < -4) continue; const across = up ? Math.max(0, Math.max(q.left, r.left) - Math.min(q.right, r.right)) : Math.max(0, Math.max(q.top, r.top) - Math.min(q.bottom, r.bottom)), d = ahead + across * 3 + Math.abs(up ? bx - x : by - y) * 0.1; if (up && across > 0 && cmds.contains(b) !== cmds.contains(at)) continue; if (d < far) { far = d; best = b; } }
    // From the last to the first, within the same list.
    if (!best && up) best = way > 0 ? all[0] : all[all.length - 1];
    if (best) { best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest' }); host.sound('step'); } return true;
  }
  return { show, close: () => { if (open) shut(); }, key, get open() { return open; } };
}
