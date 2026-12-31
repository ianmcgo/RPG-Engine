import { Move, tidyMoves } from './moves';
import type { Step, Cond } from './steps';
import type { Plugin } from './plugins';
import { Friend, tidyFriends } from './party';
import { Item, Kit, Spot, tidyItems, tidyKit, tidySpots } from './items';
import { Title, tidyTitle } from './title';
import { MenuRules, tidyRules } from './rules';
import { Colors, tidyColors } from './colors';
import { Bag, tidyBag } from './bag';
import { Clip, Score, tidyClips, tidyScore } from './music';
import { Film, tidyFilms } from './films';
import { Pic, tidyPics } from './pics';
import { Variable, tidyVars } from './variables';
import { Effect, tidyEffects } from './effects';
import { Job, tidyClasses } from './classes';
import { Monster, Skill, Wild, tidyMonsters, tidySkills, tidyWild } from './foes';

/** The project format. The editor and Claude write it; the engine only reads it. Bump VERSION and extend `load` when it changes. */
export const VERSION = 3;

/** Where a set of joining edges is cut from: `3x3` block, RPG Maker style `2x3` block, a `row` of left, middle, right, single, a `fall`: two tiles side by side for a waterfall of any width, or a `2x2` block: an RPG Maker roof or wall of any width and height. */
export interface Join {
  from: number; kind: '3x3' | '2x3' | 'row' | 'fall' | '2x2'; c: number; r: number;
  /** Tile numbers whose north-west, north-east, south-west and south-east corner is missing */
  inner?: number[];
  /** Other tiles of the same stuff, which it runs into without an edge */
  same?: number[];
  /** Things that float on it, such as lily pads: painting one also puts this underneath */
  on?: number[];
}
export interface Tileset {
  id: number; name: string;
  /** data: URL, `starter` for the built-in art, or `join` for edges put together from another tileset */
  image: string;
  /** The starter tiles with changed pixels, as a data: URL of the whole sheet. Only what differs from the usual ones is used. */
  drawn?: string;
  tw: number; th: number; margin: number; gap: number; cols: number; rows: number;
  /** Tile numbers that stop the player */
  solid: number[];
  /** Tile numbers drawn in front of characters, such as treetops */
  over: number[];
  /** Tiles with a side that cannot be crossed, as [tile number, sides]. See `leaving` and `entering` for the sides. */
  sides?: [number, number][];
  /** Groups picked together, as [col, row, width, height] */
  objects: number[][];
  /** Tiles that move, like water */
  moves?: Move[];
  join?: Join;
}
export type Dir = 'down' | 'left' | 'right' | 'up';
/** `act`: the player presses Talk. `touch`: the player steps on it. `start`: by itself, once its conditions are met. */
export type Trigger = 'act' | 'touch' | 'start';
export interface GameEvent {
  id: number; name: string;
  /** Character number, or -1 for nothing. From BEAST up it is a monster, and from OWN up a picture of the person's own. */
  look: number;
  /** A map cell value to show instead of a character */
  tile?: number;
  x: number; y: number; dir: Dir; wander: boolean; trigger: Trigger;
  /** It is only there while all of these are true */
  when: Cond[];
  steps: Step[];
}
export const LAYERS = ['ground', 'detail', 'object', 'above'] as const;
export type Layer = typeof LAYERS[number];
export interface GameMap { id: number; name: string; w: number; h: number; ground: Uint32Array; detail: Uint32Array; object: Uint32Array; above: Uint32Array; events: GameEvent[]; /** A song, '' for silence, or nothing to leave on what was playing */ music?: string; /** Monsters that turn up while walking here */ wild?: Wild; /** 1 on the squares where they turn up. With none marked they turn up everywhere. */ zone: Uint32Array; /** The menu can save here, when only some maps allow it */ saves?: true }
export interface Hero { name: string; look: number; /** Another picture for menus and fights */ face?: number; map: number; x: number; y: number; dir: Dir; kit: Kit }
export interface Project {
  name: string; hero: Hero; maps: GameMap[]; tilesets: Tileset[]; plugins: Plugin[]; items: Item[]; /** Where equipment is worn, in the order of the menu */ spots: Spot[]; monsters: Monster[]; skills: Skill[]; vars: Variable[];
  title: Title; menu: MenuRules;
  /** What can come over someone in a fight */
  effects: Effect[]; /** From before there were effects */ sober?: true;
  /** What people can be, like Warrior or Mage */
  classes: Job[]; /** Set by `load` for a file from before there were classes. Never saved. */ plain?: true;
  music: Score; /** Sounds and music the person added */ clips: Clip[]; /** GIFs and videos the person added */ films: Film[]; /** Pictures the person added, for people, items and things on maps */ pics: Pic[];
  /** Who can join the player */
  friends: Friend[];
  /** False when the party stays out of sight on maps */
  trail?: boolean;
  /** The player can walk diagonally */
  eight?: true;
  /** Text boxes and menus in colors other than the usual */
  colors?: Colors;
  /** How much the party can carry. Left out, there is no limit. */
  bag?: Bag;
  /** False when monsters stay as they are however many people fight them */
  grows?: boolean;
  /** Keeps the saved games of one project apart from those of another */
  key: string;
  /** Set by `load` for a file from before there were items. Never saved. */
  bare?: boolean;
  /** Set by `load` for a file from before there was music. Never saved. */
  mute?: boolean;
  /** Set by `load` for a file from before there were monsters. Never saved. */
  tame?: boolean;
  /** Set by `load` for a file from before version 3, whose edges may have been placed by hand. Never saved. */
  old?: boolean;
}

/** A map cell packs tileset id and tile number. 0 is empty. */
export const pack = (set: number, tile: number) => set * 65536 + tile + 1;
export const setOf = (v: number) => Math.floor(v / 65536);
export const tileOf = (v: number) => (v % 65536) - 1;

/** The way out of a square and the way into it are kept apart, so a ledge can be jumped off but not climbed. */
const SIDE: Record<Dir, number> = { up: 0, right: 1, down: 2, left: 3 };
/** The mark on a tile that cannot be left in this direction */
export const leaving = (d: Dir) => 1 << SIDE[d];
/** The mark on a tile that cannot be entered from this side */
export const entering = (side: Dir) => 16 << SIDE[side];
const tidySides = (list: unknown, count: number) => (Array.isArray(list) ? list : []).filter((q): q is [number, number] => Array.isArray(q) && Number.isInteger(q[0]) && q[0] >= 0 && q[0] < count && Number.isInteger(q[1]) && q[1] > 0 && q[1] < 256);

export interface Flags { solid: { has(n: number): boolean }; over: { has(n: number): boolean }; sides: { get(n: number): number | undefined } }
const every = { has: () => true }, none = { has: () => false };
/** Joined edges are walls when the tile they were cut from is one. */
export const flagSets = (p: Project) => new Map<number, Flags>(p.tilesets.map(t => {
  const src = t.join && p.tilesets.find(s => s.id === t.join!.from);
  if (!t.join || !src) return [t.id, { solid: new Set(t.solid), over: new Set(t.over), sides: new Map(t.sides) }];
  const { kind, c, r } = t.join, mid = (r + (kind === '3x3' || kind === '2x3' ? 1 : 0)) * src.cols + c + (kind === '3x3' || kind === 'row' ? 1 : 0);
  const side = src.sides?.find(q => q[0] === mid)?.[1];
  return [t.id, { solid: src.solid.includes(mid) ? every : none, over: src.over.includes(mid) ? every : none, sides: { get: () => side } }];
}));
export const isSolid = (m: GameMap, sets: Map<number, Flags>, x: number, y: number) => {
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return true;
  const i = y * m.w + x;
  // The top tile decides, so a bridge over water can be crossed. Tiles in front of characters never block.
  for (const v of [m.object[i], m.detail[i], m.ground[i]]) {
    if (!v) continue;
    const s = sets.get(setOf(v)); if (!s || s.over.has(tileOf(v))) continue;
    return s.solid.has(tileOf(v));
  }
  return false;
};
/** The closed sides of a square: those of the top tile, and of anything drawn in front of characters there. */
function sidesAt(m: GameMap, sets: Map<number, Flags>, x: number, y: number) {
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return 0;
  const i = y * m.w + x; let all = 0;
  for (const v of [m.object[i], m.detail[i], m.ground[i]]) {
    const s = v && sets.get(setOf(v)); if (!s) continue;
    all |= s.sides.get(tileOf(v)) ?? 0; if (!s.over.has(tileOf(v))) break;
  }
  return all;
}
const STEP: Record<Dir, [number, number, Dir]> = { up: [0, -1, 'down'], right: [1, 0, 'left'], down: [0, 1, 'up'], left: [-1, 0, 'right'] };
/** Whether a closed side lies between a square and the next one in this direction. Walls are up to `isSolid`. */
export const isShut = (m: GameMap, sets: Map<number, Flags>, x: number, y: number, d: Dir) => {
  const [dx, dy, back] = STEP[d]; return !!(sidesAt(m, sets, x, y) & leaving(d) || sidesAt(m, sets, x + dx, y + dy) & entering(back));
};

/** Each map row becomes one line of `tile*count` runs, so files stay small and Git can merge them. */
function rows(cells: Uint32Array, w: number, h: number): string[] {
  const out: string[] = [];
  for (let y = 0; y < h; y++) {
    const runs: string[] = [];
    for (let x = 0; x < w;) { const v = cells[y * w + x]; let n = 1; while (x + n < w && cells[y * w + x + n] === v) n++; runs.push(n > 1 ? `${v}*${n}` : `${v}`); x += n; }
    out.push(runs.join(' '));
  }
  return out;
}
function cells(lines: unknown, w: number, h: number): Uint32Array {
  const out = new Uint32Array(w * h);
  if (Array.isArray(lines)) lines.slice(0, h).forEach((line, y) => { let x = 0; for (const run of String(line).split(' ')) { const [v, n] = run.split('*').map(Number); for (let i = 0; i < (n || 1) && x < w; i++) out[y * w + x++] = v || 0; } });
  return out;
}
export const save = (p: Project) => JSON.stringify({
  version: VERSION, ...p, old: undefined, bare: undefined, tame: undefined, mute: undefined, sober: undefined, plain: undefined,
  // An empty layer is left out.
  maps: p.maps.map(m => ({ ...m, ...Object.fromEntries(LAYERS.map(l => [l, m[l].some(v => v) ? rows(m[l], m.w, m.h) : undefined])), zone: m.zone.some(v => v) ? rows(m.zone, m.w, m.h) : undefined })),
}, null, 1);

/** Version 1 had one map with `people` who held a list of dialogue boxes. */
function fromV1(d: Record<string, any>) {
  const { x, y, dir, name, look } = d.hero;
  return {
    name: d.name, tilesets: d.tilesets, hero: { name, look, map: 1, x, y, dir },
    maps: [{ id: 1, name: d.name, w: d.w, h: d.h, ground: d.ground, object: d.object, events: d.people.map((c: Record<string, any>) => ({ id: c.id, name: c.name, look: c.look, x: c.x, y: c.y, dir: c.dir, wander: c.wander, trigger: 'act', when: [], steps: c.lines.map((text: string) => ({ do: 'say', text })) })) }],
  };
}
export const newKey = () => Math.random().toString(36).slice(2, 12);
/** `files`: films and pictures that were kept apart from the text, by key. */
export function load(text: string, files?: Map<string, string>): Project {
  let d = JSON.parse(text); const old = d?.version < 3;
  const bad = () => new Error('This is not a project file.');
  if (!d || !Array.isArray(d.tilesets) || !d.hero) throw bad();
  if (d.version > VERSION) throw new Error('This project was saved by a newer version.');
  if (d.version === 1) { if (!Array.isArray(d.ground) || !Array.isArray(d.people)) throw bad(); d = fromV1(d); }
  const whole = (list: unknown) => files && Array.isArray(list) ? list.map((f: { data?: unknown }) => ({ ...f, data: files.get(String(f?.data).replace(/^kept:/, '')) ?? f?.data })) : list;
  if (!Array.isArray(d.maps) || !d.maps.length || d.maps.some((m: GameMap) => !(m.w > 0 && m.h > 0 && m.w <= 1000 && m.h <= 1000))) throw bad();
  const spots = tidySpots(d.spots);
  return {
    name: d.name, hero: { ...d.hero, kit: tidyKit(d.hero.kit) }, spots, items: tidyItems(d.items, spots), friends: tidyFriends(d.friends), classes: tidyClasses(d.classes), ...(d.classes ? {} : { plain: true as const }), effects: tidyEffects(d.effects), ...(d.effects ? {} : { sober: true as const }), ...(d.trail === false ? { trail: false } : {}), ...(d.grows === false ? { grows: false } : {}), ...(d.eight === true ? { eight: true as const } : {}), ...(tidyBag(d.bag) ? { bag: tidyBag(d.bag) } : {}), ...(tidyColors(d.colors) ? { colors: tidyColors(d.colors) } : {}), key: typeof d.key === 'string' && d.key ? d.key : newKey(), ...(d.items ? {} : { bare: true }), monsters: tidyMonsters(d.monsters), skills: tidySkills(d.skills), vars: tidyVars(d.vars), ...(d.monsters ? {} : { tame: true }), tilesets: d.tilesets.map((t: Tileset) => { const { moves, sides, drawn, ...rest } = t, good = moves && tidyMoves(moves, t.cols, t.rows), shut = tidySides(sides, t.cols * t.rows); return { ...rest, ...(t.image === 'starter' && typeof drawn === 'string' && drawn.startsWith('data:image/') ? { drawn } : {}), ...(good?.length ? { moves: good } : {}), ...(shut.length ? { sides: shut } : {}) }; }), plugins: Array.isArray(d.plugins) ? d.plugins : [], ...(old ? { old } : {}),
    title: tidyTitle(d.title), menu: tidyRules(d.menu),
    music: tidyScore(d.music), clips: tidyClips(d.clips), films: tidyFilms(whole(d.films)), pics: tidyPics(whole(d.pics)), ...(d.music ? {} : { mute: true }),
    maps: d.maps.map((m: Record<string, any>) => ({ id: m.id, name: m.name, w: m.w, h: m.h, ground: cells(m.ground, m.w, m.h), detail: cells(m.detail, m.w, m.h), object: cells(m.object, m.w, m.h), above: cells(m.above, m.w, m.h), zone: cells(m.zone, m.w, m.h).map(v => v ? 1 : 0), events: m.events ?? [], ...(typeof m.music === 'string' ? { music: m.music } : {}), ...(m.wild ? { wild: tidyWild(m.wild) } : {}), ...(m.saves === true ? { saves: true as const } : {}) })),
  };
}
