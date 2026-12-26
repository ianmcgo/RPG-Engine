/** Turns written tunes into sound. Every instrument is made from waves on the spot, in the way 16-bit consoles sounded, so no audio files are shipped. */
export type Voice = 'flute' | 'strings' | 'horn' | 'harp' | 'guitar' | 'bell' | 'pulse' | 'bass' | 'choir' | 'organ' | 'accordion';
export interface Part { chords: string; lead: string; voice: Voice; /** Which of pad, arp, bass and drums play here */ layers: string; bass?: string; drums?: string }
export interface Tune { name: string; about: string; bpm: number; /** Beats in a bar: 4 or 3 */ beats: number; form: string; /** How many parts at the front play only once */ intro?: number; echo: number; pad: [Voice, number]; bass: [Voice, string, number]; arp: [Voice, string, number]; drums?: string; parts: Record<string, Part> }
/** `at` and `long` in eighth notes, `key` as a MIDI number, or a letter for a drum */
export interface Note { at: number; long: number; key: number; voice: Voice | 'drum'; loud: number; pan: number }

const PITCH: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const midi = (s: string) => { const m = /^([a-g])([#b]?)(\d)$/.exec(s); if (!m) throw new Error(`Not a note: ${s}`); return 12 * (Number(m[3]) + 1) + PITCH[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); };
export const chord = (s: string) => { const m = /^([A-G])([#b]?)(maj7|m7|7|m|dim)?$/.exec(s); if (!m) throw new Error(`Not a chord: ${s}`); const r = (PITCH[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? 11 : 0)) % 12; return ({ '': [0, 4, 7], m: [0, 3, 7], dim: [0, 3, 6], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11] }[m[3] ?? ''])!.map(n => r + n); };
/** The lead of one part, bar by bar, as [note or null, length]. */
export const bars = (lead: string) => lead.split('|').map(b => b.trim().split(/\s+/).map((t): [number | null, number] => { const [n, l] = t.split(':'); return [n === 'r' ? null : midi(n), Number(l)]; }));

/** What it takes for every lead to stand equally clear of the rest */
const CLEAR: Partial<Record<Voice, number>> = { pulse: 1.75, strings: 1.4, horn: 1.15, accordion: 1.2 };
/** Every note of a tune, and where it goes back to once it has played. */
export function score(t: Tune) {
  const out: Note[] = [], bar = t.beats * 2; let at = 0, from = 0;
  const add = (time: number, long: number, key: number, voice: Note['voice'], loud: number, pan = 0) => { out.push({ at: time, long, key, voice, loud, pan }); };
  t.form.split(' ').forEach((name, i) => {
    if (i === (t.intro ?? 0)) from = at; const p = t.parts[name], chords = p.chords.split(' '), start = at;
    let x = start; for (const b of bars(p.lead)) for (const [n, l] of b) { if (n !== null) { const beat = (x - start) % bar; add(x, l * .94, n, p.voice, (.92 + (beat === 0 ? .12 : beat % 2 ? -.1 : 0)) * (CLEAR[p.voice] ?? 1)); } x += l; }
    chords.forEach((c, k) => {
      const tones = chord(c), t0 = start + k * bar, drums = p.drums ?? t.drums, low = 36 + (tones[0] % 12), root = low > 45 ? low - 12 : low;
      // The pad stays within one octave, so its notes move as little as possible from chord to chord.
      if (p.layers.includes('p')) tones.forEach((n, j) => add(t0, bar, 55 + ((n - 55 + 120) % 12), t.pad[0], t.pad[1] * .85, (j - 1) * .45));
      if (p.layers.includes('a')) { const seq = t.arp[1]; for (let s = 0; s < bar; s++) { const d = seq[s % seq.length]; if (d === '.') continue; const n = Number(d), up = tones.slice(0, 3).map(q => 60 + q % 12).sort((a, b) => a - b); add(t0 + s, 1.6, up[n % 3] + 12 * Math.floor(n / 3), t.arp[0], t.arp[2] * (s % 2 ? 1.35 : 1.8), s % 2 ? .4 : -.4); } }
      if (p.layers.includes('b')) { const seq = p.bass ?? t.bass[1]; for (let s = 0; s < bar; s++) { const d = seq[s % seq.length]; if (d === '.' || d === '-') continue; let long = 1; while (s + long < bar && seq[(s + long) % seq.length] === '-') long++; add(t0 + s, long * .95, root + (d === '5' ? 7 : d === '8' ? 12 : 0), t.bass[0], t.bass[2] * .62); } }
      if (p.layers.includes('d') && drums) { const step = bar / drums.length; [...drums].forEach((d, s) => { if (d !== '.') add(t0 + s * step, 1, d.charCodeAt(0), 'drum', 1.7, d === 'h' ? .25 : d === 't' ? -.3 : 0); }); }
    });
    at += chords.length * bar;
  });
  return { notes: out, long: at, from };
}

const RATE = 32000, SETTLE = 2.5;
interface Job { notes: Note[]; /** Seconds in an eighth note */ unit: number; intro: number; body: number; total: number; echo: number; /** Where the repeating part begins, in eighth notes */ from: number; rate: number }

/**
 * Plays all notes into two channels. Each different note is worked out once and then reused, as a console plays its samples.
 * This runs in a worker made from its own source text, so it must not use anything from outside itself.
 */
function mix(job: Job): [Float32Array, Float32Array] {
  const { rate, unit, body, echo } = job, N = Math.ceil(job.total * rate), L = new Float32Array(N), R = new Float32Array(N), WL = new Float32Array(N), WR = new Float32Array(N), SIZE = 2048, TAU = Math.PI * 2;
  type Wave = 'sine' | 'saw' | 'triangle' | 'square' | 'thin';
  // ---- Waves, each with only the overtones that fit under the highest pitch the sound can hold
  const tables = new Map<string, Float32Array>();
  function table(kind: Wave, hz: number) {
    const step = Math.max(0, Math.ceil(Math.log2(hz / 55) * 2)), key = kind === 'sine' ? kind : kind + step, had = tables.get(key); if (had) return had;
    const t = new Float32Array(SIZE + 1), top = kind === 'sine' ? 1 : Math.max(1, Math.min(kind === 'thin' ? 23 : 90, Math.floor(15000 / (55 * 2 ** (step / 2)))));
    for (let n = 1; n <= top; n++) {
      const v = kind === 'sine' ? 1 : kind === 'saw' ? 2 / (n * Math.PI) * (n % 2 ? 1 : -1) : kind === 'square' ? (n % 2 ? 4 / (n * Math.PI) : 0) : kind === 'triangle' ? (n % 2 ? 8 / (n * n * Math.PI * Math.PI) * (n % 4 === 1 ? 1 : -1) : 0) : 2 / (n * Math.PI) * Math.sin(n * Math.PI * .25);
      if (v) for (let i = 0; i < SIZE; i++) t[i] += v * Math.sin(TAU * ((n * i) % SIZE) / SIZE);
    }
    t[SIZE] = t[0]; tables.set(key, t); return t;
  }
  const noise = new Float32Array(rate * 2); { let seed = 1; for (let i = 0; i < noise.length; i++) { seed = (seed * 16807) % 2147483647; noise[i] = seed / 1073741824 - 1; } }
  /** Adds a steady wave. `wob` is how far it wavers, in hundredths of a half step, growing as the note is held. */
  function osc(b: Float32Array, kind: Wave, hz: number, level: number, off = 0, wob = 0, grow = .6) {
    const t = table(kind, hz), base = hz * 2 ** (off / 1200) / rate * SIZE; let p = 0, inc = base;
    for (let i = 0; i < b.length; i++) { if (wob && !(i & 31)) { const s = i / rate; inc = base * 2 ** (wob * Math.min(1, s / grow) * Math.sin(TAU * 5.2 * s) / 1200); } const k = p | 0, f = p - k; b[i] += level * (t[k] + (t[k + 1] - t[k]) * f); p += inc; if (p >= SIZE) p -= SIZE; }
  }
  /** A filter whose pitch can move while the note plays */
  function filter(b: Float32Array, type: 'low' | 'high' | 'band', hz: number | ((s: number) => number), q = 1) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0; const moves = typeof hz === 'function';
    for (let i = 0; i < b.length; i++) {
      if (!i || moves && !(i & 31)) { const w = TAU * Math.max(30, Math.min(15000, moves ? hz(i / rate) : hz as number)) / rate, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al; if (type === 'low') { b1 = (1 - c) / a0; b0 = b2 = b1 / 2; } else if (type === 'high') { b1 = -(1 + c) / a0; b0 = b2 = -b1 / 2; } else { b0 = al / a0; b1 = 0; b2 = -b0; } a1 = -2 * c / a0; a2 = (1 - al) / a0; }
      const x = b[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; b[i] = y;
    }
    return b;
  }
  const falls = (a: number, z: number, long: number) => (s: number) => a * (z / a) ** Math.min(1, s / long);
  const slide = (...at: [number, number][]) => (s: number) => { for (let i = 1; i < at.length; i++) if (s < at[i][0]) { const [t0, v0] = at[i - 1], [t1, v1] = at[i]; return v0 + (v1 - v0) * (s - t0) / (t1 - t0); } return at[at.length - 1][1]; };

  // ---- Instruments
  function drum(d: string) {
    const out = new Float32Array(Math.ceil(1.15 * rate));
    const hiss = (v: number, fall: number, type: 'low' | 'high', hz: number) => { const b = filter(noise.slice(0, Math.ceil(fall * rate)), type, hz); for (let i = 0; i < b.length; i++) out[i] += b[i] * v * (.0005 / v) ** (i / b.length); };
    const thump = (v: number, a: number, z: number, fall: number) => { const n = Math.ceil(fall * rate), f = falls(a, z, fall * .5); let p = 0; for (let i = 0; i < n; i++) { p += f(i / rate) / rate; out[i] += Math.sin(TAU * p) * v * (.0005 / v) ** (i / n); } };
    if (d === 'k') { thump(.62, 150, 44, .22); hiss(.08, .02, 'high', 2000); } if (d === 's') { hiss(.26, .16, 'high', 1300); thump(.22, 230, 150, .1); } if (d === 'h') hiss(.075, .045, 'high', 7500); if (d === 'o') hiss(.08, .22, 'high', 6500); if (d === 't') { thump(.42, 130, 70, .3); hiss(.05, .06, 'low', 900); } if (d === 'c') hiss(.2, 1.1, 'high', 4500);
    return out;
  }
  function note(voice: Voice, key: number, long: number) {
    const hz = 440 * 2 ** ((key - 69) / 12), grow = Math.min(.6, long), wob = (cents: number) => long < .35 ? 0 : cents; let b = new Float32Array(0);
    const room = (s: number) => b = new Float32Array(Math.ceil(s * rate));
    /** Swells in, holds and fades out */
    const hold = (v: number, inn: number, out: number) => { const up = Math.min(inn, long * .5), end = Math.max(long, up + .02); room(end + out); return () => { for (let i = 0; i < b.length; i++) { const s = i / rate; b[i] *= v * (s < up ? s / up : s < end ? 1 : Math.max(0, 1 - (s - end) / out)); } }; };
    /** Struck or plucked: loudest at once, then dies away */
    const pluck = (v: number, fall: number) => { room(fall); return () => { const k = Math.log(.0004 / v) / (fall - .004) / rate, up = .004 * rate; for (let i = 0; i < b.length; i++) b[i] *= i < up ? v * i / up : v * Math.exp(k * (i - up)); }; };
    const saws = (offs: number[], level: number, w: number, kind: Wave = 'saw') => { for (const o of offs) osc(b, kind, hz, level, o, wob(w), grow); };
    switch (voice) {
      case 'flute': { const e = hold(.3, .035, .09); osc(b, 'sine', hz, 1, 0, wob(11), grow); osc(b, 'triangle', hz, .35, 0, wob(11), grow); osc(b, 'sine', hz * 2, .16, 0, wob(11), grow); e(); break; }
      case 'strings': { const slow = long > .9, e = hold(.13, slow ? .16 : .04, slow ? .3 : .1); saws([-8, 0, 7], 1, 7); filter(b, 'low', Math.min(3200, 900 + hz * 2.4)); e(); break; }
      case 'horn': { const e = hold(.21, .045, .1), top = Math.min(3400, hz * 4.5); saws([-4, 5], 1, 7); filter(b, 'low', slide([0, hz * 1.2], [.07, top], [.3, top * .62]), 1.1); e(); break; }
      case 'harp': { const e = pluck(.34, 1.1); osc(b, 'triangle', hz, 1); osc(b, 'saw', hz, .16); filter(b, 'low', falls(hz * 6, Math.max(60, hz * 1.3), .5)); e(); break; }
      case 'guitar': { const e = pluck(.3, .7); osc(b, 'triangle', hz, 1); osc(b, 'saw', hz, .5, 3); filter(b, 'low', falls(hz * 7, Math.max(60, hz * 1.6), .22)); e(); break; }
      case 'bell': { const e = pluck(.3, 1.8); for (let i = 0; i < b.length; i++) { const s = i / rate; b[i] = Math.sin(TAU * hz * s + 1.1 / 3.5 * Math.exp(-s * 9) * Math.sin(TAU * hz * 3.5 * s)) + .2 * Math.sin(TAU * hz * 2 * s); } e(); break; }
      case 'pulse': { const e = hold(.15, .006, .05); saws([-3, 4], 1, 9, 'thin'); filter(b, 'low', 5200); e(); break; }
      case 'bass': { const e = hold(.42, .008, .05); osc(b, 'saw', hz, .38); filter(b, 'low', falls(hz * 8, hz * 2.6, .16), 1.15); osc(b, 'triangle', hz, 1); e(); break; }
      case 'choir': { const e = hold(.3, .3, .45), all = b.slice(), src = b.slice(); osc(src, 'saw', hz, 1, -9); osc(src, 'saw', hz, 1, 8); for (const [f, q, v] of [[640, 5, .5], [1080, 7, .32], [2500, 7, .1]]) { const c = filter(src.slice(), 'band', f, q); for (let i = 0; i < c.length; i++) all[i] += c[i] * v * 2.2; } b = all; e(); break; }
      case 'organ': { const e = hold(.12, .02, .12); [1, .6, .4, .22].forEach((v, i) => osc(b, 'sine', hz * (i + 1), v)); e(); break; }
      case 'accordion': { const e = hold(.12, .03, .06); osc(b, 'square', hz, .6, -5, wob(6), grow); osc(b, 'saw', hz, 1, 6, wob(6), grow); filter(b, 'low', 3600); e(); break; }
    }
    return b;
  }

  // ---- Playing them
  const made = new Map<string, Float32Array>();
  for (const n of job.notes) {
    const id = `${n.voice} ${n.key} ${n.voice === 'drum' ? 0 : n.long}`; let b = made.get(id); if (!b) { b = n.voice === 'drum' ? drum(String.fromCharCode(n.key)) : note(n.voice, n.key, n.long * unit); made.set(id, b); }
    const turn = (n.pan + 1) * Math.PI / 4, l = Math.cos(turn) * n.loud * .5, r = Math.sin(turn) * n.loud * .5, here = Math.round(n.at * unit * rate), wet = n.voice !== 'drum' && n.voice !== 'bass';
    for (const at of n.at >= job.from ? [here, here + Math.round(body * rate)] : [here]) {
      const most = Math.min(b.length, N - at); for (let i = 0; i < most; i++) { const v = b[i]; L[at + i] += v * l; R[at + i] += v * r; } if (wet) for (let i = 0; i < most; i++) { const v = b[i] * echo; WL[at + i] += v * l; WR[at + i] += v * r; }
    }
  }
  // The echo that gave SNES music its space, and then a gentle squeeze so that loud and soft sit together
  const D = Math.round(Math.min(.34, unit * 1.5) * rate), dl = new Float32Array(D), dr = new Float32Array(D), dull = 1 - Math.exp(-TAU * 2600 / rate), rise = 1 - Math.exp(-1 / (.004 * rate)), fall = 1 - Math.exp(-1 / (.18 * rate)), least = 10 ** (-14 / 20); let fl = 0, fr = 0, env = 0;
  for (let i = 0, d = 0; i < N; i++, d = d + 1 === D ? 0 : d + 1) {
    fl += (dl[d] - fl) * dull; fr += (dr[d] - fr) * dull; dl[d] = WL[i] + fl * .42; dr[d] = WR[i] + fr * .42; const l = L[i] + fl, r = R[i] + fr, v = Math.max(Math.abs(l), Math.abs(r)); env += (v - env) * (v > env ? rise : fall);
    const g = env > least ? (env / least) ** (1 / 3 - 1) : 1; L[i] = l * g; R[i] = r * g;
  }
  return [L, R];
}

/** Works out the whole tune ahead of time, beside the game, so nothing stutters. The part that repeats starts a little late, once the echo of the last bar has died away, so the join cannot be heard. */
export async function render(t: Tune): Promise<{ sound: AudioBuffer; from: number; to: number }> {
  const s = score(t), unit = 30 / t.bpm, snap = (x: number) => Math.round(x * RATE) / RATE, intro = snap(s.from * unit), body = snap((s.long - s.from) * unit), job: Job = { notes: s.notes, unit, intro, body, total: intro + body + SETTLE, echo: t.echo, from: s.from, rate: RATE };
  const [l, r] = await new Promise<[Float32Array, Float32Array]>(ok => {
    const here = () => ok(mix(job));
    try {
      const url = URL.createObjectURL(new Blob([`onmessage = e => { const out = (${mix})(e.data); postMessage(out, out.map(q => q.buffer)); };`], { type: 'text/javascript' })), w = new Worker(url), done = () => { w.terminate(); URL.revokeObjectURL(url); };
      w.onmessage = e => { done(); ok(e.data); }; w.onerror = () => { done(); here(); }; w.postMessage(job);
    } catch { here(); }
  });
  const sound = new AudioBuffer({ length: l.length, numberOfChannels: 2, sampleRate: RATE }); sound.getChannelData(0).set(l); sound.getChannelData(1).set(r); return { sound, from: intro + SETTLE, to: intro + body + SETTLE };
}
