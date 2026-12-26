import type { Project } from '../engine/project';
import { Friend, PARTY, newFriend } from '../engine/party';
import type { Kit } from '../engine/items';
import { TOP } from '../engine/items';
import { LOOKS } from '../starter/art';
import { el, iconButton } from './dom';
import type { picScreens } from './pics';

export interface FriendHost { p(): Project; dlg: HTMLDialogElement; edit(fn: () => void, merge?: string): void; back(): void; face(look: number): HTMLCanvasElement; pics: ReturnType<typeof picScreens>; /** The stats and belongings part, for whoever's kit is given */ kit(get: () => Kit, redraw: () => void, key: string): HTMLElement[] }
const X = 'M6 6l12 12M18 6L6 18';

/** Making the people who can join the player. */
export function friendScreens(host: FriendHost) {
  const { dlg } = host, P = () => host.p();
  const body = host.face;
  const sheet = (...kids: Node[]) => { dlg.replaceChildren(el('div', { className: 'sheet' }, ...kids)); dlg.scrollTop = 0; };
  const check = (on: boolean, text: string, put: (on: boolean) => void) => { const i = el('input', { type: 'checkbox', checked: on }); i.onchange = () => { host.edit(() => put(i.checked)); }; return el('label', { className: 'check' }, i, text); };
  function add() { const id = Math.max(0, ...P().friends.map(f => f.id)) + 1; host.edit(() => { P().friends.push(newFriend(id, 'New friend', { look: 1 + id % (LOOKS.length - 1) })); }); return id; }

  function list() {
    sheet(el('h2', { textContent: 'Party' }), el('p', { className: 'help flat', textContent: `The player, and whoever joins on the way. Up to ${PARTY} fight at once, and the rest wait.` }),
      el('div', { className: 'kinds' }, ...P().friends.map(f => el('button', { type: 'button', className: 'soft item', onclick: () => detail(f.id, list) }, body(f.look), el('b', { textContent: f.name }), el('span', { textContent: f.start ? 'From the start' : 'Joins later' })))),
      ...(P().friends.length ? [check(P().trail !== false, 'They walk behind the player', on => { if (on) delete P().trail; else P().trail = false; }), check(P().grows !== false, 'Monsters get tougher when more people fight', on => { if (on) delete P().grows; else P().grows = false; }), el('p', { className: 'help flat', textContent: 'To have someone join, tap an empty square with the Events tool and pick Party member, or use the Party step.' })] : []),
      el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft', textContent: 'Back', onclick: host.back }), el('button', { type: 'button', className: 'go', textContent: 'New party member', onclick: () => detail(add(), list, true) })));
  }
  /** `done` is where to go afterwards. */
  function detail(id: number, done: () => void, fresh = false) {
    const get = () => P().friends.find(f => f.id === id), f = get(); if (!f) { done(); return; } const key = 'friend' + id, set = (fn: (f: Friend) => void, m?: string) => host.edit(() => { const q = get(); if (q) fn(q); }, m && key + m);
    const again = () => { const t = dlg.scrollTop; detail(id, done); dlg.scrollTop = t; };
    const name = el('input', { type: 'text', id: 'fname', value: f.name, maxLength: 40 }); name.oninput = () => set(q => { q.name = name.value.trim() || 'Friend'; }, 'n');
    const learns = f.learns.map(([skill, level], i) => {
      const s = P().skills.find(k => k.id === skill), at = el('input', { type: 'number', min: '1', max: String(TOP), value: String(level), inputMode: 'numeric', 'aria-label': `Level for ${s?.name ?? 'this skill'}` });
      at.oninput = () => { const n = Math.round(Number(at.value)); if (n >= 1 && n <= TOP) set(q => { q.learns[i][1] = n; }, 'l' + i); };
      return el('div', { className: 'start' }, el('span', { textContent: s?.name ?? 'Deleted' }), 'at level', at, iconButton(`Remove ${s?.name ?? 'this skill'}`, X, () => { set(q => { q.learns.splice(i, 1); }); again(); }));
    });
    const rest = P().skills.filter(s => !f.learns.some(l => l[0] === s.id)), pick = el('select', { 'aria-label': 'Add a skill' }, el('option', { value: '', textContent: 'Add a skill…' }), ...rest.map(s => el('option', { value: String(s.id), textContent: s.name })));
    pick.onchange = () => { const n = Number(pick.value); if (n) { set(q => { q.learns.push([n, Math.max(1, P().skills.find(s => s.id === n)!.level)]); q.learns.sort((a, b) => a[1] - b[1]); }); again(); } };
    sheet(el('h2', { textContent: fresh ? 'New party member' : f.name }), el('label', {}, 'Name', name),
      el('div', { className: 'looks' }, ...LOOKS.map((l, i) => el('button', { type: 'button', title: l.name, 'aria-label': l.name, 'aria-pressed': i === f.look, onclick: () => { set(q => { q.look = i; }); again(); } }, body(i)))),
      host.pics.row(f.look, n => set(q => { q.look = n; }), again),
      el('b', { className: 'cap', textContent: 'In menus and fights' }), host.pics.row(f.face ?? 0, n => set(q => { if (n) q.face = n; else delete q.face; }), again, { map: false, none: 'The same' }),
      check(f.start, 'In the party from the start', on => { const q = get(); if (q) q.start = on; }), check(f.keepsUp, 'Joins at the player’s level, if that is higher', on => { const q = get(); if (q) q.keepsUp = on; }),
      ...host.kit(() => (get() ?? f).kit, again, key),
      el('h3', { textContent: 'Skills' }), ...learns, ...(rest.length ? [pick] : []),
      el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft bad', textContent: 'Remove', onclick: () => { host.edit(() => { P().friends = P().friends.filter(q => q.id !== id); }); done(); } }), el('button', { type: 'button', className: 'go', textContent: 'Done', onclick: done })));
    if (fresh) { name.focus(); name.select(); }
  }
  return { list, detail, add };
}
