import type { Self, Item } from './items';
import { Effect, Touched, Lays, listed, lower } from './effects';
import { Drops, FoeEvent, Monster, Skill, CROWD } from './foes';

export type Result = 'won' | 'lost' | 'ran';
/** `at`: a monster to hit, or for healing and items the place in the party of whoever gets it. */
export type Action = { do: 'attack'; at: number } | { do: 'skill'; skill: Skill; at: number } | { do: 'item'; item: Item; at?: number } | { do: 'guard' } | { do: 'run' };
export interface Foe { readonly m: Monster; /** Two of a kind get a letter each */ name: string; hp: number; ready: boolean; rested: boolean; /** Effect id, and how many more rounds */ ails: Map<number, number> }
/** In a list of who is hit, foes go by their place in `foes`, and the party by numbers below 0: the player is -1, the next one -2. */
export const HERO = -1;
/** Not done by anyone, such as poison at work */
export const NOBODY = -99;
export const ours = (i: number) => -1 - i;
export interface Hit { to: number; n: number; good?: boolean; crit?: boolean; weak?: boolean; guarded?: boolean; miss?: boolean; /** What came over them, or `Cured` */ effect?: string }
/** One thing that happens, with how everyone is doing right after it, so a screen can show a whole round at its own pace. */
export interface Beat { text: string; kind: 'hit' | 'magic' | 'heal' | 'guard' | 'ready' | 'run' | 'fail' | 'effect'; by: number; element: Skill['element']; hits: Hit[]; /** The party's, in order */ hp: number[]; mp: number[]; foes: number[]; ready: boolean[]; /** Effect ids, the party's and the monsters' */ ails: number[][]; foeAils: number[][] }
/** An event of a monster that is due now */
export interface Due { m: Monster; e: FoeEvent }
export interface Spoils { xp: number; coins: number; /** Item ids, and how many */ items: [number, number][] }
type Tell = (b: Pick<Beat, 'text' | 'kind' | 'by'> & Partial<Beat>) => void;

/** Attack counts for less the more of it is met by defense, but a blow never does nothing. */
export const blow = (attack: number, defense: number, power = 1) => attack <= 0 ? 0 : attack * attack / (attack + Math.max(0, defense)) * power;
export const WEAK = 1.5, GUARD = 0.5, HEAVY = 2.2, CRIT = 1.6;
/** How often monsters go for the first in the party, the second, and so on */
export const FRONT = [4, 3, 2, 2];
/** What each person beyond the first adds to a monster's health, and to how hard it hits */
export const GROWS = { hp: 0.4, might: 0.1 };
/** A monster as it is against so many people. Its magic grows as well, but that is kept with the skill, so `Battle` sees to it. */
export const tougher = (m: Monster, people: number): Monster => people < 2 ? m : { ...m, hp: Math.round(m.hp * (1 + GROWS.hp * (people - 1))), attack: Math.round(m.attack * (1 + GROWS.might * (people - 1))) };
const CURED = 'Cured';

/** The rules of a fight, one round at a time. It draws nothing, so fights can be tried by the thousand. */
export class Battle {
  foes: Foe[]; readonly us: Self[]; result: Result | null = null; private tries = 0; private guarding = new Set<number>(); private effects: Effect[]; /** How much harder their magic hits */ private might = 1;
  constructor(us: Self | Self[], list: Monster[], private skills: Skill[], readonly canRun: boolean, private roll: () => number = Math.random, /** Monsters get tougher the more people fight */ grows = false) {
    this.us = Array.isArray(us) ? us : [us]; this.effects = this.us[0].pool.effects; list = list.slice(0, CROWD);
    if (grows) { list = list.map(m => tougher(m, this.us.length)); this.might += GROWS.might * (this.us.length - 1); }
    this.foes = list.map((m, i) => { const same = list.filter(o => o.name === m.name); return { m, name: same.length > 1 ? `${m.name} ${'ABCD'[list.slice(0, i).filter(o => o.name === m.name).length]}` : m.name, hp: m.hp, ready: false, rested: false, ails: new Map() }; });
  }
  get standing() { return this.foes.map((f, i) => f.hp > 0 ? i : -1).filter(i => i >= 0); }
  /** Places in the party of those who can still fight */
  get up() { return this.us.map((s, i) => s.down ? -1 : i).filter(i => i >= 0); }
  /** Those who get to choose something this round */
  get able() { return this.up.filter(i => !this.state(ours(i)).some(e => e.still)); }
  /** The effects on someone. Numbers below 0 are the party. */
  state(to: number) { const a = to < 0 ? this.us[ours(to)].ails : this.foes[to].ails; return a.size ? this.effects.filter(e => a.has(e.id)) : []; }
  mute(to: number) { return this.state(to).find(e => e.quiet); }
  private stat(to: number, s: Touched) { return this.state(to).reduce((n, e) => n * Math.max(0, 1 + (e.adds[s] ?? 0) / 100), to < 0 ? this.us[ours(to)].stats()[s] : this.foes[to].m[s]); }
  private called(to: number) { return to >= 0 ? this.foes[to].name : this.us.length === 1 ? 'You' : this.us[ours(to)].name; }
  /** "You are asleep", "Slime A and Wren are asleep" */
  private are(who: number[], how: string) { return `${listed(who.map(i => this.called(i)))} ${who.length > 1 || this.us.length === 1 && who[0] < 0 ? 'are' : 'is'} ${how}`; }
  /** Tries to lay an effect on someone. */
  private lay(to: number, by: Lays, guarded = false) {
    const e = this.effects.find(q => q.id === by.effect); if (!e || (to < 0 ? this.us[ours(to)].down : this.foes[to].hp <= 0 || this.foes[to].m.safe?.includes(e.id))) return null;
    if (this.roll() * 100 >= (by.odds ?? 100) * (guarded ? GUARD : 1)) return null; const turns = e.turns[0] && e.turns[0] + Math.floor(this.roll() * (e.turns[1] - e.turns[0] + 1));
    if (to < 0) return this.us[ours(to)].catch(e, turns) ? e : null; this.foes[to].ails.set(e.id, turns); if (e.still) this.foes[to].ready = false; return e;
  }
  /** Being hurt ends some effects. */
  private stir(to: number) { const gone = this.state(to).filter(e => e.wakes), a = to < 0 ? this.us[ours(to)].ails : this.foes[to].ails; for (const e of gone) a.delete(e.id); return gone; }
  /** Says what came over whom, after the blow that did it. */
  private tale(hits: Hit[], gone: Map<Effect, number[]>) {
    const got = new Map<string, number[]>(); for (const h of hits) if (h.effect && h.effect !== CURED) got.set(h.effect, [...got.get(h.effect) ?? [], h.to]);
    return [...[...gone].map(([e, who]) => ` ${this.are(who, `no longer ${lower(e)}`)}.`), ...[...got].map(([n, who]) => ` ${this.are(who, n.toLowerCase())}!`)].join('');
  }
  /** What a run for it has going for it, 0 to 1 */
  get odds() { const fast = Math.max(...this.standing.map(i => this.stat(i, 'speed'))), up = this.up, mean = up.reduce((n, i) => n + this.stat(ours(i), 'speed'), 0) / Math.max(1, up.length); return Math.max(0.3, Math.min(1, 0.5 + (mean - fast) * 0.05 + this.tries * 0.25)); }
  /** "You guard" alone, "Wren guards" in a party */
  private does(i: number, word: string, rest = '') { return this.us.length === 1 ? `You ${word}${rest}.` : `${this.us[i].name} ${word}s${rest}.`; }

  private told = new Set<string>();
  /** The monsters' events whose moment has come. Each is given once a fight, and the ones about the party once for each kind of monster. */
  due(): Due[] {
    const out: Due[] = [], once = (key: string, m: Monster, e: FoeEvent) => { if (!this.told.has(key)) { this.told.add(key); out.push({ m, e }); } }, low = this.us.reduce((n, s) => s.down ? n : Math.min(n, s.hp / s.stats().hp * 100), Infinity);
    this.foes.forEach((f, i) => { for (const e of [...f.m.events ?? []].sort((a, b) => b.at - a.at)) {
      if (e.on === 'health' && f.hp > 0 && f.hp / f.m.hp * 100 <= e.at || e.on === 'falls' && f.hp <= 0) once(`${i}.${e.id}`, f.m, e);
      if (f.hp > 0 && (e.on === 'hurt' && low <= e.at || e.on === 'wins' && this.result === 'lost')) once(`${f.m.id}:${e.id}`, f.m, e);
    } }); return out;
  }
  /** What everyone in the party does, in order, and what the monsters do about it. Running is for all at once. */
  round(plan: Action | (Action | null)[]): Beat[] { return [...this.turns(plan)].flat(); }
  /** The same, one turn at a time. Nothing is decided ahead, so what happens between two turns still counts for the next. */
  *turns(plan: Action | (Action | null)[]): Generator<Beat[], void, void> {
    let out: Beat[] = []; const plans = Array.isArray(plan) ? plan : [plan], done = () => { const all = out; out = []; return all; }; if (this.result) return;
    const beat: Tell = b => { out.push({ element: '', hits: [], ...b, hp: this.us.map(s => s.hp), mp: this.us.map(s => s.mp), foes: this.foes.map(f => f.hp), ready: this.foes.map(f => f.ready), ails: this.us.map(s => [...s.ails.keys()]), foeAils: this.foes.map(f => [...f.ails.keys()]) }); };
    const run = plans.some(a => a?.do === 'run'); this.guarding.clear();
    if (run) {
      if (this.canRun && this.roll() < this.odds) { this.result = 'ran'; beat({ text: 'You got away.', kind: 'run', by: HERO }); yield done(); return; }
      this.tries++; beat({ text: this.canRun ? 'You could not get away.' : 'There is no way out.', kind: 'fail', by: HERO });
    } else plans.forEach((a, i) => { const me = this.us[i]; if (a?.do !== 'guard' || !me || me.down || !this.able.includes(i)) return; this.guarding.add(i); me.heal('mp', Math.max(1, Math.round(me.stats().mp / 10))); beat({ text: this.does(i, 'guard'), kind: 'guard', by: ours(i) }); });
    if (out.length) yield done();
    const jitter = () => 0.9 + this.roll() * 0.2;
    const order = [...this.us.map((s, i) => ({ who: ours(i), speed: this.stat(ours(i), 'speed') * jitter() })), ...this.foes.map((f, i) => ({ who: i, speed: this.stat(i, 'speed') * jitter() }))].sort((x, y) => y.speed - x.speed), could = new Set(this.up);
    for (const { who } of order) {
      const alive = who < 0 ? !this.us[ours(who)].down : this.foes[who].hp > 0, stuck = alive && this.state(who).find(e => e.still);
      if (stuck) { if (who >= 0) this.foes[who].ready = false; beat({ text: `${this.are([who], lower(stuck))}.`, kind: 'effect', by: who }); yield done(); continue; }
      // Someone who was helped up during the round waits for the next one.
      if (who < 0) { const i = ours(who), a = plans[i]; if (a && !run && a.do !== 'guard' && !this.us[i].down && could.has(i)) this.mine(i, a, beat); if (this.us[i].down) could.delete(i); } else if (this.foes[who].hp > 0) this.theirs(who, beat);
      if (out.length) yield done();
      if (!this.standing.length) { this.result = 'won'; break; }
      if (!this.up.length) { this.result = 'lost'; break; }
    }
    if (!this.result) for (const _ of this.wear(beat)) yield done();
  }
  /** The end of a round: effects do their work, and some of them end. */
  private *wear(beat: Tell): Generator<void, void, void> {
    const all = [...this.us.map((_, i) => ours(i)), ...this.foes.map((_, i) => i)], alive = (to: number) => to < 0 ? !this.us[ours(to)].down : this.foes[to].hp > 0;
    for (const e of this.effects) {
      const who = all.filter(to => alive(to) && this.state(to).includes(e)); if (!who.length) continue;
      if (e.hp) {
        const hits = who.map((to): Hit => { const me = to < 0 ? this.us[ours(to)] : null, f = this.foes[to], most = me ? me.stats().hp : f.m.hp, was = me ? me.hp : f.hp, n = Math.max(1, Math.round(most * Math.abs(e.hp) / 100)); if (e.hp > 0) { if (me) me.heal('hp', n); else f.hp = Math.min(most, f.hp + n); return { to, n: Math.min(n, most - was), good: true }; } if (me) me.hurt(n); else { f.hp = Math.max(0, f.hp - n); if (!f.hp) f.ready = false; } return { to, n }; }).filter(h => h.n);
        if (hits.length) beat({ text: `${this.are(hits.map(h => h.to), lower(e))}.`, kind: e.hp > 0 ? 'heal' : 'effect', by: NOBODY, hits });
      }
      const over = who.filter(to => { const a = to < 0 ? this.us[ours(to)].ails : this.foes[to].ails, left = a.get(e.id); if (!alive(to) || !left) return false; if (left > 1) { a.set(e.id, left - 1); return false; } a.delete(e.id); return true; });
      if (over.length) beat({ text: `${this.are(over, `no longer ${lower(e)}`)}.`, kind: 'effect', by: NOBODY });
      yield;
    }
    // Turned to stone for good, all of them: nothing can happen any more.
    if (!this.standing.length) this.result = 'won'; else if (!this.up.length || this.up.every(i => this.state(ours(i)).some(e => e.still && !this.us[i].ails.get(e.id)))) this.result = 'lost';
  }
  private spread = (n: number) => Math.max(1, Math.round(n * (0.9 + this.roll() * 0.2)));
  private mine(me0: number, a: Action, beat: Tell) {
    const me = this.us[me0], by = ours(me0);
    if (a.do === 'item') { const to = this.us[a.at ?? me0] ?? me, i = a.item, mp = !i.hp && !!i.mp, was = mp ? to.mp : to.hp, ill = to.has(i.cures), on = to === me ? '' : ` on ${to.name}`; if (to.use(i)) beat({ text: this.does(me0, 'use', ` ${i.name}${on}`), kind: 'heal', by, hits: [{ to: ours(this.us.indexOf(to)), n: this.us.length === 1 ? i.hp || i.mp : (mp ? to.mp : to.hp) - was, good: true, ...(ill ? { effect: CURED } : {}) }] }); else beat({ text: `${i.name} has no use now.`, kind: 'fail', by }); return; }
    if (a.do !== 'attack' && a.do !== 'skill') return;
    const s = a.do === 'skill' ? a.skill : null, amount = s && me.amount(s);
    if (s && this.mute(by)) { beat({ text: `${this.are([by], lower(this.mute(by)!))}, so no skills now.`, kind: 'fail', by }); return; }
    if (s && me.mp < s.mp) { beat({ text: 'Not enough MP.', kind: 'fail', by }); return; }
    if (s) me.heal('mp', -s.mp);
    if (s?.kind === 'heal') {
      // Whoever was picked may have fallen by now: then it goes to the one who needs it most.
      const up = this.up, need = up.reduce((x, y) => this.us[y].hp / this.us[y].stats().hp < this.us[x].hp / this.us[x].stats().hp ? y : x), one = this.us.length === 1 ? 0 : this.us[a.at] && (!this.us[a.at].down || s.raises) ? a.at : need;
      const hits = (s.all ? this.us.map((_, i) => i).filter(i => !this.us[i].down || s.raises) : [one]).map((i): Hit => { const q = this.us[i], n = s.power || q.down ? this.spread(amount!) : 0; if (n) q.mend(n); const ill = q.has(s.cures); q.lose(s.cures); const e = this.lay(ours(i), s); return { to: ours(i), n, good: true, ...(e ? { effect: e.name } : ill ? { effect: CURED } : {}) }; });
      beat({ text: this.does(me0, 'use', ` ${s.name}`) + this.tale(hits, new Map()), kind: 'heal', by, element: s.element, hits }); return;
    }
    // Whoever was picked may be gone by now, so the blow goes to the next one.
    const up = this.standing, at = s?.all ? up : [up.includes(a.at) ? a.at : up[0]], power = this.stat(by, 'attack'), woke = new Map<Effect, number[]>(), wide = this.wide(by);
    // A weapon only adds its effect to blows that have none of their own.
    const lays: Lays | undefined = s?.effect ? s : s?.kind === 'magic' ? undefined : Object.values(me.worn).map(id => me.item(id)).find(i => i?.effect);
    const hits = at.map((i): Hit => {
      const f = this.foes[i]; if (s?.kind !== 'magic' && wide()) return { to: i, n: 0, miss: true }; const weak = !!s?.element && s.element === f.m.weak, crit = s?.kind !== 'magic' && this.roll() < 1 / 16;
      const n = s && !s.power ? 0 : this.spread((s?.kind === 'magic' ? amount! : blow(power, this.stat(i, 'defense'), s ? s.power / 100 : 1)) * (weak ? WEAK : 1) * (crit ? CRIT : 1)); f.hp = Math.max(0, f.hp - n); if (!f.hp) f.ready = false;
      return this.after(i, n, woke, lays, { to: i, n, weak: weak && n > 0, crit: crit && n > 0 });
    });
    beat({ text: (s ? this.does(me0, 'use', ` ${s.name}`) : this.does(me0, 'attack', ` ${this.foes[at[0]].name}`)) + this.tale(hits, woke) + this.none(s, hits), kind: s?.kind === 'magic' ? 'magic' : 'hit', by, element: s?.element ?? '', hits });
  }
  /** Whether a blow by someone goes wide */
  private wide(by: number) { const miss = Math.max(0, ...this.state(by).map(e => e.miss)); return () => miss > 0 && this.roll() * 100 < miss; }
  /** What a blow brings with it, once it has landed */
  private after(to: number, n: number, woke: Map<Effect, number[]>, by: Lays | undefined, h: Hit): Hit {
    if (to < 0 ? this.us[ours(to)].down : this.foes[to].hp <= 0) return h; if (n > 0) for (const e of this.stir(to)) woke.set(e, [...woke.get(e) ?? [], to]);
    const e = by && this.lay(to, by, h.guarded); return e ? { ...h, effect: e.name } : h;
  }
  private none(s: Skill | null, hits: Hit[]) { return s && !s.power && hits.every(h => !h.effect && !h.miss) ? ' Nothing happens.' : ''; }
  /** Who a monster goes for: those in front more often. */
  private prey(up = this.up) { const w = up.map(i => FRONT[i] ?? 2); if (up.length < 2) return up[0]; let r = this.roll() * w.reduce((a, b) => a + b, 0); return up.find((_, k) => (r -= w[k]) < 0) ?? up[0]; }
  private theirs(i: number, beat: Tell) {
    const f = this.foes[i];
    if (f.m.heavy && !f.ready && !f.rested && this.roll() < 0.4) { f.ready = true; beat({ text: `${f.name} is getting ready for something big!`, kind: 'ready', by: i }); return; }
    const lacks = (to: number, s: Skill) => !!s.effect && !this.state(to).some(e => e.id === s.effect);
    const big = f.ready, known = this.mute(i) ? [] : f.m.skills.map(id => this.skills.find(s => s.id === id)).filter(s => s && (s.kind === 'heal' ? this.standing.some(j => { const o = this.foes[j]; return s.power > 0 && o.hp < o.m.hp * 0.6 || lacks(j, s) || s.cures?.some(id => o.ails.has(id)); }) : s.power > 0 || this.up.some(j => lacks(ours(j), s)))) as Skill[];
    f.ready = false; f.rested = big;
    const s = !big && known.length && this.roll() < 0.4 ? known[Math.floor(this.roll() * known.length)] : null;
    if (s?.kind === 'heal') {
      const pool = s.power ? this.standing : this.standing.filter(j => lacks(j, s) || s.cures?.some(id => this.foes[j].ails.has(id))), at = s.all ? this.standing : [pool.reduce((a, b) => this.foes[b].hp / this.foes[b].m.hp < this.foes[a].hp / this.foes[a].m.hp ? b : a)];
      const hits = at.map(j => { const o = this.foes[j], n = s.power ? Math.min(this.spread(s.power), o.m.hp - o.hp) : 0; o.hp += n; const ill = s.cures?.filter(id => o.ails.delete(id)).length, e = this.lay(j, s); return { to: j, n, good: true, ...(e ? { effect: e.name } : ill ? { effect: CURED } : {}) }; }); beat({ text: `${f.name} uses ${s.name}.${this.tale(hits, new Map())}`, kind: 'heal', by: i, element: s.element, hits }); return;
    }
    const free = s && !s.power ? this.up.filter(j => lacks(ours(j), s)) : [], at = s?.all ? this.up : [this.prey(free.length ? free : this.up)], alone = this.us.length === 1, woke = new Map<Effect, number[]>(), wide = this.wide(i), power = this.stat(i, 'attack');
    const hits = at.map((j): Hit => { if (s?.kind !== 'magic' && wide()) return { to: ours(j), n: 0, miss: true }; const me = this.us[j], guarded = this.guarding.has(j), n = s && !s.power ? 0 : this.spread((s?.kind === 'magic' ? s.power * this.might : blow(power, this.stat(ours(j), 'defense'), s ? s.power / 100 : big ? HEAVY : 1)) * (guarded ? GUARD : 1)); if (n) me.hurt(n); return this.after(ours(j), n, woke, s ?? undefined, { to: ours(j), n, crit: big, guarded }); });
    const on = alone || at.length > 1 ? '' : this.us[at[0]].name;
    beat({ text: (s ? `${f.name} uses ${s.name}${on && ` on ${on}`}.` : big ? `${f.name} strikes ${on ? `${on} ` : ''}with all it has!` : `${f.name} attacks${on && ` ${on}`}.`) + this.tale(hits, woke) + this.none(s, hits), kind: s?.kind === 'magic' ? 'magic' : 'hit', by: i, element: s?.element ?? '', hits });
  }
  /** What winning brings. Each monster gets rolls of its own, and `prize`, for the group as a whole, gets one. */
  spoils(prize?: Drops): Spoils {
    const items = new Map<number, number>(), luck = (odds: number) => this.roll() * 100 < odds; let coins = 0;
    for (const d of [...this.foes.map(f => f.m), ...(prize ? [prize] : [])]) { if (d.coins && luck(d.often)) coins += d.coins; for (const l of d.loot) if (luck(l.odds)) items.set(l.item, (items.get(l.item) ?? 0) + l.n); }
    return { xp: this.foes.reduce((n, f) => n + f.m.xp, 0), coins, items: [...items] };
  }
}
