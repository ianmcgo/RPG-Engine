import { cross } from '../engine/cross';
import { el, icon, iconButton } from './dom';

/** How an image is cut up: into tiles, or into the steps of a walking sheet */
export interface Cells { w: number; h: number; margin: number; gap: number; cols: number; rows: number }
export interface Subject {
  name: string; about?: string; image: HTMLCanvasElement;
  cells?: Cells; /** A walking sheet plays its steps in the preview. Tiles are shown side by side. */ kind?: 'walk' | 'tiles';
  /** What can be made bigger: the picture, or every step of a walking sheet; or only the number of rows of tiles */ grow?: 'size' | 'rows';
  /** The part to begin with, in pixels */ at?: [number, number, number, number];
  /** Nothing is wrong with saving it as it is, because it is new */ fresh?: boolean;
  /** Gives back what went wrong, or nothing. */ save(image: HTMLCanvasElement, cells?: Cells): Promise<string | void>;
}
type Tool = 'draw' | 'rub' | 'fill' | 'pick' | 'select' | 'look';
const TOOLS: [Tool, string, string, string][] = [
  ['draw', 'Draw', 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', 'Pick a color, then draw.'],
  ['rub', 'Erase', 'M8 20l-5-5L14 4l6 6-10 10zM9 9l6 6M8 20h12', 'Makes pixels see-through.'],
  ['fill', 'Fill', 'M5 12l7-7 7 7-7 7zM5 12h14M20 17v3', 'Tap a color to change it.'],
  ['pick', 'Get color', 'M4 20l1-4L14 7l3 3-9 9zM13 4l7 7M15 6l2-2 3 3-2 2', 'Tap a pixel to draw with its color.'],
  ['select', 'Select', 'M4 8V4h4M12 4h0M16 4h4v4M20 12v0M20 16v4h-4M12 20h0M8 20H4v-4M4 12h0', ''],
  ['look', 'Look', 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3', 'Drag to look around. Pinch or scroll to zoom.'],
];
const BASIC = '#000000 #2b1d38 #5b5b6b #9a9aa8 #d6d6e0 #ffffff #6b1f2e #c23145 #ff7a6b #ffb48a #7a3f1d #b8692f #e8a849 #ffe07a #1f4a2e #3f8f45 #8fd15a #d9f0a3 #14505c #2f9c9c #8fe6d8 #1c2f6b #3f6fd1 #7fc3ff #45256e #8a4fc4 #d79bf0 #8a2f5e #e0609a #ffc0d6 #e8b48c #a8683f'.split(' ');
/** Colors as the browser keeps them: alpha, blue, green and red in one number */
const toHex = (c: number) => '#' + [c & 255, c >> 8 & 255, c >> 16 & 255].map(v => v.toString(16).padStart(2, '0')).join('');
const fromHex = (s: string) => (0xff000000 | parseInt(s.slice(5, 7), 16) << 16 | parseInt(s.slice(3, 5), 16) << 8 | parseInt(s.slice(1, 3), 16)) >>> 0;
const bright = (c: number) => (c & 255) * .3 + (c >> 8 & 255) * .59 + (c >> 16 & 255) * .11;
const near = (a: number, b: number, by: number) => a === b || by > 0 && Math.abs((a & 255) - (b & 255)) <= by && Math.abs((a >> 8 & 255) - (b >> 8 & 255)) <= by && Math.abs((a >> 16 & 255) - (b >> 16 & 255)) <= by && Math.abs((a >>> 24) - (b >>> 24)) <= by;
/** Lays a color that may be partly see-through on another */
const over = (top: number, under: number) => {
  const a = top >>> 24, b = under >>> 24; if (a === 255 || !b) return top; if (!a) return under;
  const all = a + b * (255 - a) / 255, mix = (s: number) => Math.round(((top >> s & 255) * a + (under >> s & 255) * b * (255 - a) / 255) / all); return (Math.round(all) << 24 | mix(16) << 16 | mix(8) << 8 | mix(0)) >>> 0;
};
const sheet = (w: number, h: number) => el('canvas', { width: w, height: h });
/** The most pixels to work on: bigger ones run phones out of memory. */
export const LARGEST = 20e6;

interface Part { w: number; h: number; px: Uint32Array }
interface Whole { w: number; h: number; px: Uint32Array; cells?: Cells }
type Past = { x: number; y: number; w: number; h: number; was: Uint32Array; now: Uint32Array } | { was: Whole; now: Whole };
/** Stays from one picture to the next, so that parts can be carried over. */
let clip: Part | null = null, color = 0xff381d2b, size = 1;

/** A window over the whole screen for changing an image pixel by pixel. `left` runs once it is closed. */
export function editPixels(sub: Subject, left: () => void = () => {}) {
  let W = sub.image.width, H = sub.image.height, cells = sub.cells && { ...sub.cells };
  if (W * H > LARGEST) return false;
  const dlg = el('dialog', { className: 'pixels', 'aria-label': `Pixels of ${sub.name}` });
  let img = sub.image.getContext('2d')!.getImageData(0, 0, W, H), px = new Uint32Array(img.data.buffer);
  // An empty pixel has no color, or filling would tell apart what looks the same.
  for (let i = 0; i < px.length; i++) if (!(px[i] >>> 24)) px[i] = 0;
  /** How it was after the last finished change */
  let base = px.slice(), shown = sheet(W, H); const past: Past[] = [], future: Past[] = []; let touched: [number, number, number, number] | null = null, saved: Past | null = null;
  let tool: Tool = 'draw', all = false, loose = false, here = true, whole = !!cells && sub.kind === 'tiles', grid = true, dirty = true, z = 8, cam = { x: 0, y: 0 }, hover: [number, number] | null = null;
  let sel: { x: number; y: number; w: number; h: number } | null = null, float: (Part & { cv: HTMLCanvasElement }) | null = null;
  shown.getContext('2d')!.putImageData(img, 0, 0);

  // ---- Changing pixels, and undo
  const grew = (x: number, y: number) => { if (!touched) touched = [x, y, x, y]; else { if (x < touched[0]) touched[0] = x; if (y < touched[1]) touched[1] = y; if (x > touched[2]) touched[2] = x; if (y > touched[3]) touched[3] = y; } };
  const put = (x: number, y: number, c: number) => { if (x < 0 || y < 0 || x >= W || y >= H || px[y * W + x] === c) return; px[y * W + x] = c; grew(x, y); };
  const show = () => { if (touched) { const [a, b, c, d] = touched; shown.getContext('2d')!.putImageData(img, 0, 0, a, b, c - a + 1, d - b + 1); } dirty = true; };
  const cut = (from: Uint32Array, x: number, y: number, w: number, h: number) => { const o = new Uint32Array(w * h); for (let j = 0; j < h; j++) o.set(from.subarray((y + j) * W + x, (y + j) * W + x + w), j * w); return o; };
  const lay = (to: Uint32Array, from: Uint32Array, x: number, y: number, w: number, h: number) => { for (let j = 0; j < h; j++) to.set(from.subarray(j * w, j * w + w), (y + j) * W + x); };
  function commit() {
    show(); if (!touched) return; const [x, y, r, b] = touched, w = r - x + 1, h = b - y + 1, was = cut(base, x, y, w, h), now = cut(px, x, y, w, h); touched = null;
    if (was.every((v, i) => v === now[i])) return; lay(base, now, x, y, w, h); did({ x, y, w, h, was, now });
  }
  function did(c: Past) {
    past.push(c); future.length = 0; let room = 4e7; for (let i = past.length - 1; i >= 0; i--) { const q = past[i]; room -= 'x' in q ? q.w * q.h * 2 : q.was.px.length + q.now.px.length; if (room < 0 && i < past.length - 1 || past.length - i > 300) { past.splice(0, i + 1); break; } } bar();
  }
  /** Puts back how it was before a change that isn't finished */
  function abandon() { if (touched) { const [x, y, r, b] = touched; lay(px, cut(base, x, y, r - x + 1, b - y + 1), x, y, r - x + 1, b - y + 1); show(); touched = null; } float = null; dirty = true; }
  function wear(s: Whole) { W = s.w; H = s.h; img = new ImageData(W, H); px = new Uint32Array(img.data.buffer); px.set(s.px); base = s.px.slice(); cells = s.cells && { ...s.cells }; shown = sheet(W, H); shown.getContext('2d')!.putImageData(img, 0, 0); touched = null; }
  function step(from: Past[], to: Past[], way: 'was' | 'now') {
    if (float || touched) { abandon(); sel = null; bar(); options(); return; } const c = from.pop(); if (!c) return; to.push(c); sel = null;
    if ('x' in c) { lay(px, c[way], c.x, c.y, c.w, c.h); lay(base, c[way], c.x, c.y, c.w, c.h); touched = [c.x, c.y, c.x + c.w - 1, c.y + c.h - 1]; show(); touched = null; } else { wear(c[way]); fit(); }
    bar(); options(); dirty = true;
  }
  const undo = () => step(past, future, 'was'), redo = () => step(future, past, 'now');
  const changed = () => !!float || !!touched || (past.at(-1) ?? null) !== saved;

  // ---- Tiles and steps
  const cellAt = (x: number, y: number, hold = false): [number, number] | null => {
    if (!cells) return null; const pw = cells.w + cells.gap, ph = cells.h + cells.gap; let c = Math.floor((x - cells.margin) / pw), r = Math.floor((y - cells.margin) / ph);
    if (hold) { c = Math.max(0, Math.min(cells.cols - 1, c)); r = Math.max(0, Math.min(cells.rows - 1, r)); } return c < 0 || r < 0 || c >= cells.cols || r >= cells.rows ? null : [c, r];
  };
  const boxOf = (c: number, r: number) => ({ x: cells!.margin + c * (cells!.w + cells!.gap), y: cells!.margin + r * (cells!.h + cells!.gap), w: cells!.w, h: cells!.h });
  const snap = (x: number, y: number): [number, number] => { if (!cells || !whole) return [x, y]; const b = boxOf(Math.round((x - cells.margin) / (cells.w + cells.gap)), Math.round((y - cells.margin) / (cells.h + cells.gap))); return [b.x, b.y]; };

  // ---- The selected part. Once it is moved it floats over the picture until it is put down.
  function lift() { if (!sel || float) return; const px0 = cut(px, sel.x, sel.y, sel.w, sel.h); for (let y = 0; y < sel.h; y++) for (let x = 0; x < sel.w; x++) put(sel.x + x, sel.y + y, 0); show(); hang({ w: sel.w, h: sel.h, px: px0 }); }
  function hang(q: Part) { const cv = sheet(q.w, q.h); cv.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(q.px.slice().buffer), q.w, q.h), 0, 0); float = { ...q, cv }; dirty = true; bar(); }
  /** Whole tiles take the place of what was there. Other parts let it show through. */
  function drop(keep = false) {
    if (float && sel) { const f = float; for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) { const a = sel.x + x, b = sel.y + y; if (a >= 0 && b >= 0 && a < W && b < H) put(a, b, whole ? f.px[y * f.w + x] : over(f.px[y * f.w + x], px[b * W + a])); } float = null; commit(); }
    if (keep && sel) { const x = Math.max(0, sel.x), y = Math.max(0, sel.y), w = Math.min(W, sel.x + sel.w) - x, h = Math.min(H, sel.y + sel.h) - y; sel = w > 0 && h > 0 ? { x, y, w, h } : null; } else sel = null;
    dirty = true; bar(); options();
  }
  const held = (): Part | null => float ? { w: float.w, h: float.h, px: float.px.slice() } : sel ? { w: sel.w, h: sel.h, px: cut(px, sel.x, sel.y, sel.w, sel.h) } : null;
  const copy = () => { const q = held(); if (!q) return; clip = q; options(); tell(cells && whole ? 'Copied. Tap where it should go, then Paste.' : 'Copied. Paste puts it down, here or in another picture.'); };
  const remove = () => { if (!sel) return; if (float) float = null; else for (let y = 0; y < sel.h; y++) for (let x = 0; x < sel.w; x++) put(sel.x + x, sel.y + y, 0); commit(); bar(); options(); };
  function paste() {
    if (!clip) return; setTool('select'); const at = sel && { x: sel.x, y: sel.y }, q = clip; drop(); const [mx, my] = [Math.round((cam.x + cv.width / 2) / z - q.w / 2), Math.round((cam.y + cv.height / 2) / z - q.h / 2)], [x, y] = at ? [at.x, at.y] : snap(Math.max(0, Math.min(W - q.w, mx)), Math.max(0, Math.min(H - q.h, my)));
    sel = { x, y, w: q.w, h: q.h }; hang(q); options(); tell('Drag it into place, then tap Put down.');
  }
  function turn(how: 'x' | 'y' | 'r') {
    if (!sel) return; lift(); const f = float!, w = how === 'r' ? f.h : f.w, h = how === 'r' ? f.w : f.h, out = new Uint32Array(w * h);
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) out[how === 'x' ? y * w + w - 1 - x : how === 'y' ? (h - 1 - y) * w + x : x * w + w - 1 - y] = f.px[y * f.w + x];
    sel = { ...sel, w, h }; hang({ w, h, px: out }); options();
  }
  const everything = () => { setTool('select'); drop(); sel = { x: 0, y: 0, w: W, h: H }; options(); dirty = true; };
  const nudge = (dx: number, dy: number) => { if (!sel) return; lift(); const k = cells && whole ? [cells.w + cells.gap, cells.h + cells.gap] : [1, 1]; sel.x += dx * k[0]; sel.y += dy * k[1]; dirty = true; };

  // ---- Drawing
  const dab = (x: number, y: number) => { const o = (size - 1) >> 1, c = tool === 'rub' ? 0 : color; for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) put(x - o + i, y - o + j, c); };
  const line = (a: [number, number], b: [number, number]) => { const n = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), 1); for (let i = 0; i <= n; i++) dab(Math.round(a[0] + (b[0] - a[0]) * i / n), Math.round(a[1] + (b[1] - a[1]) * i / n)); };
  function flood(x: number, y: number) {
    if (x < 0 || y < 0 || x >= W || y >= H) return; const want = px[y * W + x], by = loose ? 28 : 0, at = here ? cellAt(x, y) : null; let l = 0, t = 0, r = W, b = H;
    if (at) { const q = boxOf(...at); if (x < q.x + q.w && y < q.y + q.h) { l = q.x; t = q.y; r = Math.min(W, q.x + q.w); b = Math.min(H, q.y + q.h); } }
    const good = (i: number) => near(base[i], want, by);
    if (all) { for (let j = t; j < b; j++) for (let i = l; i < r; i++) if (good(j * W + i)) put(i, j, color); return; }
    const seen = new Uint8Array(W * H), todo = [y * W + x]; seen[todo[0]] = 1;
    while (todo.length) { const i = todo.pop()!, a = i % W, c = (i - a) / W; put(a, c, color); if (a > l && !seen[i - 1] && good(i - 1)) { seen[i - 1] = 1; todo.push(i - 1); } if (a < r - 1 && !seen[i + 1] && good(i + 1)) { seen[i + 1] = 1; todo.push(i + 1); } if (c > t && !seen[i - W] && good(i - W)) { seen[i - W] = 1; todo.push(i - W); } if (c < b - 1 && !seen[i + W] && good(i + W)) { seen[i + W] = 1; todo.push(i + W); } }
  }
  function take(x: number, y: number) { if (x < 0 || y < 0 || x >= W || y >= H) return; const c = px[y * W + x]; if (!(c >>> 24)) { tell('That pixel is see-through. Use Erase for those.'); return; } setColor(c); }

  // ---- The picture on screen
  const cv = el('canvas', { 'aria-label': 'Picture' }), hint = el('p', { className: 'pixhint', role: 'status' }), small = el('canvas', { width: 144, height: 144 }), peek = el('button', { type: 'button', className: 'peek', hidden: !sub.kind }), stage = el('div', { className: 'stage' }, cv, hint, peek); peek.append(small);
  const tell = (s: string) => { hint.textContent = s; };
  const dpr = () => devicePixelRatio || 1;
  const hold = () => { const f = (v: number, s: number, box: number) => s < box ? Math.round((s - box) / 2) : Math.round(Math.max(-box * .4, Math.min(s - box * .6, v))); cam.x = f(cam.x, W * z, cv.width); cam.y = f(cam.y, H * z, cv.height); };
  /** Shows one part as big as fits, or all of it */
  function fit(at?: [number, number, number, number]) {
    const [x, y, w, h] = at ?? [0, 0, W, H], k = Math.min(cv.width / (w * (at ? 1.5 : 1.06)), cv.height / (h * (at ? 1.5 : 1.06))); z = k >= 1 ? Math.min(Math.floor(k), 48 * dpr()) : k; cam = { x: (x + w / 2) * z - cv.width / 2, y: (y + h / 2) * z - cv.height / 2 }; hold(); dirty = true;
  }
  function zoom(f: number, a = cv.width / 2, b = cv.height / 2) { let n = Math.max(Math.min(1, cv.width / W / 2, cv.height / H / 2), Math.min(80 * dpr(), z * f)); if (n >= 1) { n = Math.round(n); if (n === Math.round(z)) n += f > 1 ? 1 : -1; if (n < 1) n = .75; } const x = (cam.x + a) / z, y = (cam.y + b) / z; z = n; cam = { x: x * z - a, y: y * z - b }; hold(); dirty = true; }
  const checks = (() => { const c = sheet(16, 16), x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#d5cfe2'; x.fillRect(0, 0, 8, 8); x.fillRect(8, 8, 8, 8); return c; })();
  let frame = 0, alive = true;
  function draw() {
    if (!alive) return; requestAnimationFrame(draw); play(); if (!dirty) return; dirty = false; const x = cv.getContext('2d', { alpha: false })!, d = dpr(), w = cv.width, h = cv.height, ox = -cam.x, oy = -cam.y;
    x.fillStyle = '#120d1f'; x.fillRect(0, 0, w, h); const check = x.createPattern(checks, 'repeat')!; x.fillStyle = check; x.fillRect(ox, oy, W * z, H * z);
    x.imageSmoothingEnabled = z < 1; x.drawImage(shown, ox, oy, W * z, H * z);
    if (float && sel) { const a = ox + sel.x * z, b = oy + sel.y * z; if (whole) { x.fillStyle = check; x.fillRect(a, b, sel.w * z, sel.h * z); } x.drawImage(float.cv, a, b, sel.w * z, sel.h * z); }
    const x0 = Math.max(0, Math.floor(cam.x / z)), x1 = Math.min(W, Math.ceil((cam.x + w) / z)), y0 = Math.max(0, Math.floor(cam.y / z)), y1 = Math.min(H, Math.ceil((cam.y + h) / z)), far = Math.min(w, ox + W * z), low = Math.min(h, oy + H * z), l = Math.max(0, ox), t = Math.max(0, oy);
    if (grid && z >= 7 * d) { x.fillStyle = 'rgba(70,60,95,.28)'; for (let i = x0 + 1; i < x1; i++) x.fillRect(ox + i * z, t, 1, low - t); for (let i = y0 + 1; i < y1; i++) x.fillRect(l, oy + i * z, far - l, 1); }
    if (cells && cells.w * z > 6 * d) for (let r = 0; r < cells.rows; r++) for (let c = 0; c < cells.cols; c++) { const b = boxOf(c, r), a = Math.round(ox + b.x * z), e = Math.round(oy + b.y * z), cw = b.w * z, ch = b.h * z; if (a > w || e > h || a + cw < 0 || e + ch < 0) continue; x.lineWidth = 1; x.strokeStyle = 'rgba(200,0,110,.8)'; x.strokeRect(a + .5, e + .5, cw - 1, ch - 1); }
    const ring = (a: number, b: number, c: number, e: number) => { x.lineWidth = Math.max(1, Math.round(1.5 * d)); x.setLineDash([]); x.strokeStyle = '#1c1433'; x.strokeRect(a, b, c, e); x.setLineDash([5 * d, 5 * d]); x.strokeStyle = '#ffdf7a'; x.strokeRect(a, b, c, e); x.setLineDash([]); };
    if (sel) ring(ox + sel.x * z, oy + sel.y * z, sel.w * z, sel.h * z);
    else if (hover && z >= 3) { const n = tool === 'draw' || tool === 'rub' ? size : 1, o = (n - 1) >> 1; if (tool !== 'look') ring(ox + (hover[0] - o) * z, oy + (hover[1] - o) * z, n * z, n * z); }
  }
  /** The steps of someone walking, or a tile next to itself */
  let row = 0, last: [number, number] = [0, 0], beat = -1;
  function play() {
    if (!sub.kind || !cells) return; const n = Math.floor(performance.now() / 180); if (n === beat) return; beat = n; const x = small.getContext('2d')!, S = small.width; x.fillStyle = '#5f9f7c'; x.fillRect(0, 0, S, S); x.imageSmoothingEnabled = false;
    const part = (c: number, r: number, a: number, b: number, k: number) => { const q = boxOf(c, r); x.save(); x.beginPath(); x.rect(a, b, q.w * k, q.h * k); x.clip(); x.drawImage(shown, q.x, q.y, q.w, q.h, a, b, q.w * k, q.h * k); if (float && sel) x.drawImage(float.cv, a + (sel.x - q.x) * k, b + (sel.y - q.y) * k, sel.w * k, sel.h * k); x.restore(); };
    if (sub.kind === 'walk') { const c = (cells.cols === 4 ? [0, 1, 2, 3] : [1, 0, 1, 2])[n % 4], fit = Math.min(S / cells.w, S / cells.h), k = fit > 1 ? Math.floor(fit) : fit; x.imageSmoothingEnabled = k < 1; part(c, row, Math.round((S - cells.w * k) / 2), Math.round((S - cells.h * k) / 2), k); }
    else { const k = S / 3 / cells.w; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) part(last[0], last[1], i * S / 3, j * S / 3, k); }
  }
  const WAYS = ['down', 'left', 'right', 'up'], named = () => { const s = sub.kind === 'walk' ? `Walking ${WAYS[row]}. Tap to turn.` : 'This tile next to itself'; peek.title = s; peek.setAttribute('aria-label', s); };
  peek.onclick = () => { if (sub.kind === 'walk') { row = (row + 1) % 4; beat = -1; named(); } }; named();
  const visit = (x: number, y: number) => { const at = cellAt(x, y); if (!at) return; if (sub.kind === 'walk') { if (row !== at[1] && at[1] < 4) { row = at[1]; named(); } } else last = at; };

  // ---- Fingers and mouse
  const spot = (e: PointerEvent): [number, number] => { const b = cv.getBoundingClientRect(), k = cv.width / b.width; return [Math.floor(((e.clientX - b.left) * k + cam.x) / z), Math.floor(((e.clientY - b.top) * k + cam.y) / z)]; };
  const fingers = new Map<number, [number, number]>(); let pinch: { d: number; x: number; y: number } | null = null, space = false;
  let drag: { how: 'draw' | 'pan' | 'pick' | 'move' | 'mark'; at: [number, number]; from: [number, number]; x: number; y: number; ox: number; oy: number; moved: boolean } | null = null;
  const mark = (a: [number, number], b: [number, number]) => {
    if (whole && cells) { const p = boxOf(...cellAt(...a, true)!), q = boxOf(...cellAt(...b, true)!); sel = { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(p.x - q.x) + p.w, h: Math.abs(p.y - q.y) + p.h }; }
    else { const f = (v: number, n: number) => Math.max(0, Math.min(n - 1, v)), x0 = f(Math.min(a[0], b[0]), W), y0 = f(Math.min(a[1], b[1]), H); sel = { x: x0, y: y0, w: f(Math.max(a[0], b[0]), W) - x0 + 1, h: f(Math.max(a[1], b[1]), H) - y0 + 1 }; } dirty = true;
  };
  cv.addEventListener('pointerdown', e => {
    e.preventDefault(); cv.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 2) { if (drag?.how === 'draw') abandon(); if (drag?.how === 'mark') { sel = null; options(); } drag = null; const [a, b] = [...fingers.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; return; }
    if (fingers.size > 2) return; const at = spot(e), [x, y] = at, pan = tool === 'look' || e.button === 1 || space, base = { at, from: at, x: e.clientX, y: e.clientY, ox: sel?.x ?? 0, oy: sel?.y ?? 0, moved: false }; hover = e.pointerType === 'mouse' ? at : null; tell('');
    if (pan) { drag = { ...base, how: 'pan' }; return; } visit(x, y);
    if (tool === 'pick' || e.button === 2) { take(x, y); drag = { ...base, how: 'pick' }; return; }
    if (tool === 'fill') { flood(x, y); used(); commit(); return; }
    if (tool === 'select') { if (sel && x >= sel.x && y >= sel.y && x < sel.x + sel.w && y < sel.y + sel.h) drag = { ...base, how: 'move' }; else { drop(); drag = { ...base, how: 'mark' }; if (whole) { mark(at, at); options(); } } return; }
    drag = { ...base, how: 'draw' }; dab(x, y); if (tool === 'draw') used(); show();
  });
  cv.addEventListener('pointermove', e => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]); const k = dpr();
    if (pinch && fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, r = cv.getBoundingClientRect(); cam.x -= (x - pinch.x) * k; cam.y -= (y - pinch.y) * k; pinch.x = x; pinch.y = y; if (Math.abs(d / pinch.d - 1) > .08) { zoom(d / pinch.d, (x - r.left) * k, (y - r.top) * k); pinch.d = d; } hold(); dirty = true; return; }
    if (!drag) { if (e.pointerType === 'mouse') { const at = spot(e); if (hover?.[0] !== at[0] || hover[1] !== at[1]) { hover = at; dirty = true; } } return; }
    if (drag.how === 'pan') { cam.x -= (e.clientX - drag.x) * k; cam.y -= (e.clientY - drag.y) * k; drag.x = e.clientX; drag.y = e.clientY; hold(); dirty = true; return; }
    // Fast strokes skip positions, which the browser hands over afterwards.
    const steps = drag.how === 'draw' ? e.getCoalescedEvents?.() ?? [] : []; for (const q of steps.length ? steps : [e]) {
      const at = spot(q); if (at[0] === drag.at[0] && at[1] === drag.at[1]) continue; drag.moved = true; if (e.pointerType === 'mouse') hover = at;
      if (drag.how === 'draw') line(drag.at, at); if (drag.how === 'pick') take(...at); if (drag.how === 'mark') mark(drag.from, at);
      if (drag.how === 'move' && sel) { lift(); [sel.x, sel.y] = snap(drag.ox + at[0] - drag.from[0], drag.oy + at[1] - drag.from[1]); dirty = true; } drag.at = at;
    } if (drag.how === 'draw') show();
  });
  const lifted = (e: PointerEvent) => {
    fingers.delete(e.pointerId); if (pinch) { if (!fingers.size) pinch = null; return; } if (!drag) return; const { how, moved } = drag; drag = null;
    if (how === 'draw') { if (e.type === 'pointercancel') abandon(); else commit(); } if (how === 'mark') { if (!moved && !whole) sel = null; options(); dirty = true; } if (how === 'move') { bar(); options(); }
    if (how === 'pick' && tool === 'pick') setTool('draw');
  };
  cv.addEventListener('pointerup', lifted); cv.addEventListener('pointercancel', lifted); cv.addEventListener('pointerleave', () => { hover = null; dirty = true; }); cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('wheel', e => { e.preventDefault(); const b = cv.getBoundingClientRect(), k = dpr(); zoom(e.deltaY < 0 ? 1.25 : .8, (e.clientX - b.left) * k, (e.clientY - b.top) * k); }, { passive: false });

  // ---- Colors
  const dye = el('input', { type: 'color', 'aria-label': 'Color to draw with', title: 'Pick any color' }), mine = el('div', { className: 'swatches', role: 'group', 'aria-label': 'Colors in this picture' }), known: number[] = [];
  function setColor(c: number) { color = c >>> 0; dye.value = toHex(color); for (const b of side.querySelectorAll<HTMLElement>('[data-c]')) b.setAttribute('aria-pressed', String(Number(b.dataset.c) === color)); }
  const swatch = (c: number) => el('button', { type: 'button', className: 'swatch', 'data-c': c, title: toHex(c), 'aria-label': `Color ${toHex(c)}`, 'aria-pressed': c === color, style: `--c:${toHex(c)}`, onclick: () => { setColor(c); if (tool !== 'fill' && tool !== 'draw') setTool('draw'); } });
  /** A color that was drawn with joins the picture's own. */
  const used = () => { if (known.includes(color)) return; known.unshift(color); mine.prepend(swatch(color)); };
  dye.oninput = () => { setColor(fromHex(dye.value)); if (tool !== 'fill') setTool('draw'); };
  const shade = (by: number) => { const f = (s: number) => { const v = color >> s & 255; return Math.max(0, Math.min(255, Math.round(by > 0 ? v + (255 - v) * by : v * (1 + by)))); }; setColor((color & 0xff000000 | f(16) << 16 | f(8) << 8 | f(0)) >>> 0); };
  { const n = new Map<number, number>(), hop = Math.max(1, Math.floor(px.length / 1e6)); for (let i = 0; i < px.length; i += hop) if (px[i] >>> 24 > 200) n.set(px[i], (n.get(px[i]) ?? 0) + 1); known.push(...[...n].sort((a, b) => b[1] - a[1]).slice(0, 32).map(v => v[0]).sort((a, b) => bright(a) - bright(b))); }

  // ---- Buttons
  const chip = (text: string, on: boolean, tap: () => void) => el('button', { type: 'button', className: 'chip', 'aria-pressed': on, textContent: text, onclick: () => { tap(); options(); } });
  const act = (text: string, tap: () => void, ok = true, className = 'soft') => el('button', { type: 'button', className, textContent: text, disabled: !ok, onclick: tap });
  const undoB = iconButton('Undo', 'M9 7L4 12l5 5M4 12h11a5 5 0 010 10h-2', undo), redoB = iconButton('Redo', 'M15 7l5 5-5 5M20 12H9a5 5 0 000 10h2', redo), saveB = act('Save', () => save(), true, 'go');
  const tools = el('div', { className: 'pixtools', role: 'group', 'aria-label': 'Tools' }, ...TOOLS.map(([k, name, d]) => { const b = el('button', { type: 'button', 'data-tool': k, onclick: () => setTool(k) }); b.innerHTML = icon(d); b.append(name); return b; })), more = el('div', { className: 'pixmore' });
  const ONE = sub.kind === 'walk' ? 'step' : 'tile';
  function options() {
    const kids: HTMLElement[] = [], sizes = () => [1, 2, 3, 4, 8].map(n => { const b = chip(`${n}`, n === size, () => { size = n; dirty = true; }); b.setAttribute('aria-label', `${n} ${n === 1 ? 'pixel' : 'pixels'} wide`); b.title = b.ariaLabel!; return b; });
    if (tool === 'draw' || tool === 'rub') kids.push(el('span', { textContent: 'Size' }), ...sizes());
    if (tool === 'fill') kids.push(chip('All of this color', all, () => { all = !all; }), chip('Similar colors too', loose, () => { loose = !loose; }), ...(cells ? [chip(`Only this ${ONE}`, here, () => { here = !here; })] : []));
    if (tool === 'select') kids.push(...(cells ? [chip(`Whole ${ONE}s`, whole, () => { if (float) drop(); whole = !whole; sel = null; dirty = true; ask(); })] : []), ...(float ? [act('Put down', () => drop(true), true, 'go')] : []), act('Copy', copy, !!sel), act('Cut', () => { copy(); remove(); }, !!sel), act('Paste', paste, !!clip), act('Delete', remove, !!sel), act('Flip sideways', () => turn('x'), !!sel), act('Flip upside down', () => turn('y'), !!sel), act('Turn', () => turn('r'), !!sel), act('Select all', everything));
    if (tool === 'look' || tool === 'pick') { kids.push(act('Show all', () => fit()), chip('Pixel grid', grid, () => { grid = !grid; dirty = true; })); if (sub.grow) kids.push(act(sub.grow === 'rows' ? 'Add a row of tiles' : 'Change size', sub.grow === 'rows' ? addRow : sizes2)); }
    more.replaceChildren(...kids);
  }
  const ask = () => tell(tool === 'select' ? whole ? `Tap a ${ONE}, or drag over several. Then drag to move, or copy.` : 'Drag a box around a part. Then drag it to move it, or copy it.' : TOOLS.find(q => q[0] === tool)![3]);
  function setTool(t: Tool) { if (tool === 'select' && t !== 'select') drop(); tool = t; for (const b of tools.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.tool === t)); cv.style.cursor = t === 'look' ? 'grab' : 'crosshair'; ask(); options(); dirty = true; }
  function bar() { undoB.disabled = !past.length && !float; redoB.disabled = !future.length || !!float; }

  // ---- Size
  const now = (): Whole => ({ w: W, h: H, px: px.slice(), cells: cells && { ...cells } });
  function reshape(next: Whole) { drop(); const was = now(); wear(next); did({ was, now: now() }); fit(); options(); }
  function addRow() { drop(); if (!cells) return; const h = Math.max(H, cells.margin * 2 + (cells.rows + 1) * (cells.h + cells.gap) - cells.gap), out = new Uint32Array(W * h); if (W * h > LARGEST || (cells.rows + 1) * cells.cols > 65000) { tell('It can’t get any bigger.'); return; } out.set(px); reshape({ w: W, h, px: out, cells: { ...cells, rows: cells.rows + 1 } }); const b = boxOf(0, cells.rows - 1); fit([0, b.y, Math.min(W, b.w * 6), b.h]); tell('There is a new row at the bottom.'); }
  /** What is there stays in the middle and at the bottom, where feet are. */
  function sizes2() {
    drop(); const c = cells ?? { w: W, h: H, margin: 0, gap: 0, cols: 1, rows: 1 }, top = Math.floor(1024 / c.cols), high = Math.floor(1024 / c.rows), num = (v: number, max: number) => el('input', { type: 'number', min: '1', max: String(Math.max(v, max)), value: String(v), inputMode: 'numeric' }), w = num(c.w, top), h = num(c.h, high), bad = el('p', { className: 'bad', role: 'status' });
    over2(el('b', { textContent: cells ? 'Size of every step, in pixels' : 'Size, in pixels' }), el('div', { className: 'row' }, el('label', {}, 'Width', w), el('label', {}, 'Height', h)), el('p', { className: 'help flat', textContent: 'The drawing keeps its size, in the middle at the bottom. A smaller size cuts off its edges.' }), bad,
      el('div', { className: 'end' }, act('Cancel', shut2), act('Change size', () => {
        const a = Math.floor(+w.value), b = Math.floor(+h.value); if (!(a >= 1 && b >= 1 && a <= +w.max && b <= +h.max)) { bad.textContent = `Use up to ${w.max} by ${h.max}.`; return; }
        const n = { w: a, h: b, margin: 0, gap: 0, cols: c.cols, rows: c.rows }, out = new Uint32Array(a * n.cols * b * n.rows), dx = Math.floor((a - c.w) / 2), dy = b - c.h;
        for (let r = 0; r < n.rows; r++) for (let k = 0; k < n.cols; k++) for (let y = Math.max(0, dy); y < b; y++) for (let x = Math.max(0, dx); x < Math.min(a, c.w + dx); x++) out[(r * b + y) * a * n.cols + k * a + x] = px[(r * c.h + y - dy) * W + k * c.w + x - dx];
        shut2(); reshape({ w: a * n.cols, h: b * n.rows, px: out, cells: cells && n });
      }, true, 'go')));
  }

  // ---- Coming and going
  const front = el('div', { className: 'pixask', hidden: true });
  const over2 = (...kids: HTMLElement[]) => { front.replaceChildren(el('div', {}, ...kids)); front.hidden = false; front.querySelector<HTMLElement>('input,.go')?.focus(); }, shut2 = () => { front.hidden = true; cv.focus(); };
  let busy = false;
  async function save() {
    if (busy) return; if (float) drop(); if (!sub.fresh && !changed()) { end(); return; } busy = saveB.disabled = true;
    try { const out = sheet(W, H); out.getContext('2d')!.putImageData(img, 0, 0); const bad = await sub.save(out, cells); if (bad) { tell(bad); return; } end(); } catch (e) { tell(`It could not be saved. ${(e as Error).message}`); } finally { busy = saveB.disabled = false; }
  }
  function leave() {
    if (!front.hidden) { shut2(); return; } if (!changed()) { end(); return; }
    over2(el('b', { textContent: 'Save your changes?' }), el('div', { className: 'end' }, act('Keep drawing', shut2), act('Don’t save', end, true, 'soft bad'), act('Save', () => { shut2(); save(); }, true, 'go')));
  }
  function end() { if (!alive) return; alive = false; ro.disconnect(); for (const [k, f] of GLOBAL) removeEventListener(k, f, true); dlg.remove(); left(); }
  const keys = (e: KeyboardEvent) => {
    e.stopImmediatePropagation(); const k = e.key.toLowerCase(), typing = (e.target as HTMLElement).matches?.('input:not([type=color])');
    if (k === 'escape') { e.preventDefault(); if (e.repeat) return; if (front.hidden && sel) { drop(); return; } leave(); return; } if (typing || !front.hidden) return;
    if (e.ctrlKey || e.metaKey) { const f = ({ z: e.shiftKey ? redo : undo, y: redo, c: copy, x: () => { copy(); remove(); }, v: paste, a: everything, s: save } as Record<string, () => void>)[k]; if (f) { e.preventDefault(); f(); } return; }
    const go = ({ arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<string, [number, number]>)[k]; if (go && sel) { e.preventDefault(); nudge(...go); bar(); options(); return; }
    if (k === 'delete' || k === 'backspace') { e.preventDefault(); remove(); return; } if (k === 'enter' && float && !(e.target as HTMLElement).closest?.('button')) { e.preventDefault(); drop(true); return; }
    if (k === ' ' && !(e.target as HTMLElement).closest?.('button')) { e.preventDefault(); space = true; return; } if (k === '+' || k === '=') zoom(1.3); if (k === '-') zoom(1 / 1.3);
    const t = ({ b: 'draw', e: 'rub', g: 'fill', i: 'pick', m: 'select', v: 'look' } as Record<string, Tool>)[k]; if (t) setTool(t);
  };
  // The map behind has keys of its own, and takes files that are pasted or dropped. None of that may happen from here.
  const mute = (e: Event) => { e.stopImmediatePropagation(); if (e.type === 'drop') e.preventDefault(); }, warn = (e: Event) => { if (changed()) e.preventDefault(); };
  const GLOBAL: [string, (e: any) => void][] = [['keydown', keys], ['keyup', (e: KeyboardEvent) => { if (e.key === ' ') space = false; }], ['paste', mute], ['drop', mute], ['beforeunload', warn]];
  dlg.addEventListener('cancel', e => { if (e.target === dlg) { e.preventDefault(); leave(); } }); dlg.addEventListener('close', e => { if (e.target === dlg) end(); });

  const zin = el('button', { type: 'button', textContent: '+', 'aria-label': 'Zoom in', title: 'Zoom in', onclick: () => zoom(1.4) }), zout = el('button', { type: 'button', textContent: '−', 'aria-label': 'Zoom out', title: 'Zoom out', onclick: () => zoom(1 / 1.4) }); stage.append(el('div', { className: 'pixzoom' }, zin, zout));
  mine.append(...known.map(swatch));
  const colors = el('div', { className: 'pixcolors' }, el('div', { className: 'now' }, dye, iconButton('Darker', 'M20 14A8 8 0 1110 4a7 7 0 0010 10z', () => shade(-.18)), iconButton('Lighter', 'M12 8a4 4 0 100 8 4 4 0 000-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1M18 18l1 1M19 5l-1 1M6 18l-1 1', () => shade(.18))), el('div', { className: 'allcolors' }, mine, el('div', { className: 'swatches', role: 'group', 'aria-label': 'More colors' }, ...BASIC.map(c => swatch(fromHex(c))))));
  const side = el('div', { className: 'pixside' }, tools, more, colors);
  cv.tabIndex = -1; dlg.append(el('div', { className: 'pix' }, el('div', { className: 'pixhead' }, el('b', { textContent: sub.name }), undoB, redoB, saveB, cross(leave)), stage, side, front)); document.body.append(dlg); dlg.showModal(); for (const [k, f] of GLOBAL) addEventListener(k, f, true);
  let first = true; const measure = () => { const d = dpr(), w = Math.max(1, Math.round(stage.clientWidth * d)), h = Math.max(1, Math.round(stage.clientHeight * d)); if (cv.width === w && cv.height === h && !first) return; const mx = cam.x + cv.width / 2, my = cam.y + cv.height / 2; cv.width = w; cv.height = h; if (first) { first = false; fit(sub.at); if (sub.at) visit(sub.at[0], sub.at[1]); } else { cam = { x: mx - w / 2, y: my - h / 2 }; hold(); } dirty = true; };
  const ro = new ResizeObserver(measure); measure(); ro.observe(stage); setColor(color); setTool('draw'); if (sub.about) tell(sub.about); bar(); cv.focus(); draw(); return true;
}
