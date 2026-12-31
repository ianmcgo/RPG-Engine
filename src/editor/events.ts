import type { Project, GameMap, GameEvent, Hero, Trigger } from '../engine/project';
import { STEPS, OPS, wanted, Step, Cond, Field, Option } from '../engine/steps';
import { LOOKS } from '../starter/art';
import { BEAST, Drops } from '../engine/foes';
import { groupDrops } from './drops';
import type { Film, Media } from '../engine/films';
import { namesOf } from './variables';
import { el, iconButton } from './dom';
import type { picScreens } from './pics';

/** What the event editor needs from the rest of the app. */
export interface Host {
  p(): Project; map(): GameMap;
  /** Makes a change that can be undone. Changes with the same `merge` key are undone together. */
  edit(fn: () => void, merge?: string): void;
  redraw(): void; say(s: string): void; face(look: number): HTMLCanvasElement; pics: ReturnType<typeof picScreens>;
  tileCanvas(v: number): HTMLCanvasElement; pickedTile(): number;
  pickPlace(at: { map: number; x: number; y: number } | null, done: (to: { map: number; x: number; y: number }) => void): void;
  makeRoom(ev: GameEvent, step: Step): void; wayBack(ev: GameEvent, to: { map: number; x: number; y: number }): void;
  /** The stats and belongings part of the player's panel */
  kit(): HTMLElement[];
  itemIcon(n: number): HTMLElement; /** Makes an item, opens it, and gives its number */ newItem(): number;
  /** A monster's picture, by id */ beast(id: number): HTMLElement; /** Opens what happens in a fight with a monster */ foeEvents(id: number): void; group(ids: number[], put: (ids: number[]) => void, redraw: () => void): HTMLElement; /** Makes a skill, opens it, and gives its number */ newSkill(): number; /** Makes someone who can join, opens them, and gives their number */ newFriend(): number; newEffect(): number; newClass(): number;
  /** Picks a song or a sound, with a button to hear it */ song(value: string, put: (v: string) => void, label: string, from: [string, string][]): HTMLElement; noise(value: string, put: (v: string) => void, label: string): HTMLElement;
  /** Adds an image, GIF or video from a file, and gives its number */ newFilm(media: Media | undefined, busy: () => void, done: (id: number) => void, fail: (s: string) => void): void; filmFace(f: Film): HTMLElement;
  /** Puts a button for adding a file under a song or sound */ upload(box: HTMLElement, put: (v: string) => void, done: () => void): HTMLElement;
  remove(ev: GameEvent): void; copy(ev: GameEvent): void;
}
const ARROWS: [string, string, string][] = [['l', 'Left', 'M19 12H5M11 6l-6 6 6 6'], ['u', 'Up', 'M12 19V5M6 11l6-6 6 6'], ['d', 'Down', 'M12 5v14M6 13l6 6 6-6'], ['r', 'Right', 'M5 12h14M13 6l6 6-6 6']];
const SLANTS: typeof ARROWS = [['q', 'Up and left', 'M18 18L6 6M6 14V6h8'], ['e', 'Up and right', 'M6 18L18 6M10 6h8v8'], ['z', 'Down and left', 'M18 6L6 18M6 10v8h8'], ['c', 'Down and right', 'M6 6l12 12M18 10v8h-8']];
const UP = 'M12 19V5M6 11l6-6 6 6', DOWN = 'M12 5v14M6 13l6 6 6-6', COPY = 'M9 9h11v11H9zM5 15H4V4h11v1', BIN = 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', PASTE = 'M8 5H5v16h14V5h-3M8 3h8v4H8z';
let clip: Step[] = [], seq = 0;

/** Steps that belong to an item or a monster */
export interface Used { title: string; about: string; /** What the way back is called */ to: string; back(): void }
export function eventEditor(host: Host) {
  let who: GameEvent | Hero | null = null, open: Step | null = null, pane: HTMLElement;
  /** Set while the steps belong to an item or a monster, which has no place on a map and no looks */
  let used: Used | null = null;
  const key = (extra: string) => `ev${(who as GameEvent)?.id ?? 'hero'}-${host.map().id}-${extra}`;
  /** Draws the whole panel again after steps are added, moved or removed, keeping the place. */
  const again = (focus?: Step) => { const top = pane.scrollTop; draw(pane, who, used); pane.scrollTop = top; if (focus) { const c = pane.querySelector<HTMLElement>(`[data-step="${ids.get(focus)}"]`); c?.scrollIntoView({ block: 'nearest' }); (c?.querySelector<HTMLElement>('textarea,input,select,.filmpick>.go') ?? c)?.focus(); } };
  const ids = new WeakMap<Step, number>(), idOf = (s: Step) => { let n = ids.get(s); if (!n) ids.set(s, n = ++seq); return n; };
  const change = (fn: () => void) => { host.edit(fn); };

  const suggest = (kind: 'switch' | 'number') => { const id = 'list-' + kind; pane.querySelector('#' + id) ?? pane.append(el('datalist', { id }, ...namesOf(host.p(), kind).map(n => el('option', { value: n })))); return id; };
  const nameBox = (kind: 'switch' | 'number', value: string, put: (v: string) => void, merge: string, label: string) => {
    const box = el('input', { type: 'text', value, placeholder: kind === 'switch' ? 'Name, like: met the king' : 'Name, like: gold', maxLength: 40, 'aria-label': label, 'list': suggest(kind) });
    // Names are typed the same way they are shown in text, so braces are left out.
    box.oninput = () => { const v = box.value.replace(/[{}]/g, ''); host.edit(() => put(v), merge); }; return box;
  };
  const picker = (from: [string | boolean, string][], value: unknown, put: (v: string) => void, label: string) => { const s = el('select', { 'aria-label': label }, ...from.map(([v, t]) => el('option', { value: String(v), textContent: t, selected: String(v) === String(value) }))); s.onchange = () => put(s.value); return s; };
  /** A plain number, or the name of one of the game's numbers. */
  const valueBox = (value: unknown, put: (v: number | string) => void, merge: string, label: string, min?: number, max?: number) => {
    const box = el('input', { type: 'text', value: String(value ?? 0), inputMode: 'text', 'aria-label': label, 'list': suggest('number'), className: 'short' });
    box.oninput = () => { const v = box.value.trim(), n = Number(v); host.edit(() => put(v === '' ? 0 : Number.isFinite(n) ? Math.max(min ?? -1e9, Math.min(max ?? 1e9, n)) : v.replace(/[{}]/g, '')), merge); }; return box;
  };
  /** One of the project's items, or a new one. */
  const itemBox = (value: number, put: (n: number) => void, done: () => void) => {
    const list = host.p().items, now = list.find(i => i.id === value), s = el('select', { 'aria-label': 'Item' }, ...(now ? [] : [el('option', { value: '', selected: true, textContent: value ? 'Deleted item' : 'Pick an item' })]), ...list.map(i => el('option', { value: String(i.id), textContent: i.name, selected: i === now })), el('option', { value: 'new', textContent: 'Make a new item…' }));
    s.onchange = () => { if (s.value === 'new') { const id = host.newItem(); change(() => put(id)); } else change(() => put(Number(s.value))); done(); };
    return el('div', { className: 'pickitem' }, ...(now ? [host.itemIcon(now.icon)] : []), s);
  };
  /** Someone who can be in the party, or a new one. */
  const friendBox = (value: number, put: (n: number) => void, done: () => void, hero = false, all = false) => {
    const list = host.p().friends, now = list.find(k => k.id === value), s = el('select', { 'aria-label': 'Party member' }, ...(hero ? [el('option', { value: '0', textContent: host.p().hero.name, selected: !value })] : []), ...(all ? [el('option', { value: '-1', textContent: 'Everyone', selected: value === -1 })] : []), ...(now || hero && !value || all && value === -1 ? [] : [el('option', { value: '', selected: true, textContent: value ? 'Deleted person' : 'Pick someone' })]), ...list.map(k => el('option', { value: String(k.id), textContent: k.name, selected: k === now })), el('option', { value: 'new', textContent: 'Make someone new…' }));
    s.onchange = () => { if (!s.value) return; const id = s.value === 'new' ? host.newFriend() : Number(s.value); change(() => put(id)); done(); }; return s;
  };
  /** What a shop has, in the order it is shown there. */
  const goodsBox = (ids: number[], put: (v: number[]) => void, done: () => void) => {
    const list = host.p().items, rest = list.filter(i => !ids.includes(i.id)), add = el('select', { 'aria-label': 'Add something for sale' }, el('option', { value: '', textContent: ids.length ? 'And…' : 'Pick an item…' }), ...rest.map(i => el('option', { value: String(i.id), textContent: `${i.name}, ${i.price}` })), el('option', { value: 'new', textContent: 'Make a new item…' }));
    add.onchange = () => { if (!add.value) return; const id = add.value === 'new' ? host.newItem() : Number(add.value); change(() => put([...ids, id])); done(); };
    return el('div', { className: 'group' }, ...ids.map(id => { const i = list.find(q => q.id === id); return el('span', { className: 'member' }, ...(i ? [host.itemIcon(i.icon)] : []), i ? `${i.name}, ${i.price}` : 'Deleted', iconButton(`Take out ${i?.name ?? 'this one'}`, 'M6 6l12 12M18 6L6 18', () => { change(() => put(ids.filter(q => q !== id))); done(); })); }), add);
  };
  const skillBox = (value: number, put: (n: number) => void, done: () => void) => {
    const list = host.p().skills, now = list.find(k => k.id === value), s = el('select', { 'aria-label': 'Skill' }, ...(now ? [] : [el('option', { value: '', selected: true, textContent: value ? 'Deleted skill' : 'Pick a skill' })]), ...list.map(k => el('option', { value: String(k.id), textContent: k.name, selected: k === now })), el('option', { value: 'new', textContent: 'Make a new skill…' }));
    s.onchange = () => { const id = s.value === 'new' ? host.newSkill() : Number(s.value); change(() => put(id)); done(); }; return s;
  };
  /** An effect. `any` is what no effect in particular is called, where that is possible. */
  const effectBox = (value: number, put: (n: number) => void, done: () => void, any = '') => {
    const list = host.p().effects, now = list.find(k => k.id === value), s = el('select', { 'aria-label': 'Effect' }, ...(any ? [el('option', { value: '0', textContent: any, selected: !value })] : []), ...(now || any && !value ? [] : [el('option', { value: '', selected: true, textContent: value ? 'Deleted effect' : 'Pick an effect' })]), ...list.map(k => el('option', { value: String(k.id), textContent: k.name, selected: k === now })), el('option', { value: 'new', textContent: 'Make a new effect…' }));
    s.onchange = () => { if (!s.value) return; const id = s.value === 'new' ? host.newEffect() : Number(s.value); change(() => put(id)); done(); }; return s;
  };
  /** A class. With `ask`, the player can be left to choose. */
  const classBox = (value: number, put: (n: number) => void, done: () => void, ask = false) => {
    const list = host.p().classes, now = list.find(j => j.id === value), s = el('select', { 'aria-label': 'Which class' }, ...(ask ? [el('option', { value: '-1', textContent: 'The player chooses', selected: value === -1 })] : []), el('option', { value: '0', textContent: 'No class', selected: !value }), ...(now || !value || ask && value === -1 ? [] : [el('option', { value: '', selected: true, textContent: 'Deleted class' })]), ...list.map(j => el('option', { value: String(j.id), textContent: j.name, selected: j === now })), el('option', { value: 'new', textContent: 'Make a new class…' }));
    s.onchange = () => { if (!s.value) return; const id = s.value === 'new' ? host.newClass() : Number(s.value); change(() => put(id)); done(); }; return s;
  };
  /** An image, GIF or video, and a button to add one right here. */
  const filmBox = (s: Step, f: Field, put: (n: number) => void, done: () => void) => {
    const media = f.media, value = Number(s[f.key]), films = host.p().films, now = films.find(q => q.id === value), list = films.filter(q => !media || q.kind === media || q === now), what = media ? { image: 'an image', gif: 'a GIF', video: 'a video' }[media] : 'a file';
    const told = el('p', { className: 'bad', role: 'status' }), pick = el('select', { 'aria-label': 'Which file' }, ...(f.all ? [el('option', { value: '-1', textContent: 'Everything', selected: value === -1 })] : []), ...(now || f.all && value === -1 ? [] : [el('option', { value: '', selected: true, textContent: value ? 'Deleted file' : `Pick ${what}` })]), ...list.map(q => el('option', { value: String(q.id), textContent: q.name, selected: q === now })));
    pick.onchange = () => { if (pick.value) { change(() => put(Number(pick.value))); done(); } };
    const add = el('button', { type: 'button', className: list.length ? 'soft' : 'go', textContent: list.length ? 'Add a file from this device' : `Choose ${what} from this device`, onclick: () => host.newFilm(media, () => { add.disabled = true; told.className = 'help flat'; told.textContent = 'Looking at it…'; }, id => { change(() => put(id)); done(); }, t => { add.disabled = false; told.className = 'bad'; told.textContent = t; }) });
    return el('div', { className: 'filmpick' }, ...(now ? [host.filmFace(now)] : []), ...(list.length || f.all || value ? [pick] : []), ...(f.all ? [] : [add]), told);
  };
  function looks(value: number, put: (n: number) => void, more: HTMLElement[] = [], beasts = true) {
    const row = el('div', { className: 'looks' }, ...more);
    LOOKS.forEach((l, i) => { row.append(el('button', { type: 'button', 'aria-label': l.name, title: l.name, 'aria-pressed': value === i, onclick: () => put(i) }, host.face(i))); });
    if (beasts) for (const m of host.p().monsters) row.append(el('button', { type: 'button', 'aria-label': m.name, title: m.name, 'aria-pressed': value === BEAST + m.id, onclick: () => put(BEAST + m.id) }, host.beast(m.id)));
    return row;
  }
  function condition(c: Cond, put: (c: Cond) => void, merge: string, first: boolean, drop?: () => void) {
    const row = el('div', { className: 'cond' });
    const kinds: [string, string][] = [['switch', 'Switch'], ['number', 'Number'], ['item', 'Has item'], ...(host.p().bag || c.test === 'room' ? [['room', 'Has room for'] as [string, string]] : []), ['party', 'In the party'], ['effect', 'Has effect'], ['class', 'Class'], ...(first ? [['first', 'First time only'] as [string, string]] : [])];
    row.append(picker(kinds, c.test, v => { change(() => put(v === 'switch' ? { test: 'switch', name: '', is: true } : v === 'number' ? { test: 'number', name: '', op: '≥', value: 1 } : v === 'item' || v === 'room' ? { test: v, item: 0, count: 1 } : v === 'party' ? { test: 'party', who: host.p().friends[0]?.id ?? 0, is: true } : v === 'effect' ? { test: 'effect', effect: 0, is: true } : v === 'class' ? { test: 'class', who: 0, job: host.p().classes[0]?.id ?? 0, is: true } : { test: 'first' })); again(); }, 'Kind of check'));
    if (c.test === 'switch') row.append(nameBox('switch', c.name, v => { c.name = v; }, merge + 'n', 'Switch name'), picker([['true', 'is on'], ['false', 'is off']], c.is, v => change(() => { c.is = v === 'true'; }), 'On or off'));
    if (c.test === 'number') row.append(nameBox('number', c.name, v => { c.name = v; }, merge + 'n', 'Number name'), picker(OPS.map(o => [o, o]), c.op, v => change(() => { c.op = v as typeof c.op; }), 'Compare'), valueBox(c.value, v => { c.value = v; }, merge + 'v', 'Compare with'));
    if (c.test === 'party') row.append(friendBox(c.who, v => { c.who = v; }, () => again()), picker([['true', 'is there'], ['false', 'is not there']], c.is, v => change(() => { c.is = v === 'true'; }), 'There or not'));
    if (c.test === 'effect') row.append(picker([['true', 'Someone is'], ['false', 'Nobody is']], c.is, v => change(() => { c.is = v === 'true'; }), 'Someone or nobody'), effectBox(c.effect, v => { c.effect = v; }, () => again(), 'Under any effect'));
    if (c.test === 'class') row.append(friendBox(c.who, v => { c.who = v; }, () => again(), true), picker([['true', 'has'], ['false', 'does not have']], c.is, v => change(() => { c.is = v === 'true'; }), 'Has it or not'), classBox(c.job, v => { c.job = v; }, () => again()));
    if (c.test === 'item' || c.test === 'room') { const n = el('input', { type: 'number', className: 'short', min: '1', max: '99', value: String(c.count), 'aria-label': c.test === 'room' ? 'This many' : 'At least this many' }); n.oninput = () => { const v = Math.round(Number(n.value)); if (v >= 1) host.edit(() => { c.count = Math.min(99, v); }, merge + 'c'); }; row.append(itemBox(c.item, v => { c.item = v; }, () => again()), n); }
    if (drop) row.append(iconButton('Remove this condition', 'M6 6l12 12M18 6L6 18', drop));
    return row;
  }

  function field(s: Step, f: Field): Node[] {
    const merge = key(idOf(s) + f.key), put = (v: unknown) => { s[f.key] = v; }, lab = (n: Node) => [el('label', {}, f.label, n)];
    switch (f.kind) {
      case 'long': { const t = el('textarea', { value: s[f.key] ?? '', rows: 2, placeholder: f.label, 'aria-label': f.label }); t.oninput = () => { host.edit(() => put(t.value), merge); grow(t); }; requestAnimationFrame(() => grow(t)); return [t]; }
      case 'text': { const ev = who as GameEvent; if (f.optional && s[f.key] === undefined) return [el('button', { type: 'button', className: 'link', textContent: `${f.label}: ${ev.look >= 0 && !ev.tile ? ev.name : 'nobody'}`, onclick: () => { change(() => put(ev.look >= 0 ? ev.name : '')); again(s); } })];
        const i = el('input', { type: 'text', value: s[f.key] ?? '', maxLength: 40 }); i.oninput = () => host.edit(() => put(i.value), merge); return lab(i); }
      case 'switch': case 'number': return [nameBox(f.kind, String(s[f.key] ?? ''), put, merge, f.label)];
      case 'value': return lab(valueBox(s[f.key], put, merge, f.label, f.min, f.max));
      case 'pick': return [picker(used ? f.from!.filter(o => o[0] !== 'this') : f.from!, s[f.key], v => { change(() => put(v)); if (STEPS[s.do].fields.some(q => q.only || q.when || q.kind === 'effect')) again(s); }, f.label)];
      case 'look': return [looks(Number(s[f.key]), n => { change(() => put(n)); again(); }), host.pics.row(Number(s[f.key]), n => change(() => put(n)), () => again())];
      case 'item': return [itemBox(Number(s[f.key]), put, () => again(s))];
      case 'foes': { const ids = (s[f.key] ?? []) as number[]; return [host.group(ids, put, () => again(s)), ...[...new Set(ids)].flatMap(id => { const m = host.p().monsters.find(q => q.id === id), n = m?.events?.length; return m ? [el('button', { type: 'button', className: 'soft wide', textContent: `Events for ${m.name} in a fight${n ? ` (${n})` : '…'}`, onclick: () => host.foeEvents(id) })] : []; })]; }
      case 'drops': return [groupDrops(host, () => s[f.key] as Drops | undefined, put, merge)];
      case 'skill': return [skillBox(Number(s[f.key]), put, () => again(s))];
      case 'spot': { const list = host.p().spots, now = list.find(q => q.id === s[f.key]); return [picker([['all', 'All their armor'], ...list.filter(q => q.kind === 'armor' || q === now).map((q): [string, string] => [q.id, q.name]), ...(now || s[f.key] === 'all' ? [] : [[String(s[f.key]), 'Deleted spot'] as [string, string]])], s[f.key], v => change(() => put(v)), f.label)]; }
      case 'friend': return f.hero ? [el('label', {}, f.label, friendBox(Number(s[f.key] ?? 0), put, () => again(s), true, f.all))] : [friendBox(Number(s[f.key]), put, () => again(s))];
      case 'effect': return [effectBox(Number(s[f.key]), put, () => again(s), s.op === 'cure' ? 'Everything' : '')];
      case 'class': return [el('label', {}, f.label, classBox(Number(s[f.key] || 0), put, () => again(s), f.all))];
      case 'film': return [filmBox(s, f, put, () => again(s))];
      case 'goods': return [goodsBox((s[f.key] ?? []) as number[], put, () => again(s))];
      case 'song': { const set = (v: string) => change(() => put(v)); return [host.upload(el('label', {}, f.label, host.song(String(s[f.key] ?? ''), set, f.label, f.from as [string, string][])), set, () => again(s))]; }
      case 'sound': { const set = (v: string) => change(() => put(v)); return [host.upload(host.noise(String(s[f.key] ?? ''), set, f.label), set, () => again(s))]; }
      case 'cond': return [condition(s[f.key] as Cond, c => put(c), merge, true)];
      case 'path': {
        const show = el('span', { className: 'path' }), paint = () => { show.textContent = String(s[f.key]).replace(/[dlurqezc]/g, k => ({ d: '↓', l: '←', u: '↑', r: '→', q: '↖', e: '↗', z: '↙', c: '↘' })[k]!) || 'Tap the arrows'; }; paint();
        return [el('div', { className: 'arrows' }, ...[...ARROWS, ...(host.p().eight || /[qezc]/.test(String(s[f.key])) ? SLANTS : [])].map(([k, n, d]) => iconButton(n, d, () => { change(() => put(String(s[f.key]) + k)); paint(); })), iconButton('Remove last', 'M21 5H9l-6 7 6 7h12zM12 9l6 6M18 9l-6 6', () => { change(() => put(String(s[f.key]).slice(0, -1))); paint(); })), show];
      }
      case 'place': {
        const to = s[f.key] as { map: number; x: number; y: number } | null, m = to && host.p().maps.find(q => q.id === to.map), ev = who as GameEvent;
        const out: Node[] = [el('button', { type: 'button', className: 'soft wide', textContent: m ? `${m.name} (${to!.x + 1}, ${to!.y + 1})` : to ? 'That map was deleted. Pick again' : 'Pick the spot', onclick: () => host.pickPlace(m ? to : null, v => { change(() => put(v)); again(s); }) })];
        if (used) return out;
        if (!m) out.push(el('button', { type: 'button', className: 'soft wide', textContent: 'Make a new room for it', onclick: () => host.makeRoom(ev, s) }));
        else if (!m.events.some(e => e.steps.some(q => q.do === 'go' && (q.to as { map: number } | null)?.map === host.map().id))) out.push(el('button', { type: 'button', className: 'soft wide', textContent: 'Add the way back', onclick: () => host.wayBack(ev, to!) }));
        return out;
      }
      case 'steps': return [el('div', { className: 'branch' }, el('b', { textContent: f.label }), stepList(s[f.key] as Step[]))];
      case 'options': {
        const list = s[f.key] as Option[];
        return [...list.map((o, i) => { const t = el('input', { type: 'text', value: o.text, maxLength: 80, 'aria-label': `Answer ${i + 1}` }); t.oninput = () => host.edit(() => { o.text = t.value; }, merge + i);
          return el('div', { className: 'branch' }, el('div', { className: 'answer' }, t, ...(list.length > 1 ? [iconButton('Remove this answer', 'M6 6l12 12M18 6L6 18', () => { change(() => { list.splice(i, 1); }); again(); })] : [])), stepList(o.steps)); }),
          ...(list.length < 6 ? [el('button', { type: 'button', className: 'link', textContent: 'Add an answer', onclick: () => { change(() => { list.push({ text: 'Maybe', steps: [] }); }); again(); } })] : [])];
      }
    }
  }
  const grow = (t: HTMLTextAreaElement) => { t.style.height = 'auto'; t.style.height = Math.min(260, t.scrollHeight + 2) + 'px'; };

  function stepList(list: Step[]): HTMLElement {
    const box = el('div', { className: 'steps' });
    list.forEach((s, i) => {
      const def = STEPS[s.do], on = open === s;
      const head = el('div', { className: 'head' }, el('button', { type: 'button', className: 'title', textContent: def?.label ?? `Unknown: ${s.do}`, 'aria-expanded': on, title: 'Move, copy or remove', onclick: () => { open = on ? null : s; again(); } }));
      if (on) head.append(
        iconButton('Move up', UP, () => { if (i) { change(() => { list.splice(i - 1, 0, ...list.splice(i, 1)); }); again(); } }), iconButton('Move down', DOWN, () => { if (i < list.length - 1) { change(() => { list.splice(i + 1, 0, ...list.splice(i, 1)); }); again(); } }),
        iconButton('Copy', COPY, () => { clip = [structuredClone(s)]; host.say('Step copied. Paste it in any event.'); again(); }), iconButton('Remove', BIN, () => { change(() => { list.splice(i, 1); }); open = null; again(); }));
      box.append(el('div', { className: 'step', 'data-step': idOf(s), 'data-do': s.do, tabIndex: -1 }, head, ...(def?.fields ?? []).filter(f => wanted(f, s)).flatMap(f => field(s, f)), ...(def?.note ? [el('p', { className: 'help flat', textContent: def.note })] : [])));
    });
    box.append(adder(list)); return box;
  }
  /** The steps that show or play a file, in plain sight. Everything else is found by typing. */
  const quick = (list: Step[]) => el('div', { className: 'chips quick' }, ...['image', 'gif', 'video', 'sound'].map(k => el('button', { type: 'button', className: 'chip', textContent: STEPS[k].label, onclick: () => { const s = STEPS[k].make(); change(() => { list.push(s); }); open = null; again(s); } })));
  /** Type to add: a command name adds that step, anything else becomes something said. */
  function adder(list: Step[]) {
    const box = el('input', { type: 'text', placeholder: 'Type a line, or a step like “if” or “walk”', 'aria-label': 'Add a step', autocomplete: 'off' }), menu = el('div', { className: 'menu', hidden: true });
    let at = 0, hits: [string, () => Step][] = [];
    const find = () => {
      const q = box.value.trim().toLowerCase(), all = Object.entries(STEPS).filter(([k, d]) => !d.off && !(used && k === 'remove'));
      const good = (label: string, words: string) => label.toLowerCase().startsWith(q) ? 2 : q.length > 1 && `${label.toLowerCase()} ${words}`.split(' ').some(w => w.startsWith(q)) ? 1 : 0;
      hits = all.map(([k, d]) => [good(d.label, d.words), k, d] as const).filter(h => h[0] && !(q && h[1] === 'say')).sort((a, b) => b[0] - a[0]).map(([, , d]) => [d.label, d.make] as [string, () => Step]);
      if (q) hits.push([`Say “${box.value.trim()}”`, () => ({ do: 'say', text: box.value.trim() })]);
      at = Math.min(at, hits.length - 1); show();
    };
    const add = (make: () => Step) => { const s = make(); if (used && s.who === 'this') s.who = 'player'; change(() => { list.push(s); }); open = null; again(s); if (s.do === 'say' && s.text) { const c = pane.querySelector<HTMLElement>(`[data-step="${ids.get(s)}"]`)?.parentElement?.querySelector<HTMLInputElement>(':scope>.add input'); c?.focus({ preventScroll: true }); c?.scrollIntoView({ block: 'nearest' }); } };
    const show = () => { menu.hidden = !hits.length; menu.replaceChildren(...hits.map(([t, make], i) => el('button', { type: 'button', textContent: t, className: i === at ? 'at' : '', onpointerdown: (e: Event) => e.preventDefault(), onclick: () => add(make) }))); };
    box.oninput = () => { at = 0; find(); }; box.onfocus = () => { at = 0; find(); if (innerWidth < 701) box.scrollIntoView({ block: 'start' }); }; box.onblur = () => { menu.hidden = true; };
    box.onkeydown = e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowUp' ? hits.length - 1 : 1)) % Math.max(1, hits.length); show(); } if (e.key === 'Enter' && hits[at] && box.value.trim()) { e.preventDefault(); add(hits[at][1]); } if (e.key === 'Escape') box.blur(); };
    return el('div', { className: 'add' }, el('div', { className: 'answer' }, box, ...(clip.length ? [iconButton('Paste step', PASTE, () => { const c = structuredClone(clip); change(() => { list.push(...c); }); again(c[0]); })] : [])), menu);
  }

  function draw(into: HTMLElement, target: GameEvent | Hero | null, item: Used | null = null) {
    if (target !== who) open = null; who = target; pane = into; used = item;
    if (used && who) {
      pane.replaceChildren(el('div', { className: 'answer' }, el('h3', { textContent: used.title }), el('button', { type: 'button', className: 'soft', textContent: used.to, onclick: used.back })),
        el('p', { className: 'help flat', textContent: used.about }), stepList((who as GameEvent).steps), quick((who as GameEvent).steps)); return;
    }
    if (!who) { pane.replaceChildren(el('p', { className: 'help', textContent: 'Tap someone or something on the map to edit it. Tap an empty square to add a person, sign, chest or door there.' })); return; }
    pane.replaceChildren();
    const title = el('input', { id: 'pname', type: 'text', value: who.name, maxLength: 40 }); title.oninput = () => host.edit(() => { who!.name = title.value; }, key('name'));
    if (!('steps' in who)) {
      const h = who;
      pane.append(el('label', {}, 'Player name', title), looks(h.look, n => { change(() => { h.look = n; }); again(); }, [], false), host.pics.row(h.look, n => change(() => { h.look = n; }), () => again()),
        el('b', { className: 'cap', textContent: 'In menus and fights' }), host.pics.row(h.face ?? 0, n => change(() => { if (n) h.face = n; else delete h.face; }), () => again(), { map: false, none: 'The same' }), el('p', { className: 'help flat', textContent: 'This is the player. The game starts where they stand. Drag them, or go to another map and use Start here.' }), ...host.kit()); return;
    }
    const ev = who;
    const tile = host.pickedTile(), extra = [el('button', { type: 'button', 'aria-pressed': ev.look < 0 && !ev.tile, textContent: 'Nothing', onclick: () => { change(() => { ev.look = -1; delete ev.tile; }); again(); } })];
    if (ev.tile) extra.push(el('button', { type: 'button', 'aria-pressed': true, 'aria-label': 'Current tile' }, host.tileCanvas(ev.tile)));
    if (tile && tile !== ev.tile) extra.push(el('button', { type: 'button', 'aria-label': 'Use the tile picked in Paint', title: 'Use the tile picked in Paint', 'aria-pressed': false, onclick: () => { change(() => { ev.tile = tile; ev.look = -1; }); again(); } }, host.tileCanvas(tile)));
    const starts = picker([['act', 'The player presses Talk'], ['touch', 'The player steps on it'], ['start', 'By itself']], ev.trigger, v => { change(() => { ev.trigger = v as Trigger; }); again(); }, 'Starts when');
    const wander = el('input', { type: 'checkbox', id: 'pwander', checked: ev.wander, onchange: () => change(() => { ev.wander = wander.checked; }) });
    const when = el('div', { className: 'whens' }, ...ev.when.map((c, i) => condition(c, n => { ev.when[i] = n; }, key('when' + i), false, () => { change(() => { ev.when.splice(i, 1); }); again(); })),
      el('button', { type: 'button', className: 'link', textContent: ev.when.length ? 'And another condition' : 'Only there when…', onclick: () => { change(() => { ev.when.push({ test: 'switch', name: '', is: true }); }); again(); } }));
    pane.append(el('div', { className: 'answer' }, el('label', {}, 'Name', title), iconButton('Copy this', COPY, () => host.copy(ev)), iconButton('Remove this', BIN, () => host.remove(ev), 'icon bad')),
      looks(ev.tile ? -2 : ev.look, n => { change(() => { ev.look = n; delete ev.tile; }); again(); }, extra), host.pics.row(ev.tile ? -2 : ev.look, n => change(() => { ev.look = n; delete ev.tile; }), () => again(), { tall: 1 }), el('label', {}, 'Starts when', starts),
      ...(ev.look >= 0 && !ev.tile ? [el('label', { className: 'check' }, wander, 'Wander around')] : []), when,
      el('h3', { textContent: 'What happens' }), stepList(ev.steps), quick(ev.steps));
  }
  return { draw, copied: () => clip.length };
}
