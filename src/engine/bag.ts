import type { Item } from './items';

/** Limits on what the party can carry. A limit that is left out is off. */
export interface Bag { /** How many spaces the bag has */ spaces?: number; /** How many of one thing share a space */ stack?: number; /** The most that everything may weigh together */ weight?: number }
/** What can grow or shrink while the game runs */
export type Limit = 'spaces' | 'weight';
export const MOST_SPACES = 999, MOST_WEIGHT = 99999, HEAVIEST = 9999, FULL_STACK = 99;
/** Weights go down to a tenth. This also takes out what adding up fractions leaves behind. */
export const tenth = (n: number) => Math.round(n * 10) / 10;
const n = (v: unknown, low: number, high: number) => { const x = Number(v); return v !== null && v !== '' && Number.isFinite(x) ? Math.max(low, Math.min(high, x)) : undefined; };
/** Files from before there were limits have none. */
export function tidyBag(d: any): Bag | undefined {
  const spaces = n(d?.spaces, 1, MOST_SPACES), weight = n(d?.weight, 0.1, MOST_WEIGHT), stack = n(d?.stack, 1, FULL_STACK);
  return spaces === undefined && weight === undefined ? undefined : { ...(spaces === undefined ? {} : { spaces: Math.round(spaces), stack: Math.round(stack ?? FULL_STACK) }), ...(weight === undefined ? {} : { weight: tenth(weight) }) };
}
export const tidyWeight = (v: unknown) => tenth(n(v, 0, HEAVIEST) ?? 0);
/** Key items take no space and weigh nothing, so a story can't get stuck on a full bag. */
export const heavy = (i: Item) => i.kind === 'key' ? 0 : i.weight ?? 0;
/** A likely weight, for items from before there were any */
export const heft = (i: Item) => i.kind === 'key' ? 0 : i.kind === 'use' ? 0.5 : ({ weapon: 4, shield: 5, head: 2, body: 8 } as Record<string, number>)[i.slot] ?? 1;
