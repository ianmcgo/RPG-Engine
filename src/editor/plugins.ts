import type { Project } from '../engine/project';
import type { Art } from '../engine/render';
import type { Plugin, Setting } from '../engine/plugins';
import { check, Report } from '../engine/check';
import { BUILTIN, builtinOf, changed, fullGuide, codeIn } from './builtin';
import { LOOKS } from '../starter/art';
import { OWN } from '../engine/pics';
import { el } from './dom';

export interface PluginHost {
  p(): Project; art: Art; dlg: HTMLDialogElement; say(s: string): void; play(): void; back(): void; close(): void;
  /** Swaps the list of plugins, in a way that can be undone. Changes with the same `merge` are undone together. */
  set(list: Plugin[], merge?: string): void;
}
const LIMIT = 200000;
export function pluginScreens(host: PluginHost) {
  let message = '';
  const { dlg } = host;
  const sheet = (...kids: (Node | string)[]) => { dlg.replaceChildren(el('div', { className: 'sheet' }, ...kids)); dlg.scrollTop = 0; };
  const soft = (textContent: string, onclick: () => void, className = 'soft') => el('button', { type: 'button', className, textContent, onclick });
  /** Built-in plugins go by -1, -2 and so on, whether or not they are in the project yet. */
  const mine = (id: number) => host.p().plugins.find(g => id < 0 ? builtinOf(g) === -id - 1 : g.id === id);
  const get = (id: number): Plugin | undefined => { const b = BUILTIN[-id - 1]; return mine(id) ?? (b && { id, code: b.code, on: false, asked: b.from, values: {}, meta: b.meta }); };
  const next = () => Math.max(0, ...host.p().plugins.map(g => g.id)) + 1;
  /** Changes a plugin. A built-in one enters the project the first time something about it changes. */
  const put = (id: number, change: Partial<Plugin>, merge?: string) => { const was = mine(id), g = get(id); if (g) host.set(was ? host.p().plugins.map(q => q === was ? { ...q, ...change } : q) : [...host.p().plugins, { ...g, ...change, id: next() }], merge); };

  /** One line for the project screen */
  function summary() { const on = host.p().plugins.filter(g => g.on).map(g => g.meta.name); return on.length ? `${on.slice(0, 6).join(', ')}${on.length > 6 ? ` and ${on.length - 6} more` : ''} ${on.length === 1 ? 'is' : 'are'} on.` : 'Extras to switch on, like weather, quests, a mini-map or fishing. You can add your own too.'; }
  function row(id: number) {
    const g = get(id)!, line = el('span'), tell = () => { const q = get(id)!; line.className = q.fault ? 'bad' : ''; line.textContent = q.fault ? 'Switched off because it broke' : q.meta.about; }; tell();
    return el('div', { className: 'answer plug' }, el('button', { type: 'button', className: 'soft', onclick: () => detail(id) }, el('b', { textContent: g.meta.name }), line), onOff(id, tell));
  }
  function list() {
    const own = host.p().plugins.filter(g => builtinOf(g) < 0);
    sheet(el('h2', { textContent: 'Plugins' }), el('p', { className: 'help flat', textContent: 'Switch on what your game should have. Tap a name to see how it works and to change it.' }),
      el('div', { className: 'top' }, el('h3', { textContent: 'Added by you' }), soft('Add a plugin', add)), own.length ? el('div', { className: 'maps' }, ...own.map(g => row(g.id))) : el('p', { className: 'help flat', textContent: 'None yet.' }),
      el('h3', { textContent: 'Built in' }), el('div', { className: 'maps' }, ...BUILTIN.map((_, i) => row(-i - 1))),
      el('div', { className: 'end' }, soft('Back', host.back)));
  }
  function onOff(id: number, after: () => void) { const g = get(id)!, c = el('input', { type: 'checkbox', className: 'flip', checked: g.on, 'aria-label': `${g.meta.name} is on` }); c.onchange = () => { put(id, { on: c.checked, fault: undefined }); after(); }; return c; }
  const what = (r: Report) => r.errors.length ? `It broke in the test: ${r.errors[0]}` : ['The test game ran it without errors.', ...r.notes].join(' ');
  /** Puts a tested plugin in the project, and gives back its number. A broken one goes in switched off. */
  function keep(code: string, asked: string, r: Report, id: number | null) {
    const bad = r.errors[0], old = id === null ? undefined : get(id); if (!r.meta) return null;
    if (old) put(id!, { code, meta: r.meta, asked: `${old.asked}\nThen: ${asked}`.slice(0, 4000), on: !bad, fault: bad });
    else { id = next(); host.set([...host.p().plugins, { id, code, on: !bad, asked, values: {}, meta: r.meta, ...(bad ? { fault: bad } : {}) }]); }
    message = what(r); return id;
  }
  /** Tests code, then keeps it. */
  async function bring(code: string, asked: string, id: number | null, out: HTMLElement) {
    code = codeIn(code); if (!code) { out.textContent = 'There is no code there yet.'; return; } if (code.length > LIMIT) { out.textContent = 'That is too long for a plugin.'; return; }
    const from = host.p(); out.textContent = 'Testing it in a hidden game…'; const r = await check(code, from, host.art, id === null ? {} : get(id)?.values);
    if (host.p() !== from) return; const kept = keep(code, asked, r, id); if (kept === null) { out.textContent = what(r); return; }
    if (out.isConnected && dlg.open) detail(kept); else { message = ''; host.say(r.errors.length ? `${r.meta!.name} broke in the test and is switched off.` : `${r.meta!.name} was added.`); }
  }

  function add() {
    const code = el('textarea', { id: 'paste', rows: 8, placeholder: 'plugin({ … })', spellcheck: false, className: 'code' }), out = el('p', { role: 'status', className: 'help flat' }), file = el('input', { type: 'file', accept: '.js,.txt,text/javascript,text/plain', hidden: true });
    file.onchange = async () => { const f = file.files?.[0]; file.value = ''; if (f) { code.value = await f.text(); bring(code.value, `Opened from ${f.name}`, null, out); } };
    const copy = soft('Copy the guide', async () => { try { await navigator.clipboard.writeText(fullGuide()); copy.textContent = 'Copied'; } catch { out.textContent = 'This browser would not copy it.'; } });
    sheet(el('h2', { textContent: 'Add a plugin' }), el('p', { className: 'help flat', textContent: 'A plugin is a small JavaScript file. It is tested in a hidden game before it is switched on, and it cannot reach the internet or your files.' }),
      el('div', { className: 'stack' }, soft('Open a file', () => file.click(), 'go'), file, el('label', {}, 'Or paste its code', code), soft('Test and add', () => bring(code.value, 'Pasted in', null, out)), out),
      el('details', {}, el('summary', { textContent: 'Write your own' }), el('div', { className: 'stack' }, el('p', { className: 'help flat', textContent: 'The guide says everything a plugin can do, with three working examples. Hand it to whoever writes the plugin, also if that is an AI chat, then paste the code above.' }), copy)),
      el('div', { className: 'end' }, soft('Back', list)));
  }

  function setting(id: number, k: string, s: Setting) {
    const g = get(id)!, now = g.values[k] ?? s.value, save = (v: unknown) => { const q = get(id); if (q) put(id, { values: { ...q.values, [k]: v } }, `plug${id}${k}`); }, lab = (n: Node) => el('label', {}, s.label, n);
    if (s.kind === 'yesno') { const c = el('input', { type: 'checkbox', checked: !!now }); c.onchange = () => save(c.checked); return el('label', { className: 'check' }, c, s.label); }
    if (s.kind === 'pick') { const c = el('select', {}, ...(s.from ?? []).map(([v, t]) => el('option', { value: v, textContent: t, selected: v === String(now) }))); c.onchange = () => save(c.value); return lab(c); }
    if (s.kind === 'look') { const row = el('div', { className: 'looks' }, ...[...LOOKS.map((l, i) => ({ name: l.name, i })), ...host.p().pics.map(q => ({ name: q.name, i: OWN + q.id }))].map(({ name, i }) => { const cv = host.art.face(i); return el('button', { type: 'button', title: name, 'aria-label': name, 'aria-pressed': i === Number(now), onclick(this: HTMLElement) { save(i); for (const b of row.children) b.setAttribute('aria-pressed', String(b === this)); } }, cv); })); return el('div', { className: 'field' }, el('b', { textContent: s.label }), row); }
    const i = el('input', { type: s.kind === 'number' ? 'number' : s.kind === 'color' ? 'color' : 'text', value: String(now), maxLength: 200, ...(s.kind === 'number' ? { step: 'any', inputMode: 'decimal' } : {}) });
    i.oninput = () => { if (s.kind !== 'number') { save(i.value); return; } const n = Number(i.value); if (i.value !== '' && Number.isFinite(n)) save(Math.max(s.min ?? -1e9, Math.min(s.max ?? 1e9, n))); };
    return lab(i);
  }
  function detail(id: number) {
    const g = get(id); if (!g) { list(); return; }
    const built = builtinOf(g) >= 0, code = el('textarea', { rows: 12, value: g.code, spellcheck: false, className: 'code', 'aria-label': 'Code' }), out = el('p', { role: 'status', className: 'help flat' }); let sure = false;
    const buttons = Object.values(g.meta.buttons).filter(b => b.key).map(b => `${b.label}: ${b.key.toUpperCase()} key`), steps = Object.values(g.meta.steps).map(s => s.label);
    const state = el('span', { textContent: g.on ? 'On' : 'Off' }), away = (b: HTMLButtonElement, ask: string, then: () => void) => { if (!sure) { sure = true; b.textContent = ask; } else then(); };
    sheet(el('div', { className: 'top' }, el('h2', { textContent: g.meta.name }), el('label', { className: 'check' }, onOff(id, () => { if (g.fault) detail(id); else state.textContent = get(id)!.on ? 'On' : 'Off'; }), state)),
      el('p', { textContent: g.meta.about }), ...(g.fault ? [el('p', { className: 'bad', textContent: `Switched off because it broke: ${g.fault}` })] : []), ...(message && !g.fault ? [el('p', { className: 'help flat', role: 'status', textContent: message })] : []),
      ...(g.meta.how ? [el('div', { className: 'how' }, el('b', { textContent: 'How to use it' }), el('p', { textContent: g.meta.how }), ...(steps.length ? [el('p', { textContent: `New ${steps.length === 1 ? 'step' : 'steps'}: ${steps.join(', ')}` })] : []), ...(buttons.length ? [el('p', { textContent: `On a keyboard: ${buttons.join(', ')}` })] : []))] : []),
      ...Object.entries(g.meta.settings).map(([k, s]) => setting(id, k, s)),
      el('details', {}, el('summary', { textContent: 'Code' }), el('div', { className: 'stack' }, code, soft('Test and keep my changes', () => bring(code.value, 'Changed by hand', id, out)), out)),
      el('div', { className: 'end' },
        ...(!built ? [el('button', { type: 'button', className: 'soft bad', textContent: 'Remove', onclick(this: HTMLButtonElement) { away(this, 'Remove it?', () => { host.set(host.p().plugins.filter(q => q.id !== id)); list(); }); } })]
          : changed(g) ? [el('button', { type: 'button', className: 'soft bad', textContent: 'Undo my code changes', onclick(this: HTMLButtonElement) { away(this, 'Go back to the original?', () => { const b = BUILTIN[builtinOf(g)]; put(id, { code: b.code, meta: b.meta, asked: b.from, fault: undefined }); detail(id); }); } })] : []),
        soft('Back', list), soft('Try it', () => { if (!get(id)!.on) put(id, { on: true, fault: undefined }); host.close(); host.play(); }, 'go')));
    message = '';
  }
  return { list, summary, /** Switches a built-in one on */ use(name: string) { const i = BUILTIN.findIndex(b => b.meta.name === name); if (!get(-i - 1)!.on) put(-i - 1, { on: true, fault: undefined }); }, /** A plugin broke while the game was running. */ broke(id: number, m: string) { const g = get(id); if (g) put(id, { on: false, fault: m }); return g?.meta.name ?? 'A plugin'; } };
}
