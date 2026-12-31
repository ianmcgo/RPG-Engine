import type { Skill } from './foes';
import type { Step } from './steps';
import { OWN } from './pics';
import { Effect, Lays, tidyLays } from './effects';
import { Job, atLevel } from './classes';
import { Bag, FULL_STACK, Limit, heavy, tenth, tidyWeight } from './bag';

/** Items, equipment and what the player is made of. */
export const STATS = ['hp', 'mp', 'attack', 'defense', 'speed'] as const;
export type Stat = typeof STATS[number];
export type Stats = Record<Stat, number>;
export const STAT_NAMES: Stats2 = { hp: 'HP', mp: 'MP', attack: 'Attack', defense: 'Defense', speed: 'Speed' };
type Stats2 = Record<Stat, string>;
/** The id of a place where equipment is worn. Items and saved games hold it, so it stays when the name changes. */
export type Slot = string;
/** `weapon`: what is worn here can give whoever it hits an effect. `armor`: the step Destroy armor counts it. */
export type SpotKind = 'weapon' | 'armor' | 'other';
export interface Spot { id: Slot; name: string; kind: SpotKind }
/** Every project starts with these, and so do files from before they could be changed. */
export const newSpots = (): Spot[] => [{ id: 'weapon', name: 'Weapon', kind: 'weapon' }, { id: 'shield', name: 'Shield', kind: 'armor' }, { id: 'head', name: 'Head', kind: 'armor' }, { id: 'body', name: 'Body', kind: 'armor' }, { id: 'extra', name: 'Extra', kind: 'other' }];
export const MOST_SPOTS = 20;
export function tidySpots(list: unknown): Spot[] {
  const out: Spot[] = [];
  for (const s of Array.isArray(list) ? list : []) if (typeof s?.id === 'string' && /^[a-z][a-z0-9-]{0,30}$/.test(s.id) && !(s.id in {}) && !out.some(o => o.id === s.id) && out.length < MOST_SPOTS) out.push({ id: s.id, name: String(s.name ?? '').trim().slice(0, 20) || 'Spot', kind: ['weapon', 'armor'].includes(s.kind) ? s.kind : 'other' });
  return out.length ? out : newSpots();
}
export const spotName = (spots: Spot[], id: Slot) => spots.find(s => s.id === id)?.name ?? '';
/** Something used can end effects. Something worn can keep them off, and a worn weapon can lay one on whoever it hits. */
export interface Item extends Lays {
  id: number; name: string; about: string; /** From OWN up it is a picture of the person's own. */ icon: number;
  /** `use`: gone after it is used. `gear`: can be worn. `key`: only there to have. */
  kind: 'use' | 'gear' | 'key';
  slot: Slot;
  /** What a used item gives back */
  hp: number; mp: number;
  /** What a worn item adds */
  adds: Partial<Stats>;
  /** What a shop asks for it. 0 is free, and nobody buys it back. */
  price: number;
  /** What one weighs, down to a tenth. Only matters in projects with a limit on weight. */
  weight?: number;
  /** Also gets someone back up who fell in a battle */
  raises?: boolean;
  /** What happens when it is used from the menu. `use` items are gone afterwards and `key` items stay. */
  steps?: Step[];
}
export interface Kit { level: number; stats: Stats; /** Item id and how many */ has: [number, number][]; wears: number[]; /** Class id. Without one, nothing changes. */ job?: number }
export const newKit = (): Kit => ({ level: 1, stats: { hp: 30, mp: 10, attack: 6, defense: 5, speed: 5 }, has: [], wears: [] });
export const newItem = (id: number, name: string, more: Partial<Item> = {}): Item => ({ id, name, about: '', icon: 0, kind: 'use', slot: 'weapon', hp: 0, mp: 0, adds: {}, price: 0, ...more });
/** Using it from the menu makes something happen. */
export const acts = (i: Item) => i.kind !== 'gear' && !!i.steps?.length;
/** It does something to whoever gets it. */
export const treats = (i: Item) => i.kind === 'use' && !!(i.hp || i.mp || i.raises || i.cures?.length);
export const MOST = 99, TOP = 99;
/** Without a class of its own growth, every level adds a tenth of what level 1 has, and at least 1. */
export const grown = (base: number, level: number) => base + (level - 1) * Math.max(base > 0 ? 1 : 0, Math.round(base / 10));
export const needed = (level: number) => 20 * level + 5 * level * level;

/** A fair price, for items made before there were prices */
export const worth = (i: Pick<Item, 'kind' | 'hp' | 'mp' | 'adds'>) => i.kind === 'use' ? Math.round(i.hp / 3 + i.mp * 1.2) : i.kind === 'gear' ? Math.max(5, Math.round(STATS.reduce((t, s) => t + (i.adds[s] ?? 0) * (s === 'hp' || s === 'mp' ? 2 : 6), 0))) : 0;
/** What a shop pays for one: half, and nothing for key items. */
export const resale = (i: Item) => i.kind === 'key' || !i.price ? 0 : Math.max(1, Math.floor(i.price / 2));

const n = (v: unknown, low: number, high: number, or = 0) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.max(low, Math.min(high, x)) : or; };
/** Items and stats from a file, made safe to use. */
export function tidyItems(list: unknown, spots = newSpots()): Item[] {
  const out: Item[] = [];
  for (const i of Array.isArray(list) ? list : []) if (i && Number.isInteger(i.id) && i.id > 0 && !out.some(o => o.id === i.id)) out.push({
    id: i.id, name: String(i.name ?? 'Item').slice(0, 40), about: String(i.about ?? '').slice(0, 200), icon: i.icon > OWN ? n(i.icon, OWN, OWN * 2) : n(i.icon, 0, 999), kind: ['use', 'gear', 'key'].includes(i.kind) ? i.kind : 'key', slot: spots.some(s => s.id === i.slot) ? i.slot : spots[spots.length - 1].id, hp: n(i.hp, 0, 9999), mp: n(i.mp, 0, 9999),
    adds: Object.fromEntries(STATS.filter(s => i.adds?.[s]).map(s => [s, n(i.adds[s], -999, 999)])), price: 0, ...(i.raises === true ? { raises: true } : {}), ...(tidyWeight(i.weight) ? { weight: tidyWeight(i.weight) } : {}), ...tidyLays(i), ...(i.kind !== 'gear' && Array.isArray(i.steps) && i.steps.length ? { steps: i.steps.filter((s: any) => typeof s?.do === 'string') } : {}),
  }) && (out[out.length - 1].price = i.price === undefined ? worth(out[out.length - 1]) : n(i.price, 0, 999999));
  return out;
}
export function tidyKit(k: any): Kit {
  const d = newKit(); if (!k || typeof k !== 'object') return d;
  return { level: n(k.level, 1, TOP, 1), stats: Object.fromEntries(STATS.map(s => [s, n(k.stats?.[s], s === 'hp' ? 1 : 0, 9999, d.stats[s])])) as Stats, has: (Array.isArray(k.has) ? k.has : []).filter((h: unknown) => Array.isArray(h)).map((h: unknown[]) => [Number(h[0]), n(h[1], 1, MOST, 1)] as [number, number]), wears: (Array.isArray(k.wears) ? k.wears : []).map(Number), ...(Number.isInteger(k.job) && k.job > 0 ? { job: k.job } : {}) };
}

/** What everyone in a party shares */
export interface Pool { bag: Map<number, number>; /** Everyone who travels along, the player first */ all: Self[]; /** Goes up with every change */ marks: number; /** The effects there are in this project */ effects: Effect[]; /** Where equipment is worn, in the order of the menu */ spots: Spot[]; classes: Job[]; /** What the project allows, and what the game added to that */ limits?: Bag; extra: Record<Limit, number> }
export interface Who { id: number; name: string; look: number; /** Another picture for menus and fights */ face?: number; /** Skills by level. Left out, each skill's own level counts. */ learns?: [number, number][] }
/** What someone in the party has, wears and is, while a game runs. */
export class Self {
  /** Item ids by spot */
  worn: Record<Slot, number> = {}; level: number; xp = 0; hp: number; mp: number;
  /** Skills learned from someone, whatever the level */
  taught = new Set<number>();
  readonly pool: Pool; readonly id: number; name: string; look: number; private own?: number; private learns?: [number, number][];
  job?: Job; /** What they should start with on, but cannot wear */ spare: number[] = [];
  /** Fell in a battle: does nothing until someone helps, or the battle ends */
  down = false;
  /** What has come over them: effect id, and how many more rounds. 0 is until it is cured. */
  ails = new Map<number, number>();
  /** What they look like in menus and fights */
  get face() { return this.own || this.look; }
  get bag() { return this.pool.bag; }
  get marks() { return this.pool.marks; } set marks(n) { this.pool.marks = n; }
  /** Without a pool this is the player, who brings the bag. */
  constructor(readonly items: Item[], readonly kit: Kit, readonly skills: Skill[] = [], who: Who = { id: 0, name: 'You', look: 0 }, pool?: Pool, classes: Job[] = []) {
    this.id = who.id; this.name = who.name; this.look = who.look; this.own = who.face; this.learns = who.learns; this.pool = pool ?? { bag: new Map(), all: [this], marks: 0, effects: [], spots: newSpots(), classes, extra: { spaces: 0, weight: 0 } }; this.job = this.classed(kit.job);
    if (!pool) for (const [id, c] of kit.has) if (this.item(id)) this.bag.set(id, Math.min(MOST, (this.bag.get(id) ?? 0) + c));
    for (const id of kit.wears) { const i = this.item(id); if (i?.kind !== 'gear') continue; if (this.can(i)) this.worn[i.slot] = id; else if (pool) this.spare.push(id); else this.put(id, (this.bag.get(id) ?? 0) + 1); }
    this.level = kit.level; const t = this.stats(); this.hp = t.hp; this.mp = t.mp;
  }
  private classed(id: number | undefined) { return id ? this.pool.classes.find(j => j.id === id) : undefined; }
  /** Whether their class lets them wear it */
  can(i: Item) { return !this.job?.bars.includes(i.id); }
  /** Changes the class. 0 is none. What the new one cannot wear goes in the bag, and someone in full health stays that way. `keep`: nothing learned is forgotten. */
  become(id: number, keep = false) {
    const was = this.stats(), hp = this.hp / was.hp, mp = was.mp ? this.mp / was.mp : 1; if (keep) for (const s of this.known) this.taught.add(s.id);
    this.job = this.classed(id); for (const s of Object.keys(this.worn)) { const i = this.item(this.worn[s]); if (i && !this.can(i)) this.wear(s, 0); }
    const t = this.stats(); this.hp = Math.round(t.hp * hp); this.mp = Math.round(t.mp * mp); this.settle();
  }
  /** By number, or by name whatever the capitals */
  item(who: unknown) { return this.items.find(i => i.id === who) ?? (typeof who === 'string' ? this.items.find(i => i.name.toLowerCase() === who.trim().toLowerCase()) : undefined); }
  /** Worn things count too, whoever wears them. */
  count(id: number) { return (this.bag.get(id) ?? 0) + this.pool.all.reduce((n, s) => n + Object.values(s.worn).filter(w => w === id).length, 0); }
  /** How much fits now, or nothing without a limit */
  limit(what: Limit) { const base = this.pool.limits?.[what]; return base === undefined ? undefined : Math.max(what === 'spaces' ? 1 : 0, tenth(base + this.pool.extra[what])); }
  /** Spaces that so many of one thing take */
  private takes(i: Item, c: number) { return i.kind === 'key' ? 0 : Math.ceil(c / (this.pool.limits?.stack ?? FULL_STACK)); }
  get filled() { let t = 0; for (const [id, c] of this.bag) { const i = this.item(id); if (i) t += this.takes(i, c); } return t; }
  /** What everyone carries and wears weighs */
  get load() { let t = 0; for (const [id, c] of this.bag) { const i = this.item(id); if (i) t += heavy(i) * c; } for (const q of this.pool.all) for (const id of Object.values(q.worn)) { const i = this.item(id); if (i) t += heavy(i); } return tenth(t); }
  /** How many more fit in the bag. `worn`: it is carried already, so its weight changes nothing. */
  room(i: Item, worn = false) {
    const have = this.bag.get(i.id) ?? 0, spaces = this.limit('spaces'), most = this.limit('weight'), w = heavy(i); let n = MOST - have; if (i.kind === 'key') return Math.max(0, n);
    if (spaces !== undefined) { const stack = this.pool.limits?.stack ?? FULL_STACK; n = Math.min(n, (this.takes(i, have) + Math.max(0, spaces - this.filled)) * stack - have); if (this.filled > spaces) n = 0; }
    if (most !== undefined && w && !worn) n = Math.min(n, Math.floor(tenth(most - this.load) / w + 1e-6));
    return Math.max(0, n);
  }
  /** More is in the bag than fits, and leaving things behind would help. */
  get crowded() { const spaces = this.limit('spaces'), most = this.limit('weight'); return spaces !== undefined && this.filled > spaces || most !== undefined && this.load > most && [...this.bag].some(([id]) => { const i = this.item(id); return i && heavy(i) > 0; }); }
  stats(worn = this.worn): Stats {
    const gear = Object.values(worn).map(id => this.item(id));
    return Object.fromEntries(STATS.map(s => [s, Math.max(s === 'hp' ? 1 : 0, atLevel(this.kit.stats[s], this.level, this.job, s) + gear.reduce((t, i) => t + (i?.adds[s] ?? 0), 0))])) as Stats;
  }
  private settle() { const t = this.stats(); this.hp = this.down ? 0 : Math.max(1, Math.min(t.hp, this.hp)); this.mp = Math.max(0, Math.min(t.mp, this.mp)); this.marks++; }
  private put(id: number, c: number) { c = Math.min(MOST, c); if (c > 0) this.bag.set(id, c); else this.bag.delete(id); }
  /** A negative count takes away, and takes worn things off once the bag is empty. */
  give(id: number, c: number) {
    if (!this.item(id)) return; const left = (this.bag.get(id) ?? 0) + Math.trunc(c); this.put(id, left);
    if (left < 0) for (const q of this.pool.all) { const s = Object.keys(q.worn).find(s => q.worn[s] === id); if (s) { delete q.worn[s]; q.settle(); break; } }
    this.settle();
  }
  /** What they can do in a battle: learned by level, from their class, or taught. A class takes the place of the levels skills have by themselves. */
  get known() { return this.skills.filter(s => (this.learns ? this.learns.some(([id, at]) => id === s.id && at <= this.level) : !this.job && s.level > 0 && s.level <= this.level) || this.job?.learns.some(([id, at]) => id === s.id && at <= this.level) || this.taught.has(s.id)); }
  /** How much a spell or a healing skill does. It grows the way stats do. */
  amount(s: Skill) { return s.kind === 'hit' ? s.power : atLevel(s.power, this.level, this.job, 'magic'); }
  /** Healing works outside battles too, but what gives someone an effect is only good for a fight. */
  curable(s: Skill, who: Self[] = [this], fighting = false) { return s.kind === 'heal' && this.mp >= s.mp && who.some(q => q.down ? s.raises : s.power > 0 && q.hp < q.stats().hp || q.has(s.cures) || fighting && !!s.effect); }
  cure(s: Skill, who: Self[] = [this]) { if (!this.curable(s, who)) return false; this.mp -= s.mp; for (const q of who) if (q.down ? s.raises : true) { if (s.power || q.down) q.mend(this.amount(s)); q.lose(s.cures); } this.settle(); return true; }
  /** Has one of these effects, or with nothing given any at all */
  has(ids: number[] | undefined) { return !!ids?.some(id => this.ails.has(id)); }
  lose(ids: number[] | undefined) { for (const id of ids ?? []) this.ails.delete(id); this.marks++; }
  /** Something they wear keeps it off. */
  keeps(id: number) { return Object.values(this.worn).some(w => this.item(w)?.cures?.includes(id)); }
  /** Gets an effect, unless something keeps it off. */
  catch(e: Effect, turns = e.turns[1]) { if (this.down || this.keeps(e.id)) return false; this.ails.set(e.id, turns); this.marks++; return true; }
  /** The effects that are on them now */
  get state() { return this.pool.effects.filter(e => this.ails.has(e.id)); }
  /** Healing that also gets someone up */
  mend(c: number) { if (this.down) this.raise(c); else this.heal('hp', c); }
  raise(c: number) { this.down = false; this.hp = Math.max(1, Math.round(c)); this.settle(); }
  /** Damage in a battle, which can go all the way to 0. */
  hurt(c: number) { this.hp = Math.max(0, this.hp - c); this.down = !this.hp; if (this.down) this.ails.clear(); this.marks++; }
  /** Health never goes under 1 here: losing is up to battles. */
  heal(what: 'hp' | 'mp', c: number) { this[what] += Math.trunc(c); this.settle(); }
  full() { this.ails.clear(); this.fresh(); }
  private fresh() { this.down = false; Object.assign(this, { hp: this.stats().hp, mp: this.stats().mp }); this.marks++; }
  useful(i: Item) { const t = this.stats(); return i.kind === 'use' && this.count(i.id) > 0 && (this.down ? !!i.raises : i.hp > 0 && this.hp < t.hp || i.mp > 0 && this.mp < t.mp || this.has(i.cures)); }
  /** `anyway` uses it up even when it gives them nothing, for items that also run steps. */
  use(i: Item, anyway = false) { if (!this.useful(i)) { if (!anyway || i.kind !== 'use' || !this.count(i.id)) return false; this.give(i.id, -1); return true; } this.give(i.id, -1); if (this.down) this.raise(i.hp || 1); else if (i.hp) this.heal('hp', i.hp); if (i.mp) this.heal('mp', i.mp); this.lose(i.cures); return true; }
  /** 0 takes off what is there. */
  wear(slot: Slot, id: number) {
    const i = this.item(id); if (id && (!i || i.kind !== 'gear' || i.slot !== slot || !this.can(i) || !this.bag.get(id))) return;
    const was = this.worn[slot]; if (id) this.put(id, this.bag.get(id)! - 1); if (was) this.put(was, (this.bag.get(was) ?? 0) + 1);
    if (id) { this.worn[slot] = id; this.lose(i!.cures); } else delete this.worn[slot]; this.settle();
  }
  /** What is worn there is gone for good, and does not go back in the bag. Gives back what that was. */
  wreck(slots: Slot[]) { const gone = slots.filter(s => this.worn[s]).map(s => { const i = this.item(this.worn[s]); delete this.worn[s]; return i; }).filter(i => !!i); this.settle(); return gone; }
  /** Everything worn goes back in the bag. */
  strip() { for (const s of Object.keys(this.worn)) this.wear(s, 0); }
  /** Gives experience and says how many levels it brought. Each new level heals. */
  gain(c: number) { let up = 0; this.xp += Math.max(0, Math.trunc(c)); while (this.level < TOP && this.xp >= needed(this.level)) { this.xp -= needed(this.level); this.level++; up++; } if (this.level >= TOP) this.xp = 0; if (up) this.fresh(); this.marks++; return up; }
  pack() { return { bag: [...this.bag], worn: { ...this.worn }, level: this.level, xp: this.xp, hp: this.hp, mp: this.mp, taught: [...this.taught], ails: [...this.ails], job: this.job?.id ?? 0 }; }
  /** Games saved before there were skills, effects or classes lack those. What no longer fits where it was worn goes back in the bag. */
  unpack(s: Omit<ReturnType<Self['pack']>, 'taught' | 'ails' | 'job'> & { job?: number; taught?: number[]; ails?: [number, number][] }, bag?: [number, number][]) {
    this.job = this.classed(s.job ?? this.kit.job); this.taught = new Set(s.taught); this.ails = new Map((s.ails ?? []).filter(([id]) => this.pool.effects.some(e => e.id === id)));
    if (!this.id) bag ??= s.bag; if (bag) this.pool.bag = new Map(bag.filter(([id]) => this.item(id))); this.down = false; this.worn = {}; for (const k of Object.keys(s.worn)) { const i = this.item(s.worn[k]); if (i?.kind === 'gear' && i.slot === k && this.can(i)) this.worn[k] = i.id; else if (i) this.put(i.id, (this.bag.get(i.id) ?? 0) + 1); }
    this.level = s.level; this.xp = s.xp; this.hp = s.hp; this.mp = s.mp; this.settle();
  }
}
