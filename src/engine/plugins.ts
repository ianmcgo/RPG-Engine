import runtime from './runtime.worker.js';
import { STEPS, Field, FieldKind, Step, PATH } from './steps';
import type { Project } from './project';

/** A plugin as it is kept in the project. Everything in `meta` came from running the code, never from hand. */
export interface Plugin { id: number; code: string; on: boolean; asked: string; values: Record<string, unknown>; meta: Meta; /** Why it was switched off, if it broke */ fault?: string }
export interface Setting { label: string; kind: 'number' | 'text' | 'yesno' | 'color' | 'pick' | 'look'; value: unknown; min?: number; max?: number; from?: [string, string][] }
export interface Meta { name: string; about: string; how: string; settings: Record<string, Setting>; steps: Record<string, { label: string; words: string; fields: Field[] }>; buttons: Record<string, { label: string; key: string; shown: boolean }> }
export type Draw = [string, ...unknown[]];
export type Cmd = [string, ...unknown[]];
export interface OpCall { op: string; args: unknown[] }

const KINDS: FieldKind[] = ['long', 'text', 'switch', 'number', 'value', 'pick', 'place', 'look', 'steps', 'options', 'item', 'foes', 'skill', 'goods', 'friend', 'effect', 'film', 'class'];
const text = (v: unknown, max: number) => String(v ?? '').slice(0, max);
const record = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, any>;
const pairs = (v: unknown): [string, string][] => (Array.isArray(v) ? v : []).slice(0, 40).map(o => Array.isArray(o) ? [text(o[0], 60), text(o[1] ?? o[0], 60)] : [text(o, 60), text(o, 60)]);
const plainKey = (k: string) => /^[\w-]{1,40}$/.test(k) && k !== '__proto__';
/** Checks what a plugin says about itself. Throws in words that Claude can act on. */
export function readMeta(raw: unknown): Meta {
  const d = record(raw), out: Meta = { name: text(d.name, 40).trim(), about: text(d.about, 300), how: text(d.how, 600), settings: {}, steps: {}, buttons: {} };
  if (!out.name) throw new Error('The plugin needs a name.');
  for (const [k, v] of Object.entries(record(d.settings))) {
    if (!plainKey(k)) throw new Error(`The setting name "${k}" may only use letters, digits, - and _.`);
    if (!['number', 'text', 'yesno', 'color', 'pick', 'look'].includes(v?.kind)) throw new Error(`Setting "${k}" has the unknown kind "${v?.kind}". Use number, text, yesno, color, pick or look.`);
    if (v.value === undefined || v.value === null) throw new Error(`Setting "${k}" needs a starting value.`);
    out.settings[k] = { label: text(v.label ?? k, 60), kind: v.kind, value: v.value, ...(Number.isFinite(v.min) ? { min: v.min } : {}), ...(Number.isFinite(v.max) ? { max: v.max } : {}), ...(v.kind === 'pick' ? { from: pairs(v.from) } : {}) };
  }
  for (const [k, v] of Object.entries(record(d.steps))) {
    if (!plainKey(k)) throw new Error(`The step name "${k}" may only use letters, digits, - and _.`);
    if (!v?.runs) throw new Error(`Step "${k}" has no run function.`);
    out.steps[k] = { label: text(v.label ?? k, 40), words: text(v.words, 200).toLowerCase(), fields: (Array.isArray(v.fields) ? v.fields : []).slice(0, 12).map((f: any) => {
      if (!KINDS.includes(f?.kind)) throw new Error(`Step "${k}" has a field of the unknown kind "${f?.kind}". Use ${KINDS.join(', ')}.`);
      if (!plainKey(String(f.key)) || f.key === 'do') throw new Error(`Step "${k}" has a field without a usable key.`);
      return { key: String(f.key), kind: f.kind, label: text(f.label ?? f.key, 60), value: f.value, ...(f.kind === 'pick' ? { from: pairs(f.from) } : {}), ...(Number.isFinite(f.min) ? { min: f.min } : {}), ...(Number.isFinite(f.max) ? { max: f.max } : {}), ...(f.kind === 'film' && f.all === true ? { all: true } : {}), ...(f.when ? { when: Object.fromEntries(Object.entries(record(f.when)).slice(0, 6).map(([q, l]) => [text(q, 40), (Array.isArray(l) ? l : [l]).slice(0, 40).map(o => text(o, 60))])) } : {}) } as Field;
    }) };
  }
  for (const [k, v] of Object.entries(record(d.buttons))) { if (!plainKey(k)) throw new Error(`The button name "${k}" may only use letters, digits, - and _.`); out.buttons[k] = { label: text(v?.label ?? k, 14), key: text(v?.key, 1).toLowerCase(), shown: v?.shown !== false }; }
  // X opens the menu. Plugins written before it did move to the first of these keys that is free.
  const keys = Object.values(out.buttons); for (const b of keys) if (b.key === 'x') b.key = ['c', 'v', 'f', 'r', 'q'].find(k => !keys.some(o => o.key === k)) ?? '';
  return out;
}
const START: Partial<Record<FieldKind, () => unknown>> = { value: () => 1, film: () => 0, item: () => 0, class: () => 0, skill: () => 0, foes: () => [], place: () => null, look: () => 0, steps: () => [], options: () => [{ text: 'Yes', steps: [] }, { text: 'No', steps: [] }] };
export const newStep = (id: number, key: string, fields: Field[]): Step => ({ do: `${id}.${key}`, ...Object.fromEntries(fields.map(f => [f.key, structuredClone(f.value) ?? (f.kind === 'pick' ? f.from?.[0]?.[0] ?? '' : START[f.kind]?.() ?? '')])) });

/** Puts the steps of every plugin in the project into the list of steps, for the editor and the engine. */
export function syncSteps(p: Project) {
  dropSteps(k => Number(k.split('.')[0]) < TESTS); for (const g of p.plugins) addSteps(g);
}
/** Plugins under test get numbers from here on, so they never mix with the project's own. */
export const TESTS = 900000;
export function dropSteps(which: (key: string) => boolean) { for (const k of Object.keys(STEPS)) if (k.includes('.') && which(k)) delete STEPS[k]; }
/** Events have had these steps of their own since 0.30, so this one only runs what older projects already use. */
export const OLD = 'Came with the app: GIFs and videos';
export function addSteps(g: Plugin) {
  for (const [key, d] of Object.entries(g.meta.steps)) {
    const id = `${g.id}.${key}`;
    STEPS[id] = { label: g.on ? d.label : `${d.label} (plugin is off)`, words: `${d.words} ${g.meta.name.toLowerCase()} plugin`, off: !g.on || g.id >= TESTS || g.asked === OLD, fields: d.fields, make: () => newStep(g.id, key, d.fields),
      *run(s, game, all) { return yield* game.plugin(g.id, key, s, all); } };
  }
}

/** Plugins from a saved file. What they say about themselves is checked again, and anything unreadable is left out. */
export function tidy(list: unknown): Plugin[] {
  const out: Plugin[] = [];
  for (const g of Array.isArray(list) ? list : []) try {
    if (typeof g?.code !== 'string' || !Number.isInteger(g.id) || g.id < 1 || g.id >= TESTS || out.some(o => o.id === g.id)) continue;
    const steps = Object.fromEntries(Object.entries(record(record(g.meta).steps)).map(([k, v]) => [k, { ...v, runs: true }]));
    out.push({ id: g.id, code: g.code, on: g.on === true, asked: text(g.asked, 4000), values: record(g.values), meta: readMeta({ ...record(g.meta), steps }), ...(g.fault ? { fault: text(g.fault, 400) } : {}) });
  } catch { /* not a plugin */ }
  return out;
}

/** One plugin at work, in a worker of its own, so a crash or an endless loop stays there. */
export class Runner {
  meta: Meta | null = null; dead = ''; hud: Draw[] = []; world: Draw[] = []; tint: [string, number] | null = null; speed = 1; frozen = false;
  buttons: Record<string, { label: string; key: string; shown: boolean }> = {};
  /** Its notes that go into saved games, as text */
  saved = '';
  /** What each scene is waiting for the game to do */
  asks = new Map<string, OpCall | 'done' | 'stop'>(); scenes: string[] = [];
  /** How often it did something that could be noticed, and the slowest answer, for the check */
  did = 0; drew = 0; slow = 0;
  private worker: Worker; private url: string; private pending: number[] = []; private late = 0; private queue: object[] = []; private calls = 0;
  private sent = { map: -1, sw: -1, nu: -1, it: -1, first: true }; private dt = 0;
  constructor(readonly id: number, code: string, private values: Record<string, unknown>, private on: { cmd(r: Runner, c: Cmd): void; fault(r: Runner, message: string): void }) {
    const head = runtime + '\n', lines = head.split('\n').length - 1;
    this.url = URL.createObjectURL(new Blob([head, code, '\n'], { type: 'text/javascript' })); this.worker = new Worker(this.url);
    const at = (n: number) => n > lines ? ` (line ${n - lines})` : '';
    this.worker.onerror = e => { e.preventDefault(); this.fail(`${String(e.message || 'The code could not be read').replace(/^Uncaught /, '')}${at(e.lineno || 0)}`); };
    this.worker.onmessage = ({ data: m }) => {
      if (this.dead) return;
      if (m.t === 'meta') { try { this.meta = readMeta(m.meta); } catch (e) { this.fail((e as Error).message); return; } this.buttons = structuredClone(this.meta.buttons); this.post({ t: 'start', settings: this.settings(), saved: this.saved }); for (const q of this.queue) this.post(q); this.queue = []; return; }
      if (m.t === 'fault') { this.fail(`${m.message}${at((m.lines as number[]).find(n => n > lines) ?? 0)}, in ${m.where}`); return; }
      if (m.t === 'ok') { const t = this.pending.shift(); this.late = 0; if (t) this.slow = Math.max(this.slow, performance.now() - t); }
      if (m.saved) this.saved = m.saved;
      if (m.world) { this.world = m.world; this.hud = m.hud; if (m.world.length || m.hud.length) this.drew++; }
      for (const c of m.cmds ?? []) { this.did++; this.on.cmd(this, c); }
      if (m.t === 'op') { this.did++; this.asks.set(m.call, { op: m.op, args: m.args }); }
      if (m.t === 'done') this.asks.set(m.call, m.stop ? 'stop' : 'done');
      if (m.t === 'scene') this.scenes.push(m.call);
    };
    this.worker.onmessageerror = () => this.fail('It sent something the game cannot read.');
  }
  get idle() { return !!this.dead || !!this.meta && !this.pending.length; }
  /** Chosen settings, falling back to the plugin's own */
  settings() { return Object.fromEntries(Object.entries(this.meta!.settings).map(([k, s]) => [k, this.values[k] ?? s.value])); }
  /** Switches and numbers, each with a count of its changes */
  vars: () => Record<'sw' | 'nu' | 'it', [number, () => object]> = () => ({ sw: [0, () => ({})], nu: [0, () => ({})], it: [0, () => ({})] });
  /** Everything sent carries the newest switches and numbers, so a scene never works with old ones. */
  private post(m: object) {
    if (this.dead) return; if (!this.meta) { this.queue.push(m); return; }
    const v = this.vars(), was = this.sent; m = { ...m, ...(was.sw !== v.sw[0] ? { sw: v.sw[1]() } : {}), ...(was.nu !== v.nu[0] ? { nu: v.nu[1]() } : {}), ...(was.it !== v.it[0] ? { it: v.it[1]() } : {}) }; was.sw = v.sw[0]; was.nu = v.nu[0]; was.it = v.it[0];
    this.pending.push(performance.now()); this.worker.postMessage(m); }
  fail(message: string) { if (this.dead) return; this.stop(); this.dead = message; this.on.fault(this, message); }
  stop() { this.worker.terminate(); URL.revokeObjectURL(this.url); this.hud = []; this.world = []; this.tint = null; this.speed = 1; this.frozen = false; this.buttons = {}; this.scenes = []; this.dead ||= 'stopped'; }
  /** Sends the state of the game once a frame, unless the last one is still being worked on. */
  frame(dt: number, s: object, map: number, solid: () => Uint8Array) {
    if (this.dead) return;
    this.dt += dt;
    if (!this.idle) { if ((this.late += dt) > (this.meta ? 2 : 6)) this.fail(this.meta ? 'It stopped answering. There is probably a loop that never ends.' : 'It took too long to load.'); return; }
    const was = this.sent; this.post({ t: 'frame', dt: this.dt, s, first: was.first, ...(was.map !== map ? { solid: solid() } : {})});
    this.sent.map = map; this.sent.first = false; this.dt = 0;
  }
  step(key: string, step: Step, me: number | null) { const call = 'g' + ++this.calls; this.post({ t: 'step', call, key, step, me }); return call; }
  press(id: string) { this.post({ t: 'press', id }); }
  reply(call: string, value: unknown) { this.asks.delete(call); this.post({ t: 'reply', call, value }); }
}
export const DIRS = Object.values(PATH);

/** Loads the code far enough to learn what the plugin is. */
export function loadMeta(code: string) {
  return new Promise<Meta>((ok, no) => {
    const end = (fn: () => void) => { clearInterval(timer); r.stop(); fn(); };
    const r: Runner = new Runner(0, code, {}, { cmd() { /* not playing */ }, fault: (_, m) => end(() => no(new Error(m))) }), from = performance.now();
    const timer = setInterval(() => { if (r.meta) { const m = r.meta; end(() => ok(m)); } else if (performance.now() - from > 6000) end(() => no(new Error('It never finished loading. Either plugin({ ... }) is not called, or a loop never ends.'))); }, 10);
  });
}
