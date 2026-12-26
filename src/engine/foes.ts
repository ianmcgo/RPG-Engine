import { Lays, tidyLays } from './effects';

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
export interface Monster {
  id: number; name: string;
  /** Number of a built-in picture */
  art: number;
  /** A picture of the person's own, as a data: URL */
  image?: string;
  hp: number; attack: number; defense: number; speed: number;
  xp: number; coins: number; drop: number; /** Out of 100 */ chance: number;
  weak: Element;
  /** Now and then it spends a turn getting ready, and its next blow is a big one. */
  heavy: boolean;
  skills: number[];
  /** Effects that never get to it */
  safe?: number[];
}
/** `every`: the usual number of steps between fights. Each group is a list of monster ids. */
export interface Wild { every: number; groups: number[][]; scene?: Scene }
export const SCENES = ['auto', 'field', 'cave', 'room', 'night'] as const;
export type Scene = typeof SCENES[number];
/** The most monsters in one fight */
export const CROWD = 4;
/** An event whose look is this plus a monster's id looks like that monster. */
export const BEAST = 1000;

export const newSkill = (id: number, name: string, more: Partial<Skill> = {}): Skill => ({ id, name, about: '', mp: 3, kind: 'hit', power: 150, element: '', all: false, level: 1, ...more });
export const newMonster = (id: number, name: string, more: Partial<Monster> = {}): Monster => ({ id, name, art: 0, hp: 20, attack: 7, defense: 4, speed: 4, xp: 8, coins: 4, drop: 0, chance: 10, weak: '', heavy: false, skills: [], ...more });

const n = (v: unknown, low: number, high: number, or = low) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.max(low, Math.min(high, x)) : or; };
const element = (v: unknown): Element => ELEMENTS.includes(v as never) ? v as Element : '';
const ids = (v: unknown) => (Array.isArray(v) ? v : []).filter(i => Number.isInteger(i) && i > 0) as number[];
/** Keeps what has a usable number of its own. */
const each = <T>(list: unknown, fn: (d: any) => T): T[] => { const seen = new Set<number>(); return (Array.isArray(list) ? list : []).filter(d => d && Number.isInteger(d.id) && d.id > 0 && !seen.has(d.id) && seen.add(d.id)).map(fn); };
export const tidySkills = (list: unknown) => each<Skill>(list, d => ({ id: d.id, name: String(d.name ?? 'Skill').slice(0, 40), about: String(d.about ?? '').slice(0, 200), mp: n(d.mp, 0, 9999), kind: ['hit', 'magic', 'heal'].includes(d.kind) ? d.kind : 'hit', power: n(d.power, 0, 9999), element: element(d.element), all: d.all === true, level: n(d.level, 0, 99), ...(d.raises === true ? { raises: true } : {}), ...tidyLays(d) }));
export const tidyMonsters = (list: unknown) => each<Monster>(list, d => ({ id: d.id, name: String(d.name ?? 'Monster').slice(0, 40), art: n(d.art, 0, 999), ...(typeof d.image === 'string' && d.image.startsWith('data:image/') ? { image: d.image } : {}), hp: n(d.hp, 1, 99999), attack: n(d.attack, 0, 9999), defense: n(d.defense, 0, 9999), speed: n(d.speed, 0, 9999), xp: n(d.xp, 0, 99999), coins: n(d.coins, 0, 99999), drop: n(d.drop, 0, 1e9), chance: n(d.chance, 0, 100), weak: element(d.weak), heavy: d.heavy === true, skills: ids(d.skills), ...(ids(d.safe).length ? { safe: ids(d.safe) } : {}) }));
export const tidyWild = (w: any): Wild => ({ every: n(w?.every, 1, 999, 20), groups: (Array.isArray(w?.groups) ? w.groups : []).map((g: unknown) => ids(g).slice(0, CROWD)), ...(SCENES.includes(w?.scene) ? { scene: w.scene } : {}) });
