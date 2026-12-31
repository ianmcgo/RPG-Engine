import { drawIcons, ICON_NAMES } from '../starter/icons';
import { Project, GameMap, Tileset, Layer, LAYERS, Flags, flagSets, setOf, tileOf } from './project';
import { compose } from './join';
import { Monster, BEAST } from './foes';
import { OWN, Pic, clearGround, filled } from './pics';
const fileKey = (q: Pic) => (q.clear ? 'clear ' : '') + q.data;
import { drawMonster } from '../starter/monsters';
import { beatAt, frameOf, joinMove, moveOf, shifted, turn } from './moves';
import { drawTiles, drawWaves, WAVES, drawPeople, FRAME_W, FRAME_H, LOOKS } from '../starter/art';

const CHUNK = 16;
type Surface = HTMLCanvasElement;
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const painted = (p: { w: number; h: number; px: Uint8ClampedArray }) => { const c = canvas(p.w, p.h); c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(p.px), p.w, p.h), 0, 0); return c; };

export const loadImage = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('That image could not be opened.')); i.src = src; });

interface Film { sheets: Surface[]; ms: number; back?: boolean; has(n: number): boolean }
/** Decoded images, shared by the editor and the running game. */
export class Art {
  sheets = new Map<number, Surface>();
  /** Sets that keep a whole sheet for every picture, because their tiles are put together by code */
  private films = new Map<number, Film>(); private made = new Map<number, string>();
  /** The sheet and the tile to draw for tile `n` at this moment, in seconds. */
  at(t: Tileset, n: number, clock: number): [Surface | undefined, number] { const f = this.films.get(t.id); return f?.has(n) ? [f.sheets[turn(beatAt(clock, f.ms), f.sheets.length, f.back)], n] : [this.sheets.get(t.id), clock ? frameOf(t, n, clock) : n]; }
  /** How often the tile changes, in milliseconds, or 0 if it stays still */
  beat(t: Tileset, n: number) { const f = this.films.get(t.id); return f?.has(n) ? f.ms : moveOf(t, n)?.mv.ms ?? 0; }
  people = painted(drawPeople()); icons = painted(drawIcons());
  async add(t: Tileset) {
    if (t.image === 'starter') {
      let own: Surface | undefined; if (t.drawn) try { const i = await loadImage(t.drawn); own = canvas(i.naturalWidth, i.naturalHeight); own.getContext('2d')!.drawImage(i, 0, 0); } catch { /* the usual tiles show */ }
      this.starter(t, own); return;
    }
    const i = await loadImage(t.image), c = canvas(i.naturalWidth, i.naturalHeight);
    c.getContext('2d')!.drawImage(i, 0, 0); this.sheets.set(t.id, c);
  }
  /** Other pixels for a tileset that is already there. The edges cut from it are made again by the next `joins`. */
  repaint(p: Project, t: Tileset, img: Surface | undefined) { if (t.image === 'starter') this.starter(t, img); else this.sheets.set(t.id, img!); for (const q of p.tilesets) if (q.join?.from === t.id) this.made.delete(q.id); }
  /** What was changed in the starter tiles, by position in the sheet */
  private edits = new Map<number, [number, number][]>();
  private touch<T extends Surface>(id: number, c: T): T { const list = this.edits.get(id); if (!list?.length) return c; const x = c.getContext('2d')!, d = x.getImageData(0, 0, c.width, c.height), px = new Uint32Array(d.data.buffer); for (const [i, v] of list) px[i] = v; x.putImageData(d, 0, 0); return c; }
  private starter(t: Tileset, own?: Surface) {
      const base = painted(drawTiles()); this.edits.delete(t.id);
      if (own && own.width === base.width && own.height === base.height) { const get = (c: Surface) => new Uint32Array(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.buffer), a = get(base), b = get(own), list: [number, number][] = []; b.forEach((v, i) => { if (v !== a[i]) list.push([i, v]); }); this.edits.set(t.id, list); }
      const film = Array.from({ length: WAVES.frames }, (_, k) => { if (!k) return base; const c = canvas(base.width, base.height), x = c.getContext('2d')!; x.drawImage(base, 0, 0); x.drawImage(painted(drawWaves(k)), 0, 0); return c; }).map(c => this.touch(t.id, c));
      // The corner of that block holds lily pads and a rock, not water.
      this.sheets.set(t.id, base); this.films.set(t.id, { sheets: film, ms: WAVES.ms, back: true, has: n => { const c = n % t.cols - WAVES.c, r = Math.floor(n / t.cols) - WAVES.r; return c >= 0 && c < WAVES.w && r >= 0 && r < (c < 3 ? 3 : 2); } });
  }
  private drawn = new Map<number, Surface>(); private own = new Map<string, Surface>(); private monsters = new Map<number, Monster>();
  /** A monster's picture: its own if it has one, or else a built-in one. */
  pic(m: Monster): Surface { const own = m.image && this.own.get(m.image); if (own) return own; let c = this.drawn.get(m.art); if (!c) this.drawn.set(m.art, c = painted(drawMonster(m.art))); return c; }
  /** Decodes pictures of the person's own, and remembers which monster is which for `person`. */
  async beasts(p: Project) { this.monsters = new Map(p.monsters.map(m => [m.id, m])); await Promise.all(p.monsters.map(async m => { if (!m.image || this.own.has(m.image)) return; try { const i = await loadImage(m.image), c = canvas(i.naturalWidth, i.naturalHeight); c.getContext('2d')!.drawImage(i, 0, 0); this.own.set(m.image, c); } catch { /* the built-in picture shows instead */ } })); }
  // ---- The person's own pictures
  private count = 0; private pics = new Map<number, Pic>(); /** By the file itself, so that undo finds them again */ private files = new Map<string, { img: Surface; box: Map<number, number[]>; /** Tells it from every other */ n: number }>(); private small = new Map<string, Surface>();
  /** Decodes them. Until that is done, or when it can't be, a built-in picture shows. */
  async decode(list: Pic[]) { await Promise.all(list.map(async q => { const key = fileKey(q); if (this.files.has(key)) return; try { const i = await loadImage(q.data), c = canvas(i.naturalWidth, i.naturalHeight); const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(i, 0, 0); if (q.clear) { const d = x.getImageData(0, 0, c.width, c.height); if (clearGround(d, true)) x.putImageData(d, 0, 0); } this.files.set(key, { img: c, box: new Map(), n: ++this.count }); } catch { /* the built-in one shows */ } })); }
  /** A copy of a picture's pixels, with the background it came with */
  async raw(q: Pic) { const o = { ...q, clear: false }; await this.decode([o]); const f = this.files.get(fileKey(o)); return f ? f.img.getContext('2d')!.getImageData(0, 0, f.img.width, f.img.height) : null; }
  /** A picture as it shows, all of its file */
  async whole(q: Pic) { await this.decode([q]); return this.files.get(fileKey(q))?.img; }
  /** Remembers which picture is which. */
  async gallery(p: Project) { this.pics = new Map(p.pics.map(q => [q.id, q])); await this.decode(p.pics); }
  /** Where in its file to cut a picture from. Empty edges are left out, so feet touch the ground. */
  private part(look: number, dir = 'down', frame = 1) {
    const q = this.pics.get(look - OWN), f = q && this.files.get(fileKey(q)); if (!q || !f) return null; const { img } = f, cols = q.walk ?? 1, rows = q.walk ? 4 : 1, w = Math.max(1, Math.floor(img.width / cols)), h = Math.max(1, Math.floor(img.height / rows));
    let b = f.box.get(cols); if (!b) f.box.set(cols, b = filled(img.getContext('2d')!.getImageData(0, 0, img.width, img.height), w, h));
    // Sheets three across stand still in the middle one, and sheets four across in the first.
    const c = cols === 3 ? frame : cols === 4 ? [1, 0, 3][frame] : 0, r = q.walk ? Math.max(0, ['down', 'left', 'right', 'up'].indexOf(dir)) : 0;
    return { q, img, n: f.n, x: c * w + b[0], y: r * h + b[1], w: b[2], h: b[3] };
  }
  /** How many squares it can stick out of its own */
  reach(look: number) { const s = this.part(look); return s ? Math.ceil(s.q.tall * Math.max(1, s.w / s.h)) : 0; }
  walks(look: number) { return !!this.pics.get(look - OWN)?.walk; }
  private mine(ctx: CanvasRenderingContext2D, look: number, dir: string, frame: number, x: number, y: number, cell: number) {
    const s = this.part(look, dir, frame); if (!s) return false; const h = Math.max(1, Math.round(s.q.tall * cell)), w = Math.max(1, Math.round(h * s.w / s.h)), left = Math.round(x + (cell - w) / 2), top = Math.round(y + cell - cell / 16 - h) - (!s.q.walk && frame !== 1 ? Math.round(cell / 16) : 0);
    if (h >= s.h) { const was = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false; ctx.drawImage(s.img, s.x, s.y, s.w, s.h, left, top, w, h); ctx.imageSmoothingEnabled = was; return true; }
    // Making a picture smaller well takes a while, so each size is made once.
    const key = [s.n, s.x, s.y, w, h].join(); let c = this.small.get(key);
    if (!c) { if (this.small.size > 400) this.small.clear(); c = canvas(w, h); const k = c.getContext('2d')!; k.imageSmoothingQuality = 'high'; k.drawImage(s.img, s.x, s.y, s.w, s.h, 0, 0, w, h); this.small.set(key, c); }
    ctx.drawImage(c, left, top); return true;
  }
  /** A picture to put on a page, `most` pixels at the longest side */
  private page(cls: string, img: Surface, x: number, y: number, w: number, h: number, most = 0) {
    const k = most ? Math.min(1, most / Math.max(w, h)) : 1, c = canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))), g = c.getContext('2d')!; c.className = most ? `${cls} mine${Math.max(w, h) > 64 ? ' fine' : ''}` : cls; c.ariaHidden = 'true';
    g.imageSmoothingEnabled = k < 1; g.imageSmoothingQuality = 'high'; g.drawImage(img, x, y, w, h, 0, 0, c.width, c.height); return c;
  }
  icon(n: number) { const s = n >= OWN ? this.part(n) : null; return s ? this.page('pic', s.img, s.x, s.y, s.w, s.h, 128) : this.page('pic', this.icons, (n < ICON_NAMES.length ? n : 0) * 16, 0, 16, 16); }
  /** Someone from the front, for menus and fights */
  face(look: number) { const s = look >= OWN ? this.part(look) : null; return s ? this.page('face', s.img, s.x, s.y, s.w, s.h, 256) : this.page('face', this.people, FRAME_W, (look < LOOKS.length ? look : 0) * FRAME_H, FRAME_W, FRAME_H); }
  async all(p: Project) { await this.gallery(p); this.sheets.clear(); this.films.clear(); this.made.clear(); await this.beasts(p); await Promise.all(p.tilesets.filter(t => !t.join).map(t => this.add(t))); this.joins(p); }
  /** Joined edges are never stored; they are put together again from the tileset they came from. */
  joins(p: Project) {
    for (const t of p.tilesets) {
      const src = t.join && p.tilesets.find(s => s.id === t.join!.from); if (!t.join || !src) continue;
      const j = t.join, own = src.image === 'starter', mv = own ? undefined : joinMove(src, j), key = JSON.stringify([j, mv]); if (this.sheets.has(t.id) && this.made.get(t.id) === key) continue;
      // The built-in edges are drawn without the grass behind them, so they sit on any ground.
      const img = own ? this.touch(src.id, painted(drawTiles(true))) : this.sheets.get(src.id); if (!img) continue;
      const first = compose(img, src, j); this.sheets.set(t.id, first); this.made.set(t.id, key); this.films.delete(t.id);
      if (own && j.c === WAVES.c && j.r === WAVES.r) this.films.set(t.id, { sheets: [first, ...[1, 2].map(k => compose(this.touch(src.id, painted(drawWaves(k, true))), src, j))], ms: WAVES.ms, back: true, has: () => true });
      if (mv) this.films.set(t.id, { sheets: [first, ...Array.from({ length: mv.frames - 1 }, (_, k) => compose(img, src, shifted(j, mv, k + 1, src.cols)))], ms: mv.ms, back: mv.back, has: () => true });
    }
  }
  /** One tile, such as a chest used as an event. */
  tile(ctx: CanvasRenderingContext2D, sets: Map<number, Tileset>, v: number, x: number, y: number, cell: number, clock = 0) {
    const t = sets.get(setOf(v)); if (!t) return; const [img, n] = this.at(t, tileOf(v), clock); if (!img) return;
    ctx.drawImage(img, t.margin + (n % t.cols) * (t.tw + t.gap), t.margin + Math.floor(n / t.cols) * (t.th + t.gap), t.tw, t.th, Math.round(x), Math.round(y), cell, cell);
  }
  person(ctx: CanvasRenderingContext2D, look: number, dir: string, frame: number, x: number, y: number, cell: number) {
    if (look >= OWN) { if (this.mine(ctx, look, dir, frame, x, y, cell)) return; look = 0; }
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

interface Chunk { low: Surface; high: Surface | null; used: number; stale: boolean;
  /** Squares with something that moves, how often each kind changes, and what was showing when they were last drawn */
  live: number[]; beats: number[]; showed: string }

/** Draws the map in cached 16 by 16 blocks, so the cost depends on the screen and not on the map size. */
export class MapView {
  private chunks = new Map<string, Chunk>();
  private tick = 0;
  private sets = new Map<number, { t: Tileset; over: Flags['over'] }>();
  /** While one layer is being painted, the others are faint. */
  focus: Layer | null = null;
  private detail = 16;
  /** The moment to show, in seconds. It stays 0 in the editor, where nothing moves. */
  clock = 0;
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
  private build(c: Chunk, cx: number, cy: number, r: number, clock: number) {
    c.low.getContext('2d')!.clearRect(0, 0, c.low.width, c.low.height); c.high = null; c.live = []; const beats = new Set<number>();
    for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) { const b = this.square(c, cx, cy, x, y, r, clock); if (b.length) { c.live.push(y * CHUNK + x); for (const ms of b) beats.add(ms); } }
    c.beats = r > 8 ? [...beats] : []; c.showed = this.shows(c, clock); c.stale = false;
  }
  private shows(c: Chunk, clock: number) { return c.beats.map(ms => beatAt(clock, ms)).join(); }
  /** Draws one square with everything on it, and says how often what is there changes. */
  private square(c: Chunk, cx: number, cy: number, x: number, y: number, r: number, clock: number): number[] {
    const { m } = this, mx = cx * CHUNK + x, my = cy * CHUNK + y, beats: number[] = []; if (mx >= m.w || my >= m.h) return beats;
    for (const name of LAYERS) {
      const v = m[name][my * m.w + mx]; if (!v) continue;
      const s = this.sets.get(setOf(v)); if (!s) continue; const { t } = s, plain = tileOf(v), [img, n] = this.art.at(t, plain, clock); if (!img) continue;
      const ms = this.art.beat(t, plain); if (ms) beats.push(ms);
      if (name === 'above' || s.over.has(plain)) c.high ??= canvas(CHUNK * r, CHUNK * r);
      const ctx = (name === 'above' || s.over.has(plain) ? c.high! : c.low).getContext('2d')!;
      ctx.imageSmoothingEnabled = r < t.tw; ctx.globalAlpha = this.focus && this.focus !== name ? 0.3 : 1;
      ctx.drawImage(img, t.margin + (n % t.cols) * (t.tw + t.gap), t.margin + Math.floor(n / t.cols) * (t.th + t.gap), t.tw, t.th, x * r, y * r, r, r);
    }
    return beats;
  }
  /** Only the squares that move are drawn again. */
  private stir(c: Chunk, cx: number, cy: number, r: number, clock: number) {
    const now = this.shows(c, clock); if (now === c.showed) return; c.showed = now;
    for (const i of c.live) { const x = i % CHUNK, y = Math.floor(i / CHUNK); for (const q of [c.low, c.high]) q?.getContext('2d')!.clearRect(x * r, y * r, r, r); this.square(c, cx, cy, x, y, r, clock); }
  }
  /**
   * `camX`/`camY` is the top left corner in device pixels. `between` draws characters, behind treetops.
   * Returns true if some blocks were left for the next frame.
   */
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, camX: number, camY: number, cell: number, between: () => void, budget = 10): boolean {
    const r = cell <= 4 ? 4 : cell <= 8 ? 8 : this.detail, size = CHUNK * cell, start = performance.now(), clock = r > 8 ? this.clock : 0;
    this.tick++;
    let left = false;
    const seen: [Chunk, number, number][] = [];
    const x1 = Math.min(Math.ceil(this.m.w / CHUNK) - 1, Math.floor((camX + w) / size)), y1 = Math.min(Math.ceil(this.m.h / CHUNK) - 1, Math.floor((camY + h) / size));
    for (let cy = Math.max(0, Math.floor(camY / size)); cy <= y1; cy++) for (let cx = Math.max(0, Math.floor(camX / size)); cx <= x1; cx++) {
      const k = `${r}:${cx}:${cy}`;
      let c = this.chunks.get(k);
      if (!c || c.stale) {
        if (performance.now() - start > budget) { left = true; if (!c) continue; }
        else { c ??= { low: canvas(CHUNK * r, CHUNK * r), high: null, used: 0, stale: true, live: [], beats: [], showed: '' }; this.build(c, cx, cy, r, clock); this.chunks.set(k, c); }
      }
      if (c.beats.length && !c.stale) this.stir(c, cx, cy, r, clock);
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
