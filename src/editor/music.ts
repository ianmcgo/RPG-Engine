import type { Project } from '../engine/project';
import { Score, songName } from '../engine/music';
import type { Jukebox } from '../engine/music';
import { SOUNDS, sound } from '../engine/sound';
import { TUNES } from '../starter/tunes';
import { el, icon, iconButton } from './dom';

export interface MusicHost { p(): Project; dlg: HTMLDialogElement; edit(fn: () => void, merge?: string): void; back(): void; player(): Jukebox; /** Undone in one go */ together(fn: () => void): void }
const PLAY = 'M7 4l13 8-13 8z', STOP = 'M6 6h12v12H6z', BIN = 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13';
/** A song this long or longer makes the project slow to save and to share. */
const MOST = 12e6;
const WHEN: [keyof Score, string][] = [['title', 'Title screen'], ['battle', 'Battles'], ['win', 'After winning a battle'], ['lose', 'After losing'], ['ending', 'The ending']];

interface Heard { name: string; data: string }
async function take(files: File[]) {
  const bad: string[] = [], good: Heard[] = [];
  for (const f of files) {
    if (f.size > MOST) { bad.push(`${f.name} is ${Math.round(f.size / 1e6)} MB, and 12 MB is the most. An MP3 is much smaller than a WAV.`); continue; }
    try {
      // A file without a type would not play later, so one is worked out from its name.
      const type = f.type.startsWith('audio/') ? f.type : ({ mp3: 'audio/mpeg', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', webm: 'audio/webm' } as Record<string, string>)[f.name.split('.').pop()!.toLowerCase()] ?? 'audio/mpeg';
      await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await f.arrayBuffer());
      const data = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(new Blob([f], { type })); }); good.push({ name: f.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Sound', data });
    } catch { bad.push(`${f.name} is not a sound that this browser can play.`); }
  }
  return { good, bad };
}

/** Where music and sounds are picked, tried out and added. */
export function musicScreens(host: MusicHost) {
  let trying: { b: HTMLButtonElement; key: string } | null = null;
  const face = (b: HTMLButtonElement, on: boolean) => { b.innerHTML = icon(on ? STOP : PLAY, 20); b.title = b.ariaLabel = on ? 'Stop' : 'Listen'; };
  function hush() { if (!trying) return; face(trying.b, false); if (host.player().key === trying.key) host.player().stop(); trying = null; }
  /** Starts and stops a song. It also stops when its button goes away, as when a window closes. */
  function listen(song: () => string) {
    const b = iconButton('Listen', PLAY, () => {
      const same = trying?.b === b; hush(); if (same || !song()) return; const key = song(), mine = trying = { b, key }; face(b, true); host.player().play(key);
      const see = window.setInterval(() => { if (trying !== mine) clearInterval(see); else if (!b.isConnected || !b.getClientRects().length || host.player().key !== key) { clearInterval(see); hush(); } }, 300);
    }); b.classList.add('listen'); return b;
  }
  const options = (value: string, from: [string, string][], own: [string, string][], built: [string, string][]) => {
    const all = [...from, ...own, ...built], opt = ([v, t]: [string, string]) => el('option', { value: v, textContent: t, selected: v === value });
    return [...(all.some(([v]) => v === value) ? [] : [opt([value, 'Deleted'])]), ...from.map(opt), ...(own.length ? [el('optgroup', { label: 'Yours' }, ...own.map(opt))] : []), el('optgroup', { label: 'Built in' }, ...built.map(opt))];
  };
  const mine = () => host.p().clips.map((c): [string, string] => [`own:${c.id}`, c.name]);
  /** Puts files in the project, and says what the first one is called there */
  function store(good: Heard[]) { let first = 0; host.edit(() => { const q = host.p(); first = Math.max(0, ...q.clips.map(c => c.id)) + 1; q.clips = [...q.clips, ...good.map((g, i) => ({ id: first + i, ...g }))]; }); return `own:${first}`; }
  /** A picker with a button under it that adds a file and picks it. `done` draws the picker again. */
  function upload(box: HTMLElement, put: (v: string) => void, done: () => void) {
    const told = el('p', { className: 'bad', role: 'status' }), b = el('button', { type: 'button', className: 'soft', textContent: 'Add a file from this device', onclick: () => {
      const file = el('input', { type: 'file', accept: 'audio/*', hidden: true, id: 'stepfile' });
      file.onchange = async () => {
        const f = file.files?.[0], p = host.p(); file.remove(); if (!f) return; b.disabled = true; told.className = 'help flat'; told.textContent = 'Listening to it…'; const { good, bad } = await take([f]); if (host.p() !== p) return;
        if (!good.length) { b.disabled = false; told.className = 'bad'; told.textContent = bad.join(' '); return; } host.together(() => put(store(good))); done();
      };
      file.addEventListener('cancel', () => file.remove()); document.getElementById('stepfile')?.remove(); document.body.append(file); file.click();
    } }); return el('div', { className: 'filmpick' }, box, b, told);
  }
  /** Picks a song. `from` are the choices before the songs, and `heard` says what such a choice sounds like. */
  function song(value: string, put: (v: string) => void, label: string, from: [string, string][] = [['', 'Silence']], heard = (v: string) => v) {
    const s = el('select', { 'aria-label': label }, ...options(value, from, mine(), Object.entries(TUNES).map(([k, t]): [string, string] => [k, t.name]))), b = listen(() => heard(s.value));
    s.onchange = () => { const on = trying?.b === b; put(s.value); if (on) { hush(); b.click(); } }; return el('div', { className: 'song' }, s, b);
  }
  function noise(value: string, put: (v: string) => void, label: string) {
    const s = el('select', { 'aria-label': label }, ...options(value, [], mine(), Object.entries(SOUNDS))); s.onchange = () => { put(s.value); sound(s.value); };
    const b = iconButton('Listen', PLAY, () => sound(s.value)); b.classList.add('listen'); return el('div', { className: 'song' }, s, b);
  }

  function sheet(told = '') {
    const { dlg } = host, p = host.p(), again = (say = '') => { hush(); const top = dlg.scrollTop; sheet(say); dlg.scrollTop = top; }, file = el('input', { type: 'file', accept: 'audio/*', multiple: true, hidden: true });
    file.onchange = async () => {
      const { good, bad } = await take([...file.files ?? []]);
      if (good.length) store(good); again(bad.join(' '));
    };
    const rows = p.clips.map(c => {
      const name = el('input', { type: 'text', value: c.name, maxLength: 40, 'aria-label': 'Name' }); name.oninput = () => host.edit(() => { host.p().clips.find(q => q.id === c.id)!.name = name.value || 'Sound'; }, `clip${c.id}`);
      return el('div', { className: 'song' }, name, listen(() => `own:${c.id}`), iconButton(`Remove ${c.name}`, BIN, () => { host.edit(() => { const q = host.p(); q.clips = q.clips.filter(o => o.id !== c.id); }); again(`${c.name} is gone. Undo brings it back.`); }));
    });
    dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: 'Music and sounds' }), ...WHEN.map(([k, t]) => el('div', { className: 'when' }, el('span', { textContent: t }), song(p.music[k], v => host.edit(() => { host.p().music[k] = v; }), t))),
      el('p', { className: 'help flat', textContent: 'Each map has its own music, in the settings of that map. Events can change it with the step “Play music”.' }),
      el('h2', { textContent: 'Your own' }), ...(rows.length ? rows : [el('p', { className: 'help flat', textContent: 'Add MP3, OGG or WAV files. They are kept inside the project, and can be used as music or as a sound.' })]), el('p', { className: 'bad', role: 'status', textContent: told }),
      el('button', { type: 'button', className: 'soft', textContent: 'Add music or sounds', onclick: () => file.click() }), file, el('div', { className: 'end' }, el('button', { className: 'go', textContent: 'Back', onclick: () => { hush(); host.back(); } }))));
    dlg.scrollTop = 0;
  }
  return { sheet: () => sheet(), song, noise, upload, hush, name: (k: string) => songName(host.p(), k) };
}
