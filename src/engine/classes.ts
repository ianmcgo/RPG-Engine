import { grown, type Item } from './items';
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
  /** What each level after the first adds: points, or for magic percent of the skill's own strength. Left out, it is the usual tenth. The whole thing is missing in files from before classes grew. */
  grows?: Partial<Record<Power, number>>;
  /** When most of it comes. All three end up the same at the highest level. */
  pace?: 'early' | 'late';
  /** Skill id and the level it is learned at */
  learns: [number, number][];
  /** Ids of equipment this class cannot wear. Anything new can be worn until it is put here. */
  bars: number[];
}
export const newJob = (id: number, name: string, more: Partial<Job> = {}): Job => ({ id, name, about: '', rates: {}, grows: {}, learns: [], bars: [], ...more });
export const MOST_GROWTH = 999;
const LAST = 98, PACES = { early: 0.9, late: 1.1 };
/** How many levels' worth of growth someone has. Growing evenly it is one for each level after the first. */
const steps = (level: number, job: Job | undefined) => job?.pace ? LAST * ((level - 1) / LAST) ** PACES[job.pace] : level - 1;
/** What `base` at level 1 has become. Without a class it grows by a tenth. */
export function atLevel(base: number, level: number, job: Job | undefined, p: Power) {
  const by = job?.grows?.[p], far = steps(level, job);
  if (by === undefined) return rated(base + far * (grown(base, 2) - base), job, p);
  return p === 'magic' ? Math.round(rated(base, job, p) * (1 + far * by / 100)) : rated(base, job, p) + Math.round(far * by);
}
export const rated = (n: number, job: Job | undefined, p: Power) => Math.round(n * (job?.rates[p] ?? 100) / 100);
const n = (v: unknown, low: number, high: number, or: number) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.max(low, Math.min(high, x)) : or; };
export const tidyLearns = (list: unknown) => (Array.isArray(list) ? list : []).filter((l: unknown) => Array.isArray(l) && Number.isInteger(l[0])).map((l: number[]) => [l[0], n(l[1], 1, 99, 1)] as [number, number]);
export function tidyClasses(list: unknown): Job[] {
  const out: Job[] = [];
  for (const j of Array.isArray(list) ? list : []) if (j && Number.isInteger(j.id) && j.id > 0 && !out.some(o => o.id === j.id)) out.push({
    id: j.id, name: String(j.name ?? 'Class').slice(0, 24), about: String(j.about ?? '').slice(0, 200), learns: tidyLearns(j.learns), bars: (Array.isArray(j.bars) ? j.bars : []).filter(Number.isInteger),
    rates: Object.fromEntries(POWERS.map(p => [p, n(j.rates?.[p], 0, 999, 100)] as const).filter(r => r[1] !== 100)),
    ...(j.grows && typeof j.grows === 'object' ? { grows: Object.fromEntries(POWERS.filter(p => typeof j.grows[p] === 'number' && Number.isFinite(j.grows[p])).map(p => [p, Math.round(Math.max(0, Math.min(MOST_GROWTH, j.grows[p])) * 100) / 100])) } : {}), ...(j.pace === 'early' || j.pace === 'late' ? { pace: j.pace } : {}),
  });
  return out;
}
/** What it changes, in a few words */
export const jobLine = (j: Job) => POWERS.filter(p => (j.rates[p] ?? 100) !== 100).map(p => `${POWER_NAMES[p]} ${j.rates[p]}%`).join(', ');

/** What every project starts with. Skills and items that are not there, or have another name by now, are left out. */
export function starterClasses(skills: Skill[], items: Item[]): Job[] {
  const make = (id: number, name: string, about: string, rates: Job['rates'], grows: Job['grows'], pace: Job['pace'], learns: [string, number][], bars: string[]) => newJob(id, name, { about, rates, grows, ...(pace ? { pace } : {}), learns: learns.flatMap(([k, at]): [number, number][] => { const s = skills.find(q => q.name === k); return s ? [[s.id, at]] : []; }), bars: bars.flatMap(k => items.filter(i => i.name === k && i.kind === 'gear').map(i => i.id)) });
  return [
    make(1, 'Warrior', 'Strong, sturdy and not much of a reader.', { hp: 120, mp: 70, attack: 115, defense: 120, speed: 90, magic: 70 }, { hp: 5, mp: 0.5, attack: 1.4, defense: 1.5, speed: 0.7, magic: 5 }, undefined, [['Power slash', 1], ['Whirlwind', 5], ['Battle cry', 8]], ['Oak staff']),
    make(2, 'Mage', 'Fragile, clever and often on fire.', { hp: 85, mp: 160, attack: 75, defense: 85, magic: 130 }, { hp: 3, mp: 3, attack: 0.5, defense: 0.8, speed: 1, magic: 16 }, 'late', [['Fire', 1], ['Frost ring', 4], ['Lightning', 5], ['Lullaby', 6]], ['Hand axe', 'Wooden shield']),
    make(3, 'Healer', 'Keeps everyone standing.', { mp: 140, attack: 85, magic: 120 }, { hp: 3, mp: 2, attack: 0.8, defense: 0.9, speed: 0.9, magic: 9 }, undefined, [['Heal', 1], ['Cleanse', 2], ['Soft rain', 4], ['Wake up', 7]], ['Hand axe']),
    make(4, 'Rogue', 'Quick on their feet, and gone before the bill comes.', { hp: 90, attack: 110, defense: 90, speed: 150, magic: 90 }, { hp: 2, mp: 0.9, attack: 1.5, defense: 0.9, speed: 1.8, magic: 7 }, 'early', [['Power slash', 2], ['Lullaby', 4], ['Whirlwind', 7]], ['Hand axe', 'Wooden shield', 'Oak staff']),
  ];
}
/** The starter classes of 0.33 did not grow in their own way yet. The ones nobody changed get that now. */
export function growUp(list: Job[]) {
  const line = (j: Job) => JSON.stringify([j.name, j.about, POWERS.map(p => j.rates[p] ?? 100)]), fresh = starterClasses([], []);
  for (const j of list) if (!j.grows) { const s = fresh.find(q => q.id === j.id && line(q) === line(j)); j.grows = s?.grows ?? {}; if (s?.pace) j.pace = s.pace; }
}
