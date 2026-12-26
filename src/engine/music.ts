import type { Project, GameMap } from './project';
import { audio } from './audio';
import { render } from './synth';
import { TUNES } from '../starter/tunes';
import { ownSounds } from './sound';

/** A sound or piece of music that the person added */
export interface Clip { id: number; name: string; /** data: URL */ data: string }
/** Which music plays when. A song is a built-in one by name, `own:` and a number for one of the project's own, or '' for silence. */
export interface Score { title: string; battle: string; win: string; lose: string; ending: string }
export const newScore = (): Score => ({ title: 'title', battle: 'battle', win: 'win', lose: 'lose', ending: 'ending' });
export const tidyScore = (d: unknown): Score => { const out = newScore(); for (const k of Object.keys(out) as (keyof Score)[]) { const v = (d as Partial<Score> | undefined)?.[k]; if (typeof v === 'string') out[k] = v; } return out; };
export const tidyClips = (d: unknown): Clip[] => (Array.isArray(d) ? d : []).filter(c => c && Number.isInteger(c.id) && typeof c.data === 'string' && c.data.startsWith('data:')).map(c => ({ id: c.id, name: String(c.name ?? 'Sound').slice(0, 40), data: c.data }));
/** Music for the maps of a project from before there was any: a guess from the starter floor each map is made of. */
export function scoreMaps(p: Project) {
  const kind = (m: GameMap) => { const n = [0, 0, 0]; for (const v of m.ground) { const t = v - 65537; if (t >= 0 && t < 3) n[0]++; if (t === 11 || t === 12) n[1]++; if (t === 10) n[2]++; } const most = Math.max(...n); return most ? n.indexOf(most) : -1; };
  for (const m of p.maps) { if (m.music !== undefined) continue; const k = kind(m); if (k === 1) m.music = 'cave'; else if (k !== 2 || m.id === p.hero.map) m.music = m.id === p.hero.map ? (k === 2 ? 'home' : 'village') : 'field'; }
}
export const songName = (p: Project, key: string) => !key ? 'Silence' : TUNES[key]?.name ?? p.clips.find(c => `own:${c.id}` === key)?.name ?? 'Deleted music';

interface Ready { sound: AudioBuffer; from: number; to: number; gain: number }
const made = new Map<string, Promise<Ready>>();
/** All tunes come out equally loud, whatever plays in them. */
function level(b: AudioBuffer) { let sum = 0, peak = 0, n = 0; for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i += 7) { const v = Math.abs(d[i]); sum += v * v; n++; if (v > peak) peak = v; } } return Math.min(.085 / (Math.sqrt(sum / n) || 1), .9 / (peak || 1)); }
function tune(key: string) {
  let t = made.get(key); if (t) { made.delete(key); made.set(key, t); return t; }
  t = render(TUNES[key]).then(r => ({ ...r, gain: level(r.sound) })); made.set(key, t); t.catch(() => made.delete(key));
  // Worked-out tunes are big, so only the last few are kept.
  if (made.size > 4) made.delete(made.keys().next().value!); return t;
}

/** Plays one piece at a time, over and over, and fades from one to the next. */
export function jukebox(p: () => Project) {
  let key = '', turn = 0, now: { key: string; stop(fade: number): number } | null = null; const left = new Map<string, number>();
  const urls = new Map<string, string>();
  function quiet(fade: number) { if (now) { left.set(now.key, now.stop(fade)); now = null; } }
  /** `again`: carry on from where this piece last stopped, as after a fight. */
  async function play(next: string, { fade = .5, again = false } = {}) {
    if (next === key) return; key = next; const mine = ++turn; quiet(fade); if (!again) left.delete(next); await 0; if (mine !== turn) return;
    const own = next.startsWith('own:') ? p().clips.find(c => `own:${c.id}` === next) : undefined; if (!own && !TUNES[next]) return;
    try {
      const { ctx, music } = audio(), at = left.get(next) ?? 0, g = ctx.createGain(); g.connect(music);
      const hush = (f: number, end: () => void) => { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(0, ctx.currentTime, f / 4); setTimeout(() => { end(); g.disconnect(); }, f * 1000 + 60); };
      if (own) {
        // Whole songs can be long, so the browser plays them from the file instead of unpacking them, where the page is allowed to.
        let url = urls.get(own.data); if (!url) { url = URL.createObjectURL(await (await blob(own.data))); urls.set(own.data, url); } if (mine !== turn) return;
        const a = new Audio(), able = await new Promise<boolean>(ok => { a.oncanplay = () => ok(true); a.onerror = () => ok(false); a.preload = 'auto'; a.src = url!; setTimeout(() => ok(false), 4000); }); if (mine !== turn) return; a.oncanplay = null;
        if (!able) {
          const b = await ctx.decodeAudioData(await (await blob(own.data)).arrayBuffer()); if (mine !== turn) return; const s = ctx.createBufferSource(), began = ctx.currentTime; s.buffer = b; s.loop = true; s.connect(g); s.start(0, at % b.duration);
          now = { key: next, stop: f => { const t = (at + ctx.currentTime - began) % b.duration; hush(f, () => s.stop()); return t; } }; return;
        }
        a.loop = true; a.currentTime = at; ctx.createMediaElementSource(a).connect(g); const go = () => { a.play().catch(() => { if (mine === turn) addEventListener('pointerup', go, { once: true }); }); }; go();
        const see = () => { if (document.hidden) a.pause(); else if (mine === turn) go(); }; document.addEventListener('visibilitychange', see);
        now = { key: next, stop: f => { const t = a.currentTime; document.removeEventListener('visibilitychange', see); hush(f, () => a.pause()); return t; } }; return;
      }
      const t = await tune(next); if (mine !== turn) return;
      const s = ctx.createBufferSource(), began = ctx.currentTime; s.buffer = t.sound; s.loop = true; s.loopStart = t.from; s.loopEnd = t.to; s.connect(g); g.gain.value = t.gain; if (at) { g.gain.setValueAtTime(0, began); g.gain.linearRampToValueAtTime(t.gain, began + .4); } s.start(0, at);
      now = { key: next, stop: f => { const run = at + ctx.currentTime - began; hush(f, () => s.stop()); return run < t.to ? run : t.from + (run - t.from) % (t.to - t.from); } };
    } catch { /* no sound here */ }
  }
  return {
    play, stop(fade = .4) { key = ''; turn++; quiet(fade); left.clear(); },
    /** Works tunes out ahead of time, one after another, so they start at once. */
    async ready(keys: string[]) { const mine = turn; for (const k of keys) if (TUNES[k] && !made.has(k)) { try { await tune(k); } catch { return; } if (turn > mine + 3) return; } },
    get key() { return key; }, /** What can be heard now */ get playing() { return now?.key ?? ''; },
  };
}
export type Jukebox = ReturnType<typeof jukebox>;
/** The file inside a data: URL. Done by hand, because pages inside Claude may not fetch one. */
export async function blob(url: string) { const [head, body] = url.split(','), bin = atob(body), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return new Blob([out], { type: /^data:([^;,]*)/.exec(head)?.[1] }); }
ownSounds.unpack = async c => (await blob(c.data)).arrayBuffer();
