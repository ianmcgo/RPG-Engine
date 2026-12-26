import type { Self, Item } from './items';
import { Monster, Skill, CROWD } from './foes';

export type Result = 'won' | 'lost' | 'ran';
/** `at`: a monster to hit, or for healing and items the place in the party of whoever gets it. */
export type Action = { do: 'attack'; at: number } | { do: 'skill'; skill: Skill; at: number } | { do: 'item'; item: Item; at?: number } | { do: 'guard' } | { do: 'run' };
export interface Foe { readonly m: Monster; /** Two of a kind get a letter each */ name: string; hp: number; ready: boolean; rested: boolean }
/** In a list of who is hit, foes go by their place in `foes`, and the party by numbers below 0: the player is -1, the next one -2. */
export const HERO = -1;
export const ours = (i: number) => -1 - i;
export interface Hit { to: number; n: number; good?: boolean; crit?: boolean; weak?: boolean; guarded?: boolean }
/** One thing that happens, with how everyone is doing right after it, so a screen can show a whole round at its own pace. */
export interface Beat { text: string; kind: 'hit' | 'magic' | 'heal' | 'guard' | 'ready' | 'run' | 'fail'; by: number; element: Skill['element']; hits: Hit[]; /** The party's, in order */ hp: number[]; mp: number[]; foes: number[]; ready: boolean[] }
export interface Spoils { xp: number; coins: number; items: number[] }
type Tell = (b: Pick<Beat, 'text' | 'kind' | 'by'> & Partial<Beat>) => void;

/** Attack counts for less the more of it is met by defense, but a blow never does nothing. */
export const blow = (attack: number, defense: number, power = 1) => attack <= 0 ? 0 : attack * attack / (attack + Math.max(0, defense)) * power;
export const WEAK = 1.5, GUARD = 0.5, HEAVY = 2.2, CRIT = 1.6;
/** How often monsters go for the first in the party, the second, and so on */
export const FRONT = [4, 3, 2, 2];

/** The rules of a fight, one round at a time. It draws nothing, so fights can be tried by the thousand. */
export class Battle {
  foes: Foe[]; readonly us: Self[]; result: Result | null = null; private tries = 0; private guarding = new Set<number>();
  constructor(us: Self | Self[], list: Monster[], private skills: Skill[], readonly canRun: boolean, private roll: () => number = Math.random) {
    this.us = Array.isArray(us) ? us : [us]; list = list.slice(0, CROWD);
    this.foes = list.map((m, i) => { const same = list.filter(o => o.name === m.name); return { m, name: same.length > 1 ? `${m.name} ${'ABCD'[list.slice(0, i).filter(o => o.name === m.name).length]}` : m.name, hp: m.hp, ready: false, rested: false }; });
  }
  get standing() { return this.foes.map((f, i) => f.hp > 0 ? i : -1).filter(i => i >= 0); }
  /** Places in the party of those who can still fight */
  get up() { return this.us.map((s, i) => s.down ? -1 : i).filter(i => i >= 0); }
  /** What a run for it has going for it, 0 to 1 */
  get odds() { const fast = Math.max(...this.standing.map(i => this.foes[i].m.speed)), up = this.up, mean = up.reduce((n, i) => n + this.us[i].stats().speed, 0) / Math.max(1, up.length); return Math.max(0.3, Math.min(1, 0.5 + (mean - fast) * 0.05 + this.tries * 0.25)); }
  /** "You guard" alone, "Wren guards" in a party */
  private does(i: number, word: string, rest = '') { return this.us.length === 1 ? `You ${word}${rest}.` : `${this.us[i].name} ${word}s${rest}.`; }

  /** What everyone in the party does, in order, and what the monsters do about it. Running is for all at once. */
  round(plan: Action | (Action | null)[]): Beat[] {
    const out: Beat[] = [], plans = Array.isArray(plan) ? plan : [plan]; if (this.result) return out;
    const beat: Tell = b => { out.push({ element: '', hits: [], ...b, hp: this.us.map(s => s.hp), mp: this.us.map(s => s.mp), foes: this.foes.map(f => f.hp), ready: this.foes.map(f => f.ready) }); };
    const run = plans.some(a => a?.do === 'run'); this.guarding.clear();
    if (run) {
      if (this.canRun && this.roll() < this.odds) { this.result = 'ran'; beat({ text: 'You got away.', kind: 'run', by: HERO }); return out; }
      this.tries++; beat({ text: this.canRun ? 'You could not get away.' : 'There is no way out.', kind: 'fail', by: HERO });
    } else plans.forEach((a, i) => { const me = this.us[i]; if (a?.do !== 'guard' || !me || me.down) return; this.guarding.add(i); me.heal('mp', Math.max(1, Math.round(me.stats().mp / 10))); beat({ text: this.does(i, 'guard'), kind: 'guard', by: ours(i) }); });
    const jitter = () => 0.9 + this.roll() * 0.2;
    const order = [...this.us.map((s, i) => ({ who: ours(i), speed: s.stats().speed * jitter() })), ...this.foes.map((f, i) => ({ who: i, speed: f.m.speed * jitter() }))].sort((x, y) => y.speed - x.speed), could = new Set(this.up);
    for (const { who } of order) {
      // Someone who was helped up during the round waits for the next one.
      if (who < 0) { const i = ours(who), a = plans[i]; if (a && !run && a.do !== 'guard' && !this.us[i].down && could.has(i)) this.mine(i, a, beat); if (this.us[i].down) could.delete(i); } else if (this.foes[who].hp > 0) this.theirs(who, beat);
      if (!this.standing.length) { this.result = 'won'; break; }
      if (!this.up.length) { this.result = 'lost'; break; }
    }
    return out;
  }
  private spread = (n: number) => Math.max(1, Math.round(n * (0.9 + this.roll() * 0.2)));
  private mine(me0: number, a: Action, beat: Tell) {
    const me = this.us[me0], by = ours(me0);
    if (a.do === 'item') { const to = this.us[a.at ?? me0] ?? me, i = a.item, mp = !i.hp && !!i.mp, was = mp ? to.mp : to.hp, on = to === me ? '' : ` on ${to.name}`; if (to.use(i)) beat({ text: this.does(me0, 'use', ` ${i.name}${on}`), kind: 'heal', by, hits: [{ to: ours(this.us.indexOf(to)), n: this.us.length === 1 ? i.hp || i.mp : (mp ? to.mp : to.hp) - was, good: true }] }); else beat({ text: `${i.name} has no use now.`, kind: 'fail', by }); return; }
    if (a.do !== 'attack' && a.do !== 'skill') return;
    const s = a.do === 'skill' ? a.skill : null, amount = s && me.amount(s);
    if (s && me.mp < s.mp) { beat({ text: 'Not enough MP.', kind: 'fail', by }); return; }
    if (s) me.heal('mp', -s.mp);
    if (s?.kind === 'heal') {
      // Whoever was picked may have fallen by now: then it goes to the one who needs it most.
      const up = this.up, need = up.reduce((x, y) => this.us[y].hp / this.us[y].stats().hp < this.us[x].hp / this.us[x].stats().hp ? y : x), one = this.us.length === 1 ? 0 : this.us[a.at] && (!this.us[a.at].down || s.raises) ? a.at : need;
      const hits = (s.all ? this.us.map((_, i) => i).filter(i => !this.us[i].down || s.raises) : [one]).map((i): Hit => { const n = this.spread(amount!); this.us[i].mend(n); return { to: ours(i), n, good: true }; });
      beat({ text: this.does(me0, 'use', ` ${s.name}`), kind: 'heal', by, element: s.element, hits }); return;
    }
    // Whoever was picked may be gone by now, so the blow goes to the next one.
    const up = this.standing, at = s?.all ? up : [up.includes(a.at) ? a.at : up[0]], t = me.stats();
    const hits = at.map((i): Hit => {
      const f = this.foes[i], weak = !!s?.element && s.element === f.m.weak, crit = s?.kind !== 'magic' && this.roll() < 1 / 16;
      const n = this.spread((s?.kind === 'magic' ? amount! : blow(t.attack, f.m.defense, s ? s.power / 100 : 1)) * (weak ? WEAK : 1) * (crit ? CRIT : 1)); f.hp = Math.max(0, f.hp - n); if (!f.hp) f.ready = false; return { to: i, n, weak, crit };
    });
    beat({ text: s ? this.does(me0, 'use', ` ${s.name}`) : this.does(me0, 'attack', ` ${this.foes[at[0]].name}`), kind: s?.kind === 'magic' ? 'magic' : 'hit', by, element: s?.element ?? '', hits });
  }
  /** Who a monster goes for: those in front more often. */
  private prey() { const up = this.up, w = up.map(i => FRONT[i] ?? 2); if (up.length < 2) return up[0]; let r = this.roll() * w.reduce((a, b) => a + b, 0); return up.find((_, k) => (r -= w[k]) < 0) ?? up[0]; }
  private theirs(i: number, beat: Tell) {
    const f = this.foes[i];
    if (f.m.heavy && !f.ready && !f.rested && this.roll() < 0.4) { f.ready = true; beat({ text: `${f.name} is getting ready for something big!`, kind: 'ready', by: i }); return; }
    const big = f.ready, known = f.m.skills.map(id => this.skills.find(s => s.id === id)).filter(s => s && (s.kind !== 'heal' || this.foes.some(o => o.hp > 0 && o.hp < o.m.hp * 0.6))) as Skill[];
    f.ready = false; f.rested = big;
    const s = !big && known.length && this.roll() < 0.4 ? known[Math.floor(this.roll() * known.length)] : null;
    if (s?.kind === 'heal') {
      const at = s.all ? this.standing : [this.standing.reduce((a, b) => this.foes[b].hp / this.foes[b].m.hp < this.foes[a].hp / this.foes[a].m.hp ? b : a)];
      const hits = at.map(j => { const o = this.foes[j], n = Math.min(this.spread(s.power), o.m.hp - o.hp); o.hp += n; return { to: j, n, good: true }; }); beat({ text: `${f.name} uses ${s.name}.`, kind: 'heal', by: i, element: s.element, hits }); return;
    }
    const at = s?.all ? this.up : [this.prey()], alone = this.us.length === 1;
    const hits = at.map((j): Hit => { const me = this.us[j], guarded = this.guarding.has(j), n = this.spread((s?.kind === 'magic' ? s.power : blow(f.m.attack, me.stats().defense, s ? s.power / 100 : big ? HEAVY : 1)) * (guarded ? GUARD : 1)); me.hurt(n); return { to: ours(j), n, crit: big, guarded }; });
    const on = alone || at.length > 1 ? '' : this.us[at[0]].name;
    beat({ text: s ? `${f.name} uses ${s.name}${on && ` on ${on}`}.` : big ? `${f.name} strikes ${on ? `${on} ` : ''}with all it has!` : `${f.name} attacks${on && ` ${on}`}.`, kind: s?.kind === 'magic' ? 'magic' : 'hit', by: i, element: s?.element ?? '', hits });
  }
  spoils(): Spoils { return { xp: this.foes.reduce((n, f) => n + f.m.xp, 0), coins: this.foes.reduce((n, f) => n + f.m.coins, 0), items: this.foes.filter(f => f.m.drop && this.roll() * 100 < f.m.chance).map(f => f.m.drop) }; }
}
