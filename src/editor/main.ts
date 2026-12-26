import { Project, GameMap, GameEvent, Hero, Tileset, Layer, LAYERS, pack, setOf, tileOf, save, load, flagSets, isSolid } from '../engine/project';
import { Art, MapView, loadImage } from '../engine/render';
import { joined, joinSet, kinOf, PATCH } from '../engine/join';
import { compare, type Step } from '../engine/steps';
import { Game, Start, Choice } from '../engine/play';
import { upgrade, blankProject, sampleProject, newMap, newEvent, Kind, CHEST } from '../starter/sample';
import { detect, guessSolid, tileCount, Grid, Pixels } from './detect';
import { edgeFinder } from './joins';
import { findObjects } from './objects';
import { eventEditor } from './events';
import { variableScreens, known } from './variables';
import { starts } from '../engine/variables';
import { pluginScreens } from './plugins';
import { syncSteps, tidy } from '../engine/plugins';
import { itemScreens } from './items';
import { monsterScreens, portrait } from './monsters';
import { BEAST, Monster } from '../engine/foes';
import { fightScreen } from '../engine/fight';
import { starterMonsters, starterSkills } from '../starter/monsters';
import { gameMenu } from '../engine/menu';
import { shopScreen } from '../engine/shop';
import { starterItems, starterKit } from '../starter/items';
import type { Saved } from '../engine/play';
import { sound } from '../engine/sound';
import { debugPanel } from './debug';
import { store } from './store';
import { updater, settingsSheet } from './updates';
import { $, el, icon, iconButton } from './dom';

type Tool = 'move' | 'paint' | 'box' | 'fill' | 'erase' | 'copy' | 'people';
const TOOLS: [Tool, string, string, string][] = [
  ['move', 'Move', 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3', 'Drag to look around. Pinch or scroll to zoom.'],
  ['paint', 'Paint', 'M4 20c3 0 5-1 5-4l9-11 2 2-11 9M9 16l-1-1', 'Pick a tile, then paint on the map.'],
  ['box', 'Area', 'M4 5h16v14H4z', 'Drag to fill a rectangle.'],
  ['fill', 'Fill', 'M5 12l7-7 7 7-7 7zM5 12h14M20 17v3', 'Tap to fill everything that matches.'],
  ['erase', 'Erase', 'M8 20l-5-5L14 4l6 6-10 10zM9 9l6 6M8 20h12', 'Removes the top thing first, then what is under it.'],
  ['copy', 'Copy', 'M9 9h11v11H9zM5 15H4V4h11v1', 'Drag over part of the map, then stamp it anywhere.'],
  ['people', 'Events', 'M12 11a4 4 0 100-8 4 4 0 000 8zM5 21c0-4 3-7 7-7s7 3 7 7', 'Tap someone to edit them, or an empty square to add something. Drag to move.'],
];

let p: Project, m: GameMap, view: MapView, tool: Tool = 'paint', game: Game | null = null;
const art = new Art();
let cam = { x: 0, y: 0 }, cell = 32, dirty = true, chosen: GameEvent | Hero | null = null, spare: [number, number] | null = null;
interface Clip { w: number; h: number; cells: Record<Layer, Uint32Array> }
let stamp: { set: number; c: number; r: number; w: number; h: number; join?: number; clip?: Clip } = { set: 1, c: 0, r: 0, w: 1, h: 1 }, wanted: Layer | 'auto' = 'auto', wholeObjects = true, editWalls = false, current = 1;
let hover: [number, number] | null = null, area: [number, number, number, number] | null = null;
const map = $<HTMLCanvasElement>('map'), pal = $<HTMLCanvasElement>('pal'), dlg = $<HTMLDialogElement>('dlg');
const tileset = () => p.tilesets.find(t => t.id === current && !t.join) ?? p.tilesets[0];
const say = (s: string) => { $('hint').textContent = s; };

// ---- Undo: every change goes through here -------------------------------------------------------
interface Change { undo(): void; redo(): void; /** The map to show when this is undone */ on?: number }
const past: Change[] = [], future: Change[] = [];
let batch: Change[] | null = null;
/** Everything done inside counts as one change. */
function together(fn: () => void) { const mine: Change[] = batch = []; try { fn(); } finally { batch = null; } if (mine.length) did({ undo: () => [...mine].reverse().forEach(c => c.undo()), redo: () => mine.forEach(c => c.redo()), on: mine[0].on }); }
function did(c: Change) { c.on ??= m.id; if (batch) { batch.push(c); return; } past.push(c); if (past.length > 300) past.shift(); future.length = 0; changed(); }
function changed() { dirty = true; ($('undo') as HTMLButtonElement).disabled = !past.length; ($('redo') as HTMLButtonElement).disabled = !future.length; queueSave(); }
function step(from: Change[], to: Change[], way: 'undo' | 'redo') { finishStroke(); const c = from.pop(); if (!c) return; if (way === 'undo') c.undo(); show(c.on!); if (way === 'redo') { c.redo(); show(c.on!); } to.push(c); changed(); }

let stroke: Map<string, [Uint32Array, number, number]> | null = null;
function setCell(layer: Uint32Array, x: number, y: number, v: number) {
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return;
  const i = y * m.w + x; if (layer[i] === v || joinOf(v) && setOf(v) === setOf(layer[i])) return;
  if (joinOf(v) || joinOf(layer[i]) || kin().has(v) || kin().has(layer[i])) loose.add(i);
  stroke ??= new Map(); const k = LAYERS.findIndex(l => m[l] === layer) + ':' + i;
  if (!stroke.has(k)) stroke.set(k, [layer, i, layer[i]]);
  layer[i] = v; view.touch(x, y); dirty = true;
}
/** Plain tiles that count as part of a joining set. */
let kinSets: Tileset[] = [], kinLength = 0, kinNow = kinOf([]);
function kin() { if (kinSets !== p.tilesets || kinLength !== p.tilesets.length) { kinSets = p.tilesets; kinLength = kinSets.length; kinNow = kinOf(kinSets); } return kinNow; }
const joinOf = (v: number) => v ? p.tilesets.find(t => t.id === setOf(v))?.join : undefined;
/** Squares whose joined edges may need another tile, because something next to them changed. */
const loose = new Set<number>();
function settle() {
  if (!loose.size) return;
  const near = new Set<number>(); for (const i of loose) { const x = i % m.w, y = Math.floor(i / m.w); for (let b = y - 1; b <= y + 1; b++) for (let a = x - 1; a <= x + 1; a++) if (a >= 0 && b >= 0 && a < m.w && b < m.h) near.add(b * m.w + a); }
  loose.clear();
  for (const l of LAYERS) for (const i of near) if (joinOf(m[l][i])) { const v = joined(m, l, i % m.w, Math.floor(i / m.w), kin()); if (v === m[l][i]) continue; stroke ??= new Map(); const k = LAYERS.indexOf(l) + ':' + i; if (!stroke.has(k)) stroke.set(k, [m[l], i, m[l][i]]); m[l][i] = v; view.touch(i % m.w, Math.floor(i / m.w)); }
  dirty = true;
}
function finishStroke() {
  settle();
  if (!stroke) return;
  const cells = [...stroke.values()].map(([l, i, was]) => ({ l, i, was, now: l[i] })).filter(c => c.was !== c.now); stroke = null;
  if (!cells.length) return;
  const w = m.w, put = (k: 'was' | 'now') => cells.forEach(c => { c.l[c.i] = c[k]; view.touch(c.i % w, Math.floor(c.i / w)); });
  did({ undo: () => put('was'), redo: () => put('now') });
}
const pictures: string[] = [], picture = (url: string) => { const n = pictures.indexOf(url); return n < 0 ? pictures.push(url) - 1 : n; };
/** Small settings (characters, tilesets, name) are undone by keeping a copy from before and after. */
function edit(fn: () => void, merge = '') {
  // Pictures stay out of the copies and leave a number behind, because they are long.
  const snap = () => JSON.stringify({ name: p.name, hero: p.hero, items: p.items, skills: p.skills, vars: p.vars, monsters: p.monsters.map(q => q.image ? { ...q, image: picture(q.image) } : q), maps: p.maps.map(q => ({ id: q.id, name: q.name, events: q.events, wild: q.wild })), tilesets: p.tilesets.map(t => ({ ...t, image: '' })) });
  const images = new Map(p.tilesets.map(t => [t.id, t.image]));
  const before = snap(); fn(); p.tilesets.forEach(t => images.set(t.id, t.image)); let after = snap();
  if (before === after) return;
  art.beasts(p);
  const back = (s: string) => {
    const d = JSON.parse(s); d.tilesets.forEach((t: Tileset) => { t.image = images.get(t.id)!; });
    p.name = d.name; p.hero = d.hero; p.items = d.items; p.skills = d.skills; p.vars = d.vars; p.monsters = d.monsters.map((q: { image?: number }) => q.image === undefined ? q : { ...q, image: pictures[q.image] }); art.beasts(p); p.tilesets = d.tilesets; for (const q of d.maps) { const mine = p.maps.find(o => o.id === q.id); if (mine) { mine.name = q.name; mine.events = q.events; if (q.wild) mine.wild = q.wild; else delete mine.wild; } }
    chosen = chosen && ('id' in chosen ? m.events.find(c => c.id === (chosen as GameEvent).id) ?? null : p.hero); art.joins(p); if (!tileset()) current = p.tilesets[0].id; view.refresh(); drawAll();
  };
  const last = past[past.length - 1] as Change & { merge?: string; set?: (s: string) => void };
  if (merge && last?.merge === merge && !future.length && !batch) { last.set!(after); changed(); return; }
  did(Object.assign({ undo: () => back(before), redo: () => back(after) }, { merge, set: (s: string) => { after = s; } }));
}

// ---- Saving -------------------------------------------------------------------------------------
let timer = 0;
function queueSave() { clearTimeout(timer); timer = window.setTimeout(flush, 500); }
async function flush() { clearTimeout(timer); if (!await store.put(save(p))) say('This browser is blocking storage, so use Save to file before you leave.'); }
addEventListener('visibilitychange', () => { if (document.hidden && p) { finishStroke(); flush(); } });

async function use(next: Project) {
  if (next.old) upgrade(next);
  // Projects from before there were items get the starter ones, so the menu has something to show.
  if (next.bare) { next.items = starterItems(); next.hero.kit = starterKit(); delete next.bare; }
  if (next.tame) { next.monsters = starterMonsters(); next.skills = starterSkills(); delete next.tame; }
  next.plugins = tidy(next.plugins);
  await art.all(next); p = next; syncSteps(p); past.length = future.length = 0; current = p.tilesets[0].id; stamp = { set: current, c: 0, r: 0, w: 1, h: 1 };
  m = p.maps.find(q => q.id === p.hero.map) ?? p.maps[0]; places.clear(); open(m, true); changed();
}
const places = new Map<number, { x: number; y: number; cell: number }>();
/** Shows another map, remembering where each one was scrolled to. */
function open(next: GameMap, first = false) {
  if (!first) { finishStroke(); places.set(m.id, { ...cam, cell }); }
  m = next; view = new MapView(p, m, art); view.focus = wanted === 'auto' ? null : wanted; chosen = spare = null; area = null; hover = null;
  const at = places.get(m.id); if (at) { cam = { x: at.x, y: at.y }; cell = at.cell; clampCam(); } else fit(); drawAll();
}
function show(id: number) { const to = p.maps.find(q => q.id === id) ?? p.maps[0]; if (to !== m) open(to); }
function fit() {
  const b = map.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  cell = clampCell(16 * Math.max(1, Math.round(b.width * dpr / Math.min(Math.max(m.w, 9), b.width < 600 ? 14 : 26) / 16)));
  const h = p.hero.map === m.id ? p.hero : { x: m.w / 2, y: m.h / 2 }; cam = { x: Math.round((h.x + .5) * cell - b.width * dpr / 2), y: Math.round((h.y - 1) * cell - b.height * dpr / 2) }; clampCam();
}
const clampCell = (c: number) => Math.max(2, Math.min(160, c));
function clampCam() {
  const w = map.clientWidth * devicePixelRatio, h = map.clientHeight * devicePixelRatio, hold = (v: number, size: number, box: number) => Math.round(size < box ? (size - box) / 2 : Math.max(-box * .25, Math.min(size - box * .75, v)));
  cam.x = hold(cam.x, m.w * cell, w); cam.y = hold(cam.y, m.h * cell, h);
}
function zoomAt(f: number, px: number, py: number) {
  let next = clampCell(cell * f); if (next >= 16) next = Math.round(next / 8) * 8; else next = Math.max(2, Math.round(next));
  if (next === cell) next = clampCell(cell + (f > 1 ? 1 : -1) * (cell > 16 || (cell === 16 && f > 1) ? 8 : 1));
  const mx = (cam.x + px) / cell, my = (cam.y + py) / cell; cell = next; cam = { x: mx * cell - px, y: my * cell - py }; clampCam(); dirty = true;
}

// ---- Map ----------------------------------------------------------------------------------------
function drawMap() {
  requestAnimationFrame(drawMap);
  if (!dirty || game || !p) return;
  dirty = false;
  const dpr = devicePixelRatio || 1, w = Math.round(map.clientWidth * dpr), h = Math.round(map.clientHeight * dpr);
  if (map.width !== w || map.height !== h) { map.width = w; map.height = h; clampCam(); }
  const ctx = map.getContext('2d', { alpha: false })!;
  ctx.fillStyle = '#120d1f'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#3a3050'; ctx.fillRect(-cam.x, -cam.y, m.w * cell, m.h * cell);
  if (view.draw(ctx, w, h, cam.x, cam.y, cell, () => {
    const sets = new Map(p.tilesets.map(t => [t.id, t]));
    const first = starts(p), on = new Map(first.switches), num = new Map(first.numbers), value = (v: number | string) => typeof v === 'number' ? v : num.get(v) ?? 0;
    for (const c of [...m.events].sort((a, b) => a.y - b.y)) {
      // Faint when it is not there at the start of the game.
      ctx.globalAlpha = c.when.every(w => w.test === 'switch' ? (on.get(w.name) ?? false) === w.is : w.test === 'number' ? compare(value(w.name), w.op, value(w.value)) : w.test !== 'item') ? 1 : 0.45;
      if (c.tile) art.tile(ctx, sets, c.tile, c.x * cell - cam.x, c.y * cell - cam.y, cell); else if (c.look >= 0) art.person(ctx, c.look, c.dir, 1, c.x * cell - cam.x, c.y * cell - cam.y, cell);
    }
    ctx.globalAlpha = 1;
    if (p.hero.map === m.id) art.person(ctx, p.hero.look, p.hero.dir, 1, p.hero.x * cell - cam.x, p.hero.y * cell - cam.y, cell);
  })) dirty = true;
  if (cell >= 20) {
    ctx.fillStyle = 'rgba(18,13,31,.13)';
    for (let x = Math.max(0, Math.ceil(cam.x / cell)); x <= m.w && x * cell - cam.x < w; x++) ctx.fillRect(x * cell - cam.x, Math.max(0, -cam.y), 1, Math.min(h, m.h * cell - cam.y));
    for (let y = Math.max(0, Math.ceil(cam.y / cell)); y <= m.h && y * cell - cam.y < h; y++) ctx.fillRect(Math.max(0, -cam.x), y * cell - cam.y, Math.min(w, m.w * cell - cam.x), 1);
  }
  const frame = (x: number, y: number, cw: number, ch: number, color: string) => { ctx.lineWidth = 2 * dpr; ctx.strokeStyle = '#1c1433'; ctx.strokeRect(x * cell - cam.x - dpr, y * cell - cam.y - dpr, cw * cell + 2 * dpr, ch * cell + 2 * dpr); ctx.strokeStyle = color; ctx.strokeRect(x * cell - cam.x + dpr, y * cell - cam.y + dpr, cw * cell - 2 * dpr, ch * cell - 2 * dpr); };
  for (const c of m.events) if (c.look < 0 && !c.tile && cell >= 12) { // things with no picture get a small tag, so doors can be found
    const x = c.x * cell - cam.x, y = c.y * cell - cam.y, s = Math.max(8, Math.round(cell * .34)); ctx.fillStyle = '#1c1433'; ctx.fillRect(x + cell - s - 1, y + 1, s, s); ctx.fillStyle = c.trigger === 'touch' ? '#7fd8f0' : c.trigger === 'start' ? '#f7a8c4' : '#ffdf7a'; ctx.fillRect(x + cell - s + dpr - 1, y + 1 + dpr, s - 2 * dpr, s - 2 * dpr);
  }
  if (tool === 'people') { for (const c of actors()) frame(c.x, c.y, 1, 1, c === chosen ? '#ffdf7a' : 'rgba(255,255,255,.65)'); if (spare) frame(spare[0], spare[1], 1, 1, '#ffdf7a'); }
  if (area) { const [a, b, c, d] = area; frame(Math.min(a, c), Math.min(b, d), Math.abs(a - c) + 1, Math.abs(b - d) + 1, '#ffdf7a'); }
  else if (hover && tool !== 'move' && tool !== 'people') { const s = tool === 'paint'; frame(hover[0], hover[1], s ? stamp.w : 1, s ? stamp.h : 1, '#ffdf7a'); }
}

/** See-through art goes on the object layer, solid art on the ground, so there are no layers to manage. */
const LAYER_NAMES: Record<Layer | 'auto', string> = { auto: 'Layer: auto', ground: 'Ground', detail: 'Detail', object: 'Objects', above: 'In front' };
const layerFor = (): Uint32Array => {
  if (wanted !== 'auto') return m[wanted];
  if (stamp.join) { const t = p.tilesets.find(q => q.id === stamp.join)!; return t.join!.kind === 'row' ? m.object : clear(t).size ? m.detail : m.ground; }
  const t = tileset(); for (let j = 0; j < stamp.h; j++) for (let i = 0; i < stamp.w; i++) if (clear(t).has((stamp.r + j) * t.cols + stamp.c + i)) return m.object; return m.ground;
};
/** Everyone standing on this map, player included. */
const actors = (): (GameEvent | Hero)[] => p.hero.map === m.id ? [...m.events, p.hero] : m.events;
const clearCache = new Map<number, Set<number>>();
function clear(t: Tileset) {
  let s = clearCache.get(t.id); if (s) return s;
  s = new Set(); const c = art.sheets.get(t.id)!, d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data;
  for (let n = 0; n < t.cols * t.rows; n++) { const x0 = t.margin + n % t.cols * (t.tw + t.gap), y0 = t.margin + Math.floor(n / t.cols) * (t.th + t.gap); scan: for (let y = 0; y < t.th; y++) for (let x = 0; x < t.tw; x++) if (d[((y0 + y) * c.width + x0 + x) * 4 + 3] < 250) { s.add(n); break scan; } }
  clearCache.set(t.id, s); return s;
}
const mod = (a: number, b: number) => ((a % b) + b) % b;
function stampAt(x: number, y: number, ox: number, oy: number) { if (stamp.join) return pack(stamp.join, 0); const t = tileset(); return pack(t.id, (stamp.r + mod(y - oy, stamp.h)) * t.cols + stamp.c + mod(x - ox, stamp.w)); }
/** Solid ground painted over a path or pond replaces it, so there is nothing to erase first. */
/** Paints one square. New ground clears what lay on the old, and a lily pad brings its water with it. */
function lay(layer: Uint32Array, x: number, y: number, v: number) {
  setCell(layer, x, y, v); uncover(layer, x, y); if (wanted !== 'auto') return;
  const q = p.tilesets.find(t => t.join?.from === setOf(v) && t.join.on?.includes(tileOf(v))); if (q) setCell(m.detail, x, y, pack(q.id, 0));
}
function uncover(layer: Uint32Array, x: number, y: number) { if (wanted === 'auto' && layer === m.ground) setCell(m.detail, x, y, 0); }
function putStamp(x: number, y: number, ox: number, oy: number) {
  if (stamp.join) { lay(layerFor(), x, y, pack(stamp.join, 0)); return; }
  if (stamp.clip) {
    const k = stamp.clip, bx = x - mod(x - ox, k.w), by = y - mod(y - oy, k.h);
    // Ground is always copied; an empty square on another layer clears what was there.
    for (const l of LAYERS) for (let j = 0; j < k.h; j++) for (let i = 0; i < k.w; i++) { const v = k.cells[l][j * k.w + i]; if (v || l !== 'ground') setCell(m[l], bx + i, by + j, v); }
    return;
  }
  const layer = layerFor(), bx = x - mod(x - ox, stamp.w), by = y - mod(y - oy, stamp.h), t = tileset(), blank = blanks(t);
  for (let j = 0; j < stamp.h; j++) for (let i = 0; i < stamp.w; i++) { const n = (stamp.r + j) * t.cols + stamp.c + i; if (!blank.has(n)) lay(layer, bx + i, by + j, pack(t.id, n)); }
}
const blankCache = new Map<number, Set<number>>();
function blanks(t: Tileset) {
  let s = blankCache.get(t.id); if (s) return s;
  s = new Set(); const c = art.sheets.get(t.id)!, d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data;
  for (const n of clear(t)) { let any = false; const x0 = t.margin + n % t.cols * (t.tw + t.gap), y0 = t.margin + Math.floor(n / t.cols) * (t.th + t.gap); for (let y = 0; y < t.th && !any; y++) for (let x = 0; x < t.tw; x++) if (d[((y0 + y) * c.width + x0 + x) * 4 + 3] > 8) { any = true; break; } if (!any) s.add(n); }
  blankCache.set(t.id, s); return s;
}
/** Many sheets start with an empty square, which would paint nothing. */
function firstTile() { const t = tileset(), blank = blanks(t); let n = 0; while (n < t.cols * t.rows - 1 && blank.has(n)) n++; return { set: t.id, c: n % t.cols, r: Math.floor(n / t.cols), w: 1, h: 1 }; }
function flood(x: number, y: number) {
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return;
  const layer = layerFor(), t = tileset(), blank = stamp.join ? null : blanks(t);
  // Look-alike grass counts as one thing, and so do all the pieces of one path or pond. A path filled into a field stops at whatever is on its own layer.
  const one = (v: number) => { const s = p.tilesets.find(q => q.id === setOf(v)); return s?.join ? 'j' + s.id : s?.image === 'starter' && tileOf(v) < 3 ? 'grass' : String(v); };
  const kind = (i: number) => one(m.ground[i]) + '|' + one(m.detail[i]) + (layer === m.object || layer === m.above ? '|' + one(layer[i]) : '');
  const from = y * m.w + x, want = kind(from), seen = new Uint8Array(m.w * m.h), todo = [from]; seen[from] = 1; const hit: number[] = [];
  while (todo.length) { const i = todo.pop()!; if (kind(i) !== want) continue; hit.push(i); const cx = i % m.w; for (const n of [cx ? i - 1 : -1, cx < m.w - 1 ? i + 1 : -1, i - m.w, i + m.w]) if (n >= 0 && n < seen.length && !seen[n]) { seen[n] = 1; todo.push(n); } }
  for (const i of hit) { const a = i % m.w, b = Math.floor(i / m.w), v = stampAt(a, b, x, y); if (!blank?.has(tileOf(v))) lay(layer, a, b, v); }
}
function copyArea([a, b, c, d]: [number, number, number, number]) {
  const x0 = Math.max(0, Math.min(a, c)), y0 = Math.max(0, Math.min(b, d)), w = Math.min(m.w - 1, Math.max(a, c)) - x0 + 1, h = Math.min(m.h - 1, Math.max(b, d)) - y0 + 1; if (w < 1 || h < 1) return;
  const cells = Object.fromEntries(LAYERS.map(l => { const o = new Uint32Array(w * h); for (let j = 0; j < h; j++) o.set(m[l].subarray((y0 + j) * m.w + x0, (y0 + j) * m.w + x0 + w), j * w); return [l, o]; })) as Record<Layer, Uint32Array>;
  stamp = { set: current, c: 0, r: 0, w, h, clip: { w, h, cells } }; setTool('paint'); drawPal(); say(`Copied ${w} by ${h} squares. Tap the map to stamp them, on this map or another.`);
}
function line(a: [number, number], b: [number, number], fn: (x: number, y: number) => void) { const n = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), 1); for (let i = 0; i <= n; i++) fn(Math.round(a[0] + (b[0] - a[0]) * i / n), Math.round(a[1] + (b[1] - a[1]) * i / n)); }

let eraseLayer: Layer = 'object', drag: { x: number; y: number; from: [number, number]; at: [number, number]; pan: boolean; person: GameEvent | Hero | null; moved: boolean } | null = null, space = false;
const fingers = new Map<number, [number, number]>(); let pinch: { d: number; x: number; y: number } | null = null;
const spot = (e: PointerEvent): [number, number] => { const b = map.getBoundingClientRect(), k = devicePixelRatio || 1; return [Math.floor(((e.clientX - b.left) * k + cam.x) / cell), Math.floor(((e.clientY - b.top) * k + cam.y) / cell)]; };
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < m.w && y < m.h;

function abandon() { if (stroke) { for (const [l, i, was] of stroke.values()) { l[i] = was; view.touch(i % m.w, Math.floor(i / m.w)); } stroke = null; loose.clear(); } area = null; drag = null; dirty = true; }
map.addEventListener('pointerdown', e => {
  map.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size === 2) { abandon(); const [a, b] = [...fingers.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; return; }
  if (fingers.size > 2) return;
  const [x, y] = spot(e), pan = tool === 'move' || e.button === 1 || space;
  drag = { x: e.clientX, y: e.clientY, from: [x, y], at: [x, y], pan, person: null, moved: false }; hover = e.pointerType === 'mouse' ? [x, y] : null;
  if (pan) return;
  if (e.button === 2) { pickFromMap(x, y); drag = null; return; }
  if (tool === 'paint') { putStamp(x, y, x, y); settle(); }
  if (tool === 'erase') { eraseLayer = wanted !== 'auto' ? wanted : inside(x, y) && [...LAYERS].reverse().find(l => m[l][y * m.w + x]) || 'ground'; setCell(m[eraseLayer], x, y, 0); settle(); }
  if (tool === 'box' || tool === 'copy') area = [x, y, x, y];
  if (tool === 'people') { const here = actors().filter(c => c.x === x && c.y === y), tall = actors().filter(c => !('tile' in c && c.tile) && c.look >= 0 && c.x === x && c.y - 1 === y), all = here.length ? here : tall;
    // Tapping again goes to the next one when several share a square.
    const who = all.length ? all[(all.indexOf(chosen!) + 1) % all.length] : null; if (who) { choose(all.includes(chosen!) && all.length < 2 ? chosen : who); drag.person = chosen; drag.from = [who.x, who.y]; } }
  dirty = true;
});
map.addEventListener('pointermove', e => {
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch && fingers.size === 2) {
    const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, k = devicePixelRatio || 1, r = map.getBoundingClientRect();
    cam.x -= (x - pinch.x) * k; cam.y -= (y - pinch.y) * k; pinch.x = x; pinch.y = y;
    if (Math.abs(d / pinch.d - 1) > .12) { zoomAt(d / pinch.d, (x - r.left) * k, (y - r.top) * k); pinch.d = d; }
    clampCam(); dirty = true; return;
  }
  const [x, y] = spot(e);
  if (!drag) { if (e.pointerType === 'mouse' && (hover?.[0] !== x || hover?.[1] !== y)) { hover = [x, y]; dirty = true; } return; }
  if (drag.pan) { const k = devicePixelRatio || 1; cam.x -= (e.clientX - drag.x) * k; cam.y -= (e.clientY - drag.y) * k; drag.x = e.clientX; drag.y = e.clientY; clampCam(); dirty = true; return; }
  if (x === drag.at[0] && y === drag.at[1]) return;
  const { from, at } = drag; drag.moved = true; if (e.pointerType === 'mouse') hover = [x, y];
  if (tool === 'paint') line(at, [x, y], (a, b) => putStamp(a, b, from[0], from[1])), settle();
  if (tool === 'erase') line(at, [x, y], (a, b) => setCell(m[eraseLayer], a, b, 0)), settle();
  if (tool === 'box' || tool === 'copy') area = [...from, x, y];
  if (tool === 'people' && drag.person && inside(x, y) && !actors().some(c => c !== drag!.person && c.x === x && c.y === y)) { const c = drag.person; edit(() => { c.x = x; c.y = y; }, 'move' + ('id' in c ? c.id : 'hero') + from); }
  drag.at = [x, y]; dirty = true;
});
function lift(e: PointerEvent) {
  fingers.delete(e.pointerId);
  if (pinch) { if (!fingers.size) pinch = null; return; }
  if (!drag) return;
  const { from, at, pan, person, moved } = drag; drag = null;
  if (e.type === 'pointercancel') { abandon(); return; }
  if (pan) return;
  if (tool === 'copy' && area) { copyArea(area); area = null; return; }
  if (tool === 'box' && area) {
    const [a, b, c, d] = area, x0 = Math.min(a, c), y0 = Math.min(b, d), x1 = Math.min(m.w - 1, Math.max(a, c)), y1 = Math.min(m.h - 1, Math.max(b, d)); area = null;
    if (stamp.clip) { for (let y = y0; y <= y1; y += stamp.h) for (let x = x0; x <= x1; x += stamp.w) putStamp(x, y, x0, y0); }
    else { const l = layerFor(), blank = stamp.join ? null : blanks(tileset()); for (let y = Math.max(0, y0); y <= y1; y++) for (let x = Math.max(0, x0); x <= x1; x++) { const v = stampAt(x, y, x0, y0); if (!blank?.has(tileOf(v))) lay(l, x, y, v); } }
  }
  if (tool === 'fill') { if (stamp.clip) say('Fill needs a single tile or a joining brush.'); else flood(at[0], at[1]); }
  if (tool === 'people' && !person && !moved && inside(...from)) { choose(null, from); }
  finishStroke(); dirty = true;
}
map.addEventListener('pointerup', lift); map.addEventListener('pointercancel', lift);
map.addEventListener('pointerleave', () => { hover = null; dirty = true; });
map.addEventListener('contextmenu', e => e.preventDefault());
map.addEventListener('wheel', e => { e.preventDefault(); const b = map.getBoundingClientRect(), k = devicePixelRatio || 1; if (e.ctrlKey || !e.shiftKey && Math.abs(e.deltaX) < 1) zoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, (e.clientX - b.left) * k, (e.clientY - b.top) * k); else { cam.x += (e.deltaX || e.deltaY) * k; cam.y += e.deltaX ? e.deltaY * k : 0; clampCam(); dirty = true; } }, { passive: false });
function pickFromMap(x: number, y: number) {
  if (!inside(x, y)) return; const i = y * m.w + x, v = m.above[i] || m.object[i] || m.detail[i] || m.ground[i]; if (!v) return;
  if (joinOf(v)) stamp = { set: current, c: 0, r: 0, w: 1, h: 1, join: setOf(v) }; else { current = setOf(v); const t = tileset(), n = tileOf(v); stamp = { set: current, c: n % t.cols, r: Math.floor(n / t.cols), w: 1, h: 1 }; }
  setTool('paint'); drawAll();
}

function setTool(t: Tool) {
  tool = t; chosen = t === 'people' ? chosen : null; spare = null; area = null;
  for (const b of $('tools').children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.t === t));
  say(TOOLS.find(x => x[0] === t)![3]); map.style.cursor = t === 'move' ? 'grab' : t === 'people' ? 'pointer' : 'crosshair';
  drawPerson(); dirty = true;
}
let palCell = 32;
function drawPal() {
  const t = tileset(), img = art.sheets.get(t.id)!, dpr = devicePixelRatio || 1, room = $('palWrap').clientWidth;
  if (!room) return;
  palCell = Math.max(24, Math.min(48, Math.floor(room / t.cols)));
  const s = Math.max(1, Math.round(palCell * dpr)), sel = stamp.set === t.id && !stamp.join && !stamp.clip;
  drawBrushes();
  pal.width = t.cols * s; pal.height = t.rows * s; pal.style.width = t.cols * s / dpr + 'px'; pal.style.height = t.rows * s / dpr + 'px'; palCell = s / dpr;
  const ctx = pal.getContext('2d')!; ctx.imageSmoothingEnabled = s < t.tw;
  for (let r = 0; r < t.rows; r++) for (let c = 0; c < t.cols; c++) ctx.drawImage(img, t.margin + c * (t.tw + t.gap), t.margin + r * (t.th + t.gap), t.tw, t.th, c * s, r * s, s, s);
  ctx.fillStyle = 'rgba(18,13,31,.16)'; for (let c = 1; c < t.cols; c++) ctx.fillRect(c * s, 0, 1, pal.height); for (let r = 1; r < t.rows; r++) ctx.fillRect(0, r * s, pal.width, 1);
  if (editWalls) {
    const q = s * .5, o = (s - q) / 2;
    for (const n of t.solid) { ctx.fillStyle = 'rgba(214,40,70,.42)'; const x = n % t.cols * s, y = Math.floor(n / t.cols) * s; ctx.fillRect(x, y, s, s); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * dpr; ctx.beginPath(); ctx.moveTo(x + o, y + o); ctx.lineTo(x + o + q, y + o + q); ctx.moveTo(x + o + q, y + o); ctx.lineTo(x + o, y + o + q); ctx.stroke(); }
    for (const n of t.over) { ctx.fillStyle = 'rgba(40,120,230,.42)'; const x = n % t.cols * s, y = Math.floor(n / t.cols) * s; ctx.fillRect(x, y, s, s); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * dpr; ctx.beginPath(); ctx.moveTo(x + o, y + s / 2); ctx.lineTo(x + s / 2, y + o); ctx.lineTo(x + o + q, y + s / 2); ctx.stroke(); }
  } else if (sel) { ctx.lineWidth = 3 * dpr; ctx.strokeStyle = '#1c1433'; ctx.strokeRect(stamp.c * s + dpr, stamp.r * s + dpr, stamp.w * s - 2 * dpr, stamp.h * s - 2 * dpr); ctx.lineWidth = 1.5 * dpr; ctx.strokeStyle = '#ffdf7a'; ctx.strokeRect(stamp.c * s + dpr, stamp.r * s + dpr, stamp.w * s - 2 * dpr, stamp.h * s - 2 * dpr); }
}
/** Brushes that join up by themselves, and whatever was copied from the map. */
function drawBrushes() {
  // Only the ones cut from the sheet that is open below, plus whichever is in hand.
  const row = $('brushes'), t = tileset(), marked = !stamp.join && !stamp.clip && !t.join && edgeSize(stamp.w, stamp.h) && !p.tilesets.some(q => q.join?.from === t.id && q.join.c === stamp.c && q.join.r === stamp.r);
  row.replaceChildren(...p.tilesets.filter(q => q.join && (q.join.from === t.id || q.id === stamp.join)).map(q => el('button', { type: 'button', className: 'brush', title: q.name, 'aria-label': `${q.name}, joins up by itself`, 'aria-pressed': stamp.join === q.id, onclick: () => pickJoin(q.id) }, joinCanvas(q), q.name)));
  if (stamp.clip) row.prepend(el('button', { type: 'button', className: 'brush', 'aria-pressed': true, textContent: `Copied ${stamp.w} × ${stamp.h}` }));
  if (marked) row.prepend(el('button', { type: 'button', className: 'brush new', textContent: 'Make this join up', onclick: markJoin }));
  if (stamp.join && !editWalls) { const q = p.tilesets.find(o => o.id === stamp.join)!; if (!p.tilesets.find(o => o.id === q.join!.from && o.image === 'starter')) row.append(el('button', { type: 'button', className: 'brush', textContent: `Remove ${q.name}`, onclick: () => dropJoin(q) })); }
  row.hidden = !row.children.length;
}
const edgeSize = (w: number, h: number) => w === 3 && h === 3 || w === 2 && h === 3 || w === 4 && h === 1;
function pickJoin(id: number) { stamp = { set: current, c: 0, r: 0, w: 1, h: 1, join: id }; if (!['paint', 'box', 'fill'].includes(tool)) setTool('paint'); else drawPal(); dirty = true; }
/** The person marked the edges themselves: a 3 by 3 block, an RPG Maker style 2 by 3 block, or 4 in a row. */
function markJoin() {
  const t = tileset(), f = edgeFinder(pixels(t), t).mark(stamp.c, stamp.r, stamp.w, stamp.h); if (!f) return;
  const id = nextId(p.tilesets), q = joinSet(id, `Edges ${p.tilesets.filter(o => o.join?.from === t.id).length + 1}`, t, { from: t.id, ...f });
  edit(() => { p.tilesets.push(q); }); art.joins(p); view.refresh(); pickJoin(id); say(f.kind === '3x3' && !f.inner ? 'It joins up now. I found no inside corners next to it, so those stay square.' : 'It joins up now. Paint with it to see.');
}
function dropJoin(q: Tileset) {
  if (p.maps.some(o => LAYERS.some(l => o[l].some(v => setOf(v) === q.id)))) { say(`${q.name} is still used on a map. Erase it there first.`); return; }
  edit(() => { p.tilesets = p.tilesets.filter(o => o !== q); }); stamp = firstTile(); view.refresh(); drawPal();
}
const nextId = (list: { id: number }[]) => Math.max(0, ...list.map(t => t.id)) + 1;
const pixels = (t: Tileset) => { const c = art.sheets.get(t.id)!; return c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height) as Pixels; };
function tileCanvas(v: number) { const c = el('canvas', { width: 32, height: 32 }), x = c.getContext('2d')!; x.imageSmoothingEnabled = false; art.tile(x, new Map(p.tilesets.map(t => [t.id, t])), v, 0, 0, 32); return c; }
function joinCanvas(q: Tileset) { if (q.join!.kind === 'row') return tileCanvas(pack(q.id, 0)); const c = el('canvas', { width: 32, height: 32 }), x = c.getContext('2d')!, sets = new Map([[q.id, q]]); x.imageSmoothingEnabled = q.tw > 16; PATCH.forEach((n, i) => art.tile(x, sets, pack(q.id, n), i % 2 * 16, (i >> 1) * 16, 16)); return c; }
function drawSets() { const s = $<HTMLSelectElement>('sets'); s.replaceChildren(...p.tilesets.filter(t => !t.join).map(t => el('option', { value: String(t.id), textContent: `${t.name} (${t.tw} px)`, selected: t.id === current }))); }
function drawAll() { $('title').textContent = m.name; drawSets(); drawPal(); drawPerson(); dirty = true; }

let palFrom: [number, number] | null = null, palTimer = 0;
const palAt = (e: PointerEvent): [number, number] => { const b = pal.getBoundingClientRect(), t = tileset(); return [Math.max(0, Math.min(t.cols - 1, Math.floor((e.clientX - b.left) / palCell))), Math.max(0, Math.min(t.rows - 1, Math.floor((e.clientY - b.top) / palCell)))]; };
const select = (a: [number, number], b: [number, number]) => { stamp = { set: current, c: Math.min(a[0], b[0]), r: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]) + 1, h: Math.abs(a[1] - b[1]) + 1 }; drawPal(); };
let palDown: { at: [number, number]; x: number; y: number } | null = null;
pal.addEventListener('pointerdown', e => {
  const at = palAt(e); palDown = { at, x: e.clientX, y: e.clientY };
  if (editWalls) return;
  if (e.pointerType === 'mouse') { palFrom = at; pal.setPointerCapture(e.pointerId); }
  else palTimer = window.setTimeout(() => { palFrom = at; select(at, at); say('Drag to pick several tiles.'); }, 350);
});
pal.addEventListener('pointermove', e => { if (palFrom && palDown && (e.pointerType !== 'mouse' || e.buttons)) { const b = palAt(e); if (b[0] !== palFrom[0] || b[1] !== palFrom[1] || stamp.w * stamp.h > 1) select(palFrom, b); } else if (palDown && Math.hypot(e.clientX - palDown.x, e.clientY - palDown.y) > 8) { clearTimeout(palTimer); palDown = null; } });
pal.addEventListener('touchmove', e => { if (palFrom) e.preventDefault(); }, { passive: false });
pal.addEventListener('contextmenu', e => e.preventDefault());
pal.addEventListener('pointercancel', () => { clearTimeout(palTimer); palDown = palFrom = null; });
pal.addEventListener('pointerup', e => {
  clearTimeout(palTimer); const from = palFrom, down = palDown, at = palAt(e); palFrom = palDown = null; if (!down) return;
  const t = tileset();
  if (editWalls) {
    const n = at[1] * t.cols + at[0];
    edit(() => { const s = new Set(t.solid), o = new Set(t.over); if (s.has(n)) { s.delete(n); o.add(n); } else if (o.has(n)) o.delete(n); else s.add(n); t.solid = [...s]; t.over = [...o]; }); view.refresh(); drawPal(); dirty = true; return;
  }
  if (from && (at[0] !== from[0] || at[1] !== from[1])) { select(from, at); }
  else {
    const edge = wholeObjects && p.tilesets.find(({ join: j }) => j?.from === t.id && at[0] >= j.c && at[0] < j.c + (j.kind === '3x3' ? 3 : j.kind === '2x3' ? 2 : 4) && at[1] >= j.r && at[1] < j.r + (j.kind === 'row' ? 1 : 3)); if (edge) { pickJoin(edge.id); return; }
    const o = wholeObjects && t.objects.find(([c, r, w, h]) => at[0] >= c && at[0] < c + w && at[1] >= r && at[1] < r + h); if (o) stamp = { set: t.id, c: o[0], r: o[1], w: o[2], h: o[3] }; else select(at, at); drawPal(); }
  if (!['paint', 'box', 'fill'].includes(tool)) setTool('paint');
});

// ---- Events -------------------------------------------------------------------------------------
type Spot = { map: number; x: number; y: number };
const itemIcon = (n: number) => { const c = el('canvas', { width: 16, height: 16, className: 'pic', 'aria-hidden': 'true' }); c.getContext('2d')!.drawImage(art.icons, n * 16, 0, 16, 16, 0, 0, 16, 16); return c; };
const items = itemScreens({ p: () => p, dlg, edit, icon: itemIcon, back: () => projectSheet(), redraw: () => drawPerson() });
const beast = (id: number, size = 44) => { const q = p.monsters.find(o => o.id === id); return q ? portrait(art.pic(q), size) : el('span'); };
const monsters = monsterScreens({ p: () => p, dlg, edit, pic: q => art.pic(q), back: () => projectSheet(), say, ready: q => art.beasts({ ...p, monsters: [...p.monsters, q] }), fight: tryFight });
const events = eventEditor({
  beast, group: (ids, put, redraw) => monsters.group(ids, put, redraw, () => { const id = monsters.add(); edit(() => put([...ids, id])); monsters.detail(id, () => { close(); drawPerson(); }, true); dlg.showModal(); }),
  newSkill: () => { const id = monsters.addSkill(); monsters.skill(id, () => { close(); drawPerson(); }, true); dlg.showModal(); return id; },
  kit: items.kit, itemIcon, newItem: () => { const id = items.add(); items.detail(id, () => { close(); drawPerson(); }, true); dlg.showModal(); return id; },
  p: () => p, map: () => m, edit, say, people: art.people, tileCanvas, redraw: () => { dirty = true; },
  pickedTile: () => stamp.set === 1 && !stamp.c && !stamp.r || stamp.join || stamp.clip ? CHEST : pack(stamp.set, stamp.r * p.tilesets.find(t => t.id === stamp.set)!.cols + stamp.c),
  pickPlace, makeRoom, wayBack,
  remove: ev => { edit(() => { m.events = m.events.filter(o => o !== ev); }); choose(null); },
  copy: ev => { copied = structuredClone(ev); say('Copied. Tap an empty square, then Paste.'); choose(null); },
});
let copied: GameEvent | null = null;
function choose(c: GameEvent | Hero | null, at: [number, number] | null = null) { chosen = c; spare = c ? null : at; drawPerson(); dirty = true;
  // The panel may have just covered it on a phone.
  const to = c ?? (at && { x: at[0], y: at[1] }); if (!to) return; const x = (to.x + .5) * cell - cam.x, y = (to.y + .5) * cell - cam.y, w = map.clientWidth * devicePixelRatio, h = map.clientHeight * devicePixelRatio, pad = cell * 1.5;
  if (x < cell || y < pad || x > w - cell || y > h - cell) { cam.x += x - w / 2; cam.y += y - h / 2; clampCam(); }
}
function drawPerson() {
  const pane = $('personPane'), on = tool === 'people'; $('tilesPane').hidden = on; pane.hidden = !on; $('app').classList.toggle('events', on && !!(chosen || spare));
  if (!on) { drawPal(); return; }
  if (chosen || !spare) { events.draw(pane, chosen); return; }
  // An empty square: offer the usual things, already filled in.
  const [x, y] = spare, add = (name: string, more: Partial<GameEvent>) => { const ev = newEvent(nextId(m.events), name, x, y, more); edit(() => { m.events.push(ev); }); choose(ev); };
  const kinds: [string, string, () => void][] = [
    ['Person', 'Stands or wanders, and talks', () => add('New person', { look: 1 + m.events.length % 5, steps: [{ do: 'say', text: 'Hello!' }] })],
    ['Door or exit', 'Leads to another map', () => add('Door', { trigger: 'touch', steps: [{ do: 'go', to: null, dir: '' }] })],
    ['Sign', 'Text on something you painted', () => add('Sign', { steps: [{ do: 'say', text: '' }] })],
    ['Chest', 'Gives something once', () => add('Chest', { tile: CHEST, steps: [{ do: 'if', test: { test: 'first' }, then: [{ do: 'say', text: 'You found 10 gold!' }, { do: 'number', name: 'gold', op: 'add', value: 10 }], else: [{ do: 'say', text: 'It’s empty.' }] }] })],
    ['Monster', 'Fights when touched', () => { const foe = p.monsters[0] ?? p.monsters.find(q => q.id === monsters.add())!; add(foe.name, { look: BEAST + foe.id, trigger: 'touch', wander: true, steps: [{ do: 'battle', foes: [foe.id], run: true, lose: 'over', win: [{ do: 'remove' }], lost: [] }] }); }],
    ['Shop', 'Someone who buys and sells', () => add('Shopkeeper', { look: 3, steps: [{ do: 'say', text: 'Have a look around.' }, { do: 'shop', goods: p.items.filter(i => i.kind === 'use' && i.price > 0).slice(0, 4).map(i => i.id), sell: true, percent: 100 }] })],
    ['Scene', 'Starts by itself on this map', () => add('Scene', { trigger: 'start', steps: [{ do: 'if', test: { test: 'first' }, then: [], else: [] }] })],
  ];
  if (copied) kinds.unshift(['Paste', copied.name, () => { const { id: _, x: _x, y: _y, name, ...rest } = structuredClone(copied!); add(name, rest); }]);
  if (p.hero.map !== m.id) kinds.push(['Start here', 'The game begins on this square', () => { edit(() => { Object.assign(p.hero, { map: m.id, x, y }); }); choose(p.hero); }]);
  pane.replaceChildren(el('h3', { textContent: 'Add here' }), el('div', { className: 'kinds' }, ...kinds.map(([t, d, go]) => el('button', { type: 'button', className: 'soft', onclick: go }, el('b', { textContent: t }), el('span', { textContent: d })))));
}
/** Shows a whole map and lets the person tap the square to arrive on. */
function pickPlace(at: Spot | null, done: (to: Spot) => void) {
  let q = p.maps.find(o => o.id === at?.map) ?? p.maps.find(o => o !== m) ?? m, to: Spot | null = at;
  const cv = el('canvas', { className: 'place' }), box = el('div', { className: 'preview tall' }, cv), ok = el('button', { className: 'go', textContent: 'Use this spot', disabled: !to, onclick: () => { close(); done(to!); } });
  const pick = el('select', { 'aria-label': 'Map' }, ...p.maps.map(o => el('option', { value: String(o.id), textContent: o.name, selected: o === q }))); pick.onchange = () => { q = p.maps.find(o => o.id === +pick.value)!; to = null; paint(); };
  let c = 16;
  const paint = () => {
    ok.disabled = !to; c = Math.max(4, Math.min(48, Math.floor((box.clientWidth || 600) / q.w), Math.floor(8000 / Math.max(q.w, q.h)))); if (c < 16 && q.w <= 60) c = 16;
    cv.width = q.w * c; cv.height = q.h * c; const ctx = cv.getContext('2d')!, sets = new Map(p.tilesets.map(t => [t.id, t]));
    new MapView(p, q, art).draw(ctx, cv.width, cv.height, 0, 0, c, () => { for (const e of q.events) if (e.tile) art.tile(ctx, sets, e.tile, e.x * c, e.y * c, c); else if (e.look >= 0) art.person(ctx, e.look, e.dir, 1, e.x * c, e.y * c, c); }, 4000);
    if (to) { ctx.fillStyle = 'rgba(255,223,122,.55)'; ctx.fillRect(to.x * c, to.y * c, c, c); ctx.lineWidth = 2; ctx.strokeStyle = '#1c1433'; ctx.strokeRect(to.x * c, to.y * c, c, c); }
  };
  cv.onclick = e => { const b = cv.getBoundingClientRect(); to = { map: q.id, x: Math.min(q.w - 1, Math.floor((e.clientX - b.left) / c)), y: Math.min(q.h - 1, Math.floor((e.clientY - b.top) / c)) }; paint(); };
  dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: 'Where to?' }), pick, el('p', { textContent: 'Tap the square to arrive on.' }), box, el('div', { className: 'end' }, el('button', { className: 'soft', textContent: 'Cancel', onclick: close }), ok)));
  dlg.showModal(); paint(); if (to) box.scrollTop = to.y * c - 120;
}
function addMap(q: GameMap) { const list = p.maps; did({ undo: () => { p.maps = list; }, redo: () => { p.maps = [...list, q]; } }); p.maps = [...list, q]; }
/** A door that goes nowhere yet gets a furnished-enough room, with an exit that leads back to it. */
function makeRoom(ev: GameEvent, step: Step) {
  const home = m, w = 11, h = 9, room = newMap(nextId(p.maps), ev.name && ev.name !== 'Door' ? ev.name.replace(/ door$/i, '') : `Room ${p.maps.length}`, w, h, 'room', p.tilesets), out = outside(ev);
  room.events.push(newEvent(1, 'Way out', w >> 1, h - 1, { trigger: 'touch', steps: [{ do: 'go', to: { map: home.id, x: out[0], y: out[1] }, dir: 'down' }] }));
  together(() => { addMap(room); edit(() => { step.to = { map: room.id, x: w >> 1, y: h - 2 }; step.dir = 'up'; }); });
  open(room); say(`${room.name} is ready, and its mat leads back out. Undo removes it.`);
}
/** The square to come back to: below the door if that is free, otherwise beside it. */
function outside(ev: GameEvent): [number, number] { const flags = flagSets(p); return ([[0, 1], [0, -1], [-1, 0], [1, 0]] as const).map(([a, b]) => [ev.x + a, ev.y + b] as [number, number]).find(([x, y]) => !isSolid(m, flags, x, y)) ?? [ev.x, ev.y]; }
function wayBack(ev: GameEvent, to: Spot) {
  const q = p.maps.find(o => o.id === to.map)!, [x, y] = outside(ev);
  // The exit goes next to where the player arrives, so they don't step straight back out.
  const flags = flagSets(p), spot = ([[0, 1], [0, -1], [-1, 0], [1, 0]] as const).map(([a, b]) => [to.x + a, to.y + b]).find(([a, b]) => a >= 0 && b >= 0 && a < q.w && b < q.h && !isSolid(q, flags, a, b) && !q.events.some(e => e.x === a && e.y === b)); if (!spot) { say('There is no free square next to that spot.'); return; }
  edit(() => { q.events.push(newEvent(nextId(q.events), 'Way back', spot[0], spot[1], { trigger: 'touch', steps: [{ do: 'go', to: { map: m.id, x, y }, dir: '' }] })); });
  drawPerson(); say(`Added a way back in ${q.name}. Open that map to move it.`);
}

// ---- Add a tileset ------------------------------------------------------------------------------
const close = () => dlg.close();
async function importImage(file: File) {
  let url: string, img: HTMLImageElement;
  try { url = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(file); }); img = await loadImage(url); }
  catch { say('That file could not be opened as an image.'); return; }
  const w = img.naturalWidth, h = img.naturalHeight;
  if (w > 8192 || h > 8192) { say('That image is over 8192 pixels on one side. Split it into smaller sheets first.'); return; }
  const cv = el('canvas', { width: w, height: h }), cx = cv.getContext('2d', { willReadFrequently: true })!; cx.drawImage(img, 0, 0);
  const px = cx.getImageData(0, 0, w, h) as Pixels, found = detect(px, file.name);
  let g: Grid = { ...found.guesses[0] };
  const shot = el('canvas'), info = el('p'), warn = el('p', { className: 'help', style: 'margin:0' });
  const nums = (['tw', 'gap', 'margin'] as const).map(k => el('input', { id: 'g' + k, type: 'number', min: k === 'tw' ? '4' : '0', max: k === 'tw' ? '512' : '64', inputMode: 'numeric', oninput(this: HTMLInputElement) { const v = Math.floor(+this.value); if (v >= +this.min && v <= +this.max) { g = { ...g, [k]: v }; if (k === 'tw') g.th = v; show(false); } } }));
  const buttons = found.guesses.map(q => {
    const c = el('canvas', { width: 96, height: 96 }), x = c.getContext('2d')!; x.imageSmoothingEnabled = q.tw > 32;
    // Show the busiest 3 by 3 block so a wrong size is easy to spot.
    const n = tileCount(q, w, h); let best = [0, 0], most = -1;
    for (let r = 0; r <= Math.max(0, n.rows - 3); r += Math.max(1, n.rows >> 4)) for (let k = 0; k <= Math.max(0, n.cols - 3); k += Math.max(1, n.cols >> 4)) { let v = 0; for (let j = 1; j < 12; j++) for (let i = 1; i < 12; i++) { const a = (Math.min(h - 1, q.margin + r * (q.th + q.gap) + Math.floor(j * q.th / 4)) * w + Math.min(w - 1, q.margin + k * (q.tw + q.gap) + Math.floor(i * q.tw / 4))) * 4; if (px.data[a + 3] > 200) v += 1 + Math.abs(px.data[a] - px.data[a - 4]) / 64; } if (v > most) { most = v; best = [k, r]; } }
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) x.drawImage(cv, q.margin + (best[0] + i) * (q.tw + q.gap), q.margin + (best[1] + j) * (q.th + q.gap), q.tw, q.th, i * 33, j * 33, 30, 30);
    return el('button', { type: 'button', onclick: () => { g = { ...q }; show(true); } }, c, `${q.tw} px${q.gap ? `, ${q.gap} px gaps` : found.guesses.some(o => o !== q && o.tw === q.tw) ? ', no gaps' : ''}`);
  });
  function show(setInputs: boolean) {
    const n = tileCount(g, w, h), z = Math.max(1, Math.min(4, Math.floor(660 / w)));
    shot.width = w * z; shot.height = h * z; const s = shot.getContext('2d')!; s.imageSmoothingEnabled = false; s.drawImage(cv, 0, 0, w * z, h * z);
    s.fillStyle = 'rgba(255,0,110,.75)';
    for (let c = 0; c < n.cols; c++) { const x = g.margin + c * (g.tw + g.gap); s.fillRect(x * z, 0, 1, h * z); s.fillRect((x + g.tw) * z - 1, 0, 1, h * z); }
    for (let r = 0; r < n.rows; r++) { const y = g.margin + r * (g.th + g.gap); s.fillRect(0, y * z, w * z, 1); s.fillRect(0, (y + g.th) * z - 1, w * z, 1); }
    info.textContent = `${n.cols} by ${n.rows} tiles, ${g.tw} pixels each${g.gap ? `, with ${g.gap}-pixel gaps` : ''}.`;
    const others = [...new Set(p.tilesets.map(t => t.tw))].filter(t => t !== g.tw && t % g.tw && g.tw % t);
    warn.textContent = others.length ? `Your map already uses ${others.join(' and ')}-pixel tiles. These will be scaled to match, and the pixels may look uneven side by side.` : ''; warn.hidden = !others.length;
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(found.guesses[i].tw === g.tw && found.guesses[i].gap === g.gap)));
    if (setInputs) (['tw', 'gap', 'margin'] as const).forEach((k, i) => { nums[i].value = String(g[k]); });
    addBtn.disabled = n.cols * n.rows < 1 || n.cols * n.rows > 65000;
  }
  const addBtn = el('button', { className: 'go', textContent: 'Add tileset', onclick: async () => {
    const n = tileCount(g, w, h), id = Math.max(...p.tilesets.map(t => t.id)) + 1;
    const t: Tileset = { id, name: file.name.replace(/\.[^.]+$/, '').slice(0, 40), image: url, tw: g.tw, th: g.th, margin: g.margin, gap: g.gap, cols: n.cols, rows: n.rows, solid: guessSolid(px, g), over: [], objects: findObjects(px, g) };
    await art.add(t); const found = edgeFinder(px, g).all().map((f, i) => joinSet(id + 1 + i, `${t.name.slice(0, 14)} ${i + 1}`, t, { from: id, ...f }));
    edit(() => { p.tilesets.push(t, ...found); }); art.joins(p); view.refresh(); current = id; stamp = firstTile();
    close(); setTool('paint'); drawAll(); say(`${t.name} is ready to paint with.${t.solid.length ? ' Check Edit walls, because walls are only a first guess.' : ''}${found.length ? ` ${found.length} ${found.length === 1 ? 'set' : 'sets'} of edges should join up.` : ''}`);
  } });
  dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: found.sure ? 'Tileset ready' : 'Which one looks right?' }),
    el('p', { textContent: found.sure ? 'The lines should sit exactly between the tiles.' : 'This image could be cut more than one way. Pick the preview where each square holds one whole tile.' }),
    ...(buttons.length > 1 ? [el('div', { className: 'guesses' }, ...buttons)] : []), el('div', { className: 'preview' }, shot), info, warn,
    el('details', {}, el('summary', { textContent: 'Set it by hand' }), el('div', { className: 'row' }, el('label', {}, 'Tile size', nums[0]), el('label', {}, 'Gap', nums[1]), el('label', {}, 'Outer edge', nums[2]))),
    el('div', { className: 'end' }, el('button', { className: 'soft', textContent: 'Cancel', onclick: close }), addBtn)));
  show(true); dlg.showModal();
}
const takeFile = (f?: File | null) => { if (!f) return; if (f.type.startsWith('image/')) importImage(f); else if (f.name.endsWith('.json')) openFile(f); else say('Drop a tileset image or a project file.'); };
$<HTMLInputElement>('file').onchange = function () { const i = this as HTMLInputElement; takeFile(i.files?.[0]); i.value = ''; };
$('add').onclick = () => $('file').click();
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); if (!game) takeFile(e.dataTransfer?.files[0]); });
addEventListener('paste', e => { const f = [...e.clipboardData?.files ?? []].find(x => x.type.startsWith('image/')); if (f && !game) importImage(f); });

// ---- Project ------------------------------------------------------------------------------------
async function openFile(f: File) { try { await use(load(await f.text())); close(); say(`Opened ${p.name}.`); } catch (e) { close(); say((e as Error).message.includes('JSON') ? 'That is not a project file.' : (e as Error).message); } }
$<HTMLInputElement>('open').onchange = function () { const i = this as HTMLInputElement; if (i.files?.[0]) openFile(i.files[0]); i.value = ''; };
async function saveFile() {
  const filename = (p.name.replace(/[^\w -]+/g, '').trim() || 'project') + '.json', data = save(p), c = (window as unknown as { claude?: { use(n: string): Promise<{ save(o: object): Promise<void> } | null> } }).claude;
  try {
    if (c) { const d = await c.use('downloads'); if (!d) { say('Saving to a file is not available in this view. Your work is still kept in this browser.'); return; } await d.save({ filename, data }); }
    else { const a = el('a', { href: URL.createObjectURL(new Blob([data], { type: 'application/json' })), download: filename }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
    say('Saved.');
  } catch { say('The file was not saved.'); }
}
function resize(w: number, h: number) {
  const q = m, grab = () => ({ w: q.w, h: q.h, ...Object.fromEntries(LAYERS.map(l => [l, q[l]])) as Record<Layer, Uint32Array> }), old = grab(), fresh = newMap(0, '', w, h, q.ground.some((v, i) => i < 400 && setOf(v) === 1 && tileOf(v) < 3) ? 'grass' : 'empty', p.tilesets);
  for (const l of LAYERS) for (let y = 0; y < Math.min(h, q.h); y++) fresh[l].set(q[l].subarray(y * q.w, y * q.w + Math.min(w, q.w)), y * w);
  const next = { w, h, ...Object.fromEntries(LAYERS.map(l => [l, fresh[l]])) as Record<Layer, Uint32Array> }, on = () => [...q.events, ...(p.hero.map === q.id ? [p.hero] : [])], was = on().map(c => ['id' in c ? c.id : -1, c.x, c.y]);
  const put = (s: typeof old, back: boolean) => { Object.assign(q, s); for (const c of on()) { const o = was.find(e => e[0] === ('id' in c ? c.id : -1)); if (back && o) [, c.x, c.y] = o; else { c.x = Math.min(c.x, w - 1); c.y = Math.min(c.y, h - 1); } } view.refresh(); clampCam(); };
  put(next, false); did({ undo: () => put(old, true), redo: () => put(next, false) });
}
function removeMap(q: GameMap) {
  const list = p.maps, rest = list.filter(o => o !== q); if (q.id === p.hero.map) { say('The game starts on this map. Choose Start here on another map first.'); close(); return; }
  if (m === q) open(rest[0]); did({ undo: () => { p.maps = list; }, redo: () => { p.maps = rest; }, on: rest[0].id }); p.maps = rest;
}
const size = (id: string, v: number) => el('input', { id, type: 'number', min: '5', max: '500', value: String(v), inputMode: 'numeric' });
const sized = (w: HTMLInputElement, h: HTMLInputElement, err: HTMLElement) => { const a = Math.floor(+w.value), b = Math.floor(+h.value); err.hidden = a >= 5 && a <= 500 && b >= 5 && b <= 500; return err.hidden ? [a, b] : null; };
const sizeError = () => el('p', { className: 'bad', hidden: true, textContent: 'Use a size from 5 to 500.' });
$('project').onclick = () => { projectSheet(); dlg.showModal(); };
const plugins = pluginScreens({
  p: () => p, art, dlg, people: art.people, say, play: () => play(), back: projectSheet, close,
  set(list, merge = '') {
    const was = p.plugins, set = (l: typeof list) => { p.plugins = l; syncSteps(p); if (chosen) drawPerson(); }, last = past[past.length - 1] as Change & { merge?: string; next?: typeof list };
    set(list); if (merge && last?.merge === merge && !future.length) { last.next = list; changed(); return; }
    const c = { merge, next: list, undo: () => set(was), redo: () => set(c.next) }; did(c);
  },
});
const variables = variableScreens({ p: () => p, dlg, edit, back: projectSheet, goTo(q, ev) { close(); show(q.id); setTool('people'); choose(ev); cam = { x: Math.round((ev.x + .5) * cell - map.width / 2), y: Math.round((ev.y + .5) * cell - map.height / 2) }; clampCam(); dirty = true; } });
/** Maps first, because that is what this is opened for most. */
function projectSheet() {
  const list = el('div', { className: 'maps' }, ...p.maps.map(q => el('div', { className: 'answer' },
    el('button', { type: 'button', className: 'soft', 'aria-current': q === m, onclick: () => { close(); open(q); } }, el('b', { textContent: q.name }), el('span', { textContent: `${q.w} by ${q.h}${q.id === p.hero.map ? ', the game starts here' : ''}` })),
    iconButton(`Edit ${q.name}`, 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', () => { open(q); mapSheet(); }))));
  const name = el('input', { id: 'prname', value: p.name, maxLength: 60, oninput: () => edit(() => { p.name = name.value || 'My RPG'; }, 'project') });
  let sure = false;
  const vars = known(p);
  dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: 'Maps' }), list, el('button', { className: 'soft', textContent: 'New map', onclick: newMapSheet }),
    el('h2', { textContent: 'Items' }), el('p', { className: 'help flat', textContent: p.items.length ? `${p.items.slice(0, 6).map(i => i.name).join(', ')}${p.items.length > 6 ? ` and ${p.items.length - 6} more` : ''}. What the player starts with is in the Events tool, on the player.` : 'Potions, swords, keys and anything else the player can carry.' }), el('button', { className: 'soft', textContent: 'Edit items', onclick: items.list }),
    el('h2', { textContent: 'Monsters and battles' }), el('p', { className: 'help flat', textContent: p.monsters.length ? `${p.monsters.slice(0, 6).map(q => q.name).join(', ')}${p.monsters.length > 6 ? ` and ${p.monsters.length - 6} more` : ''}.` : 'What the player can fight, and what everyone can do in a fight.' }), el('div', { className: 'row' }, el('button', { className: 'soft', textContent: 'Edit monsters', onclick: monsters.list }), el('button', { className: 'soft', textContent: 'Edit skills', onclick: monsters.skills })),
    el('h2', { textContent: 'Plugins' }), ...(p.plugins.length || plugins.busy() ? [el('div', { className: 'maps' }, ...plugins.list())] : [el('p', { className: 'help flat', textContent: 'Tell Claude what your game should do, like weather, fishing or a pet, and it writes that for you.' })]), el('button', { className: 'soft', textContent: 'New plugin', onclick: plugins.fresh }),
    el('h2', { textContent: 'Variables' }), el('p', { className: 'help flat', textContent: vars.length ? `${vars.slice(0, 6).map(v => v.name).join(', ')}${vars.length > 6 ? ` and ${vars.length - 6} more` : ''}.` : 'Numbers and switches the game remembers, like coins or whether a door is open.' }), el('button', { className: 'soft', textContent: 'Edit variables', onclick: variables.list }),
    el('h2', { textContent: 'Project' }), el('label', {}, 'Name', name),
    el('div', { className: 'row' }, el('button', { className: 'soft', textContent: 'Save to file', onclick: saveFile }), el('button', { className: 'soft', textContent: 'Open file', onclick: () => $('open').click() }),
      ...([['New project', () => blankProject(30, 24)], ['Load sample village', sampleProject]] as [string, () => Project][]).map(([t, make]) => el('button', { className: 'soft', textContent: t, onclick(this: HTMLButtonElement) { if (!sure) { sure = true; this.textContent = 'Replace this project?'; this.onclick = () => { use(make()); close(); }; } } }))),
    el('p', { className: 'help flat', textContent: 'Your work is kept in this browser as you go. Save to file to keep a copy or move it to another device.' }),
    el('div', { className: 'end' }, el('button', { className: 'go', textContent: 'Done', onclick: close }))));
}
function mapSheet() {
  const name = el('input', { id: 'mname', value: m.name, maxLength: 40, oninput: () => { edit(() => { m.name = name.value || 'Map'; }, 'map' + m.id); $('title').textContent = m.name; } }), w = size('mw', m.w), h = size('mh', m.h), err = sizeError(), q = m;
  dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: 'This map' }), el('label', {}, 'Name', name),
    el('div', { className: 'row' }, el('label', {}, 'Width', w), el('label', {}, 'Height', h), el('button', { className: 'soft', textContent: 'Resize', onclick: () => { const s = sized(w, h, err); if (s) { resize(s[0], s[1]); close(); } } })), err, monsters.wild(q),
    el('div', { className: 'end' }, el('button', { className: 'soft', textContent: 'Copy map', onclick: () => { const c = { ...structuredClone(q), id: nextId(p.maps), name: q.name + ' copy' }; addMap(c); close(); open(c); } }),
      ...(p.maps.length > 1 ? [el('button', { className: 'soft bad', textContent: 'Delete map', onclick: () => { close(); removeMap(q); if (p.maps.includes(q)) return; say(`${q.name} is gone. Undo brings it back.`); } })] : []), el('button', { className: 'go', textContent: 'Done', onclick: close }))));
}
function newMapSheet() {
  const name = el('input', { id: 'mname', value: `Map ${p.maps.length + 1}`, maxLength: 40 }), w = size('mw', 30), h = size('mh', 24), err = sizeError(); let kind: Kind = 'grass';
  const has = p.tilesets.some(t => t.id === 1 && t.image === 'starter'), kinds: [Kind, string, number, number][] = [['grass', 'Outside', 30, 24], ['room', 'Room', 11, 9], ['cave', 'Cave', 24, 20], ['empty', 'Empty', 30, 24]];
  const row = el('div', { className: 'chips' }, ...kinds.filter(k => has || k[0] === 'empty').map(([k, t, a, b]) => el('button', { type: 'button', className: 'chip', 'aria-pressed': k === kind, textContent: t, onclick(this: HTMLElement) { kind = k; for (const c of row.children) c.setAttribute('aria-pressed', String(c === this)); w.value = String(a); h.value = String(b); } })));
  if (!has) kind = 'empty';
  dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: 'New map' }), el('label', {}, 'Name', name), row, el('div', { className: 'row' }, el('label', {}, 'Width', w), el('label', {}, 'Height', h)), err,
    el('div', { className: 'end' }, el('button', { className: 'soft', textContent: 'Back', onclick: projectSheet }), el('button', { className: 'go', textContent: 'Add map', onclick: () => { const s = sized(w, h, err); if (!s) return; const q = newMap(nextId(p.maps), name.value || 'Map', s[0], s[1], kind, p.tilesets); addMap(q); close(); open(q); } }))));
}
dlg.addEventListener('click', e => { if (e.target === dlg) close(); });

// ---- Settings and updates -----------------------------------------------------------------------
interface Place { project: string; map: number; x: number; y: number; cell: number; saved: Saved | null }
const update = updater({
  save: () => { finishStroke(); return flush(); }, playing: () => !!game, history: () => settingsSheet(dlg, update, close, 'history'),
  state: (): Place | null => p ? { project: p.key, map: m.id, ...cam, cell, saved: game?.snapshot() ?? null } : null,
});
$('settings').onclick = () => settingsSheet(dlg, update, close);
/** Puts the person back where a refresh found them. */
function comeBack(d: unknown) {
  const s = d as Place | null; if (!s || s.project !== p.key || !p.maps.some(q => q.id === s.map)) return;
  show(s.map); if ([s.x, s.y, s.cell].every(Number.isFinite)) { cam = { x: s.x, y: s.y }; cell = clampCell(s.cell); clampCam(); dirty = true; }
  if (s.saved && p.maps.some(q => q.id === s.saved!.map)) play({ map: s.saved.map, x: s.saved.x, y: s.saved.y, dir: s.saved.dir, saved: s.saved });
}

// ---- Play ---------------------------------------------------------------------------------------
let typing = 0, full = '';
function speech(s: { name: string; text: string } | null) {
  const box = $('speech'), out = box.querySelector('p')!; clearInterval(typing); box.hidden = !s; if (!s) return;
  box.querySelector('strong')!.textContent = s.name; full = s.text; let n = 0; box.classList.remove('done'); out.textContent = '';
  const quick = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tick = () => { n = quick ? full.length : n + 1; out.textContent = full.slice(0, n); if (n >= full.length) { clearInterval(typing); box.classList.add('done'); } };
  tick(); typing = window.setInterval(tick, 24);
}
function typed() { const box = $('speech'); if (box.classList.contains('done')) return true; clearInterval(typing); box.querySelector('p')!.textContent = full; box.classList.add('done'); return false; }
const debug = debugPanel($('debug'), () => game);
function choice(c: Choice | null) {
  const box = $('choices'); if (!c) { box.hidden = true; box.replaceChildren(); return; }
  const text = el('p', { textContent: c.text }); box.hidden = false;
  box.replaceChildren(...(c.text ? [text] : []), ...c.options.map((o, i) => el('button', { type: 'button', textContent: o, className: i === c.at ? 'at' : '', onclick: () => game?.pick(i) })));
}
function play(start?: Start) {
  finishStroke(); flush(); $('game').hidden = false; game = new Game(p, art, $<HTMLCanvasElement>('screen'), { say: speech, typed, battle: b => { hint(''); fight.show(b); }, shop: v => { hint(''); shop.show(v); }, choose: choice, sound, hint, buttons, fault: (id, why) => { broke = `${plugins.broke(id, why)} broke and was switched off. Open Plugins to have it fixed.`; hint(broke); } }, start); (document.activeElement as HTMLElement)?.blur();
  (window as unknown as { game: Game }).game = game; debug.start();
}
/** Starts on the free square nearest the middle of what is on screen, so a far corner can be tried without walking there. */
function playHere() {
  const cx = Math.floor((cam.x + map.width / 2) / cell), cy = Math.floor((cam.y + map.height / 2) / cell), flags = flagSets(p); let best: [number, number] | null = null, far = 1e9;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) { const d = Math.hypot(x - cx, y - cy); if (d < far && !isSolid(m, flags, x, y) && !m.events.some(e => e.x === x && e.y === y)) { far = d; best = [x, y]; } }
  if (best) play({ map: m.id, x: best[0], y: best[1] }); else say('There is no free square to stand on here.');
}
let broke = '', hinting = 0;
function hint(s: string) { const h = $('note'); h.textContent = s; h.hidden = !s; clearTimeout(hinting); if (s) hinting = window.setTimeout(() => { h.hidden = true; }, 2200 + s.length * 45); }
/** Buttons that plugins add, beside Talk. */
function buttons(list: { plugin: number; id: string; label: string }[]) {
  $('extra').replaceChildren(...list.map(b => { const k = el('button', { type: 'button', textContent: b.label, tabIndex: -1 }), up = () => game?.button(b.plugin, b.id, false); k.onpointerdown = e => { e.preventDefault(); k.setPointerCapture(e.pointerId); game?.button(b.plugin, b.id, true); }; k.onpointerup = k.onpointercancel = up; return k; }));
}
const face = (look: number) => { const c = el('canvas', { width: 16, height: 24, className: 'face', 'aria-hidden': 'true' }); c.getContext('2d')!.drawImage(art.people, 16, Math.min(look, art.people.height / 24 - 1) * 24, 16, 24, 0, 0, 16, 24); return c; };
const fight = fightScreen({
  root: $('battle'), icon: itemIcon, face, sound, pic: q => art.pic(q), saves: () => Promise.all([0, 1, 2].map(n => store.getGame<Saved>(p.key, n))), load: s => loadGame(s), restart: () => { stopPlay(); play(); },
});
/** A fight on its own, and then back to where it was asked for. */
let trying: (() => void) | null = null;
function tryFight(foes: number[]) {
  const back = foes[0]; close(); play(); const g = game!; g.trial({ id: -1, name: 'Try a fight', look: -1, x: 0, y: 0, dir: 'down', wander: false, trigger: 'act', when: [], steps: [{ do: 'battle', foes, run: true, lose: 'on', win: [], lost: [] }] });
  trying = () => { projectSheet(); monsters.detail(back, monsters.list); dlg.showModal(); }; const seen = window.setInterval(() => { if (game !== g) { clearInterval(seen); return; } if (!g.current && !g.fighting) { clearInterval(seen); stopPlay(); } }, 100);
}
const shop = shopScreen({ root: $('shop'), icon: itemIcon, face, sound, closed: () => { (document.activeElement as HTMLElement)?.blur(); } });
const menu = gameMenu({
  root: $('menu'), game: () => game, icon: itemIcon, face, sound, closed: () => { (document.activeElement as HTMLElement)?.blur(); },
  saves: () => Promise.all([0, 1, 2].map(n => store.getGame<Saved>(p.key, n))), save: (n, s) => store.putGame(p.key, n, s),
  load: s => loadGame(s),
});
function loadGame(s: Saved) { const known = p.maps.some(q => q.id === s.map); stopPlay(); play(known ? { map: s.map, x: s.x, y: s.y, dir: s.dir, saved: s } : { map: p.hero.map, x: p.hero.x, y: p.hero.y, saved: s }); if (!known) hint('That map is gone, so you are back at the start.'); }
const openMenu = () => { if (game && !menu.show()) hint('The menu opens once this is over.'); };
$('menuBtn').onclick = openMenu;
function stopPlay() { menu.close(); fight.close(); shop.close(); game?.stop(); game = null; speech(null); hint(''); buttons([]); if (broke) say(broke); broke = ''; choice(null); debug.stop(); $('game').hidden = true; dirty = true; update.offer(); const back = trying; trying = null; back?.(); }
$('here').onclick = playHere;
$('play').onclick = () => play(); $('stop').onclick = stopPlay;
$('talk').onpointerdown = e => { e.preventDefault(); game?.act(); };
$('speech').onclick = () => game?.act();
const pad = $('pad'); let thumb: string | null = null;
const steer = (e: PointerEvent) => { const b = pad.getBoundingClientRect(), x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2, d = Math.hypot(x, y) < 14 ? null : Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down'; if (d === thumb) return; if (thumb) game?.release(thumb as never); if (d) game?.press(d as never); thumb = d; for (const k of pad.children) k.classList.toggle('on', (k as HTMLElement).dataset.d === d); };
pad.addEventListener('pointerdown', e => { pad.setPointerCapture(e.pointerId); steer(e); }); pad.addEventListener('pointermove', e => { if (pad.hasPointerCapture(e.pointerId)) steer(e); });
for (const n of ['pointerup', 'pointercancel']) pad.addEventListener(n, () => { if (thumb) game?.release(thumb as never); thumb = null; for (const k of pad.children) k.classList.remove('on'); });
$('game').addEventListener('contextmenu', e => e.preventDefault());

// ---- Wiring -------------------------------------------------------------------------------------
$('layer').append(...(['auto', ...LAYERS] as const).map(l => el('option', { value: l, textContent: LAYER_NAMES[l] })));
$<HTMLSelectElement>('layer').onchange = e => { wanted = (e.target as HTMLSelectElement).value as Layer | 'auto'; view.focus = wanted === 'auto' ? null : wanted; view.refresh(); dirty = true; };
$('settings').innerHTML = icon('M4 7h9M17 7h3M15 5a2 2 0 100 4 2 2 0 000-4M4 17h3M11 17h9M9 15a2 2 0 100 4 2 2 0 000-4');
$('undo').innerHTML = icon('M9 7L4 12l5 5M4 12h11a5 5 0 010 10h-2'); $('redo').innerHTML = icon('M15 7l5 5-5 5M20 12H9a5 5 0 000 10h2');
$('undo').onclick = () => step(past, future, 'undo'); $('redo').onclick = () => step(future, past, 'redo');
$('tools').append(...TOOLS.map(([t, name, d]) => { const b = el('button', { 'data-t': t, onclick: () => setTool(t) }); b.innerHTML = icon(d); b.append(name); return b; }));
$<HTMLSelectElement>('sets').onchange = e => { current = +(e.target as HTMLSelectElement).value; stamp = firstTile(); drawPal(); };
const toggle = (id: string, fn: (on: boolean) => void) => { $(id).onclick = () => { const on = $(id).getAttribute('aria-pressed') !== 'true'; $(id).setAttribute('aria-pressed', String(on)); fn(on); }; };
toggle('whole', on => { wholeObjects = on; }); toggle('walls', on => { editWalls = on; $('wallsHelp').hidden = !on; drawPal(); });
$('zin').onclick = () => zoomAt(1.3, map.width / 2, map.height / 2); $('zout').onclick = () => zoomAt(1 / 1.3, map.width / 2, map.height / 2);
const writing = (e: Event) => /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName ?? '');
addEventListener('keydown', e => {
  if (game) { if (fight.open) { fight.key(e); return; } if (shop.open) { shop.key(e); return; } if (menu.open) { menu.key(e); return; } if ((e.key === 'Escape' || e.code === 'KeyX' && !e.ctrlKey && !e.metaKey && !e.altKey) && !e.repeat && !writing(e)) { e.preventDefault(); openMenu(); } return; }
  if (dlg.open || writing(e)) return;
  if (e.ctrlKey || e.metaKey) { const k = e.key.toLowerCase(); if (k === 'z') { e.preventDefault(); e.shiftKey ? step(future, past, 'redo') : step(past, future, 'undo'); } if (k === 'y') { e.preventDefault(); step(future, past, 'redo'); } if (k === 's') { e.preventDefault(); saveFile(); } return; }
  if (e.code === 'Space' && !(e.target as HTMLElement).closest?.('button')) { space = true; e.preventDefault(); }
  const t = ({ v: 'move', b: 'paint', r: 'box', g: 'fill', e: 'erase', c: 'copy', t: 'people' } as Record<string, Tool>)[e.key]; if (t) setTool(t);
});
addEventListener('keyup', e => { if (e.code === 'Space') space = false; });
const ro = new ResizeObserver(() => { if (p) { clampCam(); drawPal(); dirty = true; } }); ro.observe(map); ro.observe($('palWrap'));

(async () => {
  let start: Project | null = null; const kept = update.kept();
  try { const s = await store.get(); if (s) start = load(s); } catch { /* unreadable copy: fall back to the sample */ }
  try { await use(start ?? sampleProject()); } catch { await use(sampleProject()); }
  setTool('paint'); comeBack(await kept); drawMap(); update.start(!!start); document.fonts?.ready.then(() => { dirty = true; });
})();
Object.assign(window, { debug: { get p() { return p; }, get m() { return m; }, open: (id: number) => show(id), sample: sampleProject, art, get cell() { return cell; }, get cam() { return cam; }, use, blankProject, redraw: () => { dirty = true; } } });
