/** Changed keys and game controllers. Both are turned into the usual keys before anything else sees them, so every screen of the game understands them without knowing. */

/** What a key or button does. Plugin buttons are `b:` and the key that the plugin asked for. */
export type Act = 'up' | 'down' | 'left' | 'right' | 'ok' | 'menu' | `b:${string}`;
export const ACTS: [Act, string][] = [['up', 'Up'], ['down', 'Down'], ['left', 'Left'], ['right', 'Right'], ['ok', 'Talk or choose'], ['menu', 'Menu or back']];
/** Keys as places on the keyboard. The arrows, Enter and Escape come on top and cannot be given away, so nobody can lock themselves out. */
const KEYS: Record<string, string[]> = { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], ok: ['Space', 'KeyE', 'KeyZ'], menu: ['KeyX'] };
const FIXED = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'NumpadEnter', 'Escape'];
/** Controller buttons by their number in the browser's standard layout. The stick and the D-pad come on top. */
const PAD: Record<string, number[]> = { ok: [0], menu: [1, 9] }, SPARE = [2, 3, 5, 4, 7, 6];
/** What the game listens for */
const PLAIN: Record<string, [string, string]> = { up: ['ArrowUp', 'ArrowUp'], down: ['ArrowDown', 'ArrowDown'], left: ['ArrowLeft', 'ArrowLeft'], right: ['ArrowRight', 'ArrowRight'], ok: ['KeyZ', 'z'], menu: ['Escape', 'Escape'] };
const plain = (a: Act) => PLAIN[a] ?? ['', a.slice(2)], DIRS: Act[] = ['up', 'down', 'left', 'right'];
/** The ways a stick can point, clockwise from the right */
const ROUND: Act[][] = [['right'], ['down', 'right'], ['down'], ['down', 'left'], ['left'], ['up', 'left'], ['up'], ['up', 'right']];

const KEPT = 'tile-rpg-maker-controls';
interface Own { keys: Record<string, string[]>; pad: Record<string, number[]> }
type Side = keyof Own;
/** Only what the player changed */
let own: Own = { keys: {}, pad: {} };
try {
  const d = JSON.parse(localStorage.getItem(KEPT) ?? '{}');
  for (const [side, kind] of [['keys', 'string'], ['pad', 'number']] as const) for (const [a, v] of Object.entries(d[side] ?? {})) if ((a in PLAIN || a.startsWith('b:')) && Array.isArray(v) && v.every(q => typeof q === kind)) (own[side] as Record<string, unknown[]>)[a] = v;
} catch { /* the usual controls it is */ }
const remember = () => { try { localStorage.setItem(KEPT, JSON.stringify(own)); } catch { /* they last until the page closes */ } };

let layout: { get(code: string): string | undefined } | undefined;
(navigator as { keyboard?: { getLayoutMap?(): Promise<typeof layout> } }).keyboard?.getLayoutMap?.().then(m => { layout = m; }, () => { /* the names of a US keyboard then */ });
const NAMED: Record<string, string> = { Space: 'Space', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', CapsLock: 'Caps Lock', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/' };
export const keyName = (code: string) => layout?.get(code)?.toUpperCase() ?? NAMED[code] ?? code.replace(/^(Key|Digit)(?=.$)/, '').replace(/^Numpad/, 'Numpad ');
const MAKES: [RegExp, string, string[]][] = [
  [/054c|sony|dualshock|dualsense|playstation/i, 'PlayStation', ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3']],
  [/057e|nintendo|joy-con/i, 'Nintendo', ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'Left stick', 'Right stick']],
  [/045e|xbox|xinput/i, 'Xbox', ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'Left stick', 'Right stick']],
];
export interface InputHost { /** The play screen is up, so keys and buttons belong to the game */ on(): boolean; /** Keys that plugin buttons ask for, with their names */ extra(): { key: string; label: string }[]; /** A controller came, went or was used for the first time */ changed(): void; /** The stick can point diagonally now */ slants(): boolean; /** The controller or a finger was used last */ hands(pad: boolean): void }

export function controls(host: InputHost) {
  const extras = () => host.extra().map(b => `b:${b.key}` as Act);
  /** The keys or buttons for one thing. Plugins only get what the player and the game leave free. */
  function bound(side: 'keys', a: Act): string[]; function bound(side: 'pad', a: Act): number[];
  function bound(side: Side, a: Act): (string | number)[] {
    if (own[side][a]) return own[side][a]; if (a in PLAIN) return (side === 'keys' ? KEYS[a] : PAD[a]) ?? [];
    const all = extras(), taken = new Set<string | number>([...ACTS.map(q => q[0]), ...all.filter(q => own[side][q])].flatMap((q): (string | number)[] => side === 'keys' ? bound('keys', q) : bound('pad', q))), k = a.slice(2);
    if (side === 'keys') return [/\d/.test(k) ? `Digit${k}` : `Key${k.toUpperCase()}`].filter(q => !taken.has(q));
    const free = SPARE.filter(q => !taken.has(q)), n = all.filter(q => !own.pad[q]).indexOf(a); return n >= 0 && n < free.length ? [free[n]] : [];
  }
  const doing = (side: Side, what: string | number) => [...ACTS.map(q => q[0]), ...extras()].find(a => (side === 'keys' ? bound('keys', a) : bound('pad', a)).includes(what as never));
  /** Gives a key or button to one thing. Whatever had it gets the old one in return, so swapping A and B takes one step. */
  function bind(side: Side, a: Act, what: string | number) {
    const mine = own[side] as Record<string, (string | number)[]>, get = (q: Act) => (side === 'keys' ? bound('keys', q) : bound('pad', q)) as (string | number)[], had = get(a), other = doing(side, what); if (other === a) { mine[a] = [what]; remember(); return; }
    if (other) mine[other] = get(other).flatMap(q => q === what ? had.slice(0, 1) : [q]);
    mine[a] = [what]; remember();
  }

  // ---- Waiting for the player to press what they want
  let waiting: ((got: [Side, string | number] | null) => void) | null = null, timer = 0;
  function answer(got: [Side, string | number] | null) { const w = waiting; waiting = null; clearTimeout(timer); w?.(got); }
  /** Asks for one key or button. Escape, a tap or eight seconds of nothing give null. */
  function ask() { answer(null); return new Promise<[Side, string | number] | null>(ok => { waiting = ok; timer = window.setTimeout(() => answer(null), 8000); }); }

  // ---- Keys
  let passing = false; const down = new Map<string, Act>(), eaten = new Set<string>();
  function send(a: Act, type: 'keydown' | 'keyup', repeat = false) { const [code, key] = plain(a); passing = true; try { document.body.dispatchEvent(new KeyboardEvent(type, { code, key, repeat, bubbles: true, cancelable: true })); } finally { passing = false; } }
  const stop = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); };
  function press(e: KeyboardEvent) {
    if (passing || !host.on()) return; const { code } = e;
    if (waiting) {
      if (e.ctrlKey && e.key !== 'Control' || e.metaKey || e.altKey || !code || /^(F\d|Tab$|Control|Alt|Meta|OS)/.test(code)) return;
      stop(e); eaten.add(code); if (e.repeat) return; if (code === 'Escape') answer(null); else if (!FIXED.includes(code)) answer(['keys', code]); return;
    }
    if (eaten.has(code)) { if (e.repeat) { stop(e); return; } eaten.delete(code); }
    if (e.ctrlKey || e.metaKey || e.altKey || FIXED.includes(code) || /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName ?? '')) return;
    const a = doing('keys', code), letter = e.key.toLowerCase();
    // What works by itself is left alone, so without changes nothing here has any effect.
    if (a && (KEYS[a]?.includes(code) || a === `b:${letter}` && !own.keys[a])) return;
    if (a) { stop(e); down.set(code, a); send(a, 'keydown', e.repeat); return; }
    if (Object.values(KEYS).some(k => k.includes(code)) || extras().some(q => q === `b:${letter}` && own.keys[q])) { stop(e); eaten.add(code); }
  }
  function lift(e: KeyboardEvent) {
    if (passing) return; const a = down.get(e.code); if (a) { stop(e); down.delete(e.code); send(a, 'keyup'); } else if (eaten.delete(e.code)) stop(e);
  }
  addEventListener('keydown', press, true); addEventListener('keyup', lift, true);
  addEventListener('blur', () => { for (const a of down.values()) send(a, 'keyup'); down.clear(); eaten.clear(); });
  addEventListener('pointerdown', e => { if (e.pointerType === 'touch') host.hands(false); if (waiting) answer(null); }, true);

  // ---- Controllers
  /** What each button and direction set off when it went down, and when it repeats next */
  const held = new Map<string, { a: Act | null; again: number }>(); let stick: Act[] = [], last: Gamepad | null = null, seen = '';
  const pads = () => { try { return [...navigator.getGamepads?.() ?? []].filter(p => !!p && p.connected) as Gamepad[]; } catch { return []; /* not allowed on this page */ } };
  function lean(p: Gamepad): Act[] {
    const x = p.axes[0] ?? 0, y = p.axes[1] ?? 0; if (Math.hypot(x, y) < (stick.length ? .35 : .5)) return [];
    if (host.slants()) {
      // Eight equal slices. The one it is in reaches a little further, so that it does not flicker at the edge.
      const turn = Math.atan2(y, x) / (Math.PI / 4), was = ROUND.findIndex(q => q.length === stick.length && q.every(a => stick.includes(a))), off = was < 0 ? 9 : Math.abs((turn - was + 12) % 8 - 4); return off < .65 ? stick : ROUND[(Math.round(turn) + 8) % 8];
    }
    // The way it already goes wins on a diagonal, so that a shaky thumb does not zigzag.
    const flat = Math.abs(x) * (stick[0] === 'left' || stick[0] === 'right' ? 1.3 : 1) > Math.abs(y) * (stick[0] === 'up' || stick[0] === 'down' ? 1.3 : 1); return [flat ? x < 0 ? 'left' : 'right' : y < 0 ? 'up' : 'down'];
  }
  /** Controllers that the browser does not know often report the D-pad as one number, going round in eighths. */
  function hat(p: Gamepad): Act[] { const v = p.axes[9], n = Math.round((v + 1) * 3.5); if (p.mapping === 'standard' || v === undefined || n < 0 || n > 7 || Math.abs(n / 3.5 - 1 - v) > .05) return []; return ([['up'], ['up', 'right'], ['right'], ['right', 'down'], ['down'], ['down', 'left'], ['left'], ['left', 'up']] as Act[][])[n]; }
  function read(now: number) {
    requestAnimationFrame(read); const all = host.on() ? pads() : []; if (!all.length && !held.size) { if (seen) { seen = ''; last = null; host.changed(); } return; }
    const next = new Map<string, Act | number>(); let lent: Act[] = [];
    for (const p of all) {
      p.buttons.forEach((b, i) => { if (!(b.pressed || b.value > .5)) return; last = p; if (p.mapping === 'standard' && i >= 12 && i <= 15) next.set('d' + DIRS[i - 12], DIRS[i - 12]); else if (i !== 16) next.set('b' + i, i); });
      for (const a of hat(p)) { next.set('d' + a, a); last = p; } const to = lean(p); if (to.length) { lent = to; last = p; }
    }
    stick = lent; for (const a of lent) next.set('d' + a, a);
    const id = last ? last.id : ''; if (id !== seen) { seen = id; host.changed(); }
    for (const [k, h] of held) if (!next.has(k)) { held.delete(k); if (h.a && ![...held.values()].some(q => q.a === h.a)) send(h.a, 'keyup'); }
    for (const [k, what] of next) {
      const h = held.get(k); if (h) { if (h.a && DIRS.includes(h.a) && now >= h.again) { h.again = now + 110; send(h.a, 'keydown', true); } continue; }
      host.hands(true); if (waiting) { held.set(k, { a: null, again: 0 }); if (typeof what === 'number') answer(['pad', what]); continue; }
      const a = typeof what === 'number' ? doing('pad', what) ?? null : what; held.set(k, { a, again: now + 400 }); if (a) send(a, 'keydown');
    }
  }
  requestAnimationFrame(read); for (const n of ['gamepadconnected', 'gamepaddisconnected']) addEventListener(n, () => host.changed());

  const make = () => MAKES.find(m => m[0].test((last ?? pads()[0])?.id ?? '')) ?? MAKES[2];
  return {
    bound, bind, ask, /** Stops waiting for a key */ enough: () => answer(null),
    reset() { own = { keys: {}, pad: {} }; remember(); }, get changed() { return !!(Object.keys(own.keys).length + Object.keys(own.pad).length); },
    /** Everything that can be given a key */ all: (): [Act, string][] => [...ACTS, ...host.extra().map(b => [`b:${b.key}`, b.label] as [Act, string])],
    padName(i: number) { const p = last ?? pads()[0]; return (!p || p.mapping === 'standard' ? make()[2][i] : '') || `Button ${i + 1}`; },
    /** The controller in use, or nothing */ get pad() { const p = last && pads().includes(last) ? last : pads()[0]; return !p ? '' : MAKES.some(m => m[0].test(p.id)) ? `${make()[1]} controller` : 'Controller'; },
  };
}
export type Controls = ReturnType<typeof controls>;
