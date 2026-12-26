import type { Project } from '../engine/project';
import { Effect, Lays, MARKS, TOUCHES, Touched, explain, lasts, lower, mark, newEffect } from '../engine/effects';
import { el } from './dom';

export interface EffectHost { p(): Project; dlg: HTMLDialogElement; edit(fn: () => void, merge?: string): void; back(): void }
const TITLES: Record<Touched, string> = { attack: 'Attack', defense: 'Defense', speed: 'Speed' };
const upper = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The list of effects, the page of one, and the parts of other pages that are about them. */
export function effectScreens(host: EffectHost) {
  const { dlg } = host, P = () => host.p(), sheet = (...kids: Node[]) => { dlg.replaceChildren(el('div', { className: 'sheet' }, ...kids)); dlg.scrollTop = 0; };
  const number = (label: string, value: number, min: number, max: number, put: (n: number) => void, merge: string, after?: () => void) => { const i = el('input', { type: 'number', value: String(value), min: String(min), max: String(max), inputMode: min < 0 ? 'text' : 'numeric' }); i.oninput = () => { const n = Math.round(Number(i.value || 0)); if (Number.isFinite(n)) host.edit(() => put(Math.max(min, Math.min(max, n))), merge); after?.(); }; return el('label', {}, label, i); };
  function add() { const id = Math.max(0, ...P().effects.map(e => e.id)) + 1; host.edit(() => { P().effects.push(newEffect(id, 'Strange')); }); return id; }
  function list() {
    sheet(el('h2', { textContent: 'Effects' }), el('p', { className: 'help flat', textContent: 'What can come over someone in a fight. Skills and weapons lay them on, and items and skills cure them.' }),
      el('div', { className: 'kinds' }, ...P().effects.map(e => el('button', { type: 'button', className: 'soft item sign', onclick: () => detail(e.id, list) }, mark(e, 3), el('b', { textContent: e.name }), el('span', { textContent: upper(explain(e) || 'does nothing yet') })))),
      el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft', textContent: 'Back', onclick: host.back }), el('button', { type: 'button', className: 'go', textContent: 'New effect', onclick: () => detail(add(), list, true) })));
  }
  /** `done` is where to go afterwards. */
  function detail(id: number, done: () => void, fresh = false) {
    const get = () => P().effects.find(e => e.id === id), e = get(); if (!e) { done(); return; } const key = 'effect' + id, set = (fn: (e: Effect) => void, m?: string) => host.edit(() => { const q = get(); if (q) fn(q); }, m && key + m);
    const again = () => { const t = dlg.scrollTop; detail(id, done); dlg.scrollTop = t; };
    const sum = el('p', { className: 'help flat' }), tell = () => { const q = get()!; sum.textContent = `Wren is ${lower(q)}: ${explain(q) || 'does nothing yet'}. Lasts ${lasts(q)}.`; }; tell();
    const name = el('input', { type: 'text', id: 'ename', value: e.name, maxLength: 24 }); name.oninput = () => { set(q => { q.name = name.value.trim() || 'Strange'; }, 'n'); tell(); };
    const check = (on: boolean, text: string, put: (q: Effect, on: boolean) => void) => { const i = el('input', { type: 'checkbox', checked: on }); i.onchange = () => { set(q => put(q, i.checked)); tell(); }; return el('label', { className: 'check' }, i, text); };
    const num = (label: string, value: number, min: number, max: number, put: (q: Effect, n: number) => void, m: string) => number(label, value, min, max, n => { const q = get(); if (q) put(q, n); }, key + m, tell);
    sheet(el('h2', { textContent: fresh ? 'New effect' : e.name }), el('label', {}, 'Name, as in “Wren is asleep”', name),
      el('div', { className: 'icons' }, ...MARKS.map(([n], k) => el('button', { type: 'button', title: n, 'aria-label': n, 'aria-pressed': k === e.mark, onclick: () => { set(q => { q.mark = k; }); again(); } }, mark({ ...e, mark: k }, 2)))), sum,
      el('h3', { textContent: 'What it does' }), el('div', { className: 'row nums' }, num('HP each round, %', e.hp, -100, 100, (q, n) => { q.hp = n; }, 'h'), num('Blows that miss, %', e.miss, 0, 100, (q, n) => { q.miss = n; }, 'm'), ...TOUCHES.map(s => num(`${TITLES[s]}, %`, e.adds[s] ?? 0, -100, 900, (q, n) => { if (n) q.adds[s] = n; else delete q.adds[s]; }, s))),
      el('p', { className: 'help flat', textContent: 'Below 0 takes away: −8 costs 8% of full HP every round.' }), check(e.still, 'Cannot do anything', (q, on) => { q.still = on; }), check(e.quiet, 'Cannot use skills', (q, on) => { q.quiet = on; }),
      el('h3', { textContent: 'How long it lasts' }), el('div', { className: 'row nums' }, num('Rounds, at least', e.turns[0], 0, 99, (q, n) => { q.turns = [n, n && Math.max(n, q.turns[1])]; }, 't'), num('At most', e.turns[1], 0, 99, (q, n) => { q.turns = [q.turns[0], q.turns[0] && Math.max(q.turns[0], n)]; }, 'u')),
      el('p', { className: 'help flat', textContent: 'The round it starts in counts. At least 0 means until it is cured.' }), check(e.wakes, 'Ends when they are hit', (q, on) => { q.wakes = on; }), check(e.stays, 'The party keeps it after a fight', (q, on) => { q.stays = on; again(); }),
      ...(e.stays ? [el('p', { className: 'help flat', textContent: 'Until it is cured, or a step heals everything. If it costs HP, walking does too, a little every fourth step, but never the last one.' })] : []),
      el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft bad', textContent: 'Remove', onclick: () => { host.edit(() => { const p = P(); p.effects = p.effects.filter(q => q.id !== id); for (const l of [...p.skills, ...p.items] as Lays[]) { if (l.effect === id) { delete l.effect; delete l.odds; } if (l.cures) { l.cures = l.cures.filter(q => q !== id); if (!l.cures.length) delete l.cures; } } for (const m of p.monsters) if (m.safe) { m.safe = m.safe.filter(q => q !== id); if (!m.safe.length) delete m.safe; } }); done(); } }), el('button', { type: 'button', className: 'go', textContent: 'Done', onclick: done })));
    if (fresh) { name.focus(); name.select(); }
  }
  /** One effect and its chance, for a skill or a weapon. */
  function lays(label: string, get: () => Lays | undefined, key: string, redraw: () => void): HTMLElement {
    const now = get() ?? {}, pick = el('select', {}, el('option', { value: '', textContent: 'Nothing more' }), ...P().effects.map(e => el('option', { value: String(e.id), textContent: e.name, selected: e.id === now.effect })));
    pick.onchange = () => { host.edit(() => { const q = get(); if (!q) return; if (pick.value) { q.effect = Number(pick.value); q.odds ??= 50; } else { delete q.effect; delete q.odds; } }); redraw(); };
    return el('div', { className: 'row' }, el('label', {}, label, pick), ...(now.effect ? [number('Works how often, %', now.odds ?? 100, 0, 100, n => { const q = get(); if (q) q.odds = n; }, key + 'odds')] : []));
  }
  /** Any number of effects, as buttons that stay down. */
  function several(title: string, have: number[], put: (ids: number[]) => void, redraw: () => void): HTMLElement[] {
    return P().effects.length ? [el('h3', { textContent: title }), el('div', { className: 'chips' }, ...P().effects.map(e => el('button', { type: 'button', className: 'chip', 'aria-pressed': have.includes(e.id), title: explain(e), onclick: () => { host.edit(() => put(have.includes(e.id) ? have.filter(i => i !== e.id) : [...have, e.id])); redraw(); } }, mark(e, 1.5), e.name)))] : [];
  }
  const cures = (title: string, get: () => Lays | undefined, redraw: () => void) => several(title, get()?.cures ?? [], ids => { const q = get(); if (q) { if (ids.length) q.cures = ids; else delete q.cures; } }, redraw);
  /** "45% poisoned, cures asleep" */
  const brief = (l: Lays) => { const e = P().effects.find(q => q.id === l.effect), all = P().effects.filter(q => l.cures?.includes(q.id)); return [e && `${l.odds! < 100 ? `${l.odds}% ` : ''}${lower(e)}`, all.length && (all.length > 3 ? `cures ${all.length} effects` : `cures ${all.map(lower).join(', ')}`)].filter(Boolean).join(', '); };
  return { list, detail, add, lays, several, cures, brief };
}
export type EffectScreens = ReturnType<typeof effectScreens>;
