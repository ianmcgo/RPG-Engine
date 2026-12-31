import type { Project, GameMap, GameEvent } from '../engine/project';
import type { Item } from '../engine/items';
import type { FoeEvent, Monster } from '../engine/foes';
import { names } from '../engine/steps';
import { BIG, Variable, VarKind } from '../engine/variables';
import { el } from './dom';

export interface VarHost { p(): Project; dlg: HTMLDialogElement; edit(fn: () => void, merge?: string): void; back(): void; /** Closes the dialog and opens an event */ goTo(map: GameMap, ev: GameEvent): void; /** Closes the dialog and opens what an item does */ goToItem(i: Item): void; /** The same for what a monster does in a fight */ goToFoe(m: Monster, e: FoeEvent): void }
export interface Place { map?: GameMap; event?: GameEvent; item?: Item; foe?: Monster; act?: FoeEvent; count: number }
/** One switch or number with everything known about it. */
export type Known = Variable & { places: Place[]; /** Plugins with the name in their code */ plugins: string[]; /** It is only there because something uses it */ loose: boolean };

/** Every switch and number: the ones that were set up, and the ones that events or plugins name. */
export function known(p: Project): Known[] {
  const all = new Map<string, Known>();
  const get = (kind: VarKind, name: string) => { const k = kind + ':' + name; let v = all.get(k); if (!v) all.set(k, v = { ...(kind === 'switch' ? { kind, start: false } : { kind, start: 0 }), name, about: '', places: [], plugins: [], loose: true }); return v; };
  for (const v of p.vars) all.set(v.kind + ':' + v.name, { ...v, places: [], plugins: [], loose: false });
  for (const map of p.maps) for (const event of map.events) names(event.steps, event.when, (kind, name) => { if (!name) return; const { places } = get(kind, name), last = places.at(-1); if (last?.event === event) last.count++; else places.push({ map, event, count: 1 }); });
  for (const item of p.items) names(item.steps ?? [], [], (kind, name) => { if (!name) return; const { places } = get(kind, name), last = places.at(-1); if (last?.item === item) last.count++; else places.push({ item, count: 1 }); });
  for (const foe of p.monsters) for (const act of foe.events ?? []) names(act.steps, [], (kind, name) => { if (!name) return; const { places } = get(kind, name), last = places.at(-1); if (last?.act === act) last.count++; else places.push({ foe, act, count: 1 }); });
  for (const g of p.plugins) for (const [, kind, , name] of g.code.matchAll(/\b(?:get|set|add)(Switch|Number)\s*\(\s*(['"`])((?:(?!\2)[^\\\n$])+)\2/g)) { const v = get(kind === 'Switch' ? 'switch' : 'number', name); if (!v.plugins.includes(g.meta.name)) v.plugins.push(g.meta.name); }
  return [...all.values()].sort((a, b) => a.name.localeCompare(b.name));
}
export const namesOf = (p: Project, kind: VarKind) => known(p).filter(v => v.kind === kind).map(v => v.name);
export function rename(p: Project, kind: VarKind, from: string, to: string) {
  for (const v of p.vars) if (v.kind === kind && v.name === from) v.name = to;
  const swap = (k: string, n: string, put: (n: string) => void) => { if (k === kind && n === from) put(to); };
  for (const m of p.maps) for (const e of m.events) names(e.steps, e.when, swap);
  for (const i of p.items) names(i.steps ?? [], [], swap);
  for (const m of p.monsters) for (const e of m.events ?? []) names(e.steps, [], swap);
}
const clean = (s: string) => s.replace(/[{}]/g, '').trim();
/** Why a name cannot be used, or nothing. */
function wrong(p: Project, kind: VarKind, name: string) {
  if (!name) return 'Give it a name.';
  if (kind === 'number' && name === 'player') return 'In texts, {player} is already the player’s name. Pick another name.';
  if (kind === 'number' && Number.isFinite(Number(name))) return 'Use at least one letter, so it is not mistaken for a plain number.';
  return known(p).some(v => v.kind === kind && v.name === name) ? `There is already a ${kind} called ${name}.` : '';
}

export function variableScreens(host: VarHost) {
  const { dlg } = host; let find = '';
  const sheet = (...kids: Node[]) => { dlg.replaceChildren(el('div', { className: 'sheet' }, ...kids)); dlg.scrollTop = 0; };
  const get = (kind: VarKind, name: string) => known(host.p()).find(v => v.kind === kind && v.name === name);
  /** Changes one. One that was only named in an event is set up by this. */
  function set(kind: VarKind, name: string, next: { start?: boolean | number; about?: string }, merge?: string) {
    host.edit(() => {
      const list = host.p().vars; let v = list.find(q => q.kind === kind && q.name === name);
      if (!v) list.push(v = kind === 'switch' ? { kind, name, about: '', start: false } : { kind, name, about: '', start: 0 }); Object.assign(v, next);
    }, merge && `var${kind}:${name}:${merge}`);
  }
  function startBox(v: { kind: VarKind; start: boolean | number }, label: string, put: (s: boolean | number) => void) {
    if (v.kind === 'switch') { const c = el('input', { type: 'checkbox', className: 'flip', checked: v.start === true, 'aria-label': label }); c.onchange = () => put(c.checked); return c; }
    const i = el('input', { type: 'number', value: String(v.start), step: 'any', 'aria-label': label });
    i.oninput = () => { const n = Number(i.value || 0); if (Number.isFinite(n)) put(Math.max(-BIG, Math.min(BIG, n))); }; return i;
  }
  const uses = (v: Known) => { const some = (n: number, what: string) => n ? [n === 1 ? `1 ${what}` : `${n} ${what}s`] : [], where = [...some(v.places.filter(u => u.event).length, 'event'), ...some(v.places.filter(u => u.item).length, 'item'), ...some(new Set(v.places.flatMap(u => u.foe ?? [])).size, 'monster'), ...(v.plugins.length ? [v.plugins.join(', ')] : [])]; return where.length ? `Used in ${where.length > 2 ? `${where.slice(0, -1).join(', ')} and ${where.at(-1)}` : where.join(' and ')}` : 'Not used yet'; };

  function list() {
    const all = known(host.p()), body = el('div', { className: 'vargroups' });
    const group = (kind: VarKind, title: string, head: string) => {
      const rows = all.filter(v => v.kind === kind && `${v.name} ${v.about}`.toLowerCase().includes(find.trim().toLowerCase())); if (!rows.length) return [];
      return [el('section', { className: 'vargroup' }, el('div', { className: 'top' }, el('h3', { textContent: title }), el('span', { textContent: head })),
        ...rows.map(v => el('div', { className: 'varrow' }, el('button', { type: 'button', className: 'soft', onclick: () => detail(v.kind, v.name) }, el('b', { textContent: v.name }), el('span', { textContent: v.about || uses(v) })),
          startBox(v, kind === 'switch' ? `${v.name} is on at the start` : `${v.name} starts at`, start => set(v.kind, v.name, { start }, 'start')))))];
    };
    const draw = () => { const kids = [...group('number', 'Numbers', 'Starts at'), ...group('switch', 'Switches', 'Starts on')]; body.replaceChildren(...(kids.length || !all.length ? kids : [el('p', { className: 'help flat', textContent: 'Nothing has that name.' })])); };
    if (all.length <= 8) find = '';
    const search = el('input', { type: 'search', value: find, placeholder: 'Find a variable', 'aria-label': 'Find a variable' }); search.oninput = () => { find = search.value; draw(); }; draw();
    sheet(el('h2', { textContent: 'Variables' }), el('p', { className: 'help flat', textContent: 'What the game remembers. A number counts something, like coins. A switch is on or off, like whether a door is open. Events check and change them.' }),
      ...(all.length > 8 ? [search] : []), body,
      el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft', textContent: 'Back', onclick: host.back }), el('button', { type: 'button', className: 'soft', textContent: 'New switch', onclick: () => fresh('switch') }), el('button', { type: 'button', className: 'go', textContent: 'New number', onclick: () => fresh('number') })));
  }
  const field = (v: { kind: VarKind; start: boolean | number }, put: (s: boolean | number) => void) => v.kind === 'switch' ? el('label', { className: 'check' }, startBox(v, 'On at the start', put), 'On at the start') : el('label', {}, 'Starts at', startBox(v, 'Starts at', put));
  const error = () => el('p', { className: 'bad', role: 'alert' });
  const noteBox = (value: string) => el('input', { type: 'text', id: 'vabout', value, maxLength: 200, placeholder: 'Only you see this' });
  const nameBox = (value: string, kind: VarKind) => el('input', { type: 'text', id: 'vname', value, maxLength: 40, placeholder: kind === 'switch' ? 'Like: met the king' : 'Like: coins' });

  function fresh(kind: VarKind) {
    let start: boolean | number = kind === 'switch' ? false : 0; const name = nameBox('', kind), about = noteBox(''), bad = error();
    const add = () => { const n = clean(name.value), why = wrong(host.p(), kind, n); if (why) { bad.textContent = why; name.focus(); return; } set(kind, n, { start, about: about.value }); find = ''; list(); };
    name.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
    sheet(el('h2', { textContent: `New ${kind}` }), el('label', {}, 'Name', name), bad, field({ kind, start }, s => { start = s; }), el('label', {}, 'Note', about),
      el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft', textContent: 'Back', onclick: list }), el('button', { type: 'button', className: 'go', textContent: `Add ${kind}`, onclick: add }))); name.focus();
  }
  function detail(kind: VarKind, called: string) {
    const v = get(kind, called); if (!v) { list(); return; }
    const name = nameBox(v.name, kind), about = noteBox(v.about), bad = error();
    /** Takes the new name to every event. False if it cannot be used. */
    const commit = () => {
      const n = clean(name.value); bad.textContent = ''; if (n === called) { name.value = n; return true; }
      const why = wrong(host.p(), kind, n); if (why) { bad.textContent = why; return false; }
      const from = called; host.edit(() => rename(host.p(), kind, from, n)); called = name.value = title.textContent = n; return true;
    };
    name.onchange = commit; name.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); commit(); } };
    about.oninput = () => set(kind, called, { about: about.value }, 'about');
    const title = el('h2', { textContent: v.name }), used = v.places.length > 0 || v.plugins.length > 0;
    sheet(title, el('label', {}, 'Name', name), bad, ...(v.plugins.length ? [el('p', { className: 'help flat', textContent: `The code of ${v.plugins.join(' and ')} uses this name. Renaming it here does not change it there.` })] : []),
      field(v, start => set(kind, called, { start }, 'start')), el('label', {}, 'Note', about),
      el('h3', { textContent: 'Used in' }), ...(v.places.length ? [el('div', { className: 'maps' }, ...v.places.map(u => el('button', { type: 'button', className: 'soft', onclick: () => { if (commit()) { if (u.item) host.goToItem(u.item); else if (u.foe) host.goToFoe(u.foe, u.act!); else host.goTo(u.map!, u.event!); } } }, el('b', { textContent: (u.item ?? u.foe ?? u.event!).name }), el('span', { textContent: `${u.item ? 'Item' : u.foe ? 'Monster' : u.map!.name}, ${u.count === 1 ? 'once' : `${u.count} times`}` }))))] : [el('p', { className: 'help flat', textContent: v.plugins.length ? 'No events, only plugins.' : `Nothing yet. Pick it in an event with the ${kind === 'switch' ? 'Switch' : 'Number'} or If step.` })]),
      el('div', { className: 'end' }, ...(used ? [] : [el('button', { type: 'button', className: 'soft bad', textContent: 'Remove', onclick: () => { host.edit(() => { const p = host.p(); p.vars = p.vars.filter(q => q.kind !== kind || q.name !== called); }); list(); } })]), el('button', { type: 'button', className: 'go', textContent: 'Done', onclick: () => { if (commit()) list(); } })));
  }
  return { list };
}
