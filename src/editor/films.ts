import type { Project } from '../engine/project';
import { Film, Media, fileOf } from '../engine/films';
import { readGif } from './gif';
import { el, iconButton } from './dom';

export interface FilmHost { p(): Project; dlg: HTMLDialogElement; edit(fn: () => void, merge?: string): void; back(): void; add(films: Film[]): void; /** Undone in one go */ together(fn: () => void): void; say(s: string): void }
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

const mark = (d: Uint8Array, ...names: string[]) => { const codes = names.map(n => [...n].map(c => c.charCodeAt(0))); for (let i = 0; i < d.length - 3; i++) for (const c of codes) if (d[i] === c[0] && d[i + 1] === c[1] && d[i + 2] === c[2] && d[i + 3] === c[3]) return true; return false; };
/** The kind of video many phones and Macs make, and few browsers show */
const hevc = (d: Uint8Array) => mark(d, 'hvc1', 'hev1');
const SAFE = ['image/png', 'image/jpeg', 'image/webp', 'image/avif'], BIGGEST = 2560;
/** An image as it is, or drawn again when it is huge or of a kind that few browsers know. */
async function still(b: Blob) {
  const url = URL.createObjectURL(b);
  try {
    const i = new Image(); i.src = url; await i.decode(); const W = i.naturalWidth, H = i.naturalHeight, k = Math.min(1, BIGGEST / Math.max(W, H)); if (!W || !H) throw new Error('no size');
    if (k === 1 && SAFE.includes(b.type)) return { data: await dataUrl(b), w: W, h: H };
    const c = el('canvas', { width: Math.max(1, Math.round(W * k)), height: Math.max(1, Math.round(H * k)) }); c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height); return { data: b.type === 'image/jpeg' ? c.toDataURL('image/jpeg', .9) : c.toDataURL('image/png'), w: c.width, h: c.height };
  } finally { URL.revokeObjectURL(url); }
}
const ANY = 'image/*,video/*,.mov', ACCEPT: Record<Media, string> = { image: 'image/*', gif: 'image/gif,image/webp', video: 'video/*,.mov,.mp4,.webm' };
/** Reads files the person picked. `want` is what the step they are for can show. */
async function take(files: File[], p: Project, want?: Media) {
  const bad: string[] = [], good: Film[] = [], notes: string[] = []; let room = ALL - p.films.reduce((n, f) => n + weight(f), 0);
  for (const f of files) {
    if (f.size > MOST) { bad.push(`${f.name} is ${mb(f.size)}, and ${mb(MOST)} is the most. Make it shorter or smaller first.`); continue; }
    if (f.size > room) { bad.push(`${f.name} does not fit: all of them together can be ${mb(ALL)}.`); continue; }
    const bytes = new Uint8Array(await f.arrayBuffer()), base = { id: Math.max(0, ...p.films.map(q => q.id)) + 1 + good.length, name: f.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'File' };
    const gif = bytes[0] === 71 && bytes[1] === 73 && bytes[2] === 70, image = !gif && (f.type.startsWith('image/') || /\.(png|jpe?g|jfif|webp|avif|bmp|svg|hei[cf])$/i.test(f.name));
    if (want === 'video' && (gif || image)) { bad.push(`${f.name} is not a video. Use the step ${gif ? 'Show GIF' : 'Show image'} for it.`); continue; }
    if (want && want !== 'video' && !gif && !image && /^video\/|\.(mov|mp4|m4v|webm)$/i.test(f.type || f.name)) { bad.push(`${f.name} is a video. Use the step Play video for it.`); continue; }
    try {
      if (gif) { const g = readGif(bytes); good.push({ ...base, kind: 'gif', data: await dataUrl(new Blob([g.bytes as BlobPart], { type: 'image/gif' })), w: g.w, h: g.h, secs: g.secs, sound: false }); }
      else if (image) good.push({ ...base, kind: 'image', ...await still(new Blob([bytes], { type: f.type || 'image/unknown' })), secs: 0, sound: false });
      else {
        // A .mov is built like an MP4, and browsers that turn down its name often play it as one.
        const type = f.type.startsWith('video/') ? f.type.split(';')[0] : /\.webm$/i.test(f.name) ? 'video/webm' : 'video/mp4', b = new Blob([bytes], { type: type === 'video/quicktime' ? 'video/mp4' : type }), v = await probe(b);
        good.push({ ...base, kind: 'video', data: await dataUrl(b), ...v }); if (hevc(bytes)) notes.push(`${f.name} plays here, but it is HEVC, which many other browsers can’t show. Convert it to an H.264 MP4 before you share the game.`);
      }
      room -= f.size;
    } catch {
      bad.push(/hei[cf]/i.test(f.type || f.name) ? `${f.name} is a HEIC photo, which this browser can’t open. Save it as a JPG first.` : !gif && !image && hevc(bytes) ? `${f.name} is HEVC, which this browser can’t show. Convert it to an H.264 MP4. On an iPhone, Settings, Camera, Formats, Most Compatible records the usual kind.`
        : !gif && !image && mark(bytes, 'apch', 'apcn', 'apcs', 'apco', 'ap4h') ? `${f.name} is ProRes, which browsers can’t show. Convert it to an H.264 MP4.` : `${f.name} is not an image, GIF or video that this browser can show.`);
    }
  }
  return { good, bad, notes };
}
/** A small picture of one */
function face(f: Film) { const pic = f.kind === 'video' ? el('video', { playsInline: true, muted: true, preload: 'metadata' }) : el('img', { alt: '' }); urlOf(f).then(u => { pic.src = f.kind === 'video' ? `${u}#t=0.1` : u; }); return pic; }

/** Where images, GIFs and videos are added, looked at and picked. */
export function filmScreens(host: FilmHost) {
  function sheet(told = '') {
    const { dlg } = host, p = host.p(), again = (say = '') => { const top = dlg.scrollTop; sheet(say); dlg.scrollTop = top; }, file = el('input', { id: 'filmfile', type: 'file', accept: ANY, multiple: true, hidden: true }), out = el('p', { className: 'bad', role: 'status', textContent: told });
    const add = el('button', { type: 'button', className: 'soft', textContent: 'Add images, GIFs or videos', onclick: () => file.click() });
    file.onchange = async () => {
      add.disabled = true; out.className = 'help flat'; out.textContent = 'Looking at it…'; const { good, bad, notes } = await take([...file.files ?? []], p);
      if (host.p() !== p) return; if (good.length) host.add(good); if (dlg.open && out.isConnected) again([...bad, ...notes].join(' '));
    };
    const rows = p.films.map(f => {
      const name = el('input', { type: 'text', value: f.name, maxLength: 40, 'aria-label': 'Name' }); name.oninput = () => host.edit(() => { host.p().films.find(q => q.id === f.id)!.name = name.value || 'Video'; }, `film${f.id}`);
      const pic = face(f), play = pic instanceof HTMLVideoElement ? [iconButton(`Play ${f.name}`, 'M7 4l13 8-13 8z', () => { if (pic.paused) { pic.muted = false; pic.currentTime = 0; pic.play().catch(() => { /* it stays a picture */ }); } else pic.pause(); }, 'icon listen')] : [];
      return el('div', { className: 'filmrow' }, pic, el('div', {}, el('div', { className: 'song' }, name, ...play, iconButton(`Remove ${f.name}`, BIN, () => { host.edit(() => { const q = host.p(); q.films = q.films.filter(o => o.id !== f.id); }); again(`${f.name} is gone. Undo brings it back.`); })),
        el('p', { className: 'help flat', textContent: [f.kind === 'gif' ? 'GIF' : f.kind === 'image' ? 'Image' : f.sound ? 'Video with sound' : 'Video without sound', ...(f.secs ? [`${f.secs < 10 ? f.secs.toFixed(1) : Math.round(f.secs)} seconds`] : []), `${f.w} by ${f.h}`, mb(weight(f))].join(', ') })));
    });
    dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: 'Images, GIFs and videos' }), el('p', { className: 'help flat', textContent: 'For events to show. In the Events tool, tap someone or an empty square, then Show image, Show GIF or Play video under What happens. You can add files there too.' }),
      ...rows, add, file, out, el('p', { className: 'help flat', textContent: `Up to ${mb(MOST)} each and ${mb(ALL)} together. They are kept inside the project and go along in the game you share, so small files are best. MP4 and MOV in the usual H.264 kind play in nearly every browser. Some phones record HEVC instead, which many browsers can’t show.` }),
      el('div', { className: 'end' }, el('button', { type: 'button', className: 'go', textContent: 'Back', onclick: host.back }))));
    dlg.scrollTop = 0;
  }
  /** Asks for one file for a step, without leaving it. Must be called from a tap, or the browser opens nothing. */
  function pick(media: Media | undefined, busy: () => void, done: (id: number) => void, fail: (s: string) => void) {
    const file = el('input', { id: 'stepfile', type: 'file', accept: media ? ACCEPT[media] : ANY, hidden: true });
    file.onchange = async () => {
      const f = file.files?.[0], p = host.p(); file.remove(); if (!f) return; busy();
      const { good, bad, notes } = await take([f], p, media); if (host.p() !== p) return;
      if (!good.length) { fail(bad.join(' ')); return; } host.together(() => { host.add(good); done(good[0].id); }); if (notes.length) host.say(notes.join(' '));
    };
    file.addEventListener('cancel', () => file.remove()); document.getElementById('stepfile')?.remove(); document.body.append(file); file.click();
  }
  return { sheet: () => sheet(), pick, face };
}
