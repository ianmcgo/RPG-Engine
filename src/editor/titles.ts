import type { Project } from '../engine/project';
import { loadImage } from '../engine/render';
import { el } from './dom';

export interface TitleSheetHost { p(): Project; dlg: HTMLDialogElement; edit(fn: () => void, merge?: string): void; back(): void; /** Shows the title screen as a player sees it */ show(): void }

/** Where the title screen is set up. */
export function titleSheet(host: TitleSheetHost, told = '') {
  const { dlg } = host, p = host.p(), t = p.title, again = (say = '') => titleSheet(host, say);
  const name = el('input', { id: 'tname', type: 'text', value: p.name, maxLength: 60 }), line = el('input', { id: 'tline', type: 'text', value: t.line, maxLength: 80, placeholder: 'Leave empty for none' });
  name.oninput = () => host.edit(() => { p.name = name.value || 'My RPG'; }, 'project'); line.oninput = () => host.edit(() => { host.p().title.line = line.value; }, 'tline');
  const from = el('select', { id: 'tmap' }, el('option', { value: '0', textContent: 'The map where the game starts' }), ...p.maps.map(m => el('option', { value: String(m.id), textContent: m.name, selected: !t.image && m.id === t.map })), ...(t.image ? [el('option', { value: 'own', textContent: 'Your picture', selected: true })] : []));
  from.onchange = () => { if (from.value === 'own') return; host.edit(() => { const q = host.p().title; q.map = Number(from.value); delete q.image; }); again(); };
  const file = el('input', { type: 'file', accept: 'image/*', hidden: true });
  file.onchange = async () => {
    const f = file.files?.[0]; if (!f) return;
    try {
      const url = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(f); }), i = await loadImage(url), w = i.naturalWidth, h = i.naturalHeight, k = Math.min(1, 1600 / Math.max(w, h));
      // Photos and big drawings are made smaller, because the picture is stored in the project. Small pixel art stays as it is.
      const c = el('canvas', { width: Math.round(w * k), height: Math.round(h * k) }); c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height);
      const image = w <= 640 ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', .86); host.edit(() => { host.p().title.image = image; }); again();
    } catch { again('That file could not be opened as an image.'); }
  };
  const always = el('input', { type: 'checkbox', id: 'talways', checked: t.always, onchange: () => host.edit(() => { host.p().title.always = always.checked; }) });
  dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: 'Title screen' }), el('label', {}, 'Game name', name), el('label', {}, 'Line under the name', line), el('label', {}, 'Behind the name', from),
    ...(t.image ? [el('div', { className: 'titlepic' }, el('img', { src: t.image, alt: 'Your picture' }))] : []), el('div', { className: 'row' }, el('button', { type: 'button', className: 'soft', textContent: t.image ? 'Use another picture' : 'Use a picture of your own', onclick: () => file.click() }), file), el('p', { className: 'bad', role: 'status', textContent: told }),
    el('label', { className: 'check' }, always, 'Show it when I press Play, too'), el('p', { className: 'help flat', textContent: 'Otherwise Play goes straight into the game, which is quicker for testing. For an ending, add the step “End the game” to any event.' }),
    el('div', { className: 'end' }, el('button', { className: 'soft', textContent: 'Back', onclick: host.back }), el('button', { className: 'go', textContent: 'See it', onclick: host.show }))));
  dlg.scrollTop = 0;
}
