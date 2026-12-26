import { Grid, Pixels, tileCount } from './detect';

/** Finds things drawn across several tiles, such as trees and houses, so one tap can pick them whole. Returns [col, row, width, height]. */
export function findObjects(p: Pixels, g: Grid): number[][] {
  const { cols, rows } = tileCount(g, p.width, p.height), n = cols * rows, d = p.data;
  const at = (c: number, r: number, x: number, y: number) => ((g.margin + r * (g.th + g.gap) + y) * p.width + g.margin + c * (g.tw + g.gap) + x) * 4;
  const clear = new Uint8Array(n), up = Array.from({ length: n }, (_, i) => i);
  const root = (i: number): number => up[i] === i ? i : (up[i] = root(up[i]));
  for (let i = 0; i < n; i++) { const c = i % cols, r = Math.floor(i / cols); scan: for (let y = 0; y < g.th; y++) for (let x = 0; x < g.tw; x++) if (d[at(c, r, x, y) + 3] < 128) { clear[i] = 1; break scan; } }
  // Two tiles belong together when the drawing carries on across the seam.
  const joined = (a: (k: number) => number, b: (k: number) => number, len: number) => { let both = 0, one = 0, diff = 0; for (let k = 0; k < len; k++) { const i = a(k), j = b(k), x = d[i + 3] > 127, y = d[j + 3] > 127; if (x && y) { both++; diff += Math.abs(d[i] - d[j]) + Math.abs(d[i + 1] - d[j + 1]) + Math.abs(d[i + 2] - d[j + 2]); } else if (x !== y) one++; } return both > 0 && one <= len * 0.25 && diff / both < 75; };
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c;
    if (c + 1 < cols && (clear[i] || clear[i + 1]) && joined(k => at(c, r, g.tw - 1, k), k => at(c + 1, r, 0, k), g.th)) up[root(i)] = root(i + 1);
    if (r + 1 < rows && (clear[i] || clear[i + cols]) && joined(k => at(c, r, k, g.th - 1), k => at(c, r + 1, k, 0), g.tw)) up[root(i)] = root(i + cols);
  }
  const box = new Map<number, number[]>();
  for (let i = 0; i < n; i++) { const k = root(i), c = i % cols, r = Math.floor(i / cols), b = box.get(k); if (!b) box.set(k, [c, r, c, r]); else { b[0] = Math.min(b[0], c); b[1] = Math.min(b[1], r); b[2] = Math.max(b[2], c); b[3] = Math.max(b[3], r); } }
  return [...box.values()].map(([a, b, c, e]) => [a, b, c - a + 1, e - b + 1]).filter(([, , w, h]) => w * h > 1 && w <= 8 && h <= 8);
}
