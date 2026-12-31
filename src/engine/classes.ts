import type { Item } from './items';
import type { Skill } from './foes';

/** What a class raises or lowers: the stats, and what spells and healing do */
export const POWERS = ['hp', 'mp', 'attack', 'defense', 'speed', 'magic'] as const;
export type Power = typeof POWERS[number];
export const POWER_NAMES: Record<Power, string> = { hp: 'HP', mp: 'MP', attack: 'Attack', defense: 'Defense', speed: 'Speed', magic: 'Magic' };
/** A character class, such as Warrior or Mage. `class` is a word of the language, so the code says job. */
export interface Job {
  id: number; name: string; about: string;
  /** Percent of what the person has on their own. Left out is 100. */
  rates: Partial<Record<Power, number>>;
  /** Skill id and the level it is learned at */
  learns: [number, number][];
  /** Ids of equipment this class cannot wear. Anything new can be worn until it is put here. */
  bars: number[];
}
export const newJob = (id: number, name: string, more: Partial<Job> = {}): Job => ({ id, name, about: '', rates: {}, learns: [], bars: [], ...more });
export const rated = (n: number, job: Job | undefined, p: Power) => Math.round(n * (job?.rates[p] ?? 100) / 100);
const n = (v: unknown, low: number, high: number, or: number) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.max(low, Math.min(high, x)) : or; };
export const tidyLearns = (list: unknown) => (Array.isArray(list) ? list : []).filter((l: unknown) => Array.isArray(l) && Number.isInteger(l[0])).map((l: number[]) => [l[0], n(l[1], 1, 99, 1)] as [number, number]);
export function tidyClasses(list: unknown): Job[] {
  const out: Job[] = [];
  for (const j of Array.isArray(list) ? list : []) if (j && Number.isInteger(j.id) && j.id > 0 && !out.some(o => o.id === j.id)) out.push({
    id: j.id, name: String(j.name ?? 'Class').slice(0, 24), about: String(j.about ?? '').slice(0, 200), learns: tidyLearns(j.learns), bars: (Array.isArray(j.bars) ? j.bars : []).filter(Number.isInteger),
    rates: Object.fromEntries(POWERS.map(p => [p, n(j.rates?.[p], 0, 999, 100)] as const).filter(r => r[1] !== 100)),
  });
  return out;
}
/** What it changes, in a few words */
export const jobLine = (j: Job) => POWERS.filter(p => (j.rates[p] ?? 100) !== 100).map(p => `${POWER_NAMES[p]} ${j.rates[p]}%`).join(', ');

/** What every project starts with. Skills and items that are not there, or have another name by now, are left out. */
export function starterClasses(skills: Skill[], items: Item[]): Job[] {
  const make = (id: number, name: string, about: string, rates: Job['rates'], learns: [string, number][], bars: string[]) => newJob(id, name, { about, rates, learns: learns.flatMap(([k, at]): [number, number][] => { const s = skills.find(q => q.name === k); return s ? [[s.id, at]] : []; }), bars: bars.flatMap(k => items.filter(i => i.name === k && i.kind === 'gear').map(i => i.id)) });
  return [
    make(1, 'Warrior', 'Strong, sturdy and not much of a reader.', { hp: 120, mp: 70, attack: 115, defense: 120, speed: 90, magic: 70 }, [['Power slash', 1], ['Whirlwind', 5], ['Battle cry', 8]], ['Oak staff']),
    make(2, 'Mage', 'Fragile, clever and often on fire.', { hp: 85, mp: 160, attack: 75, defense: 85, magic: 130 }, [['Fire', 1], ['Frost ring', 4], ['Lightning', 5], ['Lullaby', 6]], ['Hand axe', 'Wooden shield']),
    make(3, 'Healer', 'Keeps everyone standing.', { mp: 140, attack: 85, magic: 120 }, [['Heal', 1], ['Cleanse', 2], ['Soft rain', 4], ['Wake up', 7]], ['Hand axe']),
    make(4, 'Rogue', 'Quick on their feet, and gone before the bill comes.', { hp: 90, attack: 110, defense: 90, speed: 150, magic: 90 }, [['Power slash', 2], ['Lullaby', 4], ['Whirlwind', 7]], ['Hand axe', 'Wooden shield', 'Oak staff']),
  ];
}
