import { Grid, Pixels, tileCount } from './detect';
import type { Join } from '../engine/project';

type Found = Omit<Join, 'from'>;
type Color = [number, number, number, number];

/** Finds blocks of tiles that are meant to join up, such as paths and water, by checking that the middle repeats and the rim does not. */
export function edgeFinder(p: Pixels, g: Grid) {
  const { cols, rows } = tileCount(g, p.width, p.height), { tw, th } = g, d = p.data, hw = tw >> 1, hh = th >> 1;
  /** Pixel (x, y) counted from the corner of tile (c, r), read across gaps. */
  const px = (c: number, r: number, x: number, y: number) => ((g.margin + (r + Math.floor(y / th)) * (th + g.gap) + y % th) * p.width + g.margin + (c + Math.floor(x / tw)) * (tw + g.gap) + x % tw) * 4;
  const color = (c: number, r: number, x: number, y: number, w: number, h: number): Color => { const s: Color = [0, 0, 0, 0]; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = px(c, r, x + i, y + j), a = d[k + 3] / 255; s[0] += d[k] * a; s[1] += d[k + 1] * a; s[2] += d[k + 2] * a; s[3] += a * 255; } return s.map(v => v / (w * h)) as Color; };
  const far = (a: Color, b: Color) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) + Math.abs(a[3] - b[3]) * 2;
  const step = (a: number, b: number) => { const x = d[a + 3] / 255, y = d[b + 3] / 255; return Math.abs(d[a] * x - d[b] * y) + Math.abs(d[a + 1] * x - d[b + 1] * y) + Math.abs(d[a + 2] * x - d[b + 2] * y) + Math.abs(x - y) * 255; };
  /** Mean jump between two lines of pixels; `dx, dy` is the direction the lines run. */
  const seam = (c: number, r: number, ax: number, ay: number, bx: number, by: number, dx: number, dy: number, n: number) => { let s = 0; for (let i = 0; i < n; i++) s += step(px(c, r, ax + dx * i, ay + dy * i), px(c, r, bx + dx * i, by + dy * i)); return s / n; };
  const inside = (c: number, r: number, w: number, h: number) => c >= 0 && r >= 0 && c + w <= cols && r + h <= rows;
  /** Art that was enlarged before it was saved only changes every `zoom` pixels. */
  const zoom = [4, 3, 2].find(k => { if (tw % k || th % k || g.gap || g.margin % k) return false; for (let y = 0; y < p.height; y += k) for (let x = 1; x < p.width; x++) { const a = (y * p.width + x) * 4; if (x % k && step(a, a - 4)) return false; } return true; }) ?? 1;
  const grain = (c: number, r: number, x: number, y: number, w: number, h: number) => { let s = 0, n = 0; for (let j = 0; j < h; j++) for (let i = 1; i < w; i++) { s += step(px(c, r, x + i, y + j), px(c, r, x + i - 1, y + j)); n++; } for (let j = 1; j < h; j++) for (let i = 0; i < w; i++) { s += step(px(c, r, x + i, y + j), px(c, r, x + i, y + j - 1)); n++; } return s / n * zoom; };

  /** `b` is the size of one repeating part: a tile for 3x3 blocks, half a tile pair for 2x3 bodies. */
  function block(c: number, r: number, x0: number, y0: number, W: number, H: number, mx: number, my: number, mw: number, mh: number): number {
    const mid = color(c, r, mx, my, mw, mh); if (mid[3] < 200) return 0;
    const calm = grain(c, r, mx, my, mw, mh) * 1.8 + 12;
    // The middle repeats against itself both ways, and every side repeats along its length.
    const wraps = [
      seam(c, r, mx + mw - 1, my, mx, my, 0, 1, mh), seam(c, r, mx, my + mh - 1, mx, my, 1, 0, mw),
      seam(c, r, mx + mw - 1, y0, mx, y0, 0, 1, my - y0), seam(c, r, mx + mw - 1, my + mh, mx, my + mh, 0, 1, y0 + H - my - mh),
      seam(c, r, x0, my + mh - 1, x0, my, 1, 0, mx - x0), seam(c, r, mx + mw, my + mh - 1, mx + mw, my, 1, 0, x0 + W - mx - mw),
      seam(c, r, mx, my - 1, mx, my, 1, 0, mw), seam(c, r, mx, my + mh, mx, my + mh - 1, 1, 0, mw), seam(c, r, mx - 1, my, mx, my, 0, 1, mh), seam(c, r, mx + mw, my, mx + mw - 1, my, 0, 1, mh),
    ];
    if (Math.max(...wraps) > calm * 2.2 || wraps.reduce((a, b) => a + b) / wraps.length > calm) return 0;
    const t = Math.max(1, tw >> 4), rim = [color(c, r, x0, my, t, mh), color(c, r, x0 + W - t, my, t, mh), color(c, r, mx, y0, mw, t), color(c, r, mx, y0 + H - t, mw, t)];
    const edge = Math.min(...rim.map(q => far(q, mid))); if (edge < 36) return 0;
    // At least three sides show the same thing outside. The bottom may differ, as walls have a face there.
    const same = [0, 1, 2].every(i => rim.every((q, k) => k === 3 || far(q, rim[i]) < Math.max(70, edge * 0.8))); if (!same) return 0;
    return edge;
  }
  const score3 = (c: number, r: number) => inside(c, r, 3, 3) ? block(c, r, 0, 0, tw * 3, th * 3, tw, th, tw, th) : 0;
  // A 2x3 body is read as 4 by 4 quarters, so its middle is the 2 by 2 quarters in the centre.
  const score2 = (c: number, r: number) => inside(c, r, 2, 3) ? block(c, r, 0, th, tw * 2, th * 2, hw, th + hh, tw, th) : 0;

  /** Inside corners: four tiles that are all middle except for one corner. */
  function inner(c: number, r: number): number[] | undefined {
    const mid = color(c, r, tw, th, tw, th), out = color(c, r, 0, 0, Math.max(1, tw >> 3), Math.max(1, th >> 3)), q = Math.max(2, tw >> 3), qv = Math.max(2, th >> 3);
    const missing = (a: number, b: number) => { const near = [[0, 0], [tw - q, 0], [0, th - qv], [tw - q, th - qv]].map(([x, y]) => { const k = color(a, b, x, y, q, qv); return far(k, out) < far(k, mid); }); return near.filter(Boolean).length === 1 ? near.indexOf(true) : -1; };
    let best: number[] | undefined, dist = 99;
    for (let b = Math.max(0, r - 3); b <= Math.min(rows - 2, r + 4); b++) for (let a = Math.max(0, c - 3); a <= Math.min(cols - 2, c + 4); a++) {
      if (a < c + 3 && a + 2 > c && b < r + 3 && b + 2 > r) continue;
      const got = [0, 1, 2, 3].map(i => missing(a + i % 2, b + (i >> 1))); if (new Set(got).size < 4 || got.includes(-1)) continue;
      const way = Math.abs(a - c - 1) + Math.abs(b - r); if (way < dist) { dist = way; best = [0, 1, 2, 3].map(k => { const i = got.indexOf(k); return (b + (i >> 1)) * cols + a + i % 2; }); }
    }
    return best;
  }
  return {
    /** The block the person marked by hand. */
    mark(c: number, r: number, w: number, h: number): Found | null { return w === 3 && h === 3 ? { kind: '3x3', c, r, inner: inner(c, r) } : w === 2 && h === 3 ? { kind: '2x3', c, r } : w === 2 && h === 2 ? { kind: '2x2', c, r } : (w === 4 && h === 1) ? { kind: 'row', c, r } : null; },
    all(): Found[] {
      const hits: { f: Found; s: number; w: number }[] = [];
      for (let r = 0; r + 3 <= rows; r++) for (let c = 0; c + 2 <= cols; c++) {
        const a = score3(c, r); if (a) hits.push({ f: { kind: '3x3', c, r }, s: a + 40, w: 3 });
        // This layout always sits on a 2 by 3 raster.
        if (c % 2 === 0 && r % 3 === 0) { const b = score2(c, r); if (b) hits.push({ f: { kind: '2x3', c, r }, s: b, w: 2 }); }
      }
      const kept: typeof hits = [];
      for (const h of hits.sort((a, b) => b.s - a.s)) if (!kept.some(k => h.f.c < k.f.c + k.w && k.f.c < h.f.c + h.w && Math.abs(h.f.r - k.f.r) < 3)) kept.push(h);
      const found: Found[] = kept.slice(0, 32).map(h => h.f).sort((a, b) => a.r - b.r || a.c - b.c).map(f => f.kind === '3x3' ? { ...f, inner: inner(f.c, f.r) } : f);
      // A set of inside corners looks like a small patch of its own. Leave it to the block it belongs to.
      const corners = new Set(found.flatMap(f => f.inner ?? [])), taken = (f: Found) => [0, 1, 2, 3, 4, 5].some(i => corners.has((f.r + (i >> 1)) * cols + f.c + i % 2));
      return found.filter(f => f.kind !== '2x3' || !taken(f));
    },
  };
}
