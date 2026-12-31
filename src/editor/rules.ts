import type { Project } from '../engine/project';
import { visit } from '../engine/steps';
import { MenuRules, PAGES, PARTS, SAVING } from '../engine/rules';
import { el } from './dom';

export interface RulesHost { p(): Project; dlg: HTMLDialogElement; edit(fn: () => void, merge?: string): void; back(): void }

/** How many Save steps the project has, wherever they are. */
const saveSteps = (p: Project) => { let n = 0; const look = (s: { do: string }) => { if (s.do === 'save') n++; }; for (const m of p.maps) for (const e of m.events) visit(e.steps, look); for (const i of p.items) visit(i.steps ?? [], look); for (const m of p.monsters) for (const e of m.events ?? []) visit(e.steps, look); return n; };

/** A few words on how the menu is set up, for the list of everything in the project. */
export const rulesLine = (p: Project) => `${p.menu.hide.length ? 'Some parts are left out' : 'All of it is shown'}. Saving: ${{ any: 'anywhere', maps: 'only on some maps', events: 'only from events', none: 'never' }[p.menu.save]}.`;

/** Where the in-game menu is cut down, and where saving is allowed. */
export function rulesSheet(host: RulesHost) {
  const { dlg } = host, p = host.p(), r = p.menu, again = () => { const id = (document.activeElement as HTMLElement)?.id, top = dlg.scrollTop; rulesSheet(host); dlg.scrollTop = top; if (id) document.getElementById(id)?.focus({ preventScroll: true }); };
  const box = (id: string, text: string, on: boolean, put: (on: boolean) => void) => { const i = el('input', { type: 'checkbox', id, checked: on }); i.onchange = () => { host.edit(() => put(i.checked)); again(); }; return el('label', { className: 'check' }, i, text); };
  const shown = (k: string, text: string) => box('show-' + k, text, !r.hide.includes(k), on => { const q = host.p().menu; q.hide = on ? q.hide.filter(h => h !== k) : [...q.hide, k]; });
  const save = el('select', { id: 'msave' }, ...SAVING.map(([v, t]) => el('option', { value: v, textContent: t, selected: v === r.save })));
  save.onchange = () => { host.edit(() => { host.p().menu.save = save.value as MenuRules['save']; }); again(); };
  const steps = saveSteps(p), help = (textContent: string, cls = 'help flat') => el('p', { className: cls, textContent });
  const saving = r.save === 'maps' ? [el('div', { className: 'ticks' }, ...p.maps.map(m => box('save-' + m.id, m.name, !!m.saves, on => { const q = host.p().maps.find(o => o.id === m.id)!; if (on) q.saves = true; else delete q.saves; }))), p.maps.some(m => m.saves) ? help('Elsewhere the Save page says that saving is not possible there. An event can still open the save screen on any map.') : help('No map is ticked, so the menu can’t save anywhere yet.', 'bad')]
    : r.save === 'events' ? [steps ? help(`The menu has no Save page. ${steps === 1 ? '1 step opens' : `${steps} steps open`} the save screen.`) : help('Nothing opens the save screen yet. Add the step “Save screen” to an event, or tap an empty square with the Events tool and pick Save point.', 'bad')]
    : r.save === 'none' ? [help(`Nothing can be saved, and the title screen has no Continue.${steps ? ` The project has ${steps === 1 ? 'a “Save screen” step that is' : `${steps} “Save screen” steps that are`} skipped.` : ''}`)] : [];
  dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: 'Menu and saving' }),
    el('h3', { textContent: 'Pages in the menu' }), el('div', { className: 'ticks' }, ...PAGES.map(([k, t]) => shown(k, t))),
    ...(r.hide.includes('equip') ? [help('Without Equip, nothing can be put on or taken off.')] : []), ...(r.hide.includes('status') ? [help('Healing skills are used from Status, so without it they only work in fights.')] : []),
    help('This only changes the menu. Fights stay as they are. Party shows up once three or more travel together.'),
    el('h3', { textContent: 'Panel beside the pages' }), shown('panel', 'Show the panel'), ...(r.hide.includes('panel') ? [] : [el('div', { className: 'ticks' }, ...PARTS.map(([k, t]) => shown(k, t)))]),
    el('h3', { textContent: 'Saving' }), el('label', {}, 'The player can save', save), ...saving,
    el('div', { className: 'end' }, el('button', { type: 'button', className: 'go', textContent: 'Done', onclick: host.back }))));
}
