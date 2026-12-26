import type { Project } from '../engine/project';
import { Film, fileOf } from '../engine/films';
import { readGif } from './gif';
import { el, iconButton } from './dom';

export interface FilmHost { p(): Project; dlg: HTMLDialogElement; edit(fn: () => void, merge?: string): void; back(): void; /** Adds films, and sees to it that events can show them */ add(films: Film[]): void }
/** Bigger files make the project slow to keep and to share. */
const MOST = 25e6, ALL = 80e6;
const BIN = 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13';
const mb = (n: number) => n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${n < 1e7 ? (n / 1e6).toFixed(1) : Math.round(n / 1e6)} MB`, weight = (f: Film) => (f.data.length - f.data.indexOf(',') - 1) * .75;
const dataUrl = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(b); });
const shown = new WeakMap<Film, Promise<string>>(), urlOf = (f: Film) => { let u = shown.get(f); if (!u) shown.set(f, u = fileOf(f).then(b => URL.createObjectURL(b))); return u; };

/** Plays a moment of a video without sound, to learn its size and whether it can be shown and heard. */
async function probe(b: Blob) {
  const v = document.createElement('video') as HTMLVideoElement & { mozHasAudio?: boolean; webkitAudioDecodedByteCount?: number; audioTracks?: { length: number } }, url = URL.createObjectURL(b);
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none'; document.body.append(v);
  try {
    await new Promise<void>((ok, no) => { v.onloadeddata = () => ok(); v.onerror = () => no(new Error('unreadable')); setTimeout(() => no(new Error('slow')), 15000); v.src = url; });
    if (!v.videoWidth) throw new Error('no picture');
    await v.play().catch(() => { /* its size is known, and that is enough */ }); for (let i = 0; i < 20 && !v.ended && v.currentTime < .25; i++) await new Promise(ok => setTimeout(ok, 50));
    // Each browser has its own way to tell. When none does, it is taken to have sound.
    const heard = v.mozHasAudio ?? (v.audioTracks ? v.audioTracks.length > 0 : v.webkitAudioDecodedByteCount === undefined ? true : v.webkitAudioDecodedByteCount > 0);
    return { w: v.videoWidth, h: v.videoHeight, secs: Number.isFinite(v.duration) ? v.duration : 0, sound: heard };
  } finally { v.remove(); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}

/** Where GIFs and videos are added, looked at and picked. */
export function filmScreens(host: FilmHost) {
  /** `picked`: somebody came here to add one file for a step. */
  function sheet(told = '', picked?: (id: number) => void, back = host.back) {
    const { dlg } = host, p = host.p(), again = (say = '') => { const top = dlg.scrollTop; sheet(say, picked, back); dlg.scrollTop = top; }, file = el('input', { id: 'filmfile', type: 'file', accept: 'image/gif,video/mp4,video/webm,video/*', multiple: !picked, hidden: true }), out = el('p', { className: 'bad', role: 'status', textContent: told });
    const add = el('button', { type: 'button', className: picked ? 'go' : 'soft', textContent: 'Add GIFs or videos', onclick: () => file.click() });
    file.onchange = async () => {
      const bad: string[] = [], good: Film[] = []; let room = ALL - p.films.reduce((n, f) => n + weight(f), 0); add.disabled = true; out.className = 'help flat'; out.textContent = 'Looking at it…';
      for (const f of file.files ?? []) {
        if (f.size > MOST) { bad.push(`${f.name} is ${mb(f.size)}, and ${mb(MOST)} is the most. Make it shorter or smaller first.`); continue; }
        if (f.size > room) { bad.push(`${f.name} does not fit: all of them together can be ${mb(ALL)}.`); continue; }
        try {
          const bytes = new Uint8Array(await f.arrayBuffer()), base = { id: Math.max(0, ...p.films.map(q => q.id)) + 1 + good.length, name: f.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Video' };
          if (bytes[0] === 71 && bytes[1] === 73 && bytes[2] === 70) { const g = readGif(bytes); good.push({ ...base, kind: 'gif', data: await dataUrl(new Blob([g.bytes as BlobPart], { type: 'image/gif' })), w: g.w, h: g.h, secs: g.secs, sound: false }); }
          else { const b = new Blob([bytes], { type: f.type.startsWith('video/') ? f.type.split(';')[0] : /\.webm$/i.test(f.name) ? 'video/webm' : 'video/mp4' }), v = await probe(b); good.push({ ...base, kind: 'video', data: await dataUrl(b), ...v }); }
          room -= f.size;
        } catch { bad.push(`${f.name} is not a GIF or video that this browser can show.`); }
      }
      if (host.p() !== p) return; if (good.length) host.add(good); if (!dlg.open || !out.isConnected) return;
      if (picked && good.length) { picked(good[0].id); return; } again(bad.join(' '));
    };
    const rows = p.films.map(f => {
      const name = el('input', { type: 'text', value: f.name, maxLength: 40, 'aria-label': 'Name' }); name.oninput = () => host.edit(() => { host.p().films.find(q => q.id === f.id)!.name = name.value || 'Video'; }, `film${f.id}`);
      const pic = f.kind === 'gif' ? el('img', { alt: '' }) : el('video', { playsInline: true, preload: 'metadata' }), play = pic instanceof HTMLVideoElement ? [iconButton(`Play ${f.name}`, 'M7 4l13 8-13 8z', () => { if (pic.paused) { pic.currentTime = 0; pic.play().catch(() => { /* it stays a picture */ }); } else pic.pause(); }, 'icon listen')] : []; urlOf(f).then(u => { pic.src = u; });
      return el('div', { className: 'filmrow' }, pic, el('div', {}, el('div', { className: 'song' }, name, ...play, iconButton(`Remove ${f.name}`, BIN, () => { host.edit(() => { const q = host.p(); q.films = q.films.filter(o => o.id !== f.id); }); again(`${f.name} is gone. Undo brings it back.`); })),
        el('p', { className: 'help flat', textContent: [f.kind === 'gif' ? 'GIF' : f.sound ? 'Video with sound' : 'Video without sound', ...(f.secs ? [`${f.secs < 10 ? f.secs.toFixed(1) : Math.round(f.secs)} seconds`] : []), `${f.w} by ${f.h}`, mb(weight(f))].join(', ') })));
    });
    dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: 'GIFs and videos' }), el('p', { className: 'help flat', textContent: 'To show one: Events tool, tap someone or an empty square, and type “gif” or “video” in the box under What happens.' }),
      ...rows, add, file, out, el('p', { className: 'help flat', textContent: `Up to ${mb(MOST)} each and ${mb(ALL)} together. They are kept inside the project and go along in the game you share, so small files are best. MP4 in the usual H.264 kind plays in nearly every browser. Some phones record HEVC instead, which many browsers can’t show.` }),
      el('div', { className: 'end' }, el('button', { type: 'button', className: picked ? 'soft' : 'go', textContent: 'Back', onclick: back }))));
    dlg.scrollTop = 0;
  }
  return { sheet: () => sheet(), /** Opens in front of an event, to add one file for a step */ pick(done: (id: number) => void, back: () => void) { sheet('', done, back); } };
}
