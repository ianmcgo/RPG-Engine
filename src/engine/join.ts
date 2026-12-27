import { joinSize } from './moves';
import { GameMap, Join, LAYERS, Layer, Project, Tileset, pack, setOf } from './project';

/** Neighbours that are the same kind: north 1, east 2, south 4, west 8, then corners NE 16, SE 32, SW 64, NW 128. */
const N = 1, E = 2, S = 4, W = 8, NE = 16, SE = 32, SW = 64, NW = 128;
/** A corner only shows when both sides next to it are joined, which leaves 47 different tiles. */
const tidy = (m: number) => m & 15 | (m & N && m & E ? m & NE : 0) | (m & S && m & E ? m & SE : 0) | (m & S && m & W ? m & SW : 0) | (m & N && m & W ? m & NW : 0);
const MASKS = [...new Set(Array.from({ length: 256 }, (_, m) => tidy(m)))].sort((a, b) => a - b);
const INDEX = new Map(MASKS.map((m, i) => [m, i]));
export const JOIN_COLS = 8, JOIN_ROWS = 6;
/** The four corners of a small patch, for showing what a brush looks like */
export const PATCH = [E | S | SE, S | W | SW, N | E | NE, N | W | NW].map(m => INDEX.get(m)!);

/** Puts together the 47 tiles from quarters and halves of the source tiles. */
export function compose(src: CanvasImageSource, t: Tileset, j: Join): HTMLCanvasElement {
  const { tw, th } = t, hw = tw >> 1, hh = th >> 1, out = document.createElement('canvas');
  out.width = JOIN_COLS * tw; out.height = JOIN_ROWS * th;
  const ctx = out.getContext('2d')!;
  MASKS.forEach((m, i) => {
    const ox = (i % JOIN_COLS) * tw, oy = Math.floor(i / JOIN_COLS) * th;
    /** Copies quarter (qx, qy) of the target tile from quarter (sx, sy) of source tile (c, r). */
    const part = (qx: number, qy: number, c: number, r: number, sx = qx, sy = qy) => {
      const w = qx ? tw - hw : hw, h = qy ? th - hh : hh;
      ctx.drawImage(src, t.margin + c * (tw + t.gap) + sx * hw, t.margin + r * (th + t.gap) + sy * hh, w, h, ox + qx * hw, oy + qy * hh, w, h);
    };
    for (let qy = 0; qy < 2; qy++) for (let qx = 0; qx < 2; qx++) {
      const v = m & (qy ? S : N), h = m & (qx ? E : W), missing = v && h && !(m & (qy ? (qx ? SE : SW) : qx ? NE : NW));
      if (j.kind === 'row') { part(qx, qy, j.c + (m & W ? (m & E ? 1 : 2) : m & E ? 0 : 3), j.r); continue; }
      if (j.kind === '3x3') {
        const n = missing && j.inner?.[qy * 2 + qx];
        if (n !== undefined && n !== false && n !== 0) { part(qx, qy, n % t.cols, Math.floor(n / t.cols)); continue; }
        // Whole source tiles are used where possible, so tall wall faces stay in one piece.
        const col = m & W && m & E ? 1 : m & E ? 0 : m & W ? 2 : qx * 2, row = m & N && m & S ? 1 : m & S ? 0 : m & N ? 2 : qy * 2;
        part(qx, qy, j.c + col, j.r + row); continue;
      }
      // A waterfall runs on up and down, and only has a left and a right side.
      if (j.kind === 'fall') { const x = h ? 2 - qx : qx * 3; part(qx, qy, j.c + (x >> 1), j.r, x & 1, qy); continue; }
      // 2x3: icon and inside corners on top, then a 2 by 2 body read as 4 by 4 quarters. 2x2 is only the body.
      if (missing && j.kind === '2x3') { part(qx, qy, j.c + 1, j.r); continue; }
      const bx = h ? 2 - qx : qx * 3, by = v ? 2 - qy : qy * 3;
      part(qx, qy, j.c + (bx >> 1), j.r + (j.kind === '2x3' ? 1 : 0) + (by >> 1), bx & 1, by & 1);
    }
  });
  return out;
}

/** Source tiles that belong to a set of edges: its own block, its inside corners and look-alikes. */
const pieces = (j: Join, cols: number) => { const [w, h] = joinSize(j); return [...Array.from({ length: w * h }, (_, i) => (j.r + Math.floor(i / w)) * cols + j.c + i % w), ...j.inner ?? [], ...j.same ?? []]; };
/** Map cell values of plain tiles that count as part of a set of edges, and which set that is. */
export type Kin = Map<number, number>;
export function kinOf(tilesets: Tileset[]): Kin {
  const kin: Kin = new Map();
  for (const t of tilesets) { const src = t.join && tilesets.find(s => s.id === t.join!.from); if (src) for (const n of pieces(t.join!, src.cols)) kin.set(pack(src.id, n), t.id); }
  return kin;
}

/** Picks the right tile for a joined cell from its neighbours, on whichever layer they are. Off the map counts as the same, so paths run off the edge. */
export function joined(m: GameMap, layer: Layer, x: number, y: number, kin: Kin): number {
  const id = setOf(m[layer][y * m.w + x]), is = (v: number) => v !== 0 && (setOf(v) === id || kin.get(v) === id);
  const same = (dx: number, dy: number) => {
    const a = x + dx, b = y + dy, i = b * m.w + a; if (a < 0 || b < 0 || a >= m.w || b >= m.h) return true;
    // Ground that something else is painted over does not show, so it does not count.
    return is(m[layer][i]) || is(m.object[i]) || is(m.detail[i]) || !m.detail[i] && is(m.ground[i]);
  };
  let k = 0;
  if (same(0, -1)) k |= N; if (same(1, 0)) k |= E; if (same(0, 1)) k |= S; if (same(-1, 0)) k |= W;
  if (same(1, -1)) k |= NE; if (same(1, 1)) k |= SE; if (same(-1, 1)) k |= SW; if (same(-1, -1)) k |= NW;
  return pack(id, INDEX.get(tidy(k))!);
}
export function joinAll(m: GameMap, layer: Layer, ids: Set<number>, kin: Kin = new Map()) {
  for (let i = 0; i < m.w * m.h; i++) if (ids.has(setOf(m[layer][i]))) m[layer][i] = joined(m, layer, i % m.w, Math.floor(i / m.w), kin);
}
/** Turns edges that were placed by hand into ones that join by themselves. `under` is the ground to show around built-in edges, which have none of their own. */
export function adopt(p: Project, under: number) {
  const kin = kinOf(p.tilesets), byId = new Map(p.tilesets.map(t => [t.id, t])), float = new Map<number, number>();
  for (const t of p.tilesets) for (const n of t.join?.on ?? []) float.set(pack(t.join!.from, n), t.id);
  const joins = new Set(p.tilesets.filter(t => t.join).map(t => t.id));
  for (const m of p.maps) {
    for (let i = 0; i < m.w * m.h; i++) {
      for (const l of LAYERS) {
        const v = m[l][i], on = float.get(v), id = on ?? kin.get(v); if (!id) continue;
        const { join } = byId.get(id)!, src = byId.get(join!.from)!;
        // Look-alikes, such as open sand, are fine as they are.
        if (!on && join!.same?.includes(v - pack(src.id, 0))) continue;
        if (l !== 'ground' && !on || src.image !== 'starter') { m[l][i] = pack(id, 0); continue; }
        if (m.detail[i] && l !== 'detail' && setOf(m.detail[i]) !== id) continue;
        m[l][i] = l === 'ground' ? under : 0; m.detail[i] = pack(id, 0);
        if (on && !m.object[i]) m.object[i] = v;
      }
    }
    for (const l of LAYERS) joinAll(m, l, joins, kin);
  }
}
export const joinSet = (id: number, name: string, src: Tileset, join: Join): Tileset => ({ id, name, image: 'join', tw: src.tw, th: src.th, margin: 0, gap: 0, cols: JOIN_COLS, rows: JOIN_ROWS, solid: [], over: [], objects: [], join });
