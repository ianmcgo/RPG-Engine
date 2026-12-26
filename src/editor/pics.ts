import type { Project, GameEvent } from '../engine/project';
import { OWN, Pic, TALL } from '../engine/pics';
import { loadImage } from '../engine/render';
import { el } from './dom';

export interface PicHost {
  p(): Project; edit(fn: () => void, merge?: string): void; /** Undone in one go */ together(fn: () => void): void;
  /** Decodes pictures before they are used */ ready(list: Pic[]): Promise<void>;
  face(look: number): HTMLCanvasElement; say(s: string): void;
}
/** Bigger pictures are made smaller, or every save would be slow. */
const MOST = 1024, HUGE = 60e6;
type Pixels = { data: Uint8ClampedArray; width: number; height: number };

/** How many figures and steps a sheet seems to hold: rows and columns with clear gaps between them, and something in every cell. */
export function guessSheet(d: Pixels): { cols: number; rows: number } | null {
  const { width: w, height: h } = d, on = (x: number, y: number) => d.data[(y * w + x) * 4 + 3] > 8;
  const clear = (cols: number, rows: number) => {
    if (w % cols || h % rows || w / cols < 8 || h / rows < 8) return false; const cw = w / cols, ch = h / rows; let hit = 0, all = 0;
    for (let c = 1; c < cols; c++) for (let y = 0; y < h; y++) { all++; if (on(c * cw, y) && on(c * cw - 1, y)) hit++; }
    for (let r = 1; r < rows; r++) for (let x = 0; x < w; x++) { all++; if (on(x, r * ch) && on(x, r * ch - 1)) hit++; }
    return hit / all < .06;
  };
  const has = (cols: number, rows: number, c: number, r: number) => { const cw = w / cols, ch = h / rows; for (let y = r * ch; y < (r + 1) * ch; y++) for (let x = c * cw; x < (c + 1) * cw; x++) if (on(x, y)) return true; return false; };
  const full = (cols: number, rows: number, c0 = 0, r0 = 0, cs = cols, rs = rows) => { for (let r = 0; r < rs; r++) for (let c = 0; c < cs; c++) if (!has(cols, rows, c0 + c, r0 + r)) return false; return true; };
  if (clear(12, 8)) { let n = 0; for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) if (full(12, 8, c * 3, r * 4, 3, 4)) n++; if (n > 1) return { cols: 12, rows: 8 }; }
  for (const cols of [3, 4]) if (clear(cols, 4) && full(cols, 4)) return { cols, rows: 4 };
  return null;
}
const canvas = (w: number, h: number) => el('canvas', { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
/** Turns a file into one picture, or into eight when it holds eight walking figures. */
async function read(file: File, tall: number, first: number): Promise<Pic[]> {
  const url = URL.createObjectURL(file);
  try {
    let i: HTMLImageElement; try { i = await loadImage(url); } catch { throw new Error(`${file.name} could not be opened as a picture.`); }
    const W = i.naturalWidth, H = i.naturalHeight; if (!W || !H) throw new Error('That picture has no size of its own. Save it as a PNG first.'); if (W * H > HUGE) throw new Error('That picture is too big. Make it smaller first.');
    const c = canvas(W, H), x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, W, H);
    let some = false, solid = true; for (let q = 3; q < d.data.length; q += 4) { if (d.data[q] > 8) some = true; if (d.data[q] < 250) solid = false; } if (!some) throw new Error('That picture is empty.');
    const sheet = solid ? null : guessSheet(d), name = file.name.replace(/\.[^.]+$/, '').slice(0, 36) || 'Picture';
    const cut = (sx: number, sy: number, w: number, h: number, cols = 1, rows = 1) => {
      // A sheet keeps whole pixels in every cell, or its steps would wobble.
      const k = Math.min(1, MOST / Math.max(w, h)), o = k < 1 ? canvas(Math.max(1, Math.round(w * k / cols)) * cols, Math.max(1, Math.round(h * k / rows)) * rows) : canvas(w, h), y = o.getContext('2d')!;
      y.imageSmoothingEnabled = k < 1; y.imageSmoothingQuality = 'high'; y.drawImage(c, sx, sy, w, h, 0, 0, o.width, o.height); return solid && w * h > 128 * 128 ? o.toDataURL('image/jpeg', .9) : o.toDataURL('image/png');
    };
    if (sheet?.cols === 12) {
      const out: Pic[] = [], w = W / 4, h = H / 2;
      for (let n = 0; n < 8; n++) { const sx = n % 4 * w, sy = (n >> 2) * h, q = x.getImageData(sx, sy, w, h).data; let any = false; for (let a = 3; a < q.length && !any; a += 4) any = q[a] > 8; if (any) out.push({ id: first + out.length, name: `${name} ${n + 1}`, data: cut(sx, sy, w, h, 3, 4), tall, walk: 3 }); }
      return out;
    }
    return [{ id: first, name, data: cut(0, 0, W, H, sheet?.cols, sheet?.rows), tall, ...(sheet ? { walk: sheet.cols as 3 | 4 } : {}) }];
  } finally { URL.revokeObjectURL(url); }
}
/** Everything that shows a picture lets go of it. Says how many things that were. */
function letGo(p: Project, look: number) {
  let n = 0; const seen = new Set<object>();
  const steps = (v: unknown) => { if (!v || typeof v !== 'object' || seen.has(v)) return; seen.add(v); if (!Array.isArray(v)) { const s = v as Record<string, unknown>; if (s.look === look) { s.look = 0; n++; } } for (const q of Object.values(v)) steps(q); };
  for (const i of p.items) { if (i.icon === look) { i.icon = 0; n++; } steps(i.steps); }
  for (const f of [p.hero, ...p.friends]) { if (f.look === look) { f.look = 0; n++; } if (f.face === look) { delete f.face; n++; } }
  for (const m of p.maps) for (const e of m.events as GameEvent[]) { if (e.look === look) { e.look = -1; n++; } steps(e.steps); }
  return n;
}

export function picScreens(host: PicHost) {
  /** Asks for a file and hands over the number to use as a look or an icon. */
  function pick(tall: number, done: (look: number, name: string) => void, fail: (s: string) => void = host.say) {
    const f = el('input', { type: 'file', accept: 'image/*', id: 'picfile', hidden: true });
    f.onchange = async () => {
      const file = f.files?.[0], p = host.p(); f.remove(); if (!file) return;
      try {
        const list = await read(file, tall, Math.max(0, ...p.pics.map(q => q.id)) + 1); await host.ready(list); if (host.p() !== p) return;
        host.together(() => { host.edit(() => { p.pics = [...p.pics, ...list]; }); done(OWN + list[0].id, list[0].name); });
        if (list.length > 1) host.say(`That sheet holds ${list.length} people. You can pick any of them.`);
      } catch (e) { fail((e as Error).message); }
    };
    f.addEventListener('cancel', () => f.remove()); document.body.append(f); f.click();
  }
  /**
   * The person's own pictures, to go under the built-in ones. `value` is the look or icon now, and `none` what to call having no picture here.
   * `map`: it stands on the map, so how tall it is matters.
   */
  function row(value: number, put: (n: number) => void, again: () => void, { tall = 1.5, map = true, none = '' } = {}) {
    const p = host.p(), now = p.pics.find(q => OWN + q.id === value), told = el('p', { className: 'bad', role: 'status' }), set = (fn: (q: Pic) => void, merge = '') => host.edit(() => { const q = host.p().pics.find(o => o.id === now!.id); if (q) fn(q); }, merge);
    const box = el('div', { className: 'ownpics' }, el('div', { className: 'looks' },
      ...(none ? [el('button', { type: 'button', 'aria-pressed': !now, textContent: none, onclick: () => { put(0); again(); } })] : []),
      el('button', { type: 'button', className: 'add', textContent: p.pics.length ? 'Add your own' : 'Use your own picture', onclick: () => pick(tall, n => { put(n); again(); }, s => { told.textContent = s; }) }),
      ...p.pics.map(q => el('button', { type: 'button', title: q.name, 'aria-label': q.name, 'aria-pressed': q === now, onclick: () => { put(OWN + q.id); again(); } }, host.face(OWN + q.id)))), told);
    if (!now) return box;
    const kinds: [Pic['walk'], string][] = [[undefined, 'One picture'], [3, 'Walking, 3 across'], [4, 'Walking, 4 across']], size = el('input', { type: 'number', min: String(TALL[0]), max: String(TALL[1]), step: '0.25', value: String(now.tall), inputMode: 'decimal' });
    size.oninput = () => { const n = Number(size.value); if (n >= TALL[0] && n <= TALL[1]) set(q => { q.tall = n; }, 'pictall' + now.id); };
    let sure = false; const drop = el('button', { type: 'button', className: 'link', textContent: 'Delete this picture', onclick: () => {
      if (!sure) { sure = true; drop.textContent = 'Delete it everywhere it is used?'; return; }
      host.edit(() => { letGo(host.p(), value); const q = host.p(); q.pics = q.pics.filter(o => o.id !== now.id); }); host.say(`${now.name} is gone. Undo brings it back.`); again();
    } });
    if (map) box.append(el('div', { className: 'chips' }, ...kinds.map(([w, t]) => el('button', { type: 'button', className: 'chip', 'aria-pressed': now.walk === w, textContent: t, onclick: () => { set(q => { if (w) q.walk = w; else delete q.walk; }); again(); } }))),
      ...(now.walk ? [el('p', { className: 'help flat', textContent: 'Four rows, from the top: down, left, right, up.' })] : []), el('label', {}, 'Squares tall, wherever it stands on a map', size));
    box.append(drop); return box;
  }
  return { pick, row };
}
