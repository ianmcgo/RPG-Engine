import { Lays, tidyLays } from './effects';
import type { Step } from './steps';

/** Monsters and skills, as they are kept in the project. */
export const ELEMENTS = ['fire', 'ice', 'bolt', 'holy', 'dark'] as const;
export type Element = typeof ELEMENTS[number] | '';
export const ELEMENT_NAMES: Record<Element, string> = { '': 'None', fire: 'Fire', ice: 'Ice', bolt: 'Lightning', holy: 'Holy', dark: 'Dark' };
/** `effect` goes to whoever the skill is used on, so it is something good on healing. With 0 power that is all it does. */
export interface Skill extends Lays {
  id: number; name: string; about: string; mp: number;
  /** `hit`: a blow, and `power` is a percentage of a plain attack. `magic`: `power` damage that ignores defense. `heal`: gives back `power` HP. */
  kind: 'hit' | 'magic' | 'heal';
  power: number; element: Element; all: boolean;
  /** The level at which the player learns it, or 0 for never by itself */
  level: number;
  /** Healing that also gets someone back up who fell */
  raises?: boolean;
}
/** Something left behind: `n` of an item, in `odds` fights out of 100. */
export interface Loot { item: number; n: number; odds: number }
/** What a beaten monster, or a whole group, leaves behind. Everything in it gets a roll of its own. `often`: the chance of the coins, out of 100. */
export interface Drops { coins: number; often: number; loot: Loot[] }
export const noDrops = (): Drops => ({ coins: 0, often: 100, loot: [] });
/** What sets off a monster's event in a fight: it is beaten, it beats the party, its own health is down to a share, or somebody's in the party is. */
export const MOMENTS = ['falls', 'wins', 'health', 'hurt'] as const;
/** `at`: that share out of 100. `goes`: for `wins`, the game goes on with 1 HP afterwards instead of being over. */
export interface FoeEvent { id: number; on: typeof MOMENTS[number]; at: number; goes?: boolean; steps: Step[] }
export interface Monster extends Drops {
  id: number; name: string;
  /** Number of a built-in picture */
  art: number;
  /** A picture of the person's own, as a data: URL */
  image?: string;
  hp: number; attack: number; defense: number; speed: number;
  xp: number;
  weak: Element;
  /** Now and then it spends a turn getting ready, and its next blow is a big one. */
  heavy: boolean;
  skills: number[];
  /** Effects that never get to it */
  safe?: number[];
  /** What happens in every fight with it */
  events?: FoeEvent[];
}
/** `every`: the usual number of steps between fights. Each group is a list of monster ids. `odds` goes along with `groups`: how many fights out of 100 are with that group, or null for an even part of what the others leave. `prizes` goes along with `groups` too: what beating all of that group leaves behind, on top of what each monster does. */
export interface Wild { every: number; groups: number[][]; odds?: (number | null)[]; prizes?: (Drops | null)[]; scene?: Scene }
/** What each group's chance comes to, out of 100. Groups with no monster that still exists get 0. Set chances that go over 100, or fall short with no group left to take the rest, are scaled to fit. */
export function shares(w: Wild, monsters: { id: number }[]): number[] {
  const real = w.groups.map(g => g.some(id => monsters.some(m => m.id === id))), odds = w.groups.map((_, i) => w.odds?.[i] ?? null);
  const set = odds.reduce<number>((n, o, i) => n + (real[i] ? o ?? 0 : 0), 0), free = odds.filter((o, i) => real[i] && o === null).length, all = free ? Math.max(100, set) : set;
  return odds.map((o, i) => !real[i] || !all ? 0 : o === null ? Math.max(0, 100 - set) / free : o / all * 100);
}
/** Picks a group by those chances, for a `roll` from 0 up to 1, or -1 when none can turn up. */
export function draw(chances: number[], roll: number) { let left = roll * chances.reduce((a, b) => a + b, 0); const i = chances.findIndex(c => c > 0 && (left -= c) < 0); return i < 0 ? chances.reduce((last, c, k) => c > 0 ? k : last, -1) : i; }
export const SCENES = ['auto', 'field', 'cave', 'room', 'night'] as const;
export type Scene = typeof SCENES[number];
/** The most monsters in one fight */
export const CROWD = 4;
/** An event whose look is this plus a monster's id looks like that monster. */
export const BEAST = 1000;

export const newSkill = (id: number, name: string, more: Partial<Skill> = {}): Skill => ({ id, name, about: '', mp: 3, kind: 'hit', power: 150, element: '', all: false, level: 1, ...more });
export const newMonster = (id: number, name: string, more: Partial<Monster> = {}): Monster => ({ id, name, art: 0, hp: 20, attack: 7, defense: 4, speed: 4, xp: 8, coins: 4, often: 100, loot: [], weak: '', heavy: false, skills: [], ...more });

const n = (v: unknown, low: number, high: number, or = low) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.max(low, Math.min(high, x)) : or; };
const element = (v: unknown): Element => ELEMENTS.includes(v as never) ? v as Element : '';
const ids = (v: unknown) => (Array.isArray(v) ? v : []).filter(i => Number.isInteger(i) && i > 0) as number[];
/** Keeps what has a usable number of its own. */
const each = <T>(list: unknown, fn: (d: any) => T): T[] => { const seen = new Set<number>(); return (Array.isArray(list) ? list : []).filter(d => d && Number.isInteger(d.id) && d.id > 0 && !seen.has(d.id) && seen.add(d.id)).map(fn); };
export const tidySkills = (list: unknown) => each<Skill>(list, d => ({ id: d.id, name: String(d.name ?? 'Skill').slice(0, 40), about: String(d.about ?? '').slice(0, 200), mp: n(d.mp, 0, 9999), kind: ['hit', 'magic', 'heal'].includes(d.kind) ? d.kind : 'hit', power: n(d.power, 0, 9999), element: element(d.element), all: d.all === true, level: n(d.level, 0, 99), ...(d.raises === true ? { raises: true } : {}), ...tidyLays(d) }));
/** A chance out of 100, to a tenth, or null when there is none. */
export const odd = (v: unknown) => { const x = v === null || v === '' ? NaN : Math.round(Number(v) * 10) / 10; return Number.isFinite(x) ? Math.max(0, Math.min(100, x)) : null; };
/** Before 0.38 a monster left at most one kind of item, `drop`, with a `chance`, and always its coins. */
export const tidyDrops = (d: any): Drops => ({ coins: n(d?.coins, 0, 99999), often: odd(d?.often ?? 100) ?? 100, loot: (Array.isArray(d?.loot) ? d.loot : d?.drop ? [{ item: d.drop, n: 1, odds: d.chance }] : []).filter((l: any) => l && Number.isInteger(l.item) && l.item > 0).map((l: any) => ({ item: l.item, n: n(l.n, 1, 99), odds: odd(l.odds) ?? 0 })) });
const tidyEvents = (list: unknown) => { const events = each<FoeEvent>(list, d => ({ id: d.id, on: MOMENTS.includes(d.on) ? d.on : 'falls', at: n(d.at, 1, 100, 50), ...(d.on === 'wins' && d.goes === true ? { goes: true } : {}), steps: (Array.isArray(d.steps) ? d.steps : []).filter((s: any) => typeof s?.do === 'string') })); return events.length ? { events } : {}; };
export const tidyMonsters = (list: unknown) => each<Monster>(list, d => ({ id: d.id, name: String(d.name ?? 'Monster').slice(0, 40), art: n(d.art, 0, 999), ...(typeof d.image === 'string' && d.image.startsWith('data:image/') ? { image: d.image } : {}), hp: n(d.hp, 1, 99999), attack: n(d.attack, 0, 9999), defense: n(d.defense, 0, 9999), speed: n(d.speed, 0, 9999), xp: n(d.xp, 0, 99999), ...tidyDrops(d), weak: element(d.weak), heavy: d.heavy === true, skills: ids(d.skills), ...(ids(d.safe).length ? { safe: ids(d.safe) } : {}), ...tidyEvents(d.events) }));
const tidyPrizes = (w: any) => { const list: (Drops | null)[] = Array.isArray(w?.prizes) && Array.isArray(w.groups) ? w.groups.map((_: unknown, i: number) => w.prizes[i] ? tidyDrops(w.prizes[i]) : null) : []; return list.some(Boolean) ? { prizes: list } : {}; };
const tidyOdds = (w: any) => { const list: (number | null)[] = Array.isArray(w?.odds) && Array.isArray(w.groups) ? w.groups.map((_: unknown, i: number) => odd(w.odds[i])) : []; return list.some(o => o !== null) ? { odds: list } : {}; };
export const tidyWild = (w: any): Wild => ({ every: n(w?.every, 1, 999, 20), groups: (Array.isArray(w?.groups) ? w.groups : []).map((g: unknown) => ids(g).slice(0, CROWD)), ...tidyOdds(w), ...tidyPrizes(w), ...(SCENES.includes(w?.scene) ? { scene: w.scene } : {}) });
