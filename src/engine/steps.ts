import type { Dir } from './project';
import type { Media } from './films';

/** What an event does, one step after another. Adding an entry to STEPS adds a step to the engine and to the editor. */
export interface Step { do: string; [key: string]: unknown }
export type Cond = { test: 'switch'; name: string; is: boolean } | { test: 'number'; name: string; op: Op; value: number | string } | { test: 'item'; item: number; count: number } | { test: 'room'; item: number; count: number } | { test: 'party'; who: number; is: boolean } | { test: 'effect'; effect: number; is: boolean } | { test: 'class'; who: number; /** 0 is no class */ job: number; is: boolean } | { test: 'first' };
export type Op = '=' | '≠' | '>' | '≥' | '<' | '≤';
export const OPS: Op[] = ['≥', '=', '≠', '>', '<', '≤'];
export const compare = (a: number, op: Op, b: number) => op === '=' ? a === b : op === '≠' ? a !== b : op === '>' ? a > b : op === '≥' ? a >= b : op === '<' ? a < b : a <= b;
export interface Option { text: string; steps: Step[] }

/** How the editor shows one value of a step. */
export type FieldKind = 'long' | 'text' | 'switch' | 'number' | 'value' | 'pick' | 'place' | 'path' | 'look' | 'cond' | 'steps' | 'options' | 'item' | 'foes' | 'skill' | 'song' | 'sound' | 'goods' | 'friend' | 'effect' | 'film' | 'spot' | 'class' | 'drops';
export interface Field { key: string; kind: FieldKind; label: string; /** What sort of file this is about */ media?: Media; from?: [string | boolean, string][]; min?: number; max?: number; optional?: boolean; /** The player can be picked too */ hero?: boolean; /** And so can everyone at once, as -1. For a class, -1 lets the player choose. */ all?: boolean; /** What a plugin's field starts as */ value?: unknown; /** Only shown while this is true */ only?(s: Step): boolean; /** The same for a plugin's field, as plain data: other fields, and what each has to be */ when?: Record<string, string[]> }
/** Whether a field matters with what is chosen in the others */
export const wanted = (f: Field, s: Step) => (!f.only || f.only(s)) && Object.entries(f.when ?? {}).every(([k, list]) => list.includes(String(s[k])));

/** What a step may ask the running game to do. */
export interface Play {
  text(s: string): string; value(v: unknown): number; test(c: Cond): boolean;
  setSwitch(name: string, on: boolean): void; getSwitch(name: string): boolean; setNumber(name: string, v: number): void;
  speak(name: string, text: string): void; readonly speaking: boolean;
  ask(text: string, options: string[]): void; takeAnswer(): number | null;
  go(map: number, x: number, y: number, dir: Dir | ''): void; fade(dark: boolean): void; readonly fading: boolean;
  walk(who: string, d: Dir, /** The other direction of a diagonal step */ side?: Dir): boolean; walking(who: string): boolean; turn(who: string, d: Dir | 'player'): void;
  look(n: number): void; remove(): void; shake(seconds: number): void;
  give(item: number, count: number): string; heal(what: 'hp' | 'mp' | 'full', n: number): void; /** Gives back what to tell the player */ gain(n: number): string[];
  /** Changes how much the bag holds. Gives back what to tell the player, or nothing if that changed nothing. */
  stretch(what: 'spaces' | 'weight', op: string, n: number): string;
  /** Runs a fight and says how it went. With `over`, losing ends the game instead. */
  fight(foes: number[], canRun: boolean, over: boolean, /** `Drops` for beating all of them */ prize?: unknown): Generator<Wait | { at: Step } | { park: true }, 'won' | 'lost' | 'ran', void>;
  /** Opens a shop until the player leaves, and says how many things were bought. `percent` is how its prices compare to the usual ones. */
  shop(goods: number[], sells: boolean, percent: number): Generator<Wait, number, void>;
  /** Opens the save screen until the player leaves it. */
  saveScreen(): Generator<Wait, void, void>;
  /** Changes the music until the player goes to a map with its own. Without a song, goes back to the map's. */
  tune(song: string | null): void; sound(kind: string): void; /** Music for the next fight only */ fightSong(song: string | null): void;
  /** Shows an image, GIF or video. False when the player skipped it or it could not be shown. */
  showFilm(who: unknown, o: Record<string, unknown>): Generator<Wait, boolean, void>; /** null hides everything */ hideFilm(who: unknown): void;
  /** Ends the game: the credits roll, and then the title comes back. */
  finish(title: string, text: string): Generator<Wait, void, void>;
  /** Gives back the name of the skill, and whoever learned it unless that is the player on their own. */
  teach(skill: number, who: number): [string, string] | null;
  /** Changes someone's class, 0 for none. Gives back what to tell the player, or nothing if that changed nothing. */
  become(job: number, who: number, keep: boolean): string;
  /** What someone can choose from, or nothing when they are not in the party. `of` is who, unless that is the player on their own. */
  jobs(who: number): { of: string; list: { id: number; name: string; about: string }[] };
  /** Gives back their name, or nothing if that changed nothing. */
  company(who: number, join: boolean): string;
  /** Lays an effect on someone in the party, or ends it. 0 ends every effect, and -1 means everyone. Gives back what to tell the player. */
  afflict(effect: number, who: number, on: boolean): string;
  /** Destroys what someone in the party wears in one spot, by its id, or with `all` in every spot for armor. -1 means everyone. Gives back what to tell the player. */
  wreck(what: string, who: number): string[];
  readonly me: string;
  /** Runs a step that a plugin added */
  plugin(id: number, key: string, s: Step, all: (steps: Step[]) => Run): Run;
}
/** Hold the event until this returns true. */
export interface Wait { until(dt: number): boolean }
/** `park`: what comes next needs the map, so in a fight it has to wait until that is over. */
export type Run = Generator<Wait | { at: Step } | { park: true }, 'stop' | void, void>;
export interface StepDef { label: string; words: string; fields: Field[]; /** Belongs to a plugin that is switched off */ off?: boolean; /** Something to know about it, shown in the editor */ note?: string; make(): Step; run(s: Step, g: Play, all: (steps: Step[]) => Run): Run }

const WHO: Field['from'] = [['this', 'This one'], ['player', 'Player']];
const DIRS: Field['from'] = [['down', 'Down'], ['left', 'Left'], ['right', 'Right'], ['up', 'Up']];
export const PATH: Record<string, Dir> = { d: 'down', l: 'left', r: 'right', u: 'up' };
/** Diagonal steps in a path, by where the letters sit around S on a keyboard */
export const SLANT: Record<string, [Dir, Dir]> = { q: ['up', 'left'], e: ['up', 'right'], z: ['down', 'left'], c: ['down', 'right'] };
const list = (v: unknown) => (Array.isArray(v) ? v : []) as Step[];
const pause = (sec: number): Wait => { let t = sec; return { until: dt => (t -= dt) <= 0 }; };

/** A step that shows one of the person's own files */
function shows(media: Media, label: string, words: string, note?: string): StepDef {
  const image = media === 'image', video = media === 'video';
  const time: Field['from'] = image ? [['tap', 'Until the player taps or presses Talk'], ['secs', 'For some seconds'], ['stay', 'Until it is hidden']] : [['once', 'Once, to its end'], ['secs', 'Over and over, for some seconds'], ['stay', 'Over and over, until it is hidden']];
  return {
    label, words, ...(note ? { note } : {}),
    fields: [
      { key: 'film', kind: 'film', label: 'Which one', media },
      { key: 'where', kind: 'pick', label: 'Where', from: [['mid', 'In the middle of the screen'], ['top', 'At the top of the screen'], ['full', 'Over the whole screen'], ['this', 'On the map, at this event'], ['player', 'On the map, at the player']] },
      { key: 'part', kind: 'value', label: 'Width, % of the screen', min: 5, max: 100, when: { where: ['mid', 'top'] } },
      { key: 'squares', kind: 'value', label: 'Width in squares', min: .25, max: 40, when: { where: ['this', 'player'] } },
      { key: 'time', kind: 'pick', label: 'How long', from: time },
      { key: 'secs', kind: 'value', label: 'Seconds', min: .1, max: 600, when: { time: ['secs'] } },
      { key: 'then', kind: 'pick', label: 'Meanwhile', from: [['wait', 'The event waits until it is over'], ['go', 'The event goes on at once']], when: { time: ['once', 'secs'] } },
      { key: 'skip', kind: 'pick', label: 'Skipping', from: [['yes', 'The player can skip it'], ['no', 'No skipping']], when: { time: ['once', 'secs'], then: ['wait'] } },
      ...(video ? [{ key: 'sound', kind: 'pick', label: 'Its sound', from: [['alone', 'With its sound, and the music quiet'], ['mix', 'With its sound over the music'], ['no', 'Without its sound']] } as Field] : []),
    ],
    make: () => ({ do: media, film: 0, where: video ? 'full' : 'mid', part: 80, squares: 2, time: image ? 'tap' : 'once', secs: 3, then: 'wait', skip: 'yes', ...(video ? { sound: 'alone' } : {}) }),
    *run(s, g) { yield* g.showFilm(s.film, { where: s.where, width: g.value(s.where === 'this' || s.where === 'player' ? s.squares : s.part), time: s.time, seconds: g.value(s.secs), wait: s.then !== 'go', skip: s.skip !== 'no', sound: s.sound }); },
  };
}

export const STEPS: Record<string, StepDef> = {
  say: {
    label: 'Say', words: 'talk text dialogue message speak',
    fields: [{ key: 'text', kind: 'long', label: 'What is said' }, { key: 'who', kind: 'text', label: 'Speaker', optional: true }],
    make: () => ({ do: 'say', text: '' }),
    *run(s, g) { for (const box of String(s.text ?? '').split(/\n\s*\n/)) if (box.trim()) { g.speak(s.who === undefined || s.who === '' ? g.me : g.text(String(s.who)), g.text(box.trim())); yield { until: () => !g.speaking }; } },
  },
  ask: {
    label: 'Ask', words: 'choice choose question options yes no answer',
    fields: [{ key: 'text', kind: 'long', label: 'Question' }, { key: 'options', kind: 'options', label: 'Answers' }],
    make: () => ({ do: 'ask', text: '', options: [{ text: 'Yes', steps: [] }, { text: 'No', steps: [] }] }),
    *run(s, g, all) {
      const options = (s.options ?? []) as Option[]; if (!options.length) return;
      g.ask(g.text(String(s.text ?? '')), options.map(o => g.text(o.text)));
      let n: number | null = null; yield { until: () => (n = g.takeAnswer()) !== null };
      return yield* all(options[n!]?.steps ?? []);
    },
  },
  if: {
    label: 'If', words: 'condition check when else first time only',
    fields: [{ key: 'test', kind: 'cond', label: 'If' }, { key: 'then', kind: 'steps', label: 'Then' }, { key: 'else', kind: 'steps', label: 'Otherwise' }],
    make: () => ({ do: 'if', test: { test: 'switch', name: '', is: true }, then: [], else: [] }),
    *run(s, g, all) { return yield* all(list(g.test(s.test as Cond) ? s.then : s.else)); },
  },
  switch: {
    label: 'Switch', words: 'flag turn on off variable quest remember',
    fields: [{ key: 'name', kind: 'switch', label: 'Switch' }, { key: 'on', kind: 'pick', label: 'Turn', from: [['on', 'On'], ['off', 'Off'], ['flip', 'The other way']] }],
    make: () => ({ do: 'switch', name: '', on: 'on' }),
    *run(s, g) { const n = String(s.name); g.setSwitch(n, s.on === 'flip' ? !g.getSwitch(n) : s.on === 'on'); },
  },
  number: {
    label: 'Number', words: 'variable add take set count gold money score random math',
    fields: [{ key: 'name', kind: 'number', label: 'Number' }, { key: 'op', kind: 'pick', label: 'Change', from: [['add', 'Add'], ['take', 'Take away'], ['set', 'Set to'], ['random', 'Random, 1 to']] }, { key: 'value', kind: 'value', label: 'Amount' }],
    make: () => ({ do: 'number', name: '', op: 'add', value: 1 }),
    *run(s, g) { const n = String(s.name), v = g.value(s.value), now = g.value(n); g.setNumber(n, s.op === 'add' ? now + v : s.op === 'take' ? now - v : s.op === 'random' ? 1 + Math.floor(Math.random() * Math.max(1, v)) : v); },
  },
  item: {
    label: 'Item', words: 'give take get lose inventory equipment weapon armor bag key potion treasure',
    fields: [{ key: 'op', kind: 'pick', label: 'Give or take', from: [['give', 'Give'], ['take', 'Take away']] }, { key: 'item', kind: 'item', label: 'Item' }, { key: 'count', kind: 'value', label: 'How many', min: 1, max: 99 }, { key: 'tell', kind: 'pick', label: 'Message', from: [[true, 'Say so'], [false, 'Say nothing']] }],
    make: () => ({ do: 'item', op: 'give', item: 0, count: 1, tell: true }),
    *run(s, g) { const n = Math.max(1, g.value(s.count)), name = g.give(Number(s.item), s.op === 'take' ? -n : n); if (name && String(s.tell) !== 'false') { g.speak('', s.op === 'take' ? `Gave up ${name}${n > 1 ? ` ×${n}` : ''}.` : `Got ${name}${n > 1 ? ` ×${n}` : ''}!`); yield { until: () => !g.speaking }; } },
  },
  bag: {
    label: 'Change bag size', words: 'inventory space spaces slots weight carry capacity limit backpack bigger smaller upgrade', note: 'Only changes a limit that is switched on. Tap the map name, then Edit bag.',
    fields: [{ key: 'what', kind: 'pick', label: 'What changes', from: [['spaces', 'Spaces in the bag'], ['weight', 'Weight the party can carry']] }, { key: 'op', kind: 'pick', label: 'How', from: [['add', 'More, by'], ['take', 'Less, by'], ['set', 'Exactly']] }, { key: 'value', kind: 'value', label: 'How much', min: 0, max: 99999 }, { key: 'tell', kind: 'pick', label: 'Message', from: [[true, 'Say so'], [false, 'Say nothing']] }],
    make: () => ({ do: 'bag', what: 'spaces', op: 'add', value: 5, tell: true }),
    *run(s, g) { const told = g.stretch(s.what === 'weight' ? 'weight' : 'spaces', String(s.op), g.value(s.value)); if (told && String(s.tell) !== 'false') { g.speak('', told); yield { until: () => !g.speaking }; } },
  },
  wreck: {
    label: 'Destroy armor', words: 'break equipped equipment gear shield helmet head body lose remove smash acid', note: 'Only what they are wearing is destroyed. Spares in the bag are safe.',
    fields: [{ key: 'what', kind: 'spot', label: 'What' }, { key: 'who', kind: 'friend', label: 'Whose', hero: true, all: true }, { key: 'tell', kind: 'pick', label: 'Message', from: [[true, 'Say so'], [false, 'Say nothing']] }],
    make: () => ({ do: 'wreck', what: 'all', who: 0, tell: true }),
    *run(s, g) { const told = g.wreck(String(s.what), Number(s.who ?? 0)); if (String(s.tell) !== 'false') for (let i = 0; i < told.length; i += 2) { g.speak('', told.slice(i, i + 2).join('\n')); yield { until: () => !g.speaking }; } },
  },
  heal: {
    label: 'Heal or hurt', words: 'hp mp health damage inn rest recover magic',
    fields: [{ key: 'op', kind: 'pick', label: 'What', from: [['full', 'Heal everything'], ['hp', 'Give HP'], ['-hp', 'Take HP'], ['mp', 'Give MP'], ['-mp', 'Take MP']] }, { key: 'value', kind: 'value', label: 'How much', min: 0, max: 9999 }],
    make: () => ({ do: 'heal', op: 'full', value: 10 }),
    *run(s, g) { const op = String(s.op), n = g.value(s.value); if (op === 'full') g.heal('full', 0); else g.heal(op.endsWith('mp') ? 'mp' : 'hp', op[0] === '-' ? -n : n); },
  },
  effect: {
    label: 'Effect', words: 'poison sleep status ailment cure condition curse buff heal blind silence',
    fields: [{ key: 'op', kind: 'pick', label: 'What', from: [['give', 'Someone gets'], ['cure', 'Someone is cured of']] }, { key: 'effect', kind: 'effect', label: 'Effect' }, { key: 'who', kind: 'friend', label: 'Who', hero: true, all: true }, { key: 'tell', kind: 'pick', label: 'Message', from: [[true, 'Say so'], [false, 'Say nothing']] }],
    make: () => ({ do: 'effect', op: 'give', effect: 0, who: 0, tell: true }),
    *run(s, g) { const told = g.afflict(Number(s.effect), Number(s.who ?? 0), s.op !== 'cure'); if (told && String(s.tell) !== 'false') { g.speak('', told); yield { until: () => !g.speaking }; } },
  },
  xp: {
    label: 'Give experience', words: 'xp level up exp reward', fields: [{ key: 'value', kind: 'value', label: 'How much', min: 0, max: 99999 }], make: () => ({ do: 'xp', value: 10 }),
    *run(s, g) { const told = g.gain(g.value(s.value)); for (let i = 0; i < told.length; i += 4) { g.speak('', told.slice(i, i + 4).join('\n')); yield { until: () => !g.speaking }; } },
  },
  shop: {
    label: 'Shop', words: 'buy sell store merchant trade market price',
    fields: [{ key: 'goods', kind: 'goods', label: 'For sale' }, { key: 'sell', kind: 'pick', label: 'Selling', from: [[true, 'The player can sell things too'], [false, 'Only buying']] }, { key: 'percent', kind: 'value', label: 'Prices, % of the usual', min: 0, max: 1000 }],
    make: () => ({ do: 'shop', goods: [], sell: true, percent: 100 }),
    *run(s, g) { yield* g.shop((s.goods ?? []) as number[], String(s.sell) !== 'false', g.value(s.percent ?? 100)); },
  },
  save: {
    label: 'Save screen', words: 'save point game slot load crystal inn bed', fields: [], note: 'Loading does not carry on with this event, so make this the last step.', make: () => ({ do: 'save' }),
    *run(_, g) { yield* g.saveScreen(); },
  },
  battle: {
    label: 'Battle', words: 'fight monster enemy boss encounter combat attack',
    fields: [{ key: 'foes', kind: 'foes', label: 'Against' }, { key: 'prize', kind: 'drops', label: 'Extra for beating the group' }, { key: 'run', kind: 'pick', label: 'Running away', from: [[true, 'The player can run'], [false, 'No running away']] }, { key: 'lose', kind: 'pick', label: 'If the player loses', from: [['over', 'Losing is game over'], ['on', 'Losing carries on, with 1 HP']] }, { key: 'song', kind: 'song', label: 'Music', from: [['', 'The usual battle music']] }, { key: 'win', kind: 'steps', label: 'After winning' }, { key: 'lost', kind: 'steps', label: 'After losing', only: s => s.lose === 'on' }],
    make: () => ({ do: 'battle', foes: [], run: true, lose: 'over', win: [], lost: [] }),
    // Running away ends the event, so nothing after the fight happens as if it was won.
    *run(s, g, all) { g.fightSong(s.song ? String(s.song) : null); const how = yield* g.fight((s.foes ?? []) as number[], String(s.run) !== 'false', s.lose !== 'on', s.prize); return how === 'ran' ? 'stop' : yield* all(list(how === 'won' ? s.win : s.lost)); },
  },
  party: {
    label: 'Party', words: 'join leave member friend companion team ally recruit',
    fields: [{ key: 'op', kind: 'pick', label: 'Join or leave', from: [['join', 'Joins the party'], ['leave', 'Leaves the party']] }, { key: 'who', kind: 'friend', label: 'Who' }, { key: 'tell', kind: 'pick', label: 'Message', from: [[true, 'Say so'], [false, 'Say nothing']] }],
    make: () => ({ do: 'party', op: 'join', who: 0, tell: true }),
    *run(s, g) { const name = g.company(Number(s.who), s.op !== 'leave'); if (name && String(s.tell) !== 'false') { g.speak('', s.op === 'leave' ? `${name} left the party.` : `${name} joined the party!`); yield { until: () => !g.speaking }; } },
  },
  teach: {
    label: 'Teach skill', words: 'learn magic spell ability', fields: [{ key: 'who', kind: 'friend', label: 'Who learns it', hero: true }, { key: 'skill', kind: 'skill', label: 'Skill' }], make: () => ({ do: 'teach', who: 0, skill: 0 }),
    *run(s, g) { const did = g.teach(Number(s.skill), Number(s.who ?? 0)); if (did) { g.speak('', did[1] ? `${did[1]} learned ${did[0]}!` : `Learned ${did[0]}!`); yield { until: () => !g.speaking }; } },
  },
  class: {
    label: 'Change class', words: 'job role profession warrior mage choose pick become promote',
    fields: [{ key: 'who', kind: 'friend', label: 'Whose class', hero: true }, { key: 'job', kind: 'class', label: 'New class', all: true }, { key: 'keep', kind: 'pick', label: 'Skills from before', from: [[false, 'Skills of the old class are lost'], [true, 'Skills they know are kept']] }, { key: 'tell', kind: 'pick', label: 'Message', from: [[true, 'Say so'], [false, 'Say nothing']] }],
    make: () => ({ do: 'class', who: 0, job: -1, keep: false, tell: true }),
    *run(s, g) {
      const who = Number(s.who ?? 0); let job = Number(s.job);
      if (job === -1) {
        const { of, list } = g.jobs(who); if (!list.length) return;
        for (;;) {
          let n: number | null = null; const picked: Wait = { until: () => (n = g.takeAnswer()) !== null };
          g.ask(of ? `Which class for ${of}?` : 'Which class?', list.map(j => j.name)); yield picked; const j = list[n!]; if (!j) return;
          g.ask(`${j.name}${j.about ? `: ${j.about}` : ''}`, ['Choose this', 'Go back']); yield picked; if (!n) { job = j.id; break; }
        }
      }
      const told = g.become(job, who, String(s.keep) === 'true'); if (told && String(s.tell) !== 'false') { g.speak('', told); yield { until: () => !g.speaking }; }
    },
  },
  go: {
    label: 'Go to map', words: 'transfer teleport door enter exit move player',
    fields: [{ key: 'to', kind: 'place', label: 'Where' }, { key: 'dir', kind: 'pick', label: 'Facing', from: [['', 'Same way'], ...DIRS!] }],
    make: () => ({ do: 'go', to: null, dir: '' }),
    *run(s, g) {
      const to = s.to as { map: number; x: number; y: number } | null; if (!to) return;
      g.fade(true); yield { until: () => !g.fading }; g.go(to.map, to.x, to.y, (s.dir ?? '') as Dir); g.fade(false); yield { until: () => !g.fading };
    },
  },
  walk: {
    label: 'Walk', words: 'move route path step',
    fields: [{ key: 'who', kind: 'pick', label: 'Who', from: WHO }, { key: 'path', kind: 'path', label: 'Path' }],
    make: () => ({ do: 'walk', who: 'this', path: '' }),
    *run(s, g) {
      const who = String(s.who);
      for (const k of String(s.path ?? '')) {
        const [d, side] = SLANT[k] ?? [PATH[k]]; if (!d) continue;
        // Something in the way: try for a second, then carry on so the game never hangs.
        let left = 1; yield { until: dt => g.walk(who, d, side) || (left -= dt) <= 0 }; yield { until: () => !g.walking(who) };
      }
    },
  },
  turn: {
    label: 'Turn', words: 'face direction look at',
    fields: [{ key: 'who', kind: 'pick', label: 'Who', from: WHO }, { key: 'dir', kind: 'pick', label: 'Facing', from: [...DIRS!, ['player', 'The player']] }],
    make: () => ({ do: 'turn', who: 'this', dir: 'down' }),
    *run(s, g) { g.turn(String(s.who), s.dir as Dir); },
  },
  wait: {
    label: 'Wait', words: 'pause delay seconds',
    fields: [{ key: 'time', kind: 'value', label: 'Seconds', min: 0, max: 60 }], make: () => ({ do: 'wait', time: 1 }),
    *run(s, g) { yield pause(g.value(s.time)); },
  },
  repeat: {
    label: 'Repeat', words: 'loop times again',
    fields: [{ key: 'times', kind: 'value', label: 'Times', min: 1, max: 999 }, { key: 'steps', kind: 'steps', label: 'These steps' }], make: () => ({ do: 'repeat', times: 3, steps: [] }),
    *run(s, g, all) { for (let n = Math.min(999, g.value(s.times)); n > 0; n--) if ((yield* all(list(s.steps))) === 'stop') return 'stop'; },
  },
  look: {
    label: 'Change look', words: 'graphic sprite appearance disguise',
    fields: [{ key: 'look', kind: 'look', label: 'Looks like' }], make: () => ({ do: 'look', look: 0 }), *run(s, g) { g.look(Number(s.look)); },
  },
  remove: { label: 'Remove this', words: 'erase delete hide vanish disappear', fields: [], make: () => ({ do: 'remove' }), *run(_, g) { g.remove(); } },
  fade: {
    label: 'Fade', words: 'screen black dark light', fields: [{ key: 'to', kind: 'pick', label: 'To', from: [['black', 'Black'], ['clear', 'Clear']] }], make: () => ({ do: 'fade', to: 'black' }),
    *run(s, g) { g.fade(s.to === 'black'); yield { until: () => !g.fading }; },
  },
  shake: { label: 'Shake screen', words: 'earthquake rumble', fields: [{ key: 'time', kind: 'value', label: 'Seconds', min: 0, max: 20 }], make: () => ({ do: 'shake', time: 1 }), *run(s, g) { g.shake(g.value(s.time)); } },
  stop: { label: 'Stop here', words: 'end exit event', fields: [], make: () => ({ do: 'stop' }), *run() { return 'stop'; } },
  music: {
    label: 'Play music', words: 'song tune bgm silence stop quiet', fields: [{ key: 'song', kind: 'song', label: 'Music', from: [['', 'The map’s own music'], ['none', 'Silence']] }], make: () => ({ do: 'music', song: 'sad' }),
    *run(s, g) { const k = String(s.song ?? ''); g.tune(k === 'none' ? '' : k || null); },
  },
  image: shows('image', 'Show image', 'picture photo png jpg jpeg webp cutscene art'),
  gif: shows('gif', 'Show GIF', 'animation animated moving image picture'),
  video: shows('video', 'Play video', 'show mov mp4 webm movie film clip cutscene', 'MP4, MOV or WebM.'),
  hide: {
    label: 'Hide image, GIF or video', words: 'gif picture movie film clip stop remove close', fields: [{ key: 'film', kind: 'film', label: 'Which one', all: true }],
    make: () => ({ do: 'hide', film: -1 }), *run(s, g) { g.hideFilm(s.film === -1 ? null : s.film); },
  },
  sound: { label: 'Play sound', words: 'noise effect sfx se audio mp3 wav ogg', fields: [{ key: 'sound', kind: 'sound', label: 'Sound' }], make: () => ({ do: 'sound', sound: 'good' }), *run(s, g) { g.sound(String(s.sound)); } },
  end: {
    label: 'End the game', words: 'ending credits finish roll the end complete win title',
    fields: [{ key: 'title', kind: 'text', label: 'Last words' }, { key: 'text', kind: 'long', label: 'Credits, with an empty line between parts' }],
    make: () => ({ do: 'end', title: 'The End', text: '' }), *run(s, g) { yield* g.finish(g.text(String(s.title ?? '')), g.text(String(s.text ?? ''))); return 'stop'; },
  },
  note: { label: 'Note', words: 'comment reminder', fields: [{ key: 'text', kind: 'long', label: 'Note to yourself' }], make: () => ({ do: 'note', text: '' }), *run() { /* only for the author */ } },
};

/** Steps that need the map or a screen of their own. In a monster's event they wait until the fight is over, and so does everything after them. */
export const afterFight = (key: string) => key.includes('.') || ['shop', 'save', 'battle', 'party', 'go', 'walk', 'turn', 'look', 'remove', 'fade', 'end'].includes(key);

/** Visits every step, including the ones inside other steps. */
export function visit(steps: Step[], fn: (s: Step) => void) {
  for (const s of steps) {
    fn(s);
    for (const f of STEPS[s.do]?.fields ?? []) { if (f.kind === 'steps') visit(list(s[f.key]), fn); if (f.kind === 'options') for (const o of (s[f.key] ?? []) as Option[]) visit(o.steps, fn); }
  }
}
/** Every place a switch or number is named, with a way to rename it there. */
export function names(steps: Step[], when: Cond[], fn: (kind: 'switch' | 'number', name: string, put: (n: string) => void) => void) {
  const cond = (c: Cond) => { if (c.test === 'first' || c.test === 'item' || c.test === 'room' || c.test === 'party' || c.test === 'effect' || c.test === 'class') return; fn(c.test, c.name, n => { c.name = n; }); if (c.test === 'number' && typeof c.value === 'string') fn('number', c.value, n => { c.value = n; }); };
  when.forEach(cond);
  visit(steps, s => { for (const f of STEPS[s.do]?.fields ?? []) {
    if (f.kind === 'switch' || f.kind === 'number') fn(f.kind, String(s[f.key] ?? ''), n => { s[f.key] = n; });
    if (f.kind === 'value' && typeof s[f.key] === 'string') fn('number', String(s[f.key]), n => { s[f.key] = n; });
    if (f.kind === 'cond' && s[f.key]) cond(s[f.key] as Cond);
    // Numbers can be shown in text by writing {gold}.
    if (f.kind === 'long' || f.kind === 'options') for (const hit of (f.kind === 'long' ? String(s[f.key] ?? '') : ((s[f.key] ?? []) as Option[]).map(o => o.text).join('\n')).matchAll(/\{([^{}\n]+)\}/g)) {
      const old = hit[1]; if (old === 'player') continue;
      fn('number', old, n => { const swap = (t: string) => t.replaceAll(`{${old}}`, `{${n}}`); if (f.kind === 'long') s[f.key] = swap(String(s[f.key])); else (s[f.key] as Option[]).forEach(o => { o.text = swap(o.text); }); });
    }
  } });
}
