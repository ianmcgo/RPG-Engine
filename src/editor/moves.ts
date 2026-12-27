import type { Join, Project, Tileset } from '../engine/project';
import { MOST_FRAMES, Move, beatAt, joinSize, moveOf, tidyMoves, turn } from '../engine/moves';
import { Grid, Pixels, tileCount } from './detect';
import { el } from './dom';

type Found = Omit<Join, 'from'>;

/** Finds the pictures of tiles that move, like the frames of animated water. */
export function moveFinder(p: Pixels, g: Grid) {
  const { cols, rows } = tileCount(g, p.width, p.height), { tw, th } = g, d = p.data;
  const fits = (c: number, r: number, w: number, h: number) => c >= 0 && r >= 0 && c + w <= cols && r + h <= rows;
  /** How different two blocks of tiles look, from 0 to 1 */
  function apart(c: number, r: number, c2: number, r2: number, w: number, h: number) {
    let sum = 0; const n = w * h * tw * th;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
      const at = (a: number, b: number) => ((g.margin + (b + j) * (th + g.gap) + y) * p.width + g.margin + (a + i) * (tw + g.gap) + x) * 4, a = at(c, r), b = at(c2, r2), u = d[a + 3] / 255, v = d[b + 3] / 255;
      sum += Math.min(1, (Math.abs(d[a] * u - d[b] * v) + Math.abs(d[a + 1] * u - d[b + 1] * v) + Math.abs(d[a + 2] * u - d[b + 2] * v)) / 765 + Math.abs(u - v));
    }
    return sum / n;
  }
  const blank = (c: number, r: number, w: number, h: number) => { for (let y = 0; y < h * (th + g.gap) - g.gap; y++) for (let x = 0; x < w * (tw + g.gap) - g.gap; x++) if (d[((g.margin + r * (th + g.gap) + y) * p.width + g.margin + c * (tw + g.gap) + x) * 4 + 3] > 8) return false; return true; };
  /** How many pictures follow each other from here, and in which direction. Null when nothing next to it looks alike. */
  function guess(c: number, r: number, w: number, h: number, join = false): Pick<Move, 'frames' | 'step'> | null {
    let best: Pick<Move, 'frames' | 'step'> | null = null, score = 0;
    for (const down of [false, true]) for (let s = down ? h : w; s <= (down ? h : w) + (join ? 3 : 0); s++) {
      const step: [number, number] = down ? [0, s] : [s, 0]; let n = 1, sum = 0;
      while (n < 8 && fits(c + step[0] * n, r + step[1] * n, w, h)) { const a = apart(c, r, c + step[0] * n, r + step[1] * n, w, h); if (a > 0.16 || a < 0.0005) break; sum += a; n++; }
      if (n > 1) { const q = 1 / (0.02 + sum / (n - 1)) + n; if (q > score) { score = q; best = { frames: n, step }; } }
    }
    return best;
  }
  return {
    guess, blank,
    /** Joining blocks that are the same thing at three or more moments become one block that moves. Two of a kind could just as well be two kinds of ground, so those are left alone. */
    group(list: Found[]): { found: Found[]; moves: Move[] } {
      const rest = [...list], found: Found[] = [], moves: Move[] = [];
      while (rest.length) {
        const f = rest.shift()!, [w, h] = joinSize(f); found.push(f); let run: Found[] = [], step: [number, number] = [0, 0];
        for (const q of rest) {
          const dc = q.c - f.c, dr = q.r - f.r; if (q.kind !== f.kind || dc < 0 || dr < 0 || !!dc === !!dr) continue;
          const line: Found[] = []; let last = f; for (let k = 1; ; k++) { const o = rest.find(o => o.kind === f.kind && o.c === f.c + dc * k && o.r === f.r + dr * k); if (!o) break; const a = apart(last.c, last.r, o.c, o.r, w, h); if (a > 0.045 || a < 0.0005) break; line.push(last = o); }
          // Side by side is how it is usually done, so that wins over blocks under each other.
          if (line.length > 1 && (dc && !step[0] || !!dc === !!step[0] && line.length > run.length)) { run = line; step = [dc, dr]; }
        }
        if (run.length < 2) continue;
        for (const o of run) rest.splice(rest.indexOf(o), 1); moves.push({ c: f.c, r: f.r, w, h, frames: run.length + 1, step, ms: 400, ...(run.length === 2 ? { back: true } : {}) });
      }
      return { found, moves };
    },
    /** RPG Maker's sheet of animated water and waterfalls ("A1") always has the same layout. */
    a1(): { found: Found[]; moves: Move[]; solid: number[] } | null {
      if (cols !== 16 || rows !== 12) return null; const found: Found[] = [], moves: Move[] = [], solid = new Set<number>();
      const water = (c: number, r: number) => { if (blank(c, r, 2, 3)) return; found.push({ kind: '2x3', c, r }); moves.push({ c, r, w: 2, h: 3, frames: 3, step: [2, 0], ms: 500, back: true }); };
      const still = (c: number, r: number) => { if (!blank(c, r, 2, 3)) found.push({ kind: '2x3', c, r }); };
      const fall = (c: number, r: number) => { if (blank(c, r, 2, 1)) return; found.push({ kind: 'fall', c, r }); moves.push({ c, r, w: 2, h: 1, frames: 3, step: [0, 1], ms: 500 }); };
      for (const r of [0, 3, 6, 9]) for (const c of [0, 8]) { water(c, r); if (c === 0 && r < 6) still(6, r); else fall(c + 6, r); }
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (!blank(c, r, 1, 1)) solid.add(r * cols + c);
      return found.length ? { found, moves, solid: [...solid] } : null;
    },
  };
}

export interface MoveHost { p(): Project; dlg: HTMLDialogElement; edit(fn: () => void): void; sheet(t: Tileset): HTMLCanvasElement; pixels(t: Tileset): Pixels; done(text: string): void }
const SPEEDS: [string, number][] = [['Slow', 500], ['Medium', 250], ['Fast', 120]];
/** Sets how a block of tiles moves. */
export function moveSheet(host: MoveHost, id: number, [c, r, w, h]: [number, number, number, number], join = false) {
  const { dlg } = host, get = () => host.p().tilesets.find(t => t.id === id)!, t = get(), was = moveOf(t, r * t.cols + c)?.mv ?? null, first = was ?? { c, r, w, h };
  const near = was ? null : moveFinder(host.pixels(t), t).guess(c, r, w, h, join);
  let v: Move = was ? structuredClone(was) : { ...first, frames: near?.frames ?? 3, step: near?.step ?? [w, 0], ms: 250, ...(near?.frames === 3 ? { back: true } : {}) };
  const big = el('canvas', { 'aria-label': 'How it will move' }), strip = el('canvas', { 'aria-label': 'All its pictures' }), bad = el('p', { className: 'bad', role: 'alert' }), img = host.sheet(t);
  const put = (x: CanvasRenderingContext2D, k: number, ox: number, s: number) => { for (let j = 0; j < v.h; j++) for (let i = 0; i < v.w; i++) x.drawImage(img, t.margin + (v.c + v.step[0] * k + i) * (t.tw + t.gap), t.margin + (v.r + v.step[1] * k + j) * (t.th + t.gap), t.tw, t.th, ox + i * s, j * s, s, s); };
  const size = (cv: HTMLCanvasElement, wide: number, high: number, s: number) => { cv.width = wide; cv.height = high; const x = cv.getContext('2d')!; x.imageSmoothingEnabled = s < t.tw; return x; };
  let timer = 0; const start = performance.now();
  const tick = () => { if (!dlg.open || !big.isConnected) { clearInterval(timer); return; } const s = Math.max(16, Math.floor(144 / Math.max(v.w, v.h))), x = size(big, v.w * s, v.h * s, s); if (good()) put(x, turn(beatAt((performance.now() - start) / 1000, v.ms), v.frames, v.back), 0, s); };
  const good = () => tidyMoves([v], t.cols, t.rows).length > 0;
  const chips = (list: [string, boolean, () => void][]) => el('div', { className: 'chips' }, ...list.map(([text, on, go]) => el('button', { type: 'button', className: 'chip', 'aria-pressed': on, textContent: text, onclick: () => { go(); draw(); } })));
  const number = (label: string, value: number, min: number, max: number, set: (n: number) => void) => { const i = el('input', { type: 'number', value: String(value), min: String(min), max: String(max), inputMode: 'numeric' }); i.oninput = () => { const n = Math.round(Number(i.value)); if (n >= min && n <= max) { set(n); check(); } }; return el('label', {}, label, i); };
  const save = el('button', { type: 'button', className: 'go', textContent: was ? 'Save' : 'Make it move', onclick: () => {
    host.edit(() => { const q = get(); q.moves = [v, ...(q.moves ?? []).filter(m => JSON.stringify(m) !== JSON.stringify(was) && !(m.c === v.c && m.r === v.r))]; }); dlg.close(); host.done('It moves when you press Play. It stays still while you paint.');
  } });
  function check() {
    const ok = good(); save.disabled = !ok; bad.textContent = ok ? '' : `The sheet ends before picture ${v.frames}.`; const s = Math.max(12, Math.min(48, Math.floor(300 / (v.w * v.frames + v.frames)))), x = size(strip, (v.w * s + 6) * v.frames - 6, v.h * s, s);
    if (ok) for (let k = 0; k < v.frames; k++) put(x, k, k * (v.w * s + 6), s); tick();
  }
  function draw() {
    const down = v.step[1] > 0, back = el('input', { type: 'checkbox', checked: !!v.back }); back.onchange = () => { if (back.checked) v.back = true; else delete v.back; };
    dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: 'Movement' }), el('p', { className: 'help flat', textContent: was || near ? 'The tile shows these pictures one after another.' : 'I found no pictures next to it that look alike, so check these. The tile shows them one after another.' }),
      el('div', { className: 'film' }, big, strip), bad, el('div', { className: 'row' }, number('Pictures', v.frames, 2, MOST_FRAMES, n => { v.frames = n; }), number('Tiles from one to the next', down ? v.step[1] : v.step[0], 1, 64, n => { v.step = down ? [0, n] : [n, 0]; })),
      el('h3', { textContent: 'The next picture is' }), chips([['To the right', !down, () => { if (down) v.step = [v.w, 0]; }], ['Below', down, () => { if (!down) v.step = [0, v.h]; }]]),
      el('h3', { textContent: 'Speed' }), chips(SPEEDS.map(([n, ms]) => [n, SPEEDS.reduce((a, b) => Math.abs(b[1] - v.ms) < Math.abs(a[1] - v.ms) ? b : a)[1] === ms, () => { v.ms = ms; }])),
      el('label', { className: 'check' }, back, 'There and back, instead of starting over'),
      el('div', { className: 'end' }, ...(was ? [el('button', { type: 'button', className: 'soft bad', textContent: 'Keep it still', onclick: () => { host.edit(() => { const q = get(), left = (q.moves ?? []).filter(m => JSON.stringify(m) !== JSON.stringify(was)); if (left.length) q.moves = left; else delete q.moves; }); dlg.close(); host.done('It stays still now.'); } })] : []), el('button', { type: 'button', className: 'soft', textContent: 'Cancel', onclick: () => dlg.close() }), save)));
    check();
  }
  draw(); if (!dlg.open) dlg.showModal(); check(); timer = window.setInterval(tick, 50);
}
