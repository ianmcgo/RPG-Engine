import { explain, listed, mark } from './effects';
import type { Game, Saved } from './play';
import { cross } from './cross';
import { roam } from './keys';
import { PAGES } from './rules';
import { settingsPage } from './settings';
import type { Controls } from './input';
import { does } from './shop';
import { PARTY } from './party';
import { heavy, tenth } from './bag';
import { Item, Self, acts, treats, STATS, STAT_NAMES, Slot, Stats, needed, spotName, TOP } from './items';

export interface MenuHost {
  root: HTMLElement; game(): Game | null; icon(n: number): HTMLElement; face(look: number): HTMLElement; sound(kind: string): void;
  saves(): Promise<(Saved | null)[]>; save(slot: number, s: Saved): Promise<boolean>; load(s: Saved): void; closed(): void; input: Controls; /** Leaves the game for the title screen */ quit(): void;
}
type Tab = 'items' | 'equip' | 'status' | 'party' | 'settings' | 'save' | 'quit';
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
const span = (cls: string, text: string) => make('span', cls, text);
/** "Level 3 Mage" */
const rank = (q: Self) => `Level ${q.level}${q.job ? ` ${q.job.name}` : ''}`;
export const clock = (sec: number) => `${Math.floor(sec / 3600)}:${String(Math.floor(sec / 60) % 60).padStart(2, '0')}`;

/** The menu inside the game. Knows nothing about the editor, so exported games can use it too. */
export function gameMenu(host: MenuHost) {
  let open = false, tab: Tab = 'items', slot: Slot | null = null, picked: number | null = null, slots: (Saved | null)[] = [], sure = -1, told = '';
  /** Whose equipment and status is shown, the skill about to be used on someone, and who is about to change places */
  let at = 0, curing = 0, moving = 0;
  /** Set while an event shows the save screen, with nothing else on it. Called once it closes. */
  let done: (() => void) | null = null;
  /** Set while more is in the bag than fits. The menu then only shows the bag, and stays until enough is left behind. */
  let tight = false;
  const off = (g: Game, k: string) => g.rules.hide.includes(k);
  /** The pages there are now. Without Save, going back to the title needs a page of its own. */
  const tabs = (g: Game): [Tab, string][] => done ? [['save', 'Save']] : tight ? [['items', 'Items']] : [...PAGES.filter(([k]) => !off(g, k) && k !== 'settings' && (k !== 'party' || g.party.all.length > 2)) as [Tab, string][], g.rules.save === 'any' || g.rules.save === 'maps' ? ['save', 'Save'] : ['quit', 'Quit'], ...(off(g, 'settings') ? [] : [['settings', 'Settings'] as [Tab, string]])];
  const corner = cross(() => close()), cmds = make('div', 'cmds'), side = make('div', 'side'), body = make('div', 'body'), box = make('div', 'box', make('div', 'left', cmds, side), body, corner);
  host.root.append(box); host.root.hidden = true;
  const settings = settingsPage({ input: host.input, sound: host.sound, redraw: k => { if (open && tab === 'settings') draw(`[data-k="${k}"]`); } });
  /** Something outside the menu changed what Settings shows. */
  const fresh = () => { if (open && tab === 'settings') draw(host.root.contains(document.activeElement) ? `[data-k="${(document.activeElement as HTMLElement).dataset.k}"]` : undefined); }; for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, fresh);
  const button = (cls: string, fn: () => void, ...kids: (Node | string)[]) => { const b = make('button', cls, ...kids); b.type = 'button'; b.onclick = fn; return b; };
  const bar = (name: string, now: number, most: number, cls: string) => { const fill = make('i'); fill.style.width = `${most ? Math.max(0, Math.min(100, now / most * 100)) : 0}%`; return make('div', 'bar ' + cls, span('', name), make('div', 'track', fill), span('num', `${now}/${most}`)); };
  const signed = (n: number) => (n > 0 ? '+' : '−') + Math.abs(n);
  const words = (i: Item) => does(i, host.game()!.self.pool.effects, host.game()!.self.pool.spots);
  /** Little pictures of what is on someone */
  const marks = (q: Self) => q.state.length ? [make('span', 'marks', ...q.state.map(e => mark(e)))] : [];
  const about = (i: Item, ...more: Node[]) => make('div', 'about', make('p', '', i.about || i.name), ...(words(i) ? [make('p', 'does', words(i))] : []), ...more);
  const row = (i: Item | undefined, name: string, end: string, fn: () => void, on = false) => { const b = button('row' + (on ? ' on' : ''), fn, i ? host.icon(i.icon) : make('span', 'noicon'), span('name', name), span('num', end)); return b; };

  function draw(focus?: string) {
    const g = host.game(); if (!g || !open) return; const folk = g.party.all, me = folk[0], top = body.scrollTop; me.look = g.hero.look; if (!folk[at]) at = 0;
    cmds.replaceChildren(...tabs(g).map(([k, n]) => { const b = button(tab === k ? 'on' : '', () => go(k), n); b.dataset.k = 'tab-' + k; return b; }), (b => { b.disabled = tight && g.self.crowded; return b; })(tight ? button('', close, 'Done') : button('out', close, 'Close'))); corner.hidden = tight && g.self.crowded;
    const see = (k: string) => !off(g, k), money = see('money') && g.money(), who = see('who'), level = see('level');
    const bars = (q: Self) => { const n = q.stats(); return [...(see('hp') ? [bar('HP', q.hp, n.hp, 'hp')] : []), ...(see('mp') ? [bar('MP', q.mp, n.mp, 'mp')] : [])]; };
    side.classList.toggle('many', folk.length > 1);
    side.replaceChildren(...(folk.length > 1 ? who || level || see('hp') || see('mp') ? [make('div', 'all', ...folk.slice(0, PARTY).map(q => make('div', '', make('div', 'title', make('b', '', q.name), ...marks(q), ...(level ? [span('', `Lv ${q.level}`)] : [])), ...bars(q))))] : [] : [...(who || level ? [make('div', 'who', ...(who ? [host.face(me.face)] : []), make('div', '', ...(who ? [make('b', '', g.name)] : []), ...(level ? [span('', rank(me))] : []), ...marks(me)))] : marks(me)), ...bars(me)]),
      make('dl', '', ...([...(money ? [[money[0], String(money[1])]] : []), ...(see('place') ? [['Place', g.map.name]] : []), ...(see('time') ? [['Time', clock(g.time)]] : [])] as [string, string][]).flatMap(([a, b]) => [make('dt', '', a), make('dd', '', b)])));
    if (!side.lastElementChild!.childElementCount) side.lastElementChild!.remove(); side.hidden = off(g, 'panel') || !side.childElementCount;
    body.replaceChildren(...({ items: drawItems, equip: drawEquip, status: drawStatus, party: drawParty, settings: settings.draw, save: drawSave, quit: () => [quit()] })[tab](g)); body.scrollTop = top;
    if (focus) (host.root.querySelector<HTMLElement>(`:is(${focus}):not(:disabled)`) ?? body.querySelector<HTMLElement>('.row.on') ?? body.querySelector<HTMLElement>('button') ?? cmds.querySelector<HTMLElement>('.on'))?.focus({ preventScroll: true });
  }
  /** Buttons to choose whose page this is. A party of one needs none. */
  const people = (g: Game) => g.party.all.length < 2 ? [] : [make('div', 'folk', ...g.party.all.map((q, i) => { const b = button(i === at ? 'on' : '', () => { at = i; slot = null; curing = 0; host.sound('blip'); draw(`[data-k="f${i}"]`); }, q.name); b.dataset.k = 'f' + i; return b; }))];
  /** One button for each person, for things that are done to somebody. */
  const forWhom = (folk: Self[], can: (q: Self) => boolean, does: (q: Self) => void, says: (q: Self) => string) => make('div', 'folk', ...folk.map((q, i) => { const b = button('act', () => does(q), make('span', 'name', q.name), span('num', says(q))); b.dataset.k = 'w' + i; b.disabled = !can(q); return b; }));
  function drawItems(g: Game) {
    const me = g.self, list = [...me.bag].map(([id, n]) => [me.item(id)!, n] as const).sort((a, b) => 'usegearkey'.indexOf(a[0].kind) - 'usegearkey'.indexOf(b[0].kind) || a[0].id - b[0].id);
    const size = me.limit('spaces'), most = me.limit('weight'), limited = size !== undefined || most !== undefined, over = (on: boolean, text: string) => span(on ? 'over' : '', text);
    const full = [...(tight ? [make('p', 'tight', me.crowded ? 'This is more than you can carry. Leave something behind.' : 'Everything fits now.')] : []), ...(limited ? [make('p', 'does holds', ...(size === undefined ? [] : [over(me.filled > size, `Spaces ${me.filled}/${size}`)]), ...(most === undefined ? [] : [over(me.load > most, `Weight ${me.load}/${most}`)]))] : [])];
    if (!list.length) return [...full, make('p', 'none', 'Nothing in the bag.')];
    if (!list.some(([i]) => i.id === picked)) picked = null;
    const now = picked === null ? null : me.item(picked)!;
    const rows = list.map(([i, n]) => { const b = row(i, i.name, `×${n}`, () => { picked = i.id; sure = -1; draw(i.kind === 'key' && !acts(i) ? `[data-k="i${i.id}"]` : '.act'); }, i.id === picked); b.dataset.k = 'i' + i.id; return b; });
    /** Uses it, and then closes the menu if that starts something. */
    const use = (q: Self, focus: string) => { const i = now!, runs = acts(i); if (i.kind === 'use' && !q.use(i, runs)) { host.sound('bad'); return; } host.sound('good'); if (runs) { shut(); g.useItem(i); } else draw(focus); };
    const able = (q: Self) => acts(now!) || q.useful(now!);
    const act = now && (now.kind === 'gear' ? !off(g, 'equip') : now.kind !== 'key' || acts(now)) ? button('act', () => { if (now.kind === 'gear') { me.wear(now.slot, now.id); host.sound('blip'); picked = null; draw('.row'); } else use(me, '.act'); }, now.kind === 'gear' ? 'Wear it' : able(me) ? 'Use it' : 'No need now') : null;
    if (act && now!.kind === 'gear' && !me.can(now!)) { act.disabled = true; act.textContent = `${me.job!.name} can’t wear it`; }
    if (act && now!.kind === 'use') act.disabled = !able(me);
    const folk = g.party.all, health = (q: Self) => { const t = q.stats(); const ill = q.state.filter(e => now!.cures?.includes(e.id)); return ill.length ? listed(ill.map(e => e.name)) : !now!.hp && now!.mp ? `${q.mp}/${t.mp} MP` : `${q.hp}/${t.hp} HP`; };
    const all = folk.length > 1 && act && (now!.kind === 'gear' || treats(now!)) ? now!.kind === 'gear' ? forWhom(folk, q => q.can(now!), q => { q.wear(now!.slot, now!.id); host.sound('blip'); told = `${q.name} wears it now.`; picked = null; draw('.row'); }, q => !q.can(now!) ? `${q.job!.name} can’t wear it` : STATS.filter(s => q.stats({ ...q.worn, [now!.slot]: now!.id })[s] !== q.stats()[s]).map(s => `${STAT_NAMES[s]} ${signed(q.stats({ ...q.worn, [now!.slot]: now!.id })[s] - q.stats()[s])}`).join(', ') || 'No change') : forWhom(folk, able, q => use(q, `[data-k="w${folk.indexOf(q)}"],.act`), health) : null;
    /** Leaving things behind takes a second tap. After that one tap is enough, until something else is picked. */
    const many = now ? me.bag.get(now.id) ?? 0 : 0, leave = (key: number, n: number, text: string) => { const b = button('act', () => { if (sure !== key) { sure = key; draw(`[data-k="d${key}"]`); return; } g.drop(now!, n); host.sound('step'); draw(`[data-k="d${key}"]`); }, sure === key ? `${text} for good?` : text); b.dataset.k = 'd' + key; return b; };
    const drops = limited && now && now.kind !== 'key' ? [...(most !== undefined && heavy(now) ? [make('p', 'does', `Weighs ${heavy(now)}${many > 1 ? ` each, ${tenth(heavy(now) * many)} together` : ''}`)] : []), make('div', 'folk', leave(21, 1, many > 1 ? 'Leave 1 behind' : 'Leave it behind'), ...(many > 1 ? [leave(22, many, `Leave all ${many} behind`)] : []))] : [];
    return [...full, make('div', 'list', ...rows), now ? about(now, ...(all ? [make('p', 'does', now.kind === 'gear' ? 'Who wears it?' : 'Who gets it?'), all] : act ? [act] : []), ...drops) : make('div', 'about', make('p', 'does', 'Pick something to see what it does.'))];
  }
  /** Stats now, and what they would become. */
  const compare = (now: Stats, next: Stats) => make('div', 'stats', ...STATS.map(s => make('div', '', span('', STAT_NAMES[s]), make('b', '', String(now[s])), span(next[s] > now[s] ? 'up' : next[s] < now[s] ? 'down' : 'same', next[s] === now[s] ? '' : `${next[s] > now[s] ? '▲' : '▼'} ${next[s]}`))));
  function drawEquip(g: Game): Node[] {
    const me = g.party.all[at], now = me.stats(), sheet = make('div', 'sheet2', compare(now, now));
    if (curing) { const c = curing; curing = 0; draw(`[data-k="k${c}"]`); }
    else if (moving) { moving = 0; draw('.row'); }
    else if (slot) {
      const s = slot, fits = [...me.bag].map(([id]) => me.item(id)!).filter(i => i.kind === 'gear' && i.slot === s && me.can(i)), worn = me.item(me.worn[s]);
      const choose = (id: number) => { me.wear(s, id); host.sound(id ? 'blip' : 'step'); slot = null; draw(`[data-k="${s}"]`); }, stays = !!worn && !me.room(worn, true);
      const show = (b: HTMLElement, i: Item | null) => { const look = () => sheet.replaceChildren(compare(now, me.stats({ ...me.worn, [s]: i?.id ?? 0 }))); b.onfocus = look; b.onpointerenter = look; return b; };
      return [make('h3', '', g.party.all.length > 1 ? `${spotName(me.pool.spots, s)}, ${me.name}` : spotName(me.pool.spots, s)), make('div', 'list one', ...fits.map(i => { const b = row(i, i.name, '', () => choose(i.id)); b.append(span('gain', STATS.filter(k => i.adds[k]).map(k => `${STAT_NAMES[k]} ${signed(i.adds[k]!)}`).join(', '))); return show(b, i); }), ...(worn ? [show((b => { b.disabled = stays; return b; })(row(undefined, `Take off ${worn.name}`, stays ? 'No room in the bag' : '', () => choose(0))), null)] : []), row(undefined, 'Back', '', () => { slot = null; draw(`[data-k="${s}"]`); })), ...(fits.length ? [] : [make('p', 'none', 'Nothing else fits here.')]), sheet];
    }
    return [...people(g), make('div', 'list one', ...me.pool.spots.map(({ id: s, name }) => { const i = me.item(me.worn[s]), b = row(i, i?.name ?? 'Nothing', name, () => { slot = s; draw('.body button'); }); if (!i) b.classList.add('empty'); b.dataset.k = s; return b; })), sheet];
  }
  function drawStatus(g: Game) {
    const folk = g.party.all, me = folk[at], t = me.stats(), need = needed(me.level);
    return [...people(g), make('div', 'portrait', host.face(me.face), make('div', '', make('h3', '', me.name), make('p', '', rank(me)), bar('HP', me.hp, t.hp, 'hp'), bar('MP', me.mp, t.mp, 'mp'), me.level >= TOP ? make('p', 'does', 'Highest level') : bar('XP', me.xp, need, 'xp'))),
      ...(me.ails.size ? [make('div', 'ails', ...me.state.map(e => make('p', '', mark(e), span('name', e.name), span('num', explain(e)))))] : []),
      make('div', 'stats', ...STATS.slice(2).map(s => { const plain = t[s] - Object.values(me.worn).reduce((n, id) => n + (me.item(id)?.adds[s] ?? 0), 0); return make('div', '', span('', STAT_NAMES[s]), make('b', '', String(t[s])), span('same', t[s] === plain ? '' : `${plain} ${signed(t[s] - plain)}`)); })),
      ...(me.known.length ? [make('div', 'skills', make('h3', '', 'Skills'), ...me.known.map(k => {
        const kids = () => [span('name', k.name), span('note', k.about), span('num', `${k.mp} MP`)]; if (k.kind !== 'heal') return make('div', 'row', ...kids());
        const can = (q: Self) => me.curable(k, [q]), done = (on: Self[]) => { if (me.cure(k, on)) { host.sound('good'); draw(curing ? `[data-k="w${folk.indexOf(on[0])}"],[data-k="k${k.id}"]` : `[data-k="k${k.id}"]`); } }; if (curing === k.id && !folk.some(can)) curing = 0;
        const b = button('row' + (curing === k.id ? ' on' : ''), () => { if (folk.length < 2 || k.all) { done(k.all ? folk : [me]); return; } curing = curing === k.id ? 0 : k.id; draw(curing ? '[data-k^="w"]' : `[data-k="k${k.id}"]`); }, ...kids()); b.dataset.k = 'k' + k.id; b.disabled = !folk.some(can);
        return curing === k.id ? make('div', '', b, forWhom(folk, can, q => done([q]), q => `${q.hp}/${q.stats().hp} HP`)) : b;
      }))] : []),
      make('div', 'wearing', ...me.pool.spots.map(({ id: s, name }) => { const i = me.item(me.worn[s]); return make('div', i ? '' : 'empty', i ? host.icon(i.icon) : make('span', 'noicon'), span('name', i?.name ?? 'Nothing'), span('num', name)); }))];
  }
  function quit() { const b = button('row', () => { if (sure !== 9) { sure = 9; draw('[data-k="quit"]'); return; } host.sound('open'); shut(); host.quit(); }, sure === 9 ? 'Anything not saved is lost. Leave?' : 'Back to the title screen'); b.dataset.k = 'quit'; return b; }
  /** Who comes first, second and so on. The player always leads. */
  function drawParty(g: Game): Node[] {
    const folk = g.party.all;
    return [make('div', 'list one', ...folk.map((q, i) => {
      const b = button('row' + (moving === i && i ? ' on' : ''), () => { if (moving) { if (moving !== i) g.party.swap(moving, i); moving = 0; } else moving = i; host.sound('blip'); draw(`[data-k="p${i}"]`); }, host.face(q.face), span('name', q.name), span('num', i >= PARTY ? 'Waits' : i ? rank(q) : 'Leads')); b.dataset.k = 'p' + i; b.disabled = !i; return b;
    })), make('p', 'does', moving ? `Who changes places with ${folk[moving].name}?` : `Tap someone to change the order. The first ${PARTY} fight, and monsters go for the ones in front more often.`)];
  }
  function drawSave(g: Game) {
    const when = (s: Saved) => new Date(s.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), may = !!done || g.maySave;
    return [make('div', 'list one', ...slots.map((s, n) => {
      const put = button('act', async () => { if (s && sure !== n) { sure = n; draw(`[data-k="s${n}"]`); return; } sure = -1; const v = g.snapshot(); if (await host.save(n, v)) { slots[n] = v; host.sound('good'); told = 'Saved.'; } else { host.sound('bad'); told = 'This browser is blocking storage, so it was not saved.'; } draw(`[data-k="s${n}"]`); }, s && sure === n ? 'Replace it?' : 'Save'); put.dataset.k = 's' + n;
      return make('div', 'slot', make('div', '', make('b', '', s ? off(g, 'level') ? s.place : `${s.place}, level ${s.level}` : `Slot ${n + 1} is empty`), span('', s ? `${clock(s.time)} played, ${when(s)}` : '')), ...(s ? [button('act', () => { host.sound('open'); shut(); host.load(s); }, 'Load')] : []), ...(may ? [put] : []));
    })), make('p', 'does', told || (may ? 'Saves are kept in this browser.' : 'You can’t save here.')), ...(done ? [] : [quit()])];
  }
  function go(k: Tab) { settings.leave(); tab = k; curing = moving = 0; slot = null; picked = null; sure = -1; told = ''; body.scrollTop = 0; host.sound('blip'); draw(k === 'status' && host.game()!.party.all.length < 2 ? `[data-k="tab-${k}"]` : '.body button'); }
  function shut() { open = false; tight = false; settings.leave(); host.root.hidden = true; const g = host.game(); if (g) g.halted = false; const then = done; done = null; host.closed(); then?.(); }
  function close() { if (tight && host.game()?.self.crowded) { host.sound('bad'); return; } host.sound('step'); shut(); }
  /** With `then`, an event shows only the save screen, and that is called once the player leaves it. */
  function show(then?: () => void, room = false) {
    const g = host.game(); if (!g || open || !then && !g.calm) return false;
    open = true; done = then ?? null; tight = room; tab = tabs(g)[0][0]; at = curing = moving = 0; slot = null; picked = null; told = ''; sure = -1; if (!done) g.halt(); host.root.hidden = false; host.sound('open'); draw(tight ? '.body .row' : `[data-k="tab-${tab}"]`);
    host.saves().then(s => { slots = s; if (open && tab === 'save') draw(done ? '[data-k=s0]' : `[data-k="tab-save"]`); }); return true;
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
    roam(e, k, host.root, cmds, body, () => host.sound('step')); return true;
  }
  return { show, close: () => { if (open) shut(); }, key, fresh, get open() { return open; } };
}
