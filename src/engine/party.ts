import { Item, Kit, Self, Spot, newKit, newSpots, tidyKit } from './items';
import type { Skill } from './foes';
import type { Effect } from './effects';
import { Job, tidyLearns } from './classes';
import type { Bag } from './bag';

/** Someone who can travel with the player. The player is number 0 and is kept in `hero`, not here. */
export interface Friend {
  id: number; name: string; look: number; kit: Kit;
  /** Another picture for menus and fights */
  face?: number;
  /** Skill id and the level it is learned at */
  learns: [number, number][];
  /** In the party from the start */
  start: boolean;
  /** Joins at the player's level when that is higher than their own */
  keepsUp: boolean;
}
/** How many fight at once. Anyone after that waits. */
export const PARTY = 4;
export const newFriend = (id: number, name: string, more: Partial<Friend> = {}): Friend => ({ id, name, look: 5, kit: newKit(), learns: [], start: false, keepsUp: true, ...more });
export function tidyFriends(list: unknown): Friend[] {
  const out: Friend[] = [];
  for (const f of Array.isArray(list) ? list : []) if (f && Number.isInteger(f.id) && f.id > 0 && !out.some(o => o.id === f.id)) out.push({
    id: f.id, name: String(f.name ?? 'Friend').slice(0, 40), look: Number.isInteger(f.look) && f.look >= 0 ? f.look : 0, ...(Number.isInteger(f.face) && f.face > 0 ? { face: f.face } : {}), kit: tidyKit(f.kit), start: f.start === true, keepsUp: f.keepsUp !== false,
    learns: tidyLearns(f.learns),
  });
  return out;
}
export type PackedParty = { bag: [number, number][]; /** Who travels along, in order, without the player */ order: number[]; /** Everyone who ever joined */ folk: [number, ReturnType<Self['pack']>][] };

/** Everyone who travels together, and the one bag they share. */
export class Party {
  readonly lead: Self; private met = new Map<number, Self>();
  constructor(private p: { items: Item[]; skills: Skill[]; effects?: Effect[]; spots?: Spot[]; classes?: Job[]; bag?: Bag; friends: Friend[]; hero: { name: string; look: number; face?: number; kit: Kit } }) {
    this.lead = new Self(p.items, p.hero.kit, p.skills, { id: 0, name: p.hero.name, look: p.hero.look, face: p.hero.face }, undefined, p.classes); this.lead.pool.effects = p.effects ?? []; this.lead.pool.spots = p.spots ?? newSpots(); this.lead.pool.limits = p.bag; for (const f of p.friends) if (f.start) this.join(f.id);
  }
  get all() { return this.lead.pool.all; }
  /** The ones who fight */
  get front() { return this.all.slice(0, PARTY); }
  has(id: number) { return this.all.some(s => s.id === id); }
  /** By number, or by name whatever the capitals */
  friend(who: unknown) { return this.p.friends.find(f => f.id === who) ?? (typeof who === 'string' ? this.p.friends.find(f => f.name.toLowerCase() === who.trim().toLowerCase()) : undefined); }
  private make(f: Friend) { return new Self(this.p.items, f.kit, this.p.skills, { id: f.id, name: f.name, look: f.look, face: f.face, learns: f.learns }, this.lead.pool); }
  /** Somebody who comes back is as they were when they left. */
  join(id: number) {
    const f = this.friend(id); if (!f || this.has(id)) return; let s = this.met.get(id);
    if (!s) { s = this.make(f); if (f.keepsUp && s.level < this.lead.level) { s.level = this.lead.level; s.full(); } this.met.set(id, s); this.all.push(s); for (const [i, n] of f.kit.has) this.lead.give(i, n); for (const i of s.spare) this.lead.give(i, 1); } else this.all.push(s); this.lead.marks++;
  }
  /** What they wear stays with the party, so nothing good is lost with them. */
  leave(id: number) { const i = this.all.findIndex(s => s.id === id); if (i < 1) return; this.all[i].strip(); this.all.splice(i, 1); this.lead.marks++; }
  swap(a: number, b: number) { const l = this.all; if (a < 1 || b < 1 || !l[a] || !l[b]) return; [l[a], l[b]] = [l[b], l[a]]; this.lead.marks++; }
  full() { for (const s of this.all) s.full(); }
  /** After a fight: whoever fell gets up again, just, and what does not last goes away. */
  rise() { for (const s of this.all) { if (s.down) s.raise(1); s.lose(s.state.filter(e => !e.stays).map(e => e.id)); } }
  /** Everyone gets all of it, the ones who wait too. Gives back what to tell. */
  gain(n: number) {
    const out: string[] = [];
    for (const s of this.all) {
      const knew = new Set(s.known), up = s.gain(n), fresh = s.known.filter(k => !knew.has(k)).map(k => k.name); if (!up && !fresh.length) continue;
      // Alone each thing gets its own line. With more people that would be a long list, so everyone gets one.
      if (this.all.length === 1) out.push(...(up ? [`You are level ${s.level} now!`] : []), ...fresh.map(k => `Learned ${k}.`)); else out.push(`${s.name}${up ? ` is level ${s.level} now` : ''}${fresh.length ? `${up ? ', and' : ''} learned ${fresh.join(' and ')}` : ''}!`);
    }
    return out;
  }
  pack(): PackedParty { return { bag: [...this.lead.bag], order: this.all.slice(1).map(s => s.id), folk: [...this.met].map(([id, s]) => [id, s.pack()]) }; }
  /** `self` is the player's own part. Games saved before there were parties have nothing else. */
  unpack(self: Parameters<Self['unpack']>[0], v?: PackedParty) {
    this.met.clear(); this.all.splice(1); this.lead.unpack(self, self.bag);
    for (const [id, s] of v?.folk ?? []) { const f = this.friend(id); if (!f) continue; const q = this.make(f); q.unpack(s); this.met.set(id, q); }
    for (const id of v?.order ?? []) { const q = this.met.get(id); if (q) this.all.push(q); } this.lead.marks++;
  }
}
