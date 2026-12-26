import type { Self, Item } from './items';
import { Monster, Skill, CROWD } from './foes';

export type Result = 'won' | 'lost' | 'ran';
export type Action = { do: 'attack'; at: number } | { do: 'skill'; skill: Skill; at: number } | { do: 'item'; item: Item } | { do: 'guard' } | { do: 'run' };
export interface Foe { readonly m: Monster; /** Two of a kind get a letter each */ name: string; hp: number; ready: boolean; rested: boolean }
/** The player in a list of who is hit. Foes go by their place in `foes`. */
export const HERO = -1;
export interface Hit { to: number; n: number; good?: boolean; crit?: boolean; weak?: boolean; guarded?: boolean }
/** One thing that happens, with how everyone is doing right after it, so a screen can show a whole round at its own pace. */
export interface Beat { text: string; kind: 'hit' | 'magic' | 'heal' | 'guard' | 'ready' | 'run' | 'fail'; by: number; element: Skill['element']; hits: Hit[]; hp: number; mp: number; foes: number[]; ready: boolean[] }
export interface Spoils { xp: number; coins: number; items: number[] }

/** Attack counts for less the more of it is met by defense, but a blow never does nothing. */
export const blow = (attack: number, defense: number, power = 1) => attack <= 0 ? 0 : attack * attack / (attack + Math.max(0, defense)) * power;
export const WEAK = 1.5, GUARD = 0.5, HEAVY = 2.2, CRIT = 1.6;

/** The rules of a fight, one round at a time. It draws nothing, so fights can be tried by the thousand. */
export class Battle {
  foes: Foe[]; result: Result | null = null; private tries = 0; private guarding = false;
  constructor(readonly self: Self, list: Monster[], private skills: Skill[], readonly canRun: boolean, private roll: () => number = Math.random) {
    list = list.slice(0, CROWD);
    this.foes = list.map((m, i) => { const same = list.filter(o => o.name === m.name); return { m, name: same.length > 1 ? `${m.name} ${'ABCD'[list.slice(0, i).filter(o => o.name === m.name).length]}` : m.name, hp: m.hp, ready: false, rested: false }; });
  }
  get standing() { return this.foes.map((f, i) => f.hp > 0 ? i : -1).filter(i => i >= 0); }
  /** What a run for it has going for it, 0 to 1 */
  get odds() { const fast = Math.max(...this.standing.map(i => this.foes[i].m.speed)); return Math.max(0.3, Math.min(1, 0.5 + (this.self.stats().speed - fast) * 0.05 + this.tries * 0.25)); }

  /** The player's choice, and what everyone else does about it. */
  round(a: Action): Beat[] {
    const out: Beat[] = [], me = this.self, name = 'You'; if (this.result) return out;
    const beat = (b: Partial<Beat> & Pick<Beat, 'text' | 'kind' | 'by'>) => { out.push({ element: '', hits: [], ...b, hp: me.hp, mp: me.mp, foes: this.foes.map(f => f.hp), ready: this.foes.map(f => f.ready) }); };
    this.guarding = a.do === 'guard';
    if (a.do === 'guard') { me.heal('mp', Math.max(1, Math.round(me.stats().mp / 10))); beat({ text: `${name} guard.`, kind: 'guard', by: HERO }); }
    if (a.do === 'run') {
      if (this.canRun && this.roll() < this.odds) { this.result = 'ran'; beat({ text: 'You got away.', kind: 'run', by: HERO }); return out; }
      this.tries++; beat({ text: this.canRun ? 'You could not get away.' : 'There is no way out.', kind: 'fail', by: HERO });
    }
    const jitter = () => 0.9 + this.roll() * 0.2;
    const order = [{ who: HERO, speed: me.stats().speed * jitter() }, ...this.foes.map((f, i) => ({ who: i, speed: f.m.speed * jitter() }))].sort((x, y) => y.speed - x.speed);
    for (const { who } of order) {
      if (who === HERO) { if (a.do !== 'guard' && a.do !== 'run') this.mine(a, beat); } else if (this.foes[who].hp > 0) this.theirs(who, beat);
      if (!this.standing.length) { this.result = 'won'; break; }
      if (me.hp <= 0) { this.result = 'lost'; break; }
    }
    return out;
  }
  private spread = (n: number) => Math.max(1, Math.round(n * (0.9 + this.roll() * 0.2)));
  private mine(a: Action, beat: (b: Pick<Beat, 'text' | 'kind' | 'by'> & Partial<Beat>) => void) {
    const me = this.self;
    if (a.do === 'item') { if (me.use(a.item)) beat({ text: `You use ${a.item.name}.`, kind: 'heal', by: HERO, hits: [{ to: HERO, n: a.item.hp || a.item.mp, good: true }] }); else beat({ text: `${a.item.name} has no use now.`, kind: 'fail', by: HERO }); return; }
    if (a.do !== 'attack' && a.do !== 'skill') return;
    const s = a.do === 'skill' ? a.skill : null, amount = s && me.amount(s);
    if (s && me.mp < s.mp) { beat({ text: 'Not enough MP.', kind: 'fail', by: HERO }); return; }
    if (s) me.heal('mp', -s.mp);
    if (s?.kind === 'heal') { const n = this.spread(amount!); me.heal('hp', n); beat({ text: `You use ${s.name}.`, kind: 'heal', by: HERO, element: s.element, hits: [{ to: HERO, n, good: true }] }); return; }
    // Whoever was picked may be gone by now, so the blow goes to the next one.
    const up = this.standing, at = s?.all ? up : [up.includes(a.at) ? a.at : up[0]], t = me.stats();
    const hits = at.map((i): Hit => {
      const f = this.foes[i], weak = !!s?.element && s.element === f.m.weak, crit = s?.kind !== 'magic' && this.roll() < 1 / 16;
      const n = this.spread((s?.kind === 'magic' ? amount! : blow(t.attack, f.m.defense, s ? s.power / 100 : 1)) * (weak ? WEAK : 1) * (crit ? CRIT : 1)); f.hp = Math.max(0, f.hp - n); if (!f.hp) f.ready = false; return { to: i, n, weak, crit };
    });
    beat({ text: s ? `You use ${s.name}.` : `You attack ${this.foes[at[0]].name}.`, kind: s?.kind === 'magic' ? 'magic' : 'hit', by: HERO, element: s?.element ?? '', hits });
  }
  private theirs(i: number, beat: (b: Pick<Beat, 'text' | 'kind' | 'by'> & Partial<Beat>) => void) {
    const f = this.foes[i], me = this.self, def = me.stats().defense;
    if (f.m.heavy && !f.ready && !f.rested && this.roll() < 0.4) { f.ready = true; beat({ text: `${f.name} is getting ready for something big!`, kind: 'ready', by: i }); return; }
    const big = f.ready, known = f.m.skills.map(id => this.skills.find(s => s.id === id)).filter(s => s && (s.kind !== 'heal' || this.foes.some(o => o.hp > 0 && o.hp < o.m.hp * 0.6))) as Skill[];
    f.ready = false; f.rested = big;
    const s = !big && known.length && this.roll() < 0.4 ? known[Math.floor(this.roll() * known.length)] : null;
    if (s?.kind === 'heal') {
      const at = s.all ? this.standing : [this.standing.reduce((a, b) => this.foes[b].hp / this.foes[b].m.hp < this.foes[a].hp / this.foes[a].m.hp ? b : a)];
      const hits = at.map(j => { const o = this.foes[j], n = Math.min(this.spread(s.power), o.m.hp - o.hp); o.hp += n; return { to: j, n, good: true }; }); beat({ text: `${f.name} uses ${s.name}.`, kind: 'heal', by: i, element: s.element, hits }); return;
    }
    const n = this.spread((s?.kind === 'magic' ? s.power : blow(f.m.attack, def, s ? s.power / 100 : big ? HEAVY : 1)) * (this.guarding ? GUARD : 1)); me.hurt(n);
    beat({ text: s ? `${f.name} uses ${s.name}.` : big ? `${f.name} strikes with all it has!` : `${f.name} attacks.`, kind: s?.kind === 'magic' ? 'magic' : 'hit', by: i, element: s?.element ?? '', hits: [{ to: HERO, n, crit: big, guarded: this.guarding }] });
  }
  spoils(): Spoils { return { xp: this.foes.reduce((n, f) => n + f.m.xp, 0), coins: this.foes.reduce((n, f) => n + f.m.coins, 0), items: this.foes.filter(f => f.m.drop && this.roll() * 100 < f.m.chance).map(f => f.m.drop) }; }
}
