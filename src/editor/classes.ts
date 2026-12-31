import type { Project } from '../engine/project';
import { Job, MOST_GROWTH, POWERS, POWER_NAMES, atLevel, jobLine, newJob, rated } from '../engine/classes';
import { Kit, STATS, STAT_NAMES, TOP } from '../engine/items';
import { el, iconButton } from './dom';

export interface ClassHost { p(): Project; dlg: HTMLDialogElement; edit(fn: () => void, merge?: string): void; back(): void; close(): void }
const X = 'M6 6l12 12M18 6L6 18';

/** Skills and the levels they are learned at, for a class or for someone in the party. */
export function learnRows(host: Pick<ClassHost, 'p' | 'edit'>, get: () => [number, number][] | undefined, key: string, again: () => void): HTMLElement[] {
  const now = get() ?? [], set = (fn: (l: [number, number][]) => void, m?: string) => host.edit(() => { const l = get(); if (l) fn(l); }, m && key + m), skills = host.p().skills;
  const rows = now.map(([skill, level], i) => {
    const s = skills.find(k => k.id === skill), at = el('input', { type: 'number', min: '1', max: String(TOP), value: String(level), inputMode: 'numeric', 'aria-label': `Level for ${s?.name ?? 'this skill'}` });
    at.oninput = () => { const n = Math.round(Number(at.value)); if (n >= 1 && n <= TOP) set(l => { l[i][1] = n; }, 'l' + i); };
    return el('div', { className: 'start' }, el('span', { textContent: s?.name ?? 'Deleted' }), 'at level', at, iconButton(`Remove ${s?.name ?? 'this skill'}`, X, () => { set(l => { l.splice(i, 1); }); again(); }));
  });
  const rest = skills.filter(s => !now.some(l => l[0] === s.id)), pick = el('select', { 'aria-label': 'Add a skill' }, el('option', { value: '', textContent: 'Add a skill…' }), ...rest.map(s => el('option', { value: String(s.id), textContent: s.name })));
  pick.onchange = () => { const n = Number(pick.value); if (n) { set(l => { l.push([n, Math.max(1, skills.find(s => s.id === n)!.level)]); l.sort((a, b) => a[1] - b[1]); }); again(); } };
  return [...rows, ...(rest.length ? [pick] : [])];
}

/** Making the classes, and giving them to people. */
export function classScreens(host: ClassHost) {
  const { dlg } = host, P = () => host.p(), kits = () => [P().hero, ...P().friends];
  const sheet = (...kids: Node[]) => { dlg.replaceChildren(el('div', { className: 'sheet' }, ...kids)); dlg.scrollTop = 0; }, help = (textContent: string) => el('p', { className: 'help flat', textContent });
  const chip = (on: boolean, textContent: string, onclick: () => void) => el('button', { type: 'button', className: 'chip', 'aria-pressed': on, textContent, onclick });
  /** Whose numbers the table shows: 0 is the player */
  let model = 0;
  function add() { const id = Math.max(0, ...P().classes.map(j => j.id)) + 1; host.edit(() => { P().classes.push(newJob(id, 'New class')); }); return id; }
  const give = (k: Kit, id: number) => { if (id) k.job = id; else delete k.job; };

  function list() {
    sheet(el('h2', { textContent: 'Classes' }), help('What people can be, like Warrior or Mage. A class changes their stats, how those grow with each level, which skills they learn and what they can wear. Nobody needs to have one.'),
      el('div', { className: 'kinds' }, ...P().classes.map(j => { const who = kits().filter(q => q.kit.job === j.id).map(q => q.name); return el('button', { type: 'button', className: 'soft', onclick: () => detail(j.id, list) }, el('b', { textContent: j.name }), el('span', { textContent: [jobLine(j) || 'Stats stay the same', `${j.learns.length} ${j.learns.length === 1 ? 'skill' : 'skills'}`].join(', ') }), ...(who.length ? [el('span', { textContent: `Now: ${who.join(', ')}` })] : [])); })),
      help('To change someone’s class during the game, or let the player choose one, use the Change class step in an event.'),
      el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft', textContent: 'Back', onclick: host.back }), el('button', { type: 'button', className: 'go', textContent: 'New class', onclick: () => detail(add(), list, true) })));
  }
  /** `done` is where to go afterwards. */
  function detail(id: number, done: () => void, fresh = false) {
    const get = () => P().classes.find(j => j.id === id), j = get(); if (!j) { done(); return; } const key = 'class' + id, set = (fn: (j: Job) => void, m?: string) => host.edit(() => { const q = get(); if (q) fn(q); }, m && key + m);
    const again = () => { const t = dlg.scrollTop; detail(id, done); dlg.scrollTop = t; };
    const text = (label: string, value: string, put: (j: Job, v: string) => void, more: object) => { const i = el('input', { type: 'text', value, ...more }); i.oninput = () => set(q => put(q, i.value), label); return el('label', {}, label, i); };
    const sum = help(''), tell = () => { const q = get()!, { name, kit } = P().hero; sum.textContent = `100 changes nothing. For ${name} at level 1 this makes ${STATS.map(s => `${rated(kit.stats[s], q, s)} ${STAT_NAMES[s]}`).join(', ')}. Magic is what spells and healing do.`; }; tell();
    const rate = POWERS.map(p => { const i = el('input', { type: 'number', min: '0', max: '999', value: String(j.rates[p] ?? 100), inputMode: 'numeric' }); i.oninput = () => { const n = Math.round(Number(i.value)); if (i.value === '' || !(n >= 0 && n <= 999)) return; set(q => { if (n === 100) delete q.rates[p]; else q.rates[p] = n; }, p); tell(); paint(); }; return el('label', {}, `${POWER_NAMES[p]}, %`, i); });
    // An empty box is the usual growth, which is not the same as growing by 0.
    const grow = POWERS.map(p => { const i = el('input', { type: 'number', min: '0', max: String(MOST_GROWTH), step: 'any', value: String(j.grows?.[p] ?? ''), inputMode: 'decimal', placeholder: 'usual' }); i.oninput = () => { const n = Number(i.value); if (i.validity.badInput || !(n >= 0 && n <= MOST_GROWTH)) return; set(q => { const g = q.grows ??= {}; if (i.value === '') delete g[p]; else g[p] = Math.round(n * 100) / 100; }, 'g' + p); paint(); }; return el('label', {}, `${POWER_NAMES[p]} ${p === 'magic' ? '+ %' : '+'}`, i); });
    const pace = el('select', {}, ...([['', 'Evenly, the same every level'], ['early', 'Fast at first, slower later'], ['late', 'Slow at first, faster later']] as const).map(([v, t]) => el('option', { value: v, textContent: t, selected: v === (j.pace ?? '') }))); pace.onchange = () => { set(q => { if (pace.value) q.pace = pace.value as Job['pace']; else delete q.pace; }); paint(); };
    const folk = P().friends, whose = el('select', { 'aria-label': 'Whose numbers' }, ...[P().hero, ...folk].map((q, i) => el('option', { value: String(i && folk[i - 1].id), textContent: q.name, selected: (i && folk[i - 1].id) === model }))); whose.onchange = () => { model = Number(whose.value); paint(); };
    const table = el('table', { className: 'grows' }), paint = () => { const q = get()!, { kit } = folk.find(f => f.id === model) ?? P().hero; table.replaceChildren(el('tr', {}, ...['Level', ...POWERS.map(p => ({ attack: 'Atk', defense: 'Def', speed: 'Spd' } as Record<string, string>)[p] ?? POWER_NAMES[p])].map(textContent => el('th', { textContent }))), ...[1, 5, 10, 20, 50, TOP].map(l => el('tr', {}, el('th', { textContent: String(l) }), ...POWERS.map(p => el('td', { textContent: p === 'magic' ? `${atLevel(1000, l, q, p) / 10 | 0}%` : String(atLevel(kit.stats[p], l, q, p)) }))))); }; paint();
    const gear = P().items.filter(i => i.kind === 'gear');
    sheet(el('h2', { textContent: fresh ? 'New class' : j.name }), text('Name', j.name, (q, v) => { q.name = v.trim() || 'Class'; }, { id: 'jname', maxLength: 24 }), text('Description', j.about, (q, v) => { q.about = v; }, { maxLength: 200, placeholder: 'Shown when the player chooses a class' }),
      el('h3', { textContent: 'Stats' }), el('div', { className: 'row nums' }, ...rate), sum,
      el('h3', { textContent: 'Each level adds' }), el('div', { className: 'row nums' }, ...grow), help('In points, and parts like 0.5 are fine. Leave a box empty for the usual, about a tenth of the person’s own stat. Magic is in percent of a skill’s strength.'), el('label', {}, 'How it grows', pace),
      ...(folk.length ? [el('label', {}, 'What that makes of', whose)] : [help(`What that makes of ${P().hero.name}:`)]), table,
      el('h3', { textContent: 'Skills' }), ...learnRows(host, () => get()?.learns, key, again), help('The player learns these instead of the levels set in Edit skills. Party members learn them on top of their own.'),
      ...(gear.length ? [el('h3', { textContent: 'Can wear' }), el('div', { className: 'chips' }, ...gear.map(i => chip(!j.bars.includes(i.id), i.name, () => { set(q => { q.bars = q.bars.includes(i.id) ? q.bars.filter(b => b !== i.id) : [...q.bars, i.id]; }); again(); }))), help('Tap to switch one off. New equipment can be worn by every class until you change it here or on the item.')] : []),
      el('h3', { textContent: 'Who starts with it' }), el('div', { className: 'chips' }, ...kits().map(q => chip(q.kit.job === id, q.name, () => { host.edit(() => give(q.kit, q.kit.job === id ? 0 : id)); again(); }))),
      el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft bad', textContent: 'Remove', onclick: () => { host.edit(() => { P().classes = P().classes.filter(q => q.id !== id); for (const q of kits()) if (q.kit.job === id) delete q.kit.job; }); done(); } }), el('button', { type: 'button', className: 'go', textContent: 'Done', onclick: done })));
    if (fresh) { const i = dlg.querySelector<HTMLInputElement>('#jname')!; i.focus(); i.select(); }
  }
  /** Which class someone starts with, and a way to change it right there. */
  function pick(kit: () => Kit, redraw: () => void): HTMLElement {
    const list = P().classes, now = list.find(j => j.id === kit().job), was = dlg.open;
    const visit = (id: number, fresh = false) => { detail(id, () => { if (!was) host.close(); redraw(); }, fresh); if (!was) dlg.showModal(); };
    const s = el('select', { 'aria-label': 'Class' }, el('option', { value: '0', textContent: 'No class', selected: !now }), ...list.map(j => el('option', { value: String(j.id), textContent: j.name, selected: j === now })), el('option', { value: 'new', textContent: 'Make a new class…' }));
    s.onchange = () => { if (s.value === 'new') { const id = add(); host.edit(() => give(kit(), id)); visit(id, true); } else { host.edit(() => give(kit(), Number(s.value))); redraw(); } };
    return el('div', { className: 'answer' }, el('label', {}, 'Class', s), ...(now ? [el('button', { type: 'button', className: 'soft', textContent: 'Edit class', onclick: () => visit(now.id) })] : []));
  }
  /** On an item: which classes can wear it */
  function wearers(id: number, again: () => void): HTMLElement[] {
    return P().classes.length ? [el('b', { className: 'cap', textContent: 'Classes that can wear it' }), el('div', { className: 'chips' }, ...P().classes.map(j => chip(!j.bars.includes(id), j.name, () => { host.edit(() => { const q = P().classes.find(o => o.id === j.id); if (q) q.bars = q.bars.includes(id) ? q.bars.filter(b => b !== id) : [...q.bars, id]; }); again(); }))), help('Anyone without a class can wear everything.')] : [];
  }
  return { list, detail, add, pick, wearers };
}
export type ClassScreens = ReturnType<typeof classScreens>;
