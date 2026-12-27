/** Pictures that the person added. A look or an icon from this number up means the picture with that number, counted from here. */
export const OWN = 1_000_000;
export interface Pic {
  id: number; name: string;
  /** data: URL */
  data: string;
  /** How many squares tall it stands on a map */
  tall: number;
  /** A walking sheet: this many steps across, and four rows for down, left, right and up. Left out, it is one picture. */
  walk?: 3 | 4;
  /** True: its painted background is left out when it is shown. False: it stays. Left out: nobody has looked yet. */
  clear?: boolean;
}
export const TALL = [.25, 12] as const;
export const tidyPics = (d: unknown): Pic[] => {
  const seen = new Set<number>();
  return (Array.isArray(d) ? d : []).filter(q => q && Number.isInteger(q.id) && q.id > 0 && !seen.has(q.id) && typeof q.data === 'string' && q.data.startsWith('data:image/') && seen.add(q.id)).map(q => ({
    id: q.id, name: String(q.name ?? 'Picture').slice(0, 40), data: q.data, tall: Math.max(TALL[0], Math.min(TALL[1], Number(q.tall) || 1)), ...(q.walk === 3 || q.walk === 4 ? { walk: q.walk } : {}), ...(typeof q.clear === 'boolean' ? { clear: q.clear } : {}),
  }));
};
/** The part of an image that isn't empty, looked for in cells of `w` by `h` that are laid over each other, so that a walking sheet keeps its feet in one place. */
export function filled(d: { data: Uint8ClampedArray; width: number; height: number }, w = d.width, h = d.height): [number, number, number, number] {
  let l = w, t = h, r = -1, b = -1;
  for (let y = 0; y < Math.floor(d.height / h) * h; y++) for (let x = 0; x < Math.floor(d.width / w) * w; x++) if (d.data[(y * d.width + x) * 4 + 3] > 8) { const a = x % w, e = y % h; if (a < l) l = a; if (a > r) r = a; if (e < t) t = e; if (e > b) b = e; }
  return r < 0 ? [0, 0, w, h] : [l, t, r - l + 1, b - t + 1];
}

type Pixels = { data: Uint8ClampedArray; width: number; height: number };
type Rgb = [number, number, number];
/** The edge of an image, as positions in its pixels, going round once */
const edge = (w: number, h: number) => { const out: number[] = []; for (let x = 0; x < w; x++) out.push(x); for (let y = 1; y < h; y++) out.push(y * w + w - 1); for (let x = w - 2; x >= 0 && h > 1; x--) out.push((h - 1) * w + x); for (let y = h - 2; y > 0 && w > 1; y--) out.push(y * w); return out; };
/** Whether an image goes on to its edge, so that it would show as a box */
export const boxed = (d: Pixels) => { const e = edge(d.width, d.height); return e.filter(i => d.data[i * 4 + 3] > 200).length > e.length * .8; };
/**
 * A background that was painted in instead of being empty: one colour, or the grey squares that stand for see-through and got saved with the picture.
 * `sure` is false when it may just as well be part of the picture.
 */
function ground(d: Pixels): { of: Rgb[]; near: number; sure: boolean } | null {
  if (!boxed(d)) return null; const e = edge(d.width, d.height).filter(i => d.data[i * 4 + 3] > 200), at = (i: number): Rgb => [d.data[i * 4], d.data[i * 4 + 1], d.data[i * 4 + 2]], off = (a: Rgb, b: Rgb) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
  const most = (list: number[]): Rgb => { const n = new Map<number, number>(); let best = 0, top = 0; for (const i of list) { const c = at(i), k = (c[0] >> 3 << 10) | (c[1] >> 3 << 5) | c[2] >> 3, v = (n.get(k) ?? 0) + 1; n.set(k, v); if (v > top) { top = v; best = k; } } const sum = [0, 0, 0]; let m = 0; for (const i of list) { const c = at(i); if (((c[0] >> 3 << 10) | (c[1] >> 3 << 5) | c[2] >> 3) === best) { m++; for (let q = 0; q < 3; q++) sum[q] += c[q]; } } return sum.map(v => Math.round(v / m)) as Rgb; };
  const a = most(e), rest = e.filter(i => off(at(i), a) > 12), grey = (c: Rgb) => Math.max(...c) - Math.min(...c) < 20, share = (of: Rgb[], near: number) => e.filter(i => of.some(c => off(at(i), c) <= near)).length / e.length;
  // The more its colour wavers, as in photos and JPEGs, the more counts as the same.
  const waver = (of: Rgb[]) => { const v = e.map(i => Math.min(...of.map(c => off(at(i), c)))).filter(n => n < 40).sort((x, y) => x - y); return Math.max(8, Math.min(36, v[Math.floor(v.length * .95)] * 1.5 + 6)); };
  if (rest.length > e.length * .2 && grey(a)) {
    const b = most(rest); let turns = 0, was = 0; for (const i of e) { const now = off(at(i), a) <= 12 ? 1 : off(at(i), b) <= 12 ? 2 : 0; if (now && was && now !== was) turns++; if (now) was = now; }
    const near = Math.min(waver([a, b]), off(a, b) * .7); if (grey(b) && turns >= 8 && share([a, b], near) > .8) return { of: [a, b], near, sure: true };
  }
  const near = waver([a]); return { of: [a], near, sure: share([a], near) > .85 };
}
/** Empties a painted background, from the edge inwards. Gives back how much of the image that was, from 0 to 1. Unless told to by `anyway`, it leaves alone what may be part of the picture. */
export function clearGround(d: Pixels, anyway = false): number {
  const g = ground(d); if (!g || !g.sure && !anyway) return 0; const { width: w, height: h, data } = d, n = w * h, gone = new Uint8Array(n), todo: number[] = [];
  const far = (i: number) => { let m = 999; for (const c of g.of) m = Math.min(m, Math.max(Math.abs(data[i * 4] - c[0]), Math.abs(data[i * 4 + 1] - c[1]), Math.abs(data[i * 4 + 2] - c[2]))); return m; };
  const take = (i: number) => { if (!gone[i] && (data[i * 4 + 3] <= 8 || far(i) <= g.near)) { gone[i] = 1; todo.push(i); } };
  for (const i of edge(w, h)) take(i);
  const spread = () => { while (todo.length) { const i = todo.pop()!, x = i % w; if (x) take(i - 1); if (x < w - 1) take(i + 1); if (i >= w) take(i - w); if (i < n - w) take(i + w); } }; spread();
  // Loud colours such as pure pink or green are only ever used as a background, so holes in the middle go too.
  if (g.of.length === 1 && Math.max(...g.of[0]) - Math.min(...g.of[0]) > 200) for (let i = 0; i < n; i++) take(i);
  let c = 0; for (let i = 0; i < n; i++) c += gone[i]; const part = c / n; if (part > .995 || !anyway && part < .3) return 0;
  // What is left of the background in a soft outline
  const rim: number[] = []; for (let i = 0; i < n; i++) if (!gone[i] && far(i) <= g.near * 2.5) { const x = i % w; if (x && gone[i - 1] || x < w - 1 && gone[i + 1] || i >= w && gone[i - w] || i < n - w && gone[i + w]) rim.push(i); }
  for (const i of rim) gone[i] = 1; for (let i = 0; i < n; i++) if (gone[i]) data[i * 4 + 3] = 0; return part;
}
