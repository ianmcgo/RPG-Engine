import { OWN } from './pics';
import { starts } from './variables';
import { Project, GameMap, GameEvent, Dir, Tileset, Trigger, flagSets, isSolid, isShut, setOf, tileOf } from './project';
import { Art, MapView } from './render';
import { DIRS, Draw, Cmd, OpCall, Runner } from './plugins';
import { Item, Self } from './items';
import { PARTY, Party, PackedParty } from './party';
import { Battle, Due, Result } from './battle';
import { listed, lower } from './effects';
import { BEAST, Scene, draw, shares, tidyDrops } from './foes';
import type { Bout } from './fight';
import type { Visit } from './shop';
import { PLACES, Place, Reel, Showing } from './films';
import { Limit, MOST_WEIGHT, heavy, tenth } from './bag';
import { STEPS, afterFight, compare, names, Step, Cond, Play, Run, Wait } from './steps';

const STEP: Record<Dir, [number, number]> = { down: [0, 1], left: [-1, 0], right: [1, 0], up: [0, -1] };
const KEYS: Record<string, Dir> = { ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', KeyW: 'up' };
/** The other direction of a diagonal step */
const across = (a: Dir, b: Dir) => (STEP[a][0] === 0) !== (STEP[b][0] === 0);
const BACK: Record<Dir, Dir> = { down: 'up', up: 'down', left: 'right', right: 'left' };

interface Actor { /** Names this event across the whole game */ key: string; ev: GameEvent | null; look: number; tile: number; x: number; y: number; dir: Dir; /** Where the current step goes. A diagonal one changes both, while `dir` stays one of the four that people have pictures for. */ way: [number, number]; /** 0 to 1 progress into the current step */ t: number; moving: boolean; walked: number; wait: number; there: boolean; /** Not on the map at all: an item, a plugin or a test. “This one” is then the player. */ stand?: boolean }
export interface Speech { name: string; text: string }
export interface Choice { text: string; options: string[]; at: number }
export interface Hooks { say(s: Speech | null): void; typed(): boolean; choose(c: Choice | null): void;
  /** A short message that goes away by itself */
  hint?(text: string): void; sound?(kind: unknown): void;
  /** Shows a fight until it calls `close`. Without this every fight counts as won. */
  battle?(b: Bout): void;
  /** Other music from now on, '' for silence. `again` carries on where that piece stopped. */
  music?(song: string, again?: boolean): void;
  /** Rolls the credits. The game is over, and whoever shows this stops it. Without this the event just stops. */
  end?(e: { title: string; text: string }): void;
  /** Shows a shop until it calls `close`. Without this shops are skipped. */
  shop?(v: Visit): void;
  /** Shows the save screen until it calls `done`. Without this it is skipped. */
  save?(done: () => void): void;
  /** Lets the player leave things behind, because more is in the bag than fits. Halts the game. */
  room?(): void;
  /** Puts a GIF or video on the screen. Without this they are skipped. */
  film?(s: Showing): Reel;
  /** The buttons that plugins put on the screen have changed */
  buttons?(list: { plugin: number; id: string; label: string }[]): void;
  /** A plugin broke and was stopped. The game goes on without it. */
  fault?(id: number, message: string): void;
}
/** `manual`: nothing moves until `frame` is called. Used to test plugins quickly. */
export interface Options { manual?: boolean }
/** What steps can hand back while they run */
type Out = Wait | { at: Step } | { park: true };
/** Whose event runs in a fight: `key` tells it apart for “first time only” */
interface Voice { key: string; name: string }
interface Running { who: Actor; run: Run; wait: Wait | null; step: Step | null }
export interface Start { map: number; x: number; y: number; dir?: Dir; saved?: Saved }
/** A saved game: everything that changes while playing. */
export interface Saved { v: 1; at: number; place: string; level: number; time: number; map: number; x: number; y: number; dir: Dir; switches: [string, boolean][]; numbers: [string, number][]; done: string[]; gone: string[]; looks: [string, number][]; armed: number[]; hero: number; self: ReturnType<Self['pack']>; party?: PackedParty; /** What the game added to the spaces and the weight */ bag?: [number, number]; song?: string; /** Films that stay until they are hidden */ films?: Screening[]; /** What plugins keep, by their number */ plugins?: Record<number, string> }

/** A film as it is asked for, which is also how one that stays is kept in a saved game */
interface Screening { film: number; where: Place; wide: number; sound: Showing['sound']; time: 'once' | 'secs' | 'stay'; /** Whose place on the map it has */ key: string }
/** Names under which people keep money */
const MONEY = /^(coins?|gold|money|cash|gil)$/i;

/** The game itself. Knows nothing about the editor, so exported games can use it unchanged. */
export class Game implements Play {
  held: Dir[] = [];
  /** With eight directions: how long to wait for a second key before a first step, and after one of two is let go. Two fingers are never quite at the same time. */
  private grace = 0; private fresh = false; private tap: Dir | null = null;
  running = true;
  frames: number[] = [];
  // ---- What the game remembers. The debugger shows and changes these.
  switches = new Map<string, boolean>();
  numbers = new Map<string, number>();
  private done = new Set<string>(); private gone = new Set<string>(); private looks = new Map<string, number>();
  // ---- Debugging
  paused = false; ghost = false; log: string[] = [];
  private once = false;
  /** What plugins had saved, also those that are off now */
  private kept: Record<number, string> = {};

  map!: GameMap;
  hero: Actor; /** The player */ self: Self; /** Everyone who travels along, the player first */ party: Party;
  /** The squares the player walked over last, newest first, for the ones who walk behind */
  private trail: [number, number][] = [];
  /** The fight that is on, which covers the map */
  fighting: Bout | null = null; private steps = 0; private paces = 0; private sting = 0;
  /** A monster's event runs in the fight, so talking and choosing go on over it */
  happening = false; private asked: { due: Due[]; done(): void } | null = null; private voice: Voice | null = null;
  /** The shop that is open */
  shopping: Visit | null = null;
  /** The save screen is open because an event opened it */
  saving = false;
  /** What is on the screen, one for each place */
  private films = new Map<string, Screening & { reel: Reel; age: number; left: number; skip: boolean; /** From before the fight, and holding still until it is over */ held?: boolean }>(); private watching = '';
  /** Stands still while the menu is open */
  halted = false;
  private people: Actor[] = []; private flags; private view!: MapView; private sets: Map<number, Tileset>;
  private now: Running | null = null; private armed = new Set<number>();
  private speech: Speech | null = null; private choice: Choice | null = null; private answer: number | null = null;
  private dark = 0; private darkTo = 0; private quake = 0;
  // ---- Plugins
  runners: Runner[]; heldButtons: Record<string, boolean> = {}; time = 0;
  private marks = { sw: 0, nu: 0, it: 0 }; private shownButtons = ''; private mask: HTMLCanvasElement | null = null; private view0 = { x: 0, y: 0, w: 176, h: 144 }; private screen0 = { w: 176, h: 144 };
  private last = 0; private raf = 0; private off = new AbortController();

  constructor(private p: Project, private art: Art, private cv: HTMLCanvasElement, private hooks: Hooks, start?: Start, private options: Options = {}) {
    const h = p.hero, at = start ?? h;
    this.hero = { key: '', ev: null, look: h.look, tile: 0, x: at.x, y: at.y, dir: start?.dir ?? h.dir, way: [0, 0], t: 0, moving: false, walked: 0, wait: 0, there: true };
    this.flags = flagSets(p); this.sets = new Map(p.tilesets.map(t => [t.id, t]));
    this.party = new Party(p); this.self = this.party.lead;
    const s = start?.saved, first = starts(p); this.switches = new Map(first.switches); this.numbers = new Map(first.numbers);
    if (s) { /* Variables added since the game was saved keep their start. */ for (const [n, on] of s.switches) this.switches.set(n, on); for (const [n, v] of s.numbers) this.numbers.set(n, v); this.done = new Set(s.done); this.gone = new Set(s.gone); this.looks = new Map(s.looks); this.time = s.time; this.hero.look = s.hero; this.party.unpack(s.self, s.party); if (Array.isArray(s.bag)) this.self.pool.extra = { spaces: Number(s.bag[0]) || 0, weight: Number(s.bag[1]) || 0 }; }
    this.enter(at.map); if (s?.song !== undefined && s.song !== this.song) { this.song = s.song; hooks.music?.(s.song); } if (s) this.armed = new Set(s.armed); for (const f of Array.isArray(s?.films) ? s.films : []) if (PLACES.includes(f?.where)) this.screen({ ...f, time: 'stay' }, false, false, 0);
    this.hero.x = Math.min(this.hero.x, this.map.w - 1); this.hero.y = Math.min(this.hero.y, this.map.h - 1);
    this.runners = p.plugins.filter(g => g.on).map(g => new Runner(g.id, g.code, g.values, { cmd: (r, c) => this.command(r, c), fault: (r, m) => { this.note(`Plugin ${g.meta.name} stopped: ${m}`); hooks.fault?.(r.id, m); } }));
    this.kept = { ...s?.plugins }; for (const r of this.runners) r.saved = this.kept[r.id] ?? '';
    for (const r of this.runners) r.vars = () => ({ sw: [this.marks.sw, () => Object.fromEntries(this.switches)], nu: [this.marks.nu, () => Object.fromEntries(this.numbers)], it: [this.self.marks, () => { const m = this.self, t = m.stats(); return { items: p.items.map(i => ({ id: i.id, name: i.name, kind: i.kind, price: i.price, count: m.count(i.id), weight: heavy(i), room: m.room(i) })), party: this.party.all.map(q => { const t = q.stats(); return { id: q.id, name: q.name, look: q.look, level: q.level, hp: q.hp, mp: q.mp, maxHp: t.hp, maxMp: t.mp, class: q.job?.name ?? '', effects: q.state.map(e => e.name) }; }), friends: p.friends.map(f => ({ id: f.id, name: f.name })), effects: p.effects.map(e => ({ id: e.id, name: e.name })), classes: p.classes.map(j => ({ id: j.id, name: j.name })), self: { level: m.level, class: m.job?.name ?? '', hp: m.hp, mp: m.mp, maxHp: t.hp, maxMp: t.mp, effects: m.state.map(e => e.name), attack: t.attack, defense: t.defense, speed: t.speed } }; }] });
    const o = { signal: this.off.signal };
    if (options.manual) return;
    addEventListener('keydown', e => {
      if (this.halted || this.fighting && !this.happening || this.shopping || this.saving) return;
      const t = e.target as HTMLElement; if (/INPUT|TEXTAREA|SELECT/.test(t.tagName ?? '')) return;
      const d = KEYS[e.code];
      if (d) { e.preventDefault(); if (!e.repeat) this.press(d); }
      else if (['Space', 'Enter', 'KeyE', 'KeyZ'].includes(e.code) && !t.closest?.('button')) { e.preventDefault(); if (!e.repeat) this.act(); }
      else if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) this.key(e.key.toLowerCase(), true);
    }, o);
    addEventListener('keyup', e => { this.key(e.key.toLowerCase(), false); const d = KEYS[e.code]; if (d) this.release(d); }, o);
    addEventListener('blur', () => { this.held = []; this.tap = null; }, o);
    this.raf = requestAnimationFrame(this.loop);
  }
  stop() { this.running = false; this.unscreen(() => true); for (const r of this.runners) r.stop(); cancelAnimationFrame(this.raf); this.off.abort(); }
  press(d: Dir) {
    if (this.choice) { const c = this.choice, n = c.options.length; if (d === 'up' || d === 'down') { c.at = (c.at + (d === 'up' ? n - 1 : 1)) % n; this.hooks.choose(c); } return; }
    if (this.p.eight && !this.held.length && !this.hero.moving) { this.grace = .045; this.fresh = true; }
    this.held = this.held.filter(h => h !== d); this.held.push(d); this.tap = null;
  }
  /** `sure`: this came from one thumb that slid on, so there is no second finger to wait for. */
  release(d: Dir, sure = false) {
    if (!this.held.includes(d)) return; this.held = this.held.filter(h => h !== d); if (!this.p.eight) return;
    // A tap that was over before the wait was still counts as a step.
    if (!this.held.length) { if (this.fresh && this.grace > 0 && !this.hero.moving) this.tap = d; } else if (!sure && this.held.some(h => across(h, d))) { this.grace = .07; this.fresh = false; }
  }
  /** Diagonals count now: the game has them, and the player is walking about and not choosing something. */
  get slants() { return !!this.p.eight && !this.choice && !this.halted && !this.fighting && !this.shopping && !this.saving; }
  get where() { return { map: this.map.id, x: this.hero.x, y: this.hero.y, dir: this.hero.dir, talking: !!this.speech, busy: !!this.now }; }
  /** What is running, for the debugger. */
  get current() { return this.now && { event: this.now.who.ev!, step: this.now.step }; }

  private enter(id: number) {
    this.unscreen(f => f.where === 'this');
    this.map = this.p.maps.find(m => m.id === id) ?? this.p.maps[0]; this.view = new MapView(this.p, this.map, this.art); this.armed.clear(); this.pace(); if (this.map.music !== undefined && this.map.music !== this.song) this.tune(this.map.music);
    this.people = this.map.events.map(ev => { const k = `${this.map.id}:${ev.id}`; return { key: k, ev, look: this.looks.get(k) ?? ev.look, tile: this.looks.has(k) ? 0 : ev.tile ?? 0, x: ev.x, y: ev.y, dir: ev.dir, way: [0, 0], t: 0, moving: false, walked: 0, wait: 1 + Math.random() * 2, there: true }; });
    this.appear();
  }
  private appear() { for (const a of this.people) a.there = !this.gone.has(a.key) && a.ev!.when.every(c => this.test(c)); }

  // ---- Player input
  /** Talk to whoever is in front, or move the conversation on. */
  act() {
    if (this.choice) { this.pick(this.choice.at); return; }
    if (this.speech) { if (this.hooks.typed()) { this.speech = null; this.hooks.say(null); } return; }
    if (this.skip()) return;
    if (this.hero.moving || this.now || this.frozen) return;
    const [dx, dy] = STEP[this.hero.dir], here = (x: number, y: number) => this.people.find(a => a.there && a.ev!.trigger === 'act' && a.ev!.steps.length && this.at(a, x, y));
    const who = here(this.hero.x + dx, this.hero.y + dy) ?? here(this.hero.x, this.hero.y);
    if (!who) return;
    if (who.look >= 0 && !who.tile) who.dir = BACK[this.hero.dir];
    this.begin(who);
  }
  /** Ends the film that the game waits for, if that is allowed. False when there is none. */
  skip() { const f = this.films.get(this.watching); if (!f) return false; if (f.skip && f.age > .5) { this.unscreen(q => q === f); if (f.time !== 'stay') this.note('Skipped the rest of it'); } return true; }
  pick(n: number) { if (!this.choice) return; this.answer = n; this.note(`Answered “${this.choice.options[n]}”`); this.choice = null; this.hooks.choose(null); }

  // ---- Running events
  private begin(who: Actor) { if (this.now) return; this.note(`${who.ev!.name || 'Event'} started`); this.now = { who, run: this.all(who.ev!.steps), wait: null, step: null }; }
  /** Runs an event that is not on any map, for tests. */
  trial(ev: GameEvent) { this.begin(this.stand('trial', ev)); }
  /** Someone to run steps for that belong to nobody on the map */
  private stand(key: string, more: Partial<GameEvent> & { name: string }): Actor { const { x, y } = this.hero, ev: GameEvent = { id: -1, look: -1, x, y, dir: 'down', wander: false, trigger: 'act', when: [], steps: [], ...more }; return { key, ev, look: -1, tile: 0, x: ev.x, y: ev.y, dir: ev.dir, way: [0, 0], t: 0, moving: false, walked: 0, wait: 0, there: false, stand: true }; }
  /** Runs the steps of an item that was used in the menu. */
  useItem(i: Item) { if (i.steps?.length) this.begin(this.stand(`item${i.id}`, { name: i.name, steps: i.steps })); }
  /** How many steps until monsters turn up: near the usual number, but never the same. */
  private pace() { const n = this.map.wild?.every ?? 0; this.steps = Math.max(1, Math.round(n * (0.5 + Math.random()))); }
  /** The player reached a new square, and nothing there wanted them. */
  private prowl() {
    const { zone, w } = this.map; if (!zone[this.hero.y * w + this.hero.x] && zone.some(v => v)) return;
    const wild = this.map.wild; if (!wild || this.ghost) return; const chances = shares(wild, this.p.monsters); if (!chances.some(c => c > 0) || --this.steps > 0) return;
    this.pace(); const i = draw(chances, Math.random()); this.begin(this.stand('trial', { name: 'Monsters', steps: [{ do: 'battle', foes: wild.groups[i], prize: wild.prizes?.[i], run: true, lose: 'over', win: [], lost: [] }] }));
  }
  private touch(x: number, y: number, trigger: Trigger = 'touch') { const a = this.people.find(q => q.there && q.ev!.trigger === trigger && q.x === x && q.y === y); if (a) this.begin(a); return !!a; }
  private all = function* (this: Game, steps: Step[]): Run {
    for (const s of steps) {
      yield { at: s };
      const def = STEPS[s.do]; if (!def) { this.note(`Skipped an unknown step “${s.do}”`); continue; }
      if (this.fighting && afterFight(s.do)) yield { park: true };
      if ((yield* def.run(s, this, this.all)) === 'stop') return 'stop';
    }
  }.bind(this) as (steps: Step[]) => Run;
  private advance(dt: number) {
    const n = this.now; if (!n) return;
    for (let k = 0; k < 2000; k++) {
      if (n.wait) { if (!n.wait.until(dt)) return; n.wait = null; dt = 0; }
      // Paused: hold just before the step that is marked, until Step is pressed.
      if (this.paused && n.step && !this.once) return;
      this.once = false;
      let r: IteratorResult<Out, unknown>;
      try { r = n.run.next(); } catch (e) { this.note(`Stopped by an error: ${(e as Error).message}`); r = { done: true, value: null }; }
      if (r.done) { this.done.add(n.who.key); n.who.wait = n.who.look >= BEAST && n.who.look < OWN ? 3 : 1.5; this.now = null; this.appear(); return; }
      if ('at' in r.value) { n.step = r.value.at; if (this.paused) return; } else if ('until' in r.value) n.wait = r.value;
    }
  }
  /** Debugger: do the marked step and hold at the next one. */
  stepOnce() { this.once = true; }
  note(s: string) { this.log.push(s); if (this.log.length > 60) this.log.shift(); }

  // ---- Plugins
  private get frozen() { return this.runners.some(r => r.frozen); }
  private key(k: string, down: boolean) { for (const r of this.runners) for (const [id, b] of Object.entries(r.buttons)) if (b.key && b.key === k) this.button(r.id, id, down); }
  /** The keys that plugin buttons ask for */
  get keys() { const all = new Map<string, string>(); for (const r of this.runners) for (const b of Object.values(r.buttons)) if (b.key) all.set(b.key, all.has(b.key) ? `${all.get(b.key)}, ${b.label}` : b.label); return [...all].map(([key, label]) => ({ key, label })); }
  /** A plugin's button was pressed or let go. */
  button(plugin: number, id: string, down: boolean) {
    const r = this.runners.find(q => q.id === plugin), k = `${plugin}.${id}`; if (!r || down === !!this.heldButtons[k]) return;
    this.heldButtons[k] = down; if (down && !this.now && !this.paused) r.press(id);
  }
  private someone(who: unknown) { return who === 'player' ? this.hero : who === 'this' ? this.now && this.who('this') : this.people.find(a => a.ev!.id === who || a.ev!.name === who); }
  private command(r: Runner, [c, a, b]: Cmd) {
    switch (c) {
      case 'switch': this.setSwitch(String(a), !!b); break;
      case 'number': this.setNumber(String(a), Number(b)); break;
      case 'add': this.setNumber(String(a), (this.numbers.get(String(a)) ?? 0) + Number(b)); break;
      case 'give': { const i = this.self.item(a); if (i) this.give(i.id, Number(b)); else this.note(`There is no item called ${String(a)}`); break; }
      case 'heal': this.heal(b === 'mp' ? 'mp' : 'hp', Number(a)); break;
      case 'xp': { const told = this.gain(Number(a)); if (told.length) this.hooks.hint?.(told[0]); break; }
      case 'party': { const f = this.party.friend(a); if (f) this.member(f.id, !!b); else this.note(`There is nobody called ${String(a)} who could join`); break; }
      case 'effect': { const [who, on] = b as [unknown, boolean], e = this.p.effects.find(q => q.id === a || typeof a === 'string' && q.name.toLowerCase() === a.trim().toLowerCase()), to = who === null || who === undefined ? -1 : who === 'player' ? 0 : typeof who === 'number' ? who : this.party.friend(who)?.id ?? -2; if (a !== null && !e || to === -2) this.note(`There is no ${to === -2 ? 'one' : 'effect'} called ${String(to === -2 ? who : a)}`); else this.afflict(e?.id ?? 0, to, on); break; }
      case 'class': { const j = this.p.classes.find(q => q.id === a || typeof a === 'string' && q.name.toLowerCase() === a.trim().toLowerCase()), to = b === 'player' ? 0 : typeof b === 'number' ? b : this.party.friend(b)?.id ?? -2; if (a !== null && !j || to === -2) this.note(`There is no ${to === -2 ? 'one' : 'class'} called ${String(to === -2 ? b : a)}`); else this.become(j?.id ?? 0, to, false); break; }
      case 'speed': r.speed = Math.max(0.1, Math.min(4, Number(a))); break;
      case 'freeze': r.frozen = !!a; break;
      case 'shake': this.shake(Math.min(10, Number(a))); break;
      case 'tint': r.tint = Number(b) > 0 ? [String(a), Math.min(1, Number(b))] : null; break;
      case 'sound': this.hooks.sound?.(a); break;
      case 'music': { const k = String(a ?? ''), c = this.p.clips.find(q => q.name.toLowerCase() === k.toLowerCase()); this.tune(c ? `own:${c.id}` : k === 'map' ? null : k === 'none' ? '' : k); break; }
      case 'hint': this.hooks.hint?.(String(a).slice(0, 140)); break;
      case 'turn': { const q = this.someone(a); if (q && DIRS.includes(b as Dir) && !q.moving) q.dir = b as Dir; break; }
      case 'look': { const q = this.someone(a); if (q) { q.look = Number(b); q.tile = 0; if (q.ev) this.looks.set(q.key, q.look); } break; }
      case 'film': this.hideFilm(a); break;
      case 'hide': { const q = this.someone(a); if (q?.ev) { if (b) this.gone.add(q.key); else this.gone.delete(q.key); this.appear(); } break; }
      case 'button': { const t = r.buttons[String(a)], v = b as { shown?: boolean; label?: string }; if (t) { if (v.shown !== undefined) t.shown = !!v.shown; if (v.label !== undefined) t.label = String(v.label).slice(0, 14); } break; }
      case 'event': { const q = this.someone(a); if (q?.ev && q.there && !this.now) this.begin(q); break; }
    }
  }
  /** Does what a plugin's scene asks for, one thing after another, until the scene ends. */
  private *scene(r: Runner, call: string, all: (steps: Step[]) => Run): Run {
    for (;;) {
      let ask: OpCall | 'done' | 'stop' | undefined; yield { until: () => !!r.dead || (ask = r.asks.get(call)) !== undefined };
      if (r.dead || !ask) return;
      if (typeof ask === 'string') { r.asks.delete(call); return ask === 'stop' ? 'stop' : undefined; }
      r.asks.delete(call); let answer: unknown = null; const [a, b, c, d] = ask.args;
      if (ask.op === 'say') yield* STEPS.say.run({ do: 'say', text: a, who: b }, this, all);
      if (ask.op === 'ask') { const list = (b as string[]).slice(0, 12); if (!list.length) list.push('OK'); this.ask(this.text(String(a)), list.map(t => this.text(t))); let n: number | null = null; yield { until: () => (n = this.takeAnswer()) !== null }; answer = n; }
      if (ask.op === 'wait') yield* STEPS.wait.run({ do: 'wait', time: Math.min(600, Number(a)) }, this, all);
      if (ask.op === 'fade') yield* STEPS.fade.run({ do: 'fade', to: a }, this, all);
      if (ask.op === 'go') { const m = this.p.maps.find(q => q.id === a || q.name === a); if (m) yield* STEPS.go.run({ do: 'go', to: { map: m.id, x: Math.max(0, Math.floor(Number(b))), y: Math.max(0, Math.floor(Number(c))) }, dir: d }, this, all); else this.note(`There is no map called ${String(a)}`); }
      if (ask.op === 'battle') { const o = (b ?? {}) as { run?: boolean; over?: boolean }, ids = (Array.isArray(a) ? a : [a]).map(w => { const m = this.p.monsters.find(m => m.id === w || typeof w === 'string' && m.name.toLowerCase() === w.trim().toLowerCase()); if (!m) this.note(`There is no monster called ${String(w)}`); return m?.id ?? 0; }); answer = yield* this.fight(ids, o.run !== false, o.over !== false); }
      if (ask.op === 'shop') { const o = (b ?? {}) as { sell?: boolean; percent?: number }, ids = (Array.isArray(a) ? a : [a]).map(w => { const i = this.self.item(w); if (!i) this.note(`There is no item called ${String(w)}`); return i?.id ?? 0; }); answer = yield* this.shop(ids, o.sell !== false, Math.max(0, Number(o.percent ?? 100) || 0)); }
      if (ask.op === 'walk') { const q = this.someone(a); if (q && DIRS.includes(b as Dir)) for (let n = Math.min(99, Number(c)); n > 0; n--) { let left = 1; yield { until: dt => q.moving || this.start(q, b as Dir) || (left -= dt) <= 0 }; yield { until: () => !q.moving }; } }
      if (ask.op === 'film') answer = yield* this.showFilm(a, (b ?? {}) as Record<string, unknown>);
      if (ask.op === 'steps' && (yield* all(a as Step[])) === 'stop') return 'stop';
      r.reply(call, answer);
    }
  }
  *plugin(id: number, key: string, s: Step, all: (steps: Step[]) => Run): Run {
    const r = this.runners.find(q => q.id === id); if (!r || r.dead) { this.note('Skipped a step from a plugin that is off'); return; }
    return yield* this.scene(r, r.step(key, JSON.parse(JSON.stringify(s)), this.now?.who.ev && this.now.who.ev.id >= 0 ? this.now.who.ev.id : null), all);
  }
  private runPlugins(dt: number) {
    if (!this.runners.length) return;
    const at = (a: Actor) => { const [dx, dy] = a.moving ? a.way : [0, 0]; return { x: a.x, y: a.y, px: (a.x + dx * a.t) * 16, py: (a.y + dy * a.t) * 16, dir: a.dir, moving: a.moving, look: a.tile ? -1 : a.look }; };
    const s = { time: this.time, busy: !!this.now, player: { ...at(this.hero), name: this.p.hero.name }, people: this.people.filter(a => a.there).map(a => ({ id: a.ev!.id, name: a.ev!.name, ...at(a) })), map: { id: this.map.id, name: this.map.name, w: this.map.w, h: this.map.h }, maps: this.p.maps.map(m => ({ id: m.id, name: m.name })), monsters: this.p.monsters.map(m => ({ id: m.id, name: m.name })), films: this.p.films.map(f => ({ id: f.id, name: f.name })), view: this.view0, screen: this.screen0 };
    const solid = () => { const o = new Uint8Array(this.map.w * this.map.h); for (let i = 0; i < o.length; i++) o[i] = +isSolid(this.map, this.flags, i % this.map.w, Math.floor(i / this.map.w)); return o; };
    for (const r of this.runners) {
      const held = Object.fromEntries(Object.keys(r.buttons).map(id => [id, !!this.heldButtons[`${r.id}.${id}`]]));
      r.frame(dt, { ...s, held }, this.map.id, solid);
      if (!this.now && r.scenes.length) {
        const call = r.scenes.shift()!, name = this.p.plugins.find(g => g.id === r.id)?.meta.name ?? 'Plugin';
        // A scene belongs to nobody on the map, so it gets a stand-in event of its own.
        const who = this.stand(`plugin${r.id}`, { name });
        r.reply(call, undefined); this.now = { who, run: this.scene(r, call, this.all), wait: null, step: null };
      }
    }
    const list = this.runners.flatMap(r => Object.entries(r.buttons).filter(([, b]) => b.shown).map(([id, b]) => ({ plugin: r.id, id, label: b.label }))), now = JSON.stringify(list);
    if (now !== this.shownButtons) { this.shownButtons = now; this.hooks.buttons?.(list); }
  }
  /** Draws what a plugin asked for. `s` is how many screen pixels one art pixel takes. */
  private paint(ctx: CanvasRenderingContext2D, list: Draw[], ox: number, oy: number, s: number) {
    const X = (v: unknown) => Math.round(ox + Number(v) * s), Y = (v: unknown) => Math.round(oy + Number(v) * s), N = (v: unknown) => Number(v) * s;
    for (const [k, ...a] of list) {
      const o = (a[a.length - 1] ?? {}) as Record<string, unknown>; ctx.globalAlpha = typeof o === 'object' && o.alpha !== undefined ? Math.max(0, Math.min(1, Number(o.alpha))) : 1;
      if (k === 'rect') { ctx.fillStyle = String(a[4]); ctx.beginPath(); ctx.roundRect(X(a[0]), Y(a[1]), Math.max(0, N(a[2])), Math.max(0, N(a[3])), Math.max(0, N(o.round ?? 0))); ctx.fill(); if (o.outline) { ctx.strokeStyle = String(o.outline); ctx.lineWidth = Math.max(1, s); ctx.stroke(); } }
      if (k === 'bar') { const [x, y, w, h] = [X(a[0]), Y(a[1]), N(a[2]), N(a[3])]; ctx.fillStyle = String(a[6]); ctx.fillRect(x - s, y - s, w + 2 * s, h + 2 * s); ctx.fillStyle = String(a[5]); ctx.fillRect(x, y, Math.round(w * Number(a[4])), h); }
      if (k === 'circle') { ctx.fillStyle = String(a[3]); ctx.beginPath(); ctx.arc(X(a[0]), Y(a[1]), Math.max(0, N(a[2])), 0, 7); ctx.fill(); }
      if (k === 'line') { ctx.strokeStyle = String(a[4]); ctx.lineWidth = Math.max(1, N(a[5])); ctx.beginPath(); ctx.moveTo(X(a[0]), Y(a[1])); ctx.lineTo(X(a[2]), Y(a[3])); ctx.stroke(); }
      if (k === 'text') {
        const size = N(Math.max(4, Math.min(64, Number(o.size ?? 9)))), lines = String(a[0]).split('\n'); ctx.letterSpacing = '0.1px'; ctx.font = `400 ${size * 1.12}px "Jersey 15", system-ui, sans-serif`; ctx.textAlign = (['left', 'center', 'right'].includes(String(o.align)) ? o.align : 'left') as CanvasTextAlign; ctx.textBaseline = 'top';
        if (o.back) { const w = Math.max(...lines.map(l => ctx.measureText(l).width)), p = 3 * s, x = X(a[1]) - (ctx.textAlign === 'center' ? w / 2 : ctx.textAlign === 'right' ? w : 0); ctx.fillStyle = String(o.back); ctx.beginPath(); ctx.roundRect(x - p, Y(a[2]) - p, w + 2 * p, size * 1.2 * lines.length + 2 * p, 3 * s); ctx.fill(); }
        lines.forEach((l, i) => { const y = Y(a[2]) + i * size * 1.2; if (!o.back) { ctx.strokeStyle = String(o.outline ?? '#1c1433'); ctx.lineWidth = Math.max(2, s * 1.6); ctx.lineJoin = 'round'; ctx.strokeText(l, X(a[1]), y); } ctx.fillStyle = String(o.color ?? '#fff'); ctx.fillText(l, X(a[1]), y); });
      }
    }
    ctx.globalAlpha = 1;
  }
  /** Darkens or colours the whole view, with holes where there are lights. */
  private tints(ctx: CanvasRenderingContext2D, w: number, h: number, camX: number, camY: number, s: number) {
    const lights = this.runners.flatMap(r => r.world.filter(d => d[0] === 'light'));
    for (const r of this.runners) {
      if (!r.tint) continue; const [color, much] = r.tint;
      if (!lights.length) { ctx.globalAlpha = much; ctx.fillStyle = color; ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1; continue; }
      // Drawn small and stretched, because soft edges need no detail.
      const k = 8, c = this.mask ??= document.createElement('canvas'), mw = Math.ceil(w / k), mh = Math.ceil(h / k); if (c.width !== mw || c.height !== mh) { c.width = mw; c.height = mh; }
      const x = c.getContext('2d')!; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, mw, mh); x.fillStyle = color; x.fillRect(0, 0, mw, mh); x.globalCompositeOperation = 'destination-out';
      for (const [, a, b, q] of lights) { const lx = (Number(a) * s - camX) / k, ly = (Number(b) * s - camY) / k, rad = Math.max(0.1, Number(q) * s / k), g = x.createRadialGradient(lx, ly, 0, lx, ly, rad); g.addColorStop(0, '#000'); g.addColorStop(0.45, 'rgba(0,0,0,.8)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(lx - rad, ly - rad, rad * 2, rad * 2); }
      ctx.save(); ctx.imageSmoothingEnabled = true; ctx.globalAlpha = much; ctx.drawImage(c, 0, 0, mw * k, mh * k); ctx.restore();
    }
  }

  // ---- Menu and saving
  /** The menu may open now: nobody is talking and nothing is running. */
  get calm() { return !this.now && !this.speech && !this.choice && !this.fading && !this.halted && !this.fighting && !this.shopping && !this.saving; }
  halt() { this.halted = true; this.held = []; }
  get name() { return this.p.hero.name; }
  get rules() { return this.p.menu; }
  /** The menu can save on this map. */
  get maySave() { const how = this.p.menu.save; return how === 'any' || how === 'maps' && !!this.map.saves; }
  *saveScreen(): Generator<Wait, void, void> {
    if (this.p.menu.save === 'none') { this.note('Skipped the save screen, because saving is off'); return; } if (!this.hooks.save) return;
    this.held = []; this.saving = true; this.note('Save screen opened'); this.hooks.save(() => { this.saving = false; }); yield { until: () => !this.saving }; this.note('Save screen closed');
  }
  /** The game's money, if it keeps any under a usual name */
  money(): [string, number] | null { const hit = [...this.numbers].find(([n]) => MONEY.test(n)); return hit ? [hit[0][0].toUpperCase() + hit[0].slice(1), hit[1]] : null; }
  snapshot(): Saved {
    const h = this.hero; return { v: 1, at: Date.now(), place: this.map.name, level: this.self.level, time: this.time, map: this.map.id, x: h.x, y: h.y, dir: h.dir, switches: [...this.switches], numbers: [...this.numbers], done: [...this.done], gone: [...this.gone], looks: [...this.looks], armed: [...this.armed], hero: h.look, self: this.self.pack(), party: this.party.pack(), bag: [this.self.pool.extra.spaces, this.self.pool.extra.weight], song: this.song, films: [...this.films.values()].filter(f => f.time === 'stay').map(({ film, where, wide, sound, time, key }) => ({ film, where, wide, sound, time, key })), plugins: { ...this.kept, ...Object.fromEntries(this.runners.filter(r => r.saved).map(r => [r.id, r.saved])) } };
  }

  // ---- Battles
  /** Where winnings go: the number that already holds money, or one that an event uses, or else a new one. */
  private purse() {
    const has = [...this.numbers.keys()].find(n => MONEY.test(n)); if (has) return has;
    const count = new Map<string, number>(), tally = (k: string, n: string) => { if (k === 'number' && MONEY.test(n)) count.set(n, (count.get(n) ?? 0) + 1); }; for (const m of this.p.maps) for (const e of m.events) names(e.steps, e.when, tally); for (const i of this.p.items) names(i.steps ?? [], [], tally); for (const m of this.p.monsters) for (const e of m.events ?? []) names(e.steps, [], tally);
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'coins';
  }
  private get setting(): Exclude<Scene, 'auto'> {
    const s = this.map.wild?.scene; if (s && s !== 'auto') return s;
    const v = this.map.ground[this.hero.y * this.map.w + this.hero.x], t = this.sets.get(setOf(v)), n = tileOf(v); return t?.image !== 'starter' ? 'field' : n === 11 || n === 12 ? 'cave' : n === 10 ? 'room' : 'field';
  }
  /** Runs a monster's event as far as it goes. False when the rest needs the map and has to wait for the end of the fight. */
  private *drive(voice: Voice, run: Run): Generator<Out, boolean, void> {
    for (;;) { let r: IteratorResult<Out, unknown>; this.voice = voice; try { r = run.next(); } catch (e) { this.note(`Stopped by an error: ${(e as Error).message}`); r = { done: true, value: null }; } this.voice = null; if (r.done) { this.done.add(voice.key); return true; } if ('park' in r.value && this.fighting) return false; yield r.value; }
  }
  /** Switches, numbers and what was done for the first time, to go back to when a fight starts again. Gives a way back that keeps what changes between `from` and `to`. */
  private mark() { return { sw: new Map(this.switches), nu: new Map(this.numbers), done: new Set(this.done) }; }
  private rewind(back: ReturnType<Game['mark']>, from: ReturnType<Game['mark']>, to: ReturnType<Game['mark']>) {
    const sw = new Map(back.sw), nu = new Map(back.nu); for (const [k, v] of to.sw) if (from.sw.get(k) !== v) sw.set(k, v); for (const [k, v] of to.nu) if (from.nu.get(k) !== v) nu.set(k, (nu.get(k) ?? 0) + v - (from.nu.get(k) ?? 0));
    this.switches = sw; this.numbers = nu; this.done = new Set([...back.done, ...[...to.done].filter(k => !from.done.has(k))]); this.marks.sw++; this.marks.nu++; this.appear();
  }
  *fight(ids: number[], canRun: boolean, over: boolean, /** For beating all of them */ prize?: unknown): Generator<Out, Result, void> {
    const foes = ids.map(id => this.p.monsters.find(m => m.id === id)).filter(m => !!m); if (!foes.length) { this.note('Skipped a battle without monsters'); return 'won'; }
    if (!this.hooks.battle) return 'won';
    this.held = []; this.self.look = this.hero.look; const music = this.nextFight ?? this.p.music.battle; this.fightTune = music; this.hooks.music?.(music); this.nextFight = null; this.hooks.sound?.('hit'); this.shake(0.3); this.fade(true); yield { until: () => !this.fading };
    const mark = this.mark(); let lost = mark, after = mark, parked: [Voice, Run][] = []; const before = this.self.pack(), had = this.party.pack(), extra = { ...this.self.pool.extra }, start = () => new Battle(this.party.front, foes, this.p.skills, canRun, Math.random, this.p.grows !== false), v = this.map.ground[this.hero.y * this.map.w + this.hero.x], floor = document.createElement('canvas'); floor.width = floor.height = 16; if (v) this.art.tile(floor.getContext('2d')!, this.sets, v, 0, 0, 16);
    const bout: Bout = {
      battle: start(), scene: this.setting, floor: v ? floor : null, over, close: () => { this.fighting = null; }, happen: (due, done) => { this.asked = { due, done }; }, retry: () => { this.rewind(mark, lost, after); parked = []; this.unscreen(f => !(f as { held?: boolean }).held); this.hooks.music?.(music); this.party.unpack(before, had); this.self.pool.extra = { ...extra }; this.party.full(); return start(); },
      reward: () => {
        const w = bout.battle.spoils(prize ? tidyDrops(prize) : undefined), out: string[] = [], purse = this.purse(); this.party.rise(); const still = this.party.all.filter(q => q.state.length), ups = this.party.gain(w.xp); if (w.coins) this.setNumber(purse, (this.numbers.get(purse) ?? 0) + w.coins);
        const got = [w.xp && `${w.xp} experience`, w.coins && `${w.coins} ${purse}`].filter(Boolean).join(' and '); if (got) out.push(`Got ${got}.`);
        const found = w.items.flatMap(([id, n]) => { const i = this.self.item(id); if (!i) return []; this.self.give(id, n); return [i.name + (n > 1 ? ` ×${n}` : '')]; }); if (found.length) out.push(`Found ${listed(found)}.`);
        out.push(...ups, ...still.map(q => `${this.party.all.length > 1 ? `${q.name} is` : 'You are'} still ${listed(q.state.map(lower))}.`)); this.appear(); return out;
      },
    };
    this.fighting = bout; for (const f of this.films.values()) { f.held = true; f.reel.hold(true); } this.note(`Battle: ${foes.map(m => m.name).join(', ')}`); this.hooks.battle(bout);
    for (;;) {
      yield { until: () => !this.fighting || !!this.asked }; if (!this.fighting || !this.asked) break; const { due, done } = this.asked, beaten = bout.battle.result === 'lost'; this.asked = null; this.happening = true; if (beaten) lost = this.mark();
      for (const { m, e } of due) { this.note(`${m.name}: ${e.on === 'falls' ? 'beaten' : e.on === 'wins' ? 'beat the party' : e.on === 'health' ? `down to ${e.at}% health` : `somebody is down to ${e.at}% health`}`); if (e.goes) bout.over = false; const voice = { key: `foe${m.id}.${e.id}`, name: m.name }, run = this.all(e.steps); if (!(yield* this.drive(voice, run))) parked.push([voice, run]); }
      if (beaten) after = this.mark(); this.happening = false; this.held = []; done();
    }
    this.asked = null; for (const f of this.films.values()) { f.held = false; f.reel.hold(false); }
    const how = bout.battle.result ?? 'won'; this.party.rise(); this.note(`Battle ${how}`); this.hooks.music?.(this.song, true); this.fade(false); yield { until: () => !this.fading };
    for (const [voice, run] of parked) yield* this.drive(voice, run); return how;
  }
  *shop(ids: number[], sells: boolean, percent: number): Generator<Wait, number, void> {
    const goods = ids.map(id => this.self.item(id)).filter(i => !!i).map(item => ({ item, price: Math.max(0, Math.round(item.price * percent / 100)) }));
    if (!goods.length && !sells) this.note('Skipped a shop with nothing for sale'); if (!this.hooks.shop || !goods.length && !sells) return 0;
    const who = this.now?.who, coin = this.purse(), money = () => this.numbers.get(coin) ?? 0;
    const v: Visit = { name: this.me, look: who && !who.tile && (who.look < BEAST || who.look >= OWN) ? who.look : -1, goods, sells, self: this.self, coin, money, pay: n => this.setNumber(coin, money() + n), bought: 0, close: () => { this.shopping = null; this.appear(); } };
    this.held = []; this.shopping = v; this.note('Shop opened'); this.hooks.shop(v); yield { until: () => !this.shopping }; this.note(`Shop closed, ${v.bought} bought`); return v.bought;
  }
  teach(id: number, who: number): [string, string] | null {
    const s = this.p.skills.find(q => q.id === id), to = this.party.all.find(q => q.id === who); if (!s) { this.note('That skill no longer exists'); return null; } if (!to) { this.note('Whoever should learn that is not in the party'); return null; }
    to.taught.add(id); this.self.marks++; this.hooks.sound?.('good'); return [s.name, this.party.all.length > 1 ? to.name : ''];
  }
  jobs(who: number) { const to = this.party.all.find(q => q.id === who), list = this.p.classes; if (!to || !list.length) { this.note(to ? 'There are no classes to choose from' : 'Whoever should choose a class is not in the party'); return { of: '', list: [] }; } return { of: this.party.all.length > 1 ? to.name : '', list }; }
  become(id: number, who: number, keep: boolean) {
    const j = this.p.classes.find(q => q.id === id), to = this.party.all.find(q => q.id === who); if (id && !j || !to) { this.note(to ? 'That class no longer exists' : 'Whoever should change class is not in the party'); return ''; }
    const whose = this.party.all.length > 1 ? `${to.name}’s` : 'Your'; if (to.job === j) { this.note(`${whose} class was that already`); return ''; }
    to.become(id, keep); this.hooks.sound?.('good'); this.appear(); const told = j ? `${whose} class is now ${j.name}!` : `${whose} class is gone.`; this.note(told); return told;
  }
  /** Lets someone join or leave, from a plugin or a step. */
  private member(id: number, on: boolean) { if (on === this.party.has(id)) return false; if (on) this.party.join(id); else this.party.leave(id); this.appear(); return true; }
  company(id: number, on: boolean) { const f = this.p.friends.find(q => q.id === id); if (!f) { this.note('That person no longer exists'); return ''; } if (!this.member(id, on)) { this.note(`${f.name} is ${on ? 'already' : 'not'} in the party`); return ''; } this.note(`${f.name} ${on ? 'joined' : 'left'}`); this.hooks.sound?.(on ? 'good' : 'step'); return f.name; }

  afflict(id: number, who: number, on: boolean) {
    const e = this.p.effects.find(q => q.id === id), all = who === -1 ? this.party.all : this.party.all.filter(q => q.id === who); if (!e && (id || on)) { this.note('That effect no longer exists'); return ''; } if (!all.length) { this.note('Whoever that was for is not in the party'); return ''; }
    const did = all.filter(q => { if (on) return q.catch(e!); if (!(e ? q.ails.has(e.id) : q.ails.size)) return false; q.lose(e ? [e.id] : [...q.ails.keys()]); return true; }); if (!did.length) { this.note(on ? 'Something kept the effect off' : 'There was nothing to cure'); return ''; }
    const names = this.party.all.length > 1 ? `${listed(did.map(q => q.name))} ${did.length > 1 ? 'are' : 'is'}` : 'You are', told = on ? `${names} ${lower(e!)}!` : e ? `${names} no longer ${lower(e)}.` : `${names} well again.`;
    this.hooks.sound?.(on && (e!.hp < 0 || e!.still || e!.quiet || e!.miss) ? 'bad' : 'good'); this.note(told); this.appear(); return told;
  }
  wreck(what: string, who: number) {
    const slots = this.self.pool.spots.filter(s => what === 'all' ? s.kind === 'armor' : s.id === what).map(s => s.id); if (!slots.length) { this.note('There is no such equipment spot'); return []; }
    const all = this.party.all.filter(q => who === -1 || q.id === who); if (!all.length) { this.note('Whoever wears that armor is not in the party'); return []; }
    const told = all.flatMap(q => { const gone = q.wreck(slots).map(i => i.name); return gone.length ? [`${this.party.all.length > 1 ? `${q.name}’s` : 'Your'} ${listed(gone)} ${gone.length > 1 ? 'were' : 'was'} destroyed!`] : []; });
    if (told.length) this.hooks.sound?.('bad'); this.note(told.join(' ') || 'There was no armor to destroy'); return told;
  }
  /** Every fourth step, what is still on someone from a fight does a quarter of its work. Nobody falls from it here. */
  private fester() {
    if (++this.paces % 4) return; let hurt = false;
    for (const q of this.party.all) for (const e of q.state) if (e.stays && e.hp) { const was = q.hp; q.heal('hp', Math.sign(e.hp) * Math.max(1, Math.round(q.stats().hp * Math.abs(e.hp) / 400))); if (q.hp < was) hurt = true; } if (hurt) this.sting = 1;
  }

  // ---- Images, GIFs and videos
  private filmOf(who: unknown) { const f = this.p.films.find(q => q.id === who || typeof who === 'string' && q.name.toLowerCase() === who.trim().toLowerCase()); if (!f) this.note(who ? `There is no image, GIF or video called ${String(who)}` : 'Skipped showing something, because no file is picked'); return f; }
  private unscreen(which: (f: Screening) => boolean) { for (const [k, f] of this.films) if (which(f)) { this.films.delete(k); f.reel.end(); } }
  private screen(s: Screening, waits: boolean, skip: boolean, seconds: number) {
    const film = this.p.films.find(q => q.id === s.film); if (!film || !this.hooks.film) return null;
    // Each place has room for one, so a new one takes over from the old.
    const place = s.where === 'this' ? s.key : s.where; this.unscreen(f => this.films.get(place) === f);
    this.films.set(place, { ...s, reel: this.hooks.film({ film, where: s.where, wide: s.wide, once: s.time === 'once', sound: s.sound, skip, waits, tap: waits && s.time === 'stay' }), age: 0, left: s.time === 'secs' ? seconds : Infinity, skip }); return place;
  }
  /** Shows a film, and waits for it if that is asked for. False when the player skipped it or it could not be shown. */
  *showFilm(who: unknown, o: Record<string, unknown>): Generator<Wait, boolean, void> {
    const film = this.filmOf(who); if (!film) return false;
    const a = this.now?.who, tap = o.time === 'tap', time = tap ? 'stay' : o.time === 'secs' || o.time === 'stay' ? o.time : 'once', asked = !PLACES.includes(o.where as Place) || this.fighting && (o.where === 'this' || o.where === 'player') ? 'mid' : o.where as Place, where = asked === 'this' && (!a || a.stand) ? 'player' : asked, map = where === 'this' || where === 'player', waits = tap || o.wait !== false && time !== 'stay';
    const wide = asked === 'mid' && (o.where === 'this' || o.where === 'player') ? 40 : Math.max(map ? .25 : 5, Math.min(map ? 40 : 100, Number(o.width ?? (map ? 2 : 80)) || 1)), place = this.screen({ film: film.id, where, wide, sound: o.sound === 'mix' || o.sound === 'no' ? o.sound : 'alone', time, key: where === 'this' ? a!.key : '' }, waits, tap || o.skip !== false, Math.max(.1, Math.min(600, Number(o.seconds) || 0)));
    if (!place) return false; this.note(`Showing ${film.name}`); if (!waits) return true;
    const mine = this.films.get(place)!; this.held = []; this.watching = place; yield { until: () => this.films.get(place) !== mine }; this.watching = ''; return tap || mine.reel.over || mine.left <= 0;
  }
  /** Takes one off the screen, or all of them */
  hideFilm(who: unknown) { const f = who === null ? null : this.filmOf(who); if (f !== undefined) this.unscreen(q => !f || q.film === f.id); }
  /** Takes films off once they are over. */
  private reels(dt: number) { for (const f of this.films.values()) if (!f.held) { f.age += dt; f.left -= dt; } this.unscreen(f => { const q = f as Screening & { reel: Reel; left: number; held?: boolean }; return !q.held && (q.reel.over || q.left <= 0); }); }

  // ---- Music
  /** What plays on the map now */
  private song = ''; private nextFight: string | null = null; /** What the fight started with */ private fightTune = '';
  tune(song: string | null) { if (this.fighting) { this.hooks.music?.(song ?? this.fightTune); return; } const to = song ?? this.map.music ?? ''; this.song = to; this.hooks.music?.(to); }
  sound(kind: string) { this.hooks.sound?.(kind); }
  fightSong(song: string | null) { this.nextFight = song; }

  *finish(title: string, text: string): Generator<Wait, void, void> {
    this.note('The game ended'); if (!this.hooks.end) return;
    this.held = []; this.fade(true); yield { until: () => !this.fading }; this.hooks.end({ title, text }); yield { until: () => false };
  }

  // ---- What steps can do
  give(id: number, n: number) { const i = this.self.item(id); if (!i) { this.note('That item no longer exists'); return ''; } this.self.give(i.id, n); this.note(`${i.name}: ${this.self.count(i.id)}`); if (n > 0) this.hooks.sound?.('coin'); this.appear(); return i.name; }
  /** Left behind for good */
  drop(i: Item, n: number) { this.self.give(i.id, -Math.min(n, this.self.bag.get(i.id) ?? 0)); this.note(`Left behind: ${i.name}`); this.appear(); }
  stretch(what: Limit, op: string, n: number) {
    const me = this.self, was = me.limit(what), base = me.pool.limits?.[what]; if (was === undefined || base === undefined) { this.note(what === 'spaces' ? 'The bag has no limit on its size' : 'There is no limit on weight'); return ''; }
    const to = Math.max(what === 'spaces' ? 1 : 0, Math.min(MOST_WEIGHT, op === 'set' ? n : op === 'take' ? was - n : was + n)), now = what === 'spaces' ? Math.round(to) : tenth(to); if (now === was) return '';
    me.pool.extra[what] = tenth(now - base); me.marks++; this.hooks.sound?.(now > was ? 'good' : 'bad'); this.appear(); const told = what === 'spaces' ? `The bag has ${now} ${now === 1 ? 'space' : 'spaces'} now.` : `${this.party.all.length > 1 ? 'The party' : 'You'} can carry a weight of ${now} now.`; this.note(told); return told;
  }
  heal(what: 'hp' | 'mp' | 'full', n: number) { if (what === 'full') this.party.full(); else for (const q of this.party.all) q.heal(what, n); if (n < 0 && what === 'hp') { this.shake(0.25); this.hooks.sound?.('hit'); } else this.hooks.sound?.('good'); this.note(`HP ${this.self.hp}, MP ${this.self.mp}`); }
  gain(n: number) { const told = this.party.gain(n); this.note(`${n} experience`); if (told.length) this.hooks.sound?.('good'); return told; }
  text(s: string) { return s.replace(/\{([^{}\n]+)\}/g, (_, n) => n === 'player' ? this.p.hero.name : String(this.numbers.get(n) ?? 0)); }
  value(v: unknown) { return typeof v === 'number' ? v : this.numbers.get(String(v)) ?? 0; }
  test(c: Cond): boolean {
    if (c.test === 'first') return !!this.now && !this.done.has((this.voice ?? this.now.who).key);
    if (c.test === 'party') return this.party.has(c.who) === c.is;
    if (c.test === 'effect') return this.party.all.some(q => c.effect ? q.ails.has(c.effect) : q.ails.size > 0) === c.is;
    if (c.test === 'class') { const q = this.party.all.find(o => o.id === c.who); return (!!q && (q.job?.id ?? 0) === c.job) === c.is; }
    if (c.test === 'item') return this.self.count(c.item) >= c.count;
    if (c.test === 'room') { const i = this.self.item(c.item); return !!i && this.self.room(i) >= c.count; }
    if (c.test === 'switch') return this.getSwitch(c.name) === c.is;
    return compare(this.value(c.name), c.op, this.value(c.value));
  }
  getSwitch(n: string) { return this.switches.get(n) ?? false; }
  setSwitch(n: string, on: boolean) { if (this.switches.get(n) === on) return; this.switches.set(n, on); this.marks.sw++; this.note(`${n} is ${on ? 'on' : 'off'}`); this.appear(); }
  setNumber(n: string, v: number) { if (this.numbers.get(n) === v) return; this.numbers.set(n, v); this.marks.nu++; this.note(`${n} is ${v}`); this.appear(); }
  get me() { if (this.voice) return this.voice.name; const a = this.now?.who; return a && a.look >= 0 && !a.tile ? a.ev!.name : ''; }
  speak(name: string, text: string) { this.speech = { name, text }; this.hooks.say(this.speech); }
  get speaking() { return !!this.speech; }
  ask(text: string, options: string[]) { this.held = []; this.answer = null; this.choice = { text, options, at: 0 }; this.hooks.choose(this.choice); }
  takeAnswer() { const a = this.answer; this.answer = null; return a; }
  go(map: number, x: number, y: number, dir: Dir | '') {
    if (!this.p.maps.some(m => m.id === map)) { this.note('That map no longer exists, so the player stayed here'); return; }
    if (map !== this.map.id) { if (this.now) this.done.add(this.now.who.key); this.enter(map); }
    Object.assign(this.hero, { x: Math.min(x, this.map.w - 1), y: Math.min(y, this.map.h - 1), moving: false, t: 0 }); if (dir) this.hero.dir = dir; this.trail = [];
    this.note(`Went to ${this.map.name}`);
  }
  fade(dark: boolean) { this.darkTo = dark ? 1 : 0; }
  get fading() { return this.dark !== this.darkTo; }
  private who(w: string) { const a = this.now!.who; return w === 'player' || a.stand ? this.hero : a; }
  walk(who: string, d: Dir, side?: Dir) { const a = this.who(who); return a.moving || (side ? this.slant(a, d, side) : this.start(a, d)); }
  walking(who: string) { return this.who(who).moving; }
  turn(who: string, d: Dir | 'player') {
    const a = this.who(who), dx = this.hero.x - a.x, dy = this.hero.y - a.y;
    a.dir = d === 'player' ? Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down' : d;
  }
  look(n: number) { const a = this.who('this'); a.look = n; a.tile = 0; if (a.ev) this.looks.set(a.key, n); }
  remove() { const a = this.now!.who; if (a.stand) return; this.gone.add(a.key); a.there = false; }
  shake(sec: number) { if (this.fighting) this.fighting.shake?.(sec); else this.quake = sec; }

  // ---- Moving
  /** An actor holds the square it stands on and the one it is stepping to, and on a diagonal also the two it passes between. */
  private at(a: Actor, x: number, y: number) { const [dx, dy] = a.moving ? a.way : [0, 0], on = (p: number, d: number, q: number) => q === p || q === p + d; return on(a.x, dx, x) && on(a.y, dy, y); }
  private free(x: number, y: number, me: Actor) {
    if (me === this.hero && this.ghost) return x >= 0 && y >= 0 && x < this.map.w && y < this.map.h;
    const on = this.people.filter(a => a !== me && a.there && this.at(a, x, y));
    // A door can sit on a wall tile: the player may always step onto something that reacts to being stepped on.
    if (me === this.hero && on.some(a => a.ev!.trigger === 'touch')) return true;
    return !isSolid(this.map, this.flags, x, y) && !(me !== this.hero && this.at(this.hero, x, y)) && !on.some(a => a.ev!.trigger !== 'touch' && (a.look >= 0 || a.tile));
  }
  /** A side of a tile that nobody can cross, whatever stands behind it */
  private shut(a: Actor, d: Dir) { return !(a === this.hero && this.ghost) && isShut(this.map, this.flags, a.x, a.y, d); }
  private start(a: Actor, d: Dir) { a.dir = d; if (!this.open(a, d)) return false; a.way = STEP[d]; a.moving = true; return true; }
  private open(a: Actor, d: Dir) { const [dx, dy] = STEP[d]; return !this.shut(a, d) && this.free(a.x + dx, a.y + dy, a); }
  /** A diagonal step. It needs room on both sides, so nobody slips through the corner between two walls or past a closed side. */
  private slant(a: Actor, d: Dir, e: Dir) {
    const dx = STEP[d][0] + STEP[e][0], dy = STEP[d][1] + STEP[e][1], ghost = a === this.hero && this.ghost;
    const past = (one: Dir, two: Dir) => { const [x, y] = [a.x + STEP[one][0], a.y + STEP[one][1]]; return this.open(a, one) && (ghost || !isSolid(this.map, this.flags, x, y) && !isShut(this.map, this.flags, x, y, two)); };
    if (!past(d, e) || !past(e, d) || !this.free(a.x + dx, a.y + dy, a)) return false;
    if (a.dir !== d && a.dir !== e) a.dir = dx < 0 ? 'left' : 'right';
    a.way = [dx, dy]; a.moving = true; return true;
  }
  /** Takes the next step the player asks for. Whoever walks diagonally into a wall goes on along it. */
  private steer(h: Actor) {
    const tap = this.tap; this.tap = null; if (this.now || this.paused || this.frozen) { this.grace = 0; return false; }
    const d = this.held[this.held.length - 1] ?? tap; if (!d) { h.walked = 0; return false; }
    const e = this.p.eight && this.held.filter(k => across(k, d)).pop();
    if (!e) return (this.grace <= 0 || !!tap) && this.start(h, d);
    this.grace = 0; if (this.slant(h, d, e)) return true;
    const on = [d, e].find(k => this.open(h, k)); if (on) return this.start(h, on);
    if (h.dir !== d && h.dir !== e) h.dir = d; return false;
  }
  private move(a: Actor, dt: number, speed: number) {
    if (!a.moving) return false;
    // A diagonal is longer, so it takes longer: everyone keeps the same pace.
    a.t += dt * speed / Math.hypot(...a.way); a.walked += dt * speed;
    if (a.t < 1) return false;
    if (a === this.hero) { this.trail.unshift([a.x, a.y]); this.trail.length = Math.min(this.trail.length, PARTY); }
    const [dx, dy] = a.way; a.x += dx; a.y += dy; a.t -= 1; a.moving = false; return true;
  }
  private update(dt: number) {
    const h = this.hero, busy = !!this.now;
    this.dark = this.darkTo > this.dark ? Math.min(this.darkTo, this.dark + dt * 5) : Math.max(this.darkTo, this.dark - dt * 5);
    this.quake = Math.max(0, this.quake - dt); this.grace = Math.max(0, this.grace - dt);
    this.sting = Math.max(0, this.sting - dt * 4);
    if (this.move(h, dt, busy ? 4 : 5.5 * this.runners.reduce((n, r) => n * r.speed, 1)) && !busy) { this.fester(); if (!this.touch(h.x, h.y)) this.prowl(); }
    if (!h.moving && !this.steer(h)) h.t = 0;
    for (const a of this.people) {
      if (!a.there) continue;
      this.move(a, dt, this.now?.who === a ? 4 : 2.5);
      if (a.moving) continue;
      a.t = 0; a.walked = 0;
      if (!a.ev!.wander || this.paused || this.now?.who === a || (a.wait -= dt) > 0) continue;
      a.wait = 0.8 + Math.random() * 2.2;
      const d = (['down', 'left', 'right', 'up'] as Dir[])[Math.floor(Math.random() * 4)], [dx, dy] = STEP[d];
      // Something that reacts to touch also does so when it is the one that walks into the player.
      if (a.ev!.trigger === 'touch' && !this.now && !this.fading && !h.moving && h.x === a.x + dx && h.y === a.y + dy && !this.shut(a, d)) { a.dir = d; this.begin(a); continue; }
      if (Math.abs(a.x + dx - a.ev!.x) <= 3 && Math.abs(a.y + dy - a.ev!.y) <= 3) this.start(a, d);
    }
    // Events that start by themselves run once each time they become possible.
    if (!this.now) for (const a of this.people) if (a.ev!.trigger === 'start') { const id = a.ev!.id; if (!a.there) this.armed.delete(id); else if (!this.armed.has(id)) { this.armed.add(id); this.begin(a); break; } }
    this.advance(dt);
    // Whatever put too much in the bag, this is the one place that notices, once nothing else is going on.
    if (this.calm && this.self.crowded) this.hooks.room?.();
  }
  /** One picture's worth of game. */
  frame(dt: number) { if (!this.paused) { this.time += dt; this.runPlugins(dt); } this.update(dt); if (!this.options.manual || !(this.count++ % 10)) this.draw(); }
  private count = 0;
  private loop = (now: number) => {
    if (!this.running) return;
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000); this.last = now;
    if (this.fighting) this.advance(dt); else if (this.shopping || this.saving) { this.advance(dt); this.draw(); } else if (!this.halted) this.frame(dt); else this.draw();
    if (this.films.size && !this.paused) this.reels(dt);
    this.frames.push(performance.now() - now); if (this.frames.length > 600) this.frames.shift();
    this.raf = requestAnimationFrame(this.loop);
  };
  /** The rest of the party, each where the one ahead just was. They are only seen: nobody bumps into them. */
  private behind(): Actor[] {
    const h = this.hero; if (this.p.trail === false) return [];
    return this.party.front.slice(1).flatMap((q, i) => {
      const from = this.trail[i]; if (!from) return []; const to = i ? this.trail[i - 1] : [h.x, h.y], dx = to[0] - from[0], dy = to[1] - from[1], t = h.moving ? h.t : 0;
      const dir: Dir = dx < 0 ? 'left' : dx > 0 ? 'right' : dy < 0 ? 'up' : 'down'; return [{ ...h, look: q.look, tile: 0, dir, x: from[0] + dx * t, y: from[1] + dy * t, walked: h.walked }];
    }).reverse();
  }
  private draw() {
    const { cv, map: m } = this, dpr = devicePixelRatio || 1, w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const ctx = cv.getContext('2d', { alpha: false })!;
    const cell = Math.max(16, Math.round(Math.min(w / 11, h / 9) / 16) * 16);
    const spot = (a: Actor): [number, number] => { const [dx, dy] = a.moving ? a.way : [0, 0]; return [(a.x + dx * a.t) * cell, (a.y + dy * a.t) * cell]; };
    const [hx, hy] = spot(this.hero), follow = (at: number, view: number, map: number) => map <= view ? (map - view) / 2 : Math.max(0, Math.min(map - view, at + cell / 2 - view / 2));
    const jolt = this.quake ? Math.round(Math.sin(performance.now() / 18) * cell / 16) * 2 : 0;
    const camX = Math.round(follow(hx, w, m.w * cell)) + jolt, camY = Math.round(follow(hy, h, m.h * cell));
    const s = cell / 16, top = Math.round(60 * dpr); this.view0 = { x: camX / s, y: camY / s, w: w / s, h: h / s }; this.screen0 = { w: w / s - 16, h: Math.max(16, (h - top) / s - 8) };
    ctx.fillStyle = '#120d1f'; ctx.fillRect(0, 0, w, h);
    this.view.clock = this.time; this.view.draw(ctx, w, h, camX, camY, cell, () => {
      // People that plugins draw stand among the others, so whoever is lower on the map is in front.
      const extra = this.runners.flatMap(r => r.world.filter(d => d[0] === 'person')).map(([, look, x, y, dir, walking]) => ({ a: { look: Number(look), dir: DIRS.includes(dir as Dir) ? dir : 'down', tile: 0, walked: walking ? 0.01 + this.time * 4 : 0 } as Actor, s: [Number(x) * s, Number(y) * s] as [number, number] }));
      const all = [...this.behind().map(a => ({ a, s: [a.x * cell, a.y * cell] as [number, number] })), ...[this.hero, ...this.people.filter(a => a.there && (a.look >= 0 || a.tile))].map(a => ({ a, s: spot(a) }))].concat(extra).sort((p, n) => p.s[1] - n.s[1]);
      for (const { a, s: [x, y] } of all) {
        const big = a.look >= OWN ? cell * this.art.reach(a.look) : a.look >= BEAST ? cell * 3 : 0; if (x < camX - cell - big || y < camY - cell || x > camX + w + big || y > camY + h + cell + big) continue;
        if (a.tile) { this.art.tile(ctx, this.sets, a.tile, x - camX, y - camY, cell, this.time); continue; }
        // Things with a picture of their own may be a rug or a tree, so only the ones that walk get a shadow.
        if (a.look < OWN || !a.ev || this.art.walks(a.look)) { ctx.fillStyle = 'rgba(43,29,56,.28)'; ctx.beginPath(); ctx.ellipse(x - camX + cell / 2, y - camY + cell * 0.84, cell * 0.36, cell * 0.13, 0, 0, 7); ctx.fill(); }
        const f = a.walked ? [1, 0, 1, 2][Math.floor(a.walked * 2) % 4] : 1;
        this.art.person(ctx, a.look, a.dir, f, x - camX, y - camY, cell);
      }
    }, 100);
    for (const f of this.films.values()) if (f.where === 'this' || f.where === 'player') { const a = f.where === 'player' ? this.hero : this.people.find(q => q.key === f.key), [x, y] = a ? spot(a) : [0, 0]; f.reel.at((x - camX + cell / 2) / dpr, (y - camY + cell) / dpr, f.wide * cell / dpr, !!a?.there); }
    for (const r of this.runners) this.paint(ctx, r.world, -camX, -camY, s);
    this.tints(ctx, w, h, camX, camY, s);
    // The display starts below the Edit button and a little in from the side.
    for (const r of this.runners) this.paint(ctx, r.hud, 8 * s, top, s);
    if (this.sting) { ctx.fillStyle = `rgba(130,40,170,${this.sting * .3})`; ctx.fillRect(0, 0, w, h); }
    if (this.dark) { ctx.fillStyle = `rgba(10,6,20,${this.dark})`; ctx.fillRect(0, 0, w, h); }
  }
}
