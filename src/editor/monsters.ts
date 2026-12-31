import type { Project, GameMap } from '../engine/project';
import { FoeEvent, Monster, MOMENTS, Skill, Element, ELEMENTS, ELEMENT_NAMES, SCENES, Scene, CROWD, newMonster, newSkill, odd, shares } from '../engine/foes';
import { blow } from '../engine/battle';
import { Self, TOP } from '../engine/items';
import { MONSTER_NAMES } from '../starter/monsters';
import { loadImage } from '../engine/render';
import { clearGround } from '../engine/pics';
import { el, iconButton } from './dom';
import { dropBox, groupDrops } from './drops';
import type { EffectScreens } from './effects';
import type { DrawScreens } from './draw';

export interface MonsterHost { p(): Project; dlg: HTMLDialogElement; edit(fn: () => void, merge?: string): void; pic(m: Monster): HTMLCanvasElement; back(): void; /** Decodes a picture before it is used */ ready(m: Monster): Promise<void>; /** Closes the settings, to mark on the map where monsters turn up */ mark(): void; /** Plays one fight, straight from the editor */ fight(foes: number[]): void; say(s: string): void; draw: DrawScreens; effects: EffectScreens; /** Opens the steps of an event. `here`: the monster was opened from an event on the map. */ steps(monster: number, event: number, here: boolean): void }
const X = 'M6 6l12 12M18 6L6 18';
/** A monster's picture on a tile of its own, as big as fits. */
export function portrait(pic: HTMLCanvasElement, box = 48) {
  const c = el('canvas', { width: box * 2, height: box * 2, className: 'beast', 'aria-hidden': 'true' }), x = c.getContext('2d')!, fit = Math.min(box * 2 / pic.width, box * 2 / pic.height), k = fit >= 1 ? Math.floor(fit) : fit; c.style.width = c.style.height = box + 'px';
  x.imageSmoothingEnabled = k < 1; x.drawImage(pic, Math.round((box * 2 - pic.width * k) / 2), Math.round((box * 2 - pic.height * k) / 2), pic.width * k, pic.height * k); return c;
}
const about = (s: Skill, more: string) => [s.power > 0 && (s.kind === 'heal' ? `Heals ${s.power}` : s.kind === 'magic' ? `${s.power} damage` : `${s.power}% attack`), more, s.element && ELEMENT_NAMES[s.element], s.all && 'everyone', s.raises && 'gets someone up', `${s.mp} MP`, s.level ? `level ${s.level}` : 'not learned by level'].filter(Boolean).join(', ');

const WHEN: Record<FoeEvent['on'], string> = { falls: 'When it is beaten', wins: 'When it beats the player', health: 'When its health drops to…', hurt: 'When the player’s health drops to…' };
/** What sets off an event, in words */
export const momentOf = (m: Monster, e: FoeEvent) => e.on === 'falls' ? `When ${m.name} is beaten` : e.on === 'wins' ? `When ${m.name} beats the player` : `When ${e.on === 'health' ? `${m.name}’s` : 'the player’s'} health drops to ${e.at}%`;

export function monsterScreens(host: MonsterHost) {
  const { dlg } = host, P = () => host.p(), gives = (s: Skill) => about(s, host.effects.brief(s));
  const sheet = (...kids: Node[]) => { dlg.replaceChildren(el('div', { className: 'sheet' }, ...kids)); dlg.scrollTop = 0; };
  const number = (label: string, value: number, min: number, max: number, put: (n: number) => void, merge: string, after?: () => void) => { const i = el('input', { type: 'number', value: String(value), min: String(min), max: String(max), inputMode: 'numeric' }); i.oninput = () => { const n = Math.round(Number(i.value || 0)); if (Number.isFinite(n)) host.edit(() => put(Math.max(min, Math.min(max, n))), merge); after?.(); }; return el('label', {}, label, i); };
  const text = (label: string, value: string, put: (v: string) => void, merge: string, more = {}) => { const i = el('input', { type: 'text', value, maxLength: 40, ...more }); i.oninput = () => host.edit(() => put(i.value), merge); return el('label', {}, label, i); };
  const choice = (label: string, from: [string, string][], value: string, put: (v: string) => void) => { const s = el('select', {}, ...from.map(([v, t]) => el('option', { value: v, textContent: t, selected: v === value }))); s.onchange = () => put(s.value); return el('label', {}, label, s); };
  const chip = (on: boolean, t: string, onclick: () => void, title = '') => el('button', { type: 'button', className: 'chip', 'aria-pressed': on, textContent: t, title, onclick });
  const elements = (none: string): [string, string][] => [['', none], ...ELEMENTS.map(e => [e, ELEMENT_NAMES[e]] as [string, string])];
  const next = (list: { id: number }[]) => Math.max(0, ...list.map(q => q.id)) + 1;

  // ---- Monsters
  function list() {
    sheet(el('h2', { textContent: 'Monsters' }), el('div', { className: 'kinds' }, ...P().monsters.map(m => el('button', { type: 'button', className: 'soft item big', onclick: () => detail(m.id, list) }, portrait(host.pic(m)), el('b', { textContent: m.name }), el('span', { textContent: `${m.hp} HP, attack ${m.attack}` })))),
      el('p', { className: 'help flat', textContent: 'To meet them, tap an empty square with the Events tool and add a Monster, or open a map’s settings (the pencil beside its name) and let them turn up while walking.' }),
      el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft', textContent: 'Back', onclick: host.back }), el('button', { type: 'button', className: 'go', textContent: 'New monster', onclick: () => detail(add(), list, true) })));
  }
  function add() { const id = next(P().monsters); host.edit(() => { P().monsters.push(newMonster(id, 'New monster')); }); return id; }
  /** What a fight with it is like, so its numbers mean something. */
  function odds(m: Monster) {
    const p = P(), levels = [...new Set([p.hero.kit.level, 5, 10, 20])].filter(l => l >= p.hero.kit.level).slice(0, 4);
    return el('table', { className: 'odds' }, el('tr', {}, el('th', { textContent: 'Player level' }), el('th', { textContent: 'Hits to beat it' }), el('th', { textContent: 'Hits to beat the player' })), ...levels.map(level => { const t = new Self(p.items, { ...p.hero.kit, level }, [], undefined, undefined, p.classes).stats(), hits = (hp: number, n: number) => n < .5 ? 'never' : String(Math.ceil(hp / Math.max(1, n))); return el('tr', {}, el('td', { textContent: String(level) }), el('td', { textContent: hits(m.hp, blow(t.attack, m.defense)) }), el('td', { textContent: hits(t.hp, blow(m.attack, t.defense)) })); }));
  }
  /** Cuts off the empty edge, so the feet touch the ground, and keeps big files small. */
  async function picture(id: number, done: () => void) {
    const f = el('input', { type: 'file', accept: 'image/*' });
    f.onchange = async () => {
      const file = f.files?.[0]; if (!file) return; const url = URL.createObjectURL(file);
      try {
        const i = await loadImage(url), c = el('canvas', { width: i.naturalWidth, height: i.naturalHeight }), x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(i, 0, 0);
        const im = x.getImageData(0, 0, c.width, c.height), d = im.data; if (clearGround(im)) x.putImageData(im, 0, 0); let l = c.width, t = c.height, r = -1, b = -1; for (let q = 3, n = 0; q < d.length; q += 4, n++) if (d[q] > 8) { const a = n % c.width, e = Math.floor(n / c.width); l = Math.min(l, a); r = Math.max(r, a); t = Math.min(t, e); b = Math.max(b, e); }
        if (r < 0) throw new Error('That picture is empty.'); const w = r - l + 1, h = b - t + 1, k = Math.min(1, 512 / Math.max(w, h)), o = el('canvas', { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) }), y = o.getContext('2d')!; y.imageSmoothingQuality = 'high'; y.drawImage(c, l, t, w, h, 0, 0, o.width, o.height);
        const image = o.toDataURL('image/png'); await host.ready({ ...newMonster(0, ''), image }); host.edit(() => { const m = P().monsters.find(q => q.id === id); if (m) m.image = image; });
      } catch (e) { host.say((e as Error).message); const p = dlg.querySelector('#badpic'); if (p) { p.textContent = (e as Error).message; return; } } finally { URL.revokeObjectURL(url); }
      done();
    }; f.click();
  }
  /** What happens in a fight with it. The steps themselves are put together in the Events panel. */
  function eventBox(get: () => Monster | undefined, key: string, here: boolean): HTMLElement {
    const box = el('div', { className: 'drops', id: 'foeEvents' }), set = (fn: (list: FoeEvent[]) => void, merge?: string) => host.edit(() => { const q = get(); if (!q) return; const list = q.events ?? []; fn(list); if (list.length) q.events = list; else delete q.events; }, merge && key + merge);
    const paint = () => {
      const m = get(), list = m?.events ?? [], add = el('select', { 'aria-label': 'Add an event' }, el('option', { value: '', textContent: list.length ? 'Add another event…' : 'Add an event…' }), ...MOMENTS.map(k => el('option', { value: k, textContent: WHEN[k] }))); if (!m) return;
      add.onchange = () => { const on = add.value as FoeEvent['on']; if (!on) return; const id = next(list); set(q => { q.push({ id, on, at: on === 'hurt' ? 25 : 50, steps: [] }); }); paint(); box.querySelectorAll<HTMLElement>('.happens')[list.length]?.querySelector<HTMLElement>('input,select,.go')?.focus(); };
      box.replaceChildren(...list.map(e => {
        const change = (fn: (e: FoeEvent) => void, merge?: string) => set(q => { const o = q.find(o => o.id === e.id); if (o) fn(o); }, merge && e.id + merge), n = e.steps.length, title = WHEN[e.on].replace('…', '');
        return el('div', { className: 'happens' }, el('b', { textContent: title }), iconButton('Remove this event', X, () => { set(q => { q.splice(q.findIndex(o => o.id === e.id), 1); }); paint(); }),
          ...(e.on === 'health' || e.on === 'hurt' ? [number(e.on === 'health' ? 'Health, % (100 is as the fight starts)' : 'Health, % (of anyone in the party)', e.at, 1, 100, v => { const o = get()?.events?.find(o => o.id === e.id); if (o) o.at = v; }, `${key}at${e.id}`)] : []),
          ...(e.on === 'wins' ? [choice('Afterwards', [['', 'Game over'], ['on', 'The game goes on, with 1 HP']], e.goes ? 'on' : '', v => { change(o => { if (v) o.goes = true; else delete o.goes; }); paint(); })] : []),
          el('button', { type: 'button', className: n ? 'soft' : 'go', textContent: n ? `What happens (${n === 1 ? '1 step' : `${n} steps`})` : 'Add what happens', onclick: () => host.steps(m.id, e.id, here) }),
          ...(e.on === 'wins' && !e.goes ? [el('p', { className: 'help flat', textContent: 'The steps run first, and then it is game over, unless a Battle step says that losing carries on. To send the player somewhere instead, pick “The game goes on”.' })] : []));
      }), add);
    }; paint(); return box;
  }
  const toEvents = () => dlg.querySelector('#foeEvents')?.previousElementSibling?.scrollIntoView({ block: 'start' });
  /** `done` is where to go afterwards. `here`: it was opened from an event on the map. */
  function detail(id: number, done: () => void, fresh = false, here = false) {
    const get = () => P().monsters.find(q => q.id === id), m = get(); if (!m) { done(); return; } const key = `foe${id}`, set = (fn: (m: Monster) => void, k?: string) => host.edit(() => { const q = get(); if (q) fn(q); }, k && key + k);
    const again = () => { const t = dlg.scrollTop; detail(id, done, false, here); dlg.scrollTop = t; }, est = el('div', {}, odds(m)), fresher = () => est.replaceChildren(odds(get()!));
    const num = (label: string, k: 'hp' | 'attack' | 'defense' | 'speed' | 'xp', max = 9999) => number(label, m[k], k === 'hp' ? 1 : 0, max, n => set(q => { q[k] = n; }, k), key + k, fresher);
    const name = text('Name', m.name, v => { const q = get(); if (q) q.name = v.trim() || 'Monster'; }, key + 'n', { id: 'mname' }), heavy = el('input', { type: 'checkbox', checked: m.heavy }); heavy.onchange = () => set(q => { q.heavy = heavy.checked; });
    sheet(el('h2', { textContent: fresh ? 'New monster' : m.name }), name,
      el('div', { className: 'beasts' }, ...MONSTER_NAMES.map((n, k) => el('button', { type: 'button', title: n, 'aria-label': n, 'aria-pressed': !m.image && k === m.art, onclick: () => { set(q => { q.art = k; delete q.image; }); again(); } }, portrait(host.pic({ ...m, art: k, image: undefined })))),
        ...(m.image ? [el('button', { type: 'button', 'aria-label': 'Your picture', 'aria-pressed': true }, portrait(host.pic(m)))] : []), el('button', { type: 'button', className: 'own', textContent: 'Use your own picture', onclick: () => picture(id, again) })), el('div', { className: 'row' }, el('button', { type: 'button', className: 'soft', textContent: 'Edit pixels', onclick: () => host.draw.monster(id, again) }), el('button', { type: 'button', className: 'soft', textContent: 'Draw a new one', onclick: () => host.draw.fresh(['monster'], { id, done: again }) })), el('p', { id: 'badpic', className: 'bad' }),
      el('div', { className: 'row nums' }, num('HP', 'hp', 99999), num('Attack', 'attack'), num('Defense', 'defense'), num('Speed', 'speed')), est,
      el('h3', { textContent: 'In a fight' }), choice('Weak to', elements('Nothing'), m.weak, v => set(q => { q.weak = v as Element; })), el('label', { className: 'check' }, heavy, 'Gets ready for big blows'), el('p', { className: 'help flat', textContent: 'It shows a turn ahead when a big blow is coming, so the player can guard.' }),
      el('h3', { textContent: 'Skills it uses' }), el('div', { className: 'chips' }, ...P().skills.map(s => chip(m.skills.includes(s.id), s.name, () => { set(q => { q.skills = q.skills.includes(s.id) ? q.skills.filter(i => i !== s.id) : [...q.skills, s.id]; }); again(); }, gives(s)))),
      ...host.effects.several('Never gets', m.safe ?? [], ids => { const q = get(); if (q) { if (ids.length) q.safe = ids; else delete q.safe; } }, again),
      el('h3', { textContent: 'When it is beaten' }), el('div', { className: 'row nums' }, num('Experience', 'xp', 99999)), dropBox(host, get, () => { /* a monster always has some */ }, key + 'd'),
      el('h3', { textContent: 'Events in a fight' }), el('p', { className: 'help flat', textContent: 'Let something happen in every fight with it: someone talks, a switch turns on, the music changes. Each one happens at most once in a fight.' }), eventBox(get, key + 'e', here),
      el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft bad', textContent: 'Remove', onclick: () => { host.edit(() => { const p = P(); p.monsters = p.monsters.filter(q => q.id !== id); }); done(); } }), el('button', { type: 'button', className: 'soft', textContent: 'Try a fight', onclick: () => host.fight([id]) }), el('button', { type: 'button', className: 'go', textContent: 'Done', onclick: done })));
    if (fresh) { const i = dlg.querySelector<HTMLInputElement>('#mname')!; i.focus(); i.select(); }
  }

  // ---- Skills
  function skills() {
    sheet(el('h2', { textContent: 'Skills' }), el('div', { className: 'kinds' }, ...P().skills.map(s => el('button', { type: 'button', className: 'soft', onclick: () => skill(s.id, skills) }, el('b', { textContent: s.name }), el('span', { textContent: gives(s) })))),
      el('p', { className: 'help flat', textContent: 'The player learns a skill at its level, or from the Teach skill step. With a class, the player learns what is in Edit classes instead. What party members learn is in Edit party. Monsters can use any of them, and need no MP.' }),
      el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft', textContent: 'Back', onclick: host.back }), el('button', { type: 'button', className: 'go', textContent: 'New skill', onclick: () => skill(addSkill(), skills, true) })));
  }
  function addSkill() { const id = next(P().skills); host.edit(() => { P().skills.push(newSkill(id, 'New skill')); }); return id; }
  function skill(id: number, done: () => void, fresh = false) {
    const get = () => P().skills.find(q => q.id === id), s = get(); if (!s) { done(); return; } const key = `skill${id}`, set = (fn: (s: Skill) => void) => host.edit(() => { const q = get(); if (q) fn(q); }), again = () => { const t = dlg.scrollTop; skill(id, done); dlg.scrollTop = t; };
    const kinds: [Skill['kind'], string, number][] = [['hit', 'Weapon blow', 150], ['magic', 'Magic', 12], ['heal', 'Healing', 15]], all = el('input', { type: 'checkbox', checked: s.all }); all.onchange = () => set(q => { q.all = all.checked; });
    const up = el('input', { type: 'checkbox', checked: !!s.raises }); up.onchange = () => set(q => { if (up.checked) q.raises = true; else delete q.raises; });
    sheet(el('h2', { textContent: fresh ? 'New skill' : s.name }), text('Name', s.name, v => { const q = get(); if (q) q.name = v.trim() || 'Skill'; }, key + 'n', { id: 'sname' }), text('Description', s.about, v => { const q = get(); if (q) q.about = v; }, key + 'a', { maxLength: 200, placeholder: 'Shown in the menu' }),
      el('div', { className: 'chips' }, ...kinds.map(([k, t, power]) => chip(s.kind === k, t, () => { if (s.kind === k) return; set(q => { q.kind = k; q.power = power; if (k !== 'heal') delete q.cures; }); again(); }))),
      el('div', { className: 'row nums' }, number(s.kind === 'hit' ? 'Strength, % of an attack' : s.kind === 'magic' ? 'Damage at level 1' : 'Heals at level 1', s.power, 0, 9999, n => { const q = get(); if (q) q.power = n; }, key + 'p'), number('Costs MP', s.mp, 0, 9999, n => { const q = get(); if (q) q.mp = n; }, key + 'm'), number('Learned at level', s.level, 0, TOP, n => { const q = get(); if (q) q.level = n; }, key + 'l')),
      el('p', { className: 'help flat', textContent: `${s.kind === 'hit' ? 'Uses attack, and defense takes some off.' : s.kind === 'magic' ? 'Ignores attack and defense, and grows by a tenth each level.' : 'Grows by a tenth each level. The player can also use it from the menu.'} Level 0 means it is never learned by level. With 0 ${s.kind === 'heal' ? 'healing' : 'damage'} only its effect counts.` }),
      ...(s.kind === 'heal' ? [] : [choice('Element', elements('None'), s.element, v => set(q => { q.element = v as Element; }))]), el('label', { className: 'check' }, all, s.kind === 'heal' ? 'Heals the whole party' : 'Hits everyone on the other side'), ...(s.kind === 'heal' ? [el('label', { className: 'check' }, up, 'Gets someone back up who fell')] : []),
      host.effects.lays('Also makes them', get, key, again), ...(s.kind === 'heal' ? host.effects.cures('Cures', get, again) : []),
      el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft bad', textContent: 'Remove', onclick: () => { host.edit(() => { const p = P(); p.skills = p.skills.filter(q => q.id !== id); for (const m of p.monsters) m.skills = m.skills.filter(q => q !== id); for (const j of p.classes) j.learns = j.learns.filter(l => l[0] !== id); }); done(); } }), el('button', { type: 'button', className: 'go', textContent: 'Done', onclick: done })));
    if (fresh) { const i = dlg.querySelector<HTMLInputElement>('#sname')!; i.focus(); i.select(); }
  }

  /** Up to four monsters, each with a cross, and a way to add one. Used for map groups and the Battle step. */
  function group(ids: number[], put: (ids: number[]) => void, redraw: () => void, fresh?: () => void) {
    const add = el('select', { 'aria-label': 'Add a monster' }, el('option', { value: '', textContent: ids.length ? 'And…' : 'Pick a monster…' }), ...P().monsters.map(m => el('option', { value: String(m.id), textContent: m.name })), ...(fresh ? [el('option', { value: 'new', textContent: 'Make a new monster…' })] : []));
    add.onchange = () => { if (add.value === 'new') fresh!(); else if (add.value) { host.edit(() => put([...ids, Number(add.value)])); redraw(); } };
    return el('div', { className: 'group' }, ...ids.map((id, i) => { const m = P().monsters.find(q => q.id === id); return el('span', { className: 'member' }, ...(m ? [portrait(host.pic(m), 32)] : []), m?.name ?? 'Deleted', iconButton(`Take out ${m?.name ?? 'this one'}`, X, () => { host.edit(() => put(ids.filter((_, k) => k !== i))); redraw(); })); }), ...(ids.length < CROWD ? [add] : []));
  }
  const PLACES: Record<Scene, string> = { auto: 'Fits the ground', field: 'Field', cave: 'Cave', room: 'Indoors', night: 'Night' };
  /** The part of a map's settings about monsters that turn up by themselves. */
  function wild(m: GameMap): HTMLElement {
    const box = el('div', { className: 'stack wild' }), have = () => m.wild ??= { every: 20, groups: [] };
    /** What the chances come to: in each empty box, and in words when the ones set don't make 100. */
    const round = (n: number) => String(Math.round(n * 10) / 10), sum = el('p', { className: 'help flat', role: 'status' });
    const tally = () => {
      const w = m.wild; if (!w) return; const parts = shares(w, P().monsters), live = w.groups.map(g => g.some(id => P().monsters.some(q => q.id === id))), odds = w.groups.map((_, i) => live[i] ? w.odds?.[i] ?? null : 0), total = odds.reduce<number>((n, o) => n + (o ?? 0), 0), free = odds.includes(null);
      box.querySelectorAll<HTMLInputElement>('.odds input').forEach((q, i) => { q.placeholder = round(parts[i]); });
      sum.textContent = !live.includes(true) ? '' : !free && !total ? 'Every group is at 0%, so no monsters turn up here.' : total > 100.01 || (!free && total < 99.99) ? `The chances add up to ${round(total)}%, so the game scales them to fit 100%: ${parts.filter((_, i) => live[i]).map(n => round(n) + '%').join(', ')}.` : free ? 'When a battle starts, this is how likely each group is. Groups with an empty box share what is left evenly.' : 'When a battle starts, this is how likely each group is.';
    };
    const chance = (i: number) => { const q = el('input', { type: 'number', min: '0', max: '100', step: 'any', inputMode: 'decimal', value: String(m.wild?.odds?.[i] ?? '') }); q.setAttribute('aria-label', `Chance of group ${i + 1}, in percent`);
      q.oninput = () => { host.edit(() => { const w = have(), odds = w.groups.map((_, k) => k === i ? odd(q.value) : w.odds?.[k] ?? null); if (odds.some(o => o !== null)) w.odds = odds; else delete w.odds; }, `odds${m.id}.${i}`); tally(); };
      return el('label', { className: 'odds' }, 'Chance', q, '%'); };
    const paint = () => {
      const w = m.wild ?? { every: 20, groups: [] }, marked = m.zone.reduce((n, v) => n + v, 0);
      box.replaceChildren(el('h2', { textContent: 'Monsters here' }), ...(w.groups.length ? [] : [el('p', { className: 'help flat', textContent: 'Add a group, and it can turn up while the player walks around on this map.' })]),
        ...w.groups.map((g, i) => el('div', { className: 'answer top pack' }, el('div', { className: 'stack' }, group(g, ids => { have().groups[i] = ids; }, paint), chance(i), groupDrops(host, () => m.wild?.prizes?.[i] ?? undefined, d => { const w = have(); w.prizes = w.groups.map((_, k) => k === i ? d : w.prizes?.[k] ?? null); }, `prize${m.id}.${i}`)), iconButton('Remove this group', 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', () => { host.edit(() => { const w = have(); w.groups.splice(i, 1); w.odds?.splice(i, 1); w.prizes?.splice(i, 1); if (!w.prizes?.some(Boolean)) delete w.prizes; if (!w.odds?.some(o => o !== null)) delete w.odds; }); paint(); }))), ...(w.groups.length ? [sum] : []),
        el('button', { type: 'button', className: 'soft', textContent: 'Add a group', onclick: () => { host.edit(() => { const w = have(); w.groups.push([]); w.odds?.push(null); w.prizes?.push(null); }); paint(); } }),
        ...(w.groups.length ? [el('div', { className: 'when' }, el('span', { textContent: `Where: ${marked ? `only on ${marked} marked ${marked === 1 ? 'square' : 'squares'}` : 'anywhere on this map'}` }), el('button', { type: 'button', className: 'soft', textContent: 'Mark where on the map', onclick: host.mark }))] : []),
        el('div', { className: 'row' }, ...(w.groups.length ? [number('Steps between fights, about', w.every, 1, 999, n => { have().every = n; }, 'wild' + m.id)] : []), choice('Battle background', SCENES.map(s => [s, PLACES[s]]), w.scene ?? 'auto', v => host.edit(() => { have().scene = v as Scene; }))));
      tally();
    }; paint(); return box;
  }
  return { list, detail, toEvents, add, skills, skill, addSkill, group, wild };
}
