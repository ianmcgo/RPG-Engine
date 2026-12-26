import type { Project } from '../engine/project';
import type { Art } from '../engine/render';
import type { Plugin, Setting } from '../engine/plugins';
import { check, Report } from '../engine/check';
import { READY, fullGuide, claude, write, codeIn, Refused } from './ask';
import { LOOKS } from '../starter/art';
import { el } from './dom';

export interface PluginHost {
  p(): Project; art: Art; dlg: HTMLDialogElement; people: HTMLCanvasElement; say(s: string): void; play(): void; back(): void; close(): void;
  /** Swaps the list of plugins, in a way that can be undone. Changes with the same `merge` are undone together. */
  set(list: Plugin[], merge?: string): void;
}
const LIMIT = 200000;
export function pluginScreens(host: PluginHost) {
  let job: { state: string; written: number; since: number; stop: AbortController; on: number | null } | null = null, message = '', draft = '', showing = '';
  const { dlg } = host;
  const sheet = (...kids: (Node | string)[]) => { dlg.replaceChildren(el('div', { className: 'sheet' }, ...kids)); dlg.scrollTop = 0; };
  const soft = (textContent: string, onclick: () => void, className = 'soft') => el('button', { type: 'button', className, textContent, onclick });
  const get = (id: number) => host.p().plugins.find(g => g.id === id);
  const put = (id: number, next: Partial<Plugin>, merge?: string) => host.set(host.p().plugins.map(g => g.id === id ? { ...g, ...next } : g), merge);

  /** The rows for the project screen. */
  function list(): HTMLElement[] {
    return [...host.p().plugins.map(g => el('div', { className: 'answer' }, el('button', { type: 'button', className: 'soft', onclick: () => detail(g.id) }, el('b', { textContent: g.meta.name }), el('span', { className: g.fault ? 'bad' : '', textContent: g.fault ? 'Switched off because it broke' : g.on ? 'On' : 'Off' })),
      onOff(g))), ...(job ? [progress()] : [])];
  }
  function onOff(g: Plugin) { const c = el('input', { type: 'checkbox', className: 'flip', checked: g.on, 'aria-label': `${g.meta.name} is on` }); c.onchange = () => { put(g.id, { on: c.checked, fault: undefined }); if (showing === 'detail' + g.id) detail(g.id); else host.back(); }; return c; }
  /** Lives on while the dialog is closed or shows something else. */
  function progress() {
    const line = el('b'), more = el('span'), box = el('div', { className: 'job', role: 'status' }, el('i', { 'aria-hidden': 'true' }), el('div', {}, line, more), soft('Stop', () => job?.stop.abort()));
    const draw = () => { if (!job) return; line.textContent = `${job.state}…`; more.textContent = job.written ? `${job.written.toLocaleString()} letters so far` : `${Math.round((performance.now() - job.since) / 1000)} seconds`; };
    draw(); const t = setInterval(() => { if (!box.isConnected || !job) clearInterval(t); else draw(); }, 500); return box;
  }
  const what = (r: Report) => r.errors.length ? `It broke in the test: ${r.errors[0]}` : ['The test game ran it without errors.', ...r.notes].join(' ');
  /** Puts a tested plugin in the project. A broken one goes in switched off. */
  function keep(code: string, asked: string, r: Report, id: number | null) {
    const bad = r.errors[0], old = id === null ? undefined : get(id);
    if (old && r.meta) put(old.id, { code, meta: r.meta, asked: asked ? `${old.asked}\nThen: ${asked}`.slice(-4000) : old.asked, on: !bad, fault: bad });
    else if (r.meta) { id = Math.max(0, ...host.p().plugins.map(g => g.id)) + 1; host.set([...host.p().plugins, { id, code, on: !bad, asked, values: {}, meta: r.meta, ...(bad ? { fault: bad } : {}) }]); }
    else return null;
    message = what(r); return id;
  }
  async function start(want: string, id: number | null) {
    const ask = await claude(); if (!ask || job) return;
    const old = id === null ? null : get(id) ?? null, stop = new AbortController(), from = host.p(); job = { state: 'Claude is thinking', written: 0, since: performance.now(), stop, on: id };
    const again = () => { if (dlg.open && showing === (id === null ? 'new' : 'detail' + id)) id === null ? fresh() : detail(id); };
    message = ''; draft = want; again();
    try {
      const made = await write(ask, from, host.art, want, old, (state, written) => { if (!job) return; if (job.state !== state) job.since = performance.now(); job.state = state; job.written = written; }, stop.signal);
      job = null;
      if (host.p() !== from) { host.say('Another project was opened, so the new plugin was dropped.'); return; }
      const name = made.report.meta?.name, kept = keep(made.code, want, made.report, id);
      if (kept === null) { message = `Claude could not get this to work. The last problem was: ${made.report.errors[0]}`; again(); if (!dlg.open) host.say('The plugin did not work out. Open Plugins to see why.'); return; }
      draft = ''; if (dlg.open && showing === (id === null ? 'new' : 'detail' + id)) detail(kept); else host.say(made.report.errors.length ? `${name} broke in the test and is switched off.` : `The plugin ${name} is ready.`);
    } catch (e) {
      job = null; if (!(e instanceof Refused)) console.error(e); message = e instanceof Refused ? e.message : 'Something went wrong. Try again.'; again(); if (!dlg.open) host.say('The plugin was not made. Open Plugins to see why.');
    }
  }
  /** Tests code that came from somewhere else, then keeps it. */
  async function bring(code: string, asked: string, id: number | null, out: HTMLElement) {
    code = codeIn(code); if (!code) { out.textContent = 'There is no code there yet.'; return; } if (code.length > LIMIT) { out.textContent = 'That is too long for a plugin.'; return; }
    const from = host.p(); out.textContent = 'Testing it in a hidden game…'; const r = await check(code, from, host.art, id === null ? {} : get(id)?.values);
    if (host.p() !== from) return; const kept = keep(code, asked, r, id); if (kept === null) { out.textContent = what(r); return; }
    if (dlg.open) detail(kept); else host.say(`${r.meta!.name} was added.`);
  }

  function fresh() {
    showing = 'new';
    const box = el('textarea', { id: 'want', rows: 4, value: draft, maxLength: 4000, placeholder: 'It rains now and then, and people walk faster in the rain.' }); box.oninput = () => { draft = box.value; };
    const go = soft('Ask Claude', () => { if (box.value.trim()) start(box.value.trim(), null); else box.focus(); }, 'go'), note = el('p', { className: 'help flat', textContent: 'Say what should happen and when. Claude writes it, and it is tested in a hidden game before it is switched on. This uses your own Claude plan.' });
    const ready = el('p', { role: 'status', className: 'help flat' });
    const code = el('textarea', { id: 'paste', rows: 5, placeholder: 'plugin({ … })', spellcheck: false, className: 'code' }), out = el('p', { role: 'status', className: 'help flat' }), file = el('input', { type: 'file', accept: '.js,.txt,text/javascript,text/plain', hidden: true });
    file.onchange = async () => { const f = file.files?.[0]; if (f) { code.value = await f.text(); bring(code.value, `Opened from ${f.name}`, null, out); } };
    const copy = soft('Copy the guide for Claude', async () => { try { await navigator.clipboard.writeText(`${fullGuide()}\n\n# The request\n\nWrite a plugin that does this:\n${box.value.trim() || '(say what you want here)'}\n`); copy.textContent = 'Copied'; } catch { out.textContent = 'This browser would not copy it.'; } });
    const other = el('details', {}, el('summary', { textContent: 'Add one from somewhere else' }), el('div', { className: 'stack' }, el('p', { className: 'help flat', textContent: 'Copy the guide into any chat with Claude, ask for your plugin there, and paste the answer here.' }), copy, code, el('div', { className: 'row' }, soft('Test and add', () => bring(code.value, 'Pasted in', null, out)), soft('Open a file', () => file.click()), file), out));
    const form = el('div', { className: 'stack' }, el('label', {}, 'What should it do?', box), ...(message ? [el('p', { className: 'bad', role: 'status', textContent: message })] : []), ...(job ? [progress()] : [go, note]));
    sheet(el('h2', { textContent: 'New plugin' }), form,
      el('h3', { textContent: 'Or start with one of these' }), el('div', { className: 'kinds' }, ...READY.map(([name, about, src]) => el('button', { type: 'button', className: 'soft', onclick: () => bring(src, `Came with the app: ${name}`, null, ready) }, el('b', { textContent: name }), el('span', { textContent: about })))), ready,
      other, el('div', { className: 'end' }, soft('Back', host.back)));
    claude().then(c => { if (c || !form.isConnected) return; go.disabled = true; note.textContent = 'This view cannot ask Claude by itself. Open the app from Claude, or use “Add one from somewhere else” below.'; });
    if (!job) message = '';
  }

  function setting(g: Plugin, k: string, s: Setting) {
    const now = g.values[k] ?? s.value, save = (v: unknown) => { const q = get(g.id); if (q) put(g.id, { values: { ...q.values, [k]: v } }, `plug${g.id}${k}`); }, lab = (n: Node) => el('label', {}, s.label, n);
    if (s.kind === 'yesno') { const c = el('input', { type: 'checkbox', checked: !!now }); c.onchange = () => save(c.checked); return el('label', { className: 'check' }, c, s.label); }
    if (s.kind === 'pick') { const c = el('select', {}, ...(s.from ?? []).map(([v, t]) => el('option', { value: v, textContent: t, selected: v === String(now) }))); c.onchange = () => save(c.value); return lab(c); }
    if (s.kind === 'look') { const row = el('div', { className: 'looks' }, ...LOOKS.map((l, i) => { const cv = el('canvas', { width: 16, height: 24 }); cv.getContext('2d')!.drawImage(host.people, 16, i * 24, 16, 24, 0, 0, 16, 24); return el('button', { type: 'button', title: l.name, 'aria-label': l.name, 'aria-pressed': i === Number(now), onclick(this: HTMLElement) { save(i); for (const b of row.children) b.setAttribute('aria-pressed', String(b === this)); } }, cv); })); return el('div', { className: 'field' }, el('b', { textContent: s.label }), row); }
    const i = el('input', { type: s.kind === 'number' ? 'number' : s.kind === 'color' ? 'color' : 'text', value: String(now), maxLength: 200, ...(s.kind === 'number' ? { step: 'any', inputMode: 'decimal' } : {}) });
    i.oninput = () => { if (s.kind !== 'number') { save(i.value); return; } const n = Number(i.value); if (i.value !== '' && Number.isFinite(n)) save(Math.max(s.min ?? -1e9, Math.min(s.max ?? 1e9, n))); };
    return lab(i);
  }
  function detail(id: number) {
    const g = get(id); if (!g) { host.back(); return; }
    if (showing !== 'detail' + id && !message) draft = ''; showing = 'detail' + id;
    const busy = job?.on === id, box = el('textarea', { id: 'want', rows: 3, maxLength: 4000, value: busy || message ? draft : '', placeholder: g.fault ? 'Fix what broke.' : 'Make it rain harder at night.' }); box.oninput = () => { draft = box.value; };
    const ask = soft(g.fault ? 'Ask Claude to fix it' : 'Ask Claude to change it', () => { const w = box.value.trim() || (g.fault ? 'Fix what broke.' : ''); if (w) start(w, id); else box.focus(); }, g.fault ? 'go' : 'soft');
    const code = el('textarea', { rows: 12, value: g.code, spellcheck: false, className: 'code', 'aria-label': 'Code' }), out = el('p', { role: 'status', className: 'help flat' }); let sure = false;
    const buttons = Object.values(g.meta.buttons).filter(b => b.key).map(b => `${b.label}: ${b.key.toUpperCase()} key`), steps = Object.values(g.meta.steps).map(s => s.label);
    const can = el('p', { className: 'help flat', hidden: true, textContent: 'This view cannot ask Claude by itself. Open the app from Claude to change plugins.' });
    sheet(el('div', { className: 'top' }, el('h2', { textContent: g.meta.name }), el('label', { className: 'check' }, onOff(g), g.on ? 'On' : 'Off')),
      el('p', { textContent: g.meta.about }), ...(g.fault ? [el('p', { className: 'bad', textContent: `Switched off because it broke: ${g.fault}` })] : []), ...(message && !g.fault ? [el('p', { className: 'help flat', role: 'status', textContent: message })] : []),
      ...(g.meta.how ? [el('div', { className: 'how' }, el('b', { textContent: 'How to use it' }), el('p', { textContent: g.meta.how }), ...(steps.length ? [el('p', { textContent: `New ${steps.length === 1 ? 'step' : 'steps'}: ${steps.join(', ')}` })] : []), ...(buttons.length ? [el('p', { textContent: `On a keyboard: ${buttons.join(', ')}` })] : []))] : []),
      ...Object.entries(g.meta.settings).map(([k, s]) => setting(g, k, s)),
      el('div', { className: 'stack' }, el('label', {}, g.fault ? 'What should Claude fix?' : 'What should be different?', box), ...(busy ? [progress()] : [el('div', { className: 'row' }, ask)]), can),
      el('details', {}, el('summary', { textContent: 'Code' }), el('div', { className: 'stack' }, code, el('div', { className: 'row' }, soft('Test and keep my changes', () => bring(code.value, 'Changed by hand', id, out))), out)),
      el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft bad', textContent: 'Remove', onclick(this: HTMLButtonElement) { if (!sure) { sure = true; this.textContent = 'Remove it?'; return; } if (job?.on === id) job.stop.abort(); host.set(host.p().plugins.filter(q => q.id !== id)); host.back(); } }), soft('Back', host.back), soft('Try it', () => { host.close(); host.play(); }, 'go')));
    claude().then(c => { if (!c) { ask.disabled = true; can.hidden = false; } }); message = '';
  }
  return { list, fresh, busy: () => !!job, detail, /** A plugin broke while the game was running. */ broke(id: number, m: string) { const g = get(id); if (g) put(id, { on: false, fault: m }); return g?.meta.name ?? 'A plugin'; } };
}
