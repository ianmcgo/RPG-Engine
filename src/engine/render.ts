import { drawIcons } from '../starter/icons';
import { Project, GameMap, Tileset, Layer, LAYERS, Flags, flagSets, setOf, tileOf } from './project';
import { compose } from './join';
import { Monster, BEAST } from './foes';
import { drawMonster } from '../starter/monsters';
import { drawTiles, drawPeople, FRAME_W, FRAME_H, LOOKS } from '../starter/art';

const CHUNK = 16;
type Surface = HTMLCanvasElement;
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const painted = (p: { w: number; h: number; px: Uint8ClampedArray }) => { const c = canvas(p.w, p.h); c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(p.px), p.w, p.h), 0, 0); return c; };

export const loadImage = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('That image could not be opened.')); i.src = src; });

/** Decoded images, shared by the editor and the running game. */
export class Art {
  sheets = new Map<number, Surface>();
  people = painted(drawPeople()); icons = painted(drawIcons());
  async add(t: Tileset) {
    if (t.image === 'starter') { this.sheets.set(t.id, painted(drawTiles())); return; }
    const i = await loadImage(t.image), c = canvas(i.naturalWidth, i.naturalHeight);
    c.getContext('2d')!.drawImage(i, 0, 0); this.sheets.set(t.id, c);
  }
  private drawn = new Map<number, Surface>(); private own = new Map<string, Surface>(); private monsters = new Map<number, Monster>();
  /** A monster's picture: its own if it has one, or else a built-in one. */
  pic(m: Monster): Surface { const own = m.image && this.own.get(m.image); if (own) return own; let c = this.drawn.get(m.art); if (!c) this.drawn.set(m.art, c = painted(drawMonster(m.art))); return c; }
  /** Decodes pictures of the person's own, and remembers which monster is which for `person`. */
  async beasts(p: Project) { this.monsters = new Map(p.monsters.map(m => [m.id, m])); await Promise.all(p.monsters.map(async m => { if (!m.image || this.own.has(m.image)) return; try { const i = await loadImage(m.image), c = canvas(i.naturalWidth, i.naturalHeight); c.getContext('2d')!.drawImage(i, 0, 0); this.own.set(m.image, c); } catch { /* the built-in picture shows instead */ } })); }
  async all(p: Project) { this.sheets.clear(); await this.beasts(p); await Promise.all(p.tilesets.filter(t => !t.join).map(t => this.add(t))); this.joins(p); }
  /** Joined edges are never stored; they are put together again from the tileset they came from. */
  joins(p: Project) {
    for (const t of p.tilesets) {
      const src = t.join && p.tilesets.find(s => s.id === t.join!.from); if (!t.join || !src || this.sheets.has(t.id)) continue;
      // The built-in edges are drawn without the grass behind them, so they sit on any ground.
      const img = src.image === 'starter' ? painted(drawTiles(true)) : this.sheets.get(src.id); if (img) this.sheets.set(t.id, compose(img, src, t.join));
    }
  }
  /** One tile, such as a chest used as an event. */
  tile(ctx: CanvasRenderingContext2D, sets: Map<number, Tileset>, v: number, x: number, y: number, cell: number) {
    const t = sets.get(setOf(v)), img = this.sheets.get(setOf(v)), n = tileOf(v); if (!t || !img) return;
    ctx.drawImage(img, t.margin + (n % t.cols) * (t.tw + t.gap), t.margin + Math.floor(n / t.cols) * (t.th + t.gap), t.tw, t.th, Math.round(x), Math.round(y), cell, cell);
  }
  person(ctx: CanvasRenderingContext2D, look: number, dir: string, frame: number, x: number, y: number, cell: number) {
    if (look >= BEAST) { this.beast(ctx, look - BEAST, dir, frame, x, y, cell); return; }
    const s = cell / 16, col = ['down', 'left', 'right', 'up'].indexOf(dir) * 3 + frame;
    ctx.drawImage(this.people, col * FRAME_W, Math.min(look, LOOKS.length - 1) * FRAME_H, FRAME_W, FRAME_H, Math.round(x), Math.round(y - 10 * s), cell, 24 * s);
  }
  /** A monster on the map, standing on its square. It keeps its size, so a dragon covers several squares, but a big picture is shrunk to two. */
  private beast(ctx: CanvasRenderingContext2D, id: number, dir: string, frame: number, x: number, y: number, cell: number) {
    const m = this.monsters.get(id); if (!m) return; const c = this.pic(m), s = cell / 16, k = c.height > 72 ? 32 / c.height : 1, w = c.width * k * s, h = c.height * k * s, hop = frame === 1 ? 0 : s, left = Math.round(x + cell / 2 - w / 2), top = Math.round(y + cell - s - h - hop), smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = k < 1; if (dir === 'right') { ctx.save(); ctx.translate(left + w, top); ctx.scale(-1, 1); ctx.drawImage(c, 0, 0, w, h); ctx.restore(); } else ctx.drawImage(c, left, top, w, h); ctx.imageSmoothingEnabled = smooth;
  }
}
const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;

interface Chunk { low: Surface; high: Surface | null; used: number; stale: boolean }

/** Draws the map in cached 16 by 16 blocks, so the cost depends on the screen and not on the map size. */
export class MapView {
  private chunks = new Map<string, Chunk>();
  private tick = 0;
  private sets = new Map<number, { t: Tileset; over: Flags['over'] }>();
  /** While one layer is being painted, the others are faint. */
  focus: Layer | null = null;
  private detail = 16;
  constructor(public p: Project, public m: GameMap, public art: Art) { this.refresh(); }
  /** Call after tilesets change. */
  refresh() {
    this.chunks.clear();
    const flags = flagSets(this.p); this.sets = new Map(this.p.tilesets.map(t => [t.id, { t, over: flags.get(t.id)!.over }]));
    // Smallest size every tileset divides into, so mixed sizes stay even.
    const sizes = this.p.tilesets.map(t => t.tw);
    const all = sizes.reduce((a, b) => a * b / gcd(a, b), 1);
    this.detail = Math.max(16, all <= 96 ? all : Math.min(128, Math.max(16, ...sizes)));
  }
  touch(x: number, y: number) {
    const k = `:${x >> 4}:${y >> 4}`;
    for (const r of [4, 8, this.detail]) { const c = this.chunks.get(r + k); if (c) c.stale = true; }
  }
  private build(c: Chunk, cx: number, cy: number, r: number) {
    const { m } = this, low = c.low.getContext('2d')!;
    low.clearRect(0, 0, c.low.width, c.low.height);
    let high: CanvasRenderingContext2D | null = null; c.high = null;
    for (const name of LAYERS)
      for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
        const mx = cx * CHUNK + x, my = cy * CHUNK + y;
        if (mx >= m.w || my >= m.h) continue;
        const v = m[name][my * m.w + mx]; if (!v) continue;
        const s = this.sets.get(setOf(v)), img = this.art.sheets.get(setOf(v)); if (!s || !img) continue;
        const n = tileOf(v), { t } = s;
        let ctx = low;
        if (name === 'above' || s.over.has(n)) { if (!high) { c.high = canvas(CHUNK * r, CHUNK * r); high = c.high.getContext('2d')!; } ctx = high; }
        ctx.imageSmoothingEnabled = r < t.tw; ctx.globalAlpha = this.focus && this.focus !== name ? 0.3 : 1;
        ctx.drawImage(img, t.margin + (n % t.cols) * (t.tw + t.gap), t.margin + Math.floor(n / t.cols) * (t.th + t.gap), t.tw, t.th, x * r, y * r, r, r);
      }
    c.stale = false;
  }
  /**
   * `camX`/`camY` is the top left corner in device pixels. `between` draws characters, behind treetops.
   * Returns true if some blocks were left for the next frame.
   */
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, camX: number, camY: number, cell: number, between: () => void, budget = 10): boolean {
    const r = cell <= 4 ? 4 : cell <= 8 ? 8 : this.detail, size = CHUNK * cell, start = performance.now();
    this.tick++;
    let left = false;
    const seen: [Chunk, number, number][] = [];
    const x1 = Math.min(Math.ceil(this.m.w / CHUNK) - 1, Math.floor((camX + w) / size)), y1 = Math.min(Math.ceil(this.m.h / CHUNK) - 1, Math.floor((camY + h) / size));
    for (let cy = Math.max(0, Math.floor(camY / size)); cy <= y1; cy++) for (let cx = Math.max(0, Math.floor(camX / size)); cx <= x1; cx++) {
      const k = `${r}:${cx}:${cy}`;
      let c = this.chunks.get(k);
      if (!c || c.stale) {
        if (performance.now() - start > budget) { left = true; if (!c) continue; }
        else { c ??= { low: canvas(CHUNK * r, CHUNK * r), high: null, used: 0, stale: true }; this.build(c, cx, cy, r); this.chunks.set(k, c); }
      }
      c.used = this.tick; seen.push([c, cx * size - camX, cy * size - camY]);
    }
    ctx.imageSmoothingEnabled = cell < r;
    for (const [c, x, y] of seen) ctx.drawImage(c.low, x, y, size, size);
    ctx.imageSmoothingEnabled = false; between(); ctx.imageSmoothingEnabled = cell < r;
    for (const [c, x, y] of seen) if (c.high) ctx.drawImage(c.high, x, y, size, size);
    const max = r <= 8 ? 1500 : Math.max(40, seen.length * 2);
    if (this.chunks.size > max) for (const [k, c] of this.chunks) if (c.used < this.tick - 30) this.chunks.delete(k);
    return left;
  }
}
