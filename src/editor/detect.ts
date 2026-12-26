/**
 * Works out how a tileset image is cut up, without being told.
 *
 * Idea: neighbouring pixels change more where one tile ends and the next begins. For each candidate
 * size we ask how well "is this column a tile boundary?" explains where the big changes are. The true
 * size explains them best: a size too small calls quiet columns boundaries, one too large misses some.
 */
export interface Grid { tw: number; th: number; margin: number; gap: number }
export interface Guess extends Grid { score: number; why: string }
export interface Detection { guesses: Guess[]; sure: boolean }
export interface Pixels { width: number; height: number; data: Uint8ClampedArray }

const SIZES = [8, 12, 16, 18, 20, 24, 32, 40, 48, 64, 70, 72, 80, 96, 128, 256];

export function tileCount(g: Grid, w: number, h: number) {
  const cols = Math.max(0, Math.floor((w - g.margin * 2 + g.gap) / (g.tw + g.gap)));
  const rows = Math.max(0, Math.floor((h - g.margin * 2 + g.gap) / (g.th + g.gap)));
  return { cols, rows };
}

/** How different each column (or row) is from the one before it. */
function changes(p: Pixels, vertical: boolean): Float64Array {
  const { width: w, height: h, data: d } = p;
  const n = vertical ? h : w, m = vertical ? w : h;
  const out = new Float64Array(n);
  const step = Math.max(1, Math.floor(m / 1024));
  for (let a = 1; a < n; a++) {
    let sum = 0, seen = 0;
    for (let b = 0; b < m; b += step) {
      const i = vertical ? (a * w + b) * 4 : (b * w + a) * 4;
      const j = vertical ? i - w * 4 : i - 4;
      const ai = d[i + 3] / 255, aj = d[j + 3] / 255;
      if (ai === 0 && aj === 0) continue;
      seen++;
      sum += Math.min(160, Math.abs(d[i] * ai - d[j] * aj) + Math.abs(d[i + 1] * ai - d[j + 1] * aj)
        + Math.abs(d[i + 2] * ai - d[j + 2] * aj) + Math.abs(ai - aj) * 160);
    }
    out[a] = seen ? sum / seen : NaN;
  }
  return out;
}

/**
 * Small art is often saved enlarged, so one drawn pixel is 2, 3 or 4 image pixels wide. `strict` wants that
 * for the whole sheet; otherwise it is enough that most of the sheet is.
 */
function enlargement(c: Float64Array, strict: boolean): number {
  for (const k of strict ? [8, 6, 5, 4, 3, 2] : [4, 3, 2]) {
    let off = 0, on = 0, nOff = 0, nOn = 0;
    for (let i = 1; i < c.length; i++) if (!Number.isNaN(c[i])) { if (i % k) { off += c[i]; nOff++; } else { on += c[i]; nOn++; } }
    if (on > 0 && (strict ? off < on * 0.01 : on / nOn > 1.6 * off / nOff)) return k;
  }
  return 1;
}

/** Share of the variation that a boundary every `size` pixels explains (0 to 1). `k` skips the insides of enlarged pixels. */
function explained(c: Float64Array, size: number, k: number): number {
  let n1 = 0, s1 = 0, n0 = 0, s0 = 0, all = 0, sq = 0;
  for (let i = k; i < c.length; i += k) {
    const v = c[i];
    if (Number.isNaN(v)) continue;
    const r = Math.sqrt(v);
    all += r; sq += r * r;
    if (i % size === 0) { n1++; s1 += r; } else { n0++; s0 += r; }
  }
  const n = n1 + n0;
  if (!n1 || !n0) return 0;
  const mean = all / n, total = sq - n * mean * mean;
  if (total < 1e-6 || s1 / n1 <= s0 / n0) return 0;
  return (n1 * (s1 / n1 - mean) ** 2 + n0 * (s0 / n0 - mean) ** 2) / total;
}

/** True where a whole column (or row) is a single flat colour, which is what gutters look like. */
function flatLines(p: Pixels, vertical: boolean): Uint8Array {
  const { width: w, height: h, data: d } = p;
  const n = vertical ? h : w, m = vertical ? w : h;
  const out = new Uint8Array(n);
  for (let a = 0; a < n; a++) {
    const first = (vertical ? a * w : a) * 4;
    let flat = 1;
    for (let b = 1; b < m && flat; b++) {
      const i = (vertical ? a * w + b : b * w + a) * 4;
      if (d[i + 3] === 0 && d[first + 3] === 0) continue;
      if (d[i] !== d[first] || d[i + 1] !== d[first + 1] || d[i + 2] !== d[first + 2] || d[i + 3] !== d[first + 3]) flat = 0;
    }
    out[a] = flat;
  }
  return out;
}

function gutterFit(flat: Uint8Array, n: number, t: number, margin: number, gap: number): number {
  const span = n - margin * 2 + gap;
  if (span % (t + gap) !== 0) return 0;
  const count = span / (t + gap);
  if (count < 2) return 0;
  let inside = 0, flatInside = 0;
  for (let i = 0; i < n; i++) {
    const at = (i - margin) % (t + gap);
    const gutter = i < margin || i >= n - margin || at >= t;
    if (gutter) { if (!flat[i]) return 0; } else { inside++; flatInside += flat[i]; }
  }
  return 1 - flatInside / inside;
}

/** Some packs repeat each tile's edge pixels around it to stop colour bleeding. Those repeated lines show no change at all. */
function repeatedEdgeFit(c: Float64Array, n: number, t: number, e: number): number {
  const period = t + e * 2;
  if (n % period !== 0 || n / period < 2) return 0;
  let edge = 0, nEdge = 0, other = 0, nOther = 0;
  for (let i = 1; i < n; i++) {
    const at = i % period, v = Number.isNaN(c[i]) ? 0 : c[i];
    if ((at > 0 && at <= e) || at >= period - e) { edge += v; nEdge++; } else { other += v; nOther++; }
  }
  return other ? 1 - (edge / nEdge) / (other / nOther) : 0;
}

export function detect(p: Pixels, filename = ''): Detection {
  const { width: w, height: h } = p;
  const found: Guess[] = [];
  const cx = changes(p, false), cy = changes(p, true);

  const fx = flatLines(p, false), fy = flatLines(p, true);
  for (const t of SIZES) for (let gap = 0; gap <= 4; gap++) for (let margin = 0; margin <= 4; margin++) {
    if (!gap && !margin) continue;
    const a = gutterFit(fx, w, t, margin, gap), b = gutterFit(fy, h, t, margin, gap);
    if (a > 0.6 && b > 0.6) found.push({ tw: t, th: t, margin, gap, score: 0.7 + 0.25 * Math.min(a, b), why: 'gaps between tiles' });
  }

  const same = (strict: boolean) => { const a = enlargement(cx, strict); return a === enlargement(cy, strict) ? a : 1; };
  const whole = same(true), k = Math.max(whole, same(false));
  if (k === 1) for (const t of SIZES) for (const e of [1, 2]) {
    const a = repeatedEdgeFit(cx, w, t, e), b = repeatedEdgeFit(cy, h, t, e);
    if (a > 0.85 && b > 0.85) found.push({ tw: t, th: t, margin: e, gap: e * 2, score: Math.min(a, b) * 0.97, why: 'repeated edges around each tile' });
  }

  const named = /(?:^|[^0-9])(\d{1,3})\s*[x×]\s*(\d{1,3})(?:[^0-9]|$)/i.exec(filename);
  const hint = named && named[1] === named[2] ? +named[1] : 0;
  for (const t of SIZES) {
    const fits = w % t === 0 && h % t === 0;
    if ((!fits && (w % t > t / 2 || h % t > t / 2)) || w < t || h < t || t % k || t / whole < 4) continue;
    const ex = w > t ? explained(cx, t, k) : 0, ey = h > t ? explained(cy, t, k) : 0;
    let score = w > t && h > t ? (ex + ey) / 2 : Math.max(ex, ey);
    if (!fits) score *= 0.6;
    let why = 'edges line up';
    if (hint === t && fits) { score += 0.35; why = 'size is in the file name'; }
    if (t === 16 || t === 32 || t === 48) score += 0.02;
    found.push({ tw: t, th: t, margin: 0, gap: 0, score, why });
  }
  // A one-tile image has no inner boundaries to look at.
  if (w === h && w <= 64 && found.every(g => g.score < 0.1)) found.push({ tw: w, th: h, margin: 0, gap: 0, score: 0.2, why: 'single tile' });

  // RPG Maker's water sheets are always 16 by 12 tiles, though every picture in them is several tiles wide.
  const water = /(?:^|[^a-z0-9])A1(?:[^0-9]|$)/i.test(filename) && w % 16 === 0 && w / 16 === h / 12 && found.find(q => q.tw === w / 16 && !q.gap && !q.margin); if (water) { water.score += 0.5; water.why = 'an RPG Maker water sheet'; }
  found.sort((a, b) => b.score - a.score);
  const guesses: Guess[] = [];
  for (const g of found) {
    if (guesses.some(o => o.tw === g.tw && o.th === g.th && (o.gap > 0) === (g.gap > 0))) continue;
    guesses.push(g);
    if (guesses.length === 3) break;
  }
  if (!guesses.length) guesses.push({ tw: Math.min(16, w), th: Math.min(16, h), margin: 0, gap: 0, score: 0, why: 'default' });
  const [a, b] = guesses;
  return { guesses, sure: a.score > 0.12 && (!b || a.score > b.score * 1.35) };
}

/** First guess at which tiles block the player. Transparent art that fills most of its square is treated as an object. */
export function guessSolid(p: Pixels, g: Grid): number[] {
  const { cols, rows } = tileCount(g, p.width, p.height);
  const solid: number[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let filled = 0, water = 0;
    const x0 = g.margin + c * (g.tw + g.gap), y0 = g.margin + r * (g.th + g.gap), n = g.tw * g.th;
    for (let y = 0; y < g.th; y++) for (let x = 0; x < g.tw; x++) {
      const i = ((y0 + y) * p.width + x0 + x) * 4;
      if (p.data[i + 3] < 128) continue;
      filled++;
      if (p.data[i + 2] > p.data[i] * 1.5 && p.data[i + 2] > p.data[i + 1] * 1.1) water++;
    }
    if ((filled > n * 0.45 && filled < n * 0.995) || water > n * 0.8) solid.push(r * cols + c);
  }
  return solid;
}
