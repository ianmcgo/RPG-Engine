/** The way out for everything that is heard, and how loud it is. The player's choice of loudness is remembered in the browser. */
export type Bus = 'music' | 'sound';
const KEPT = 'tile-rpg-maker-volume';
/** 0 to 10 */
export const volume: Record<Bus, number> = { music: 7, sound: 7 };
try { const v = JSON.parse(localStorage.getItem(KEPT) ?? '{}'); for (const b of ['music', 'sound'] as Bus[]) if (v[b] >= 0 && v[b] <= 10) volume[b] = v[b]; } catch { /* storage is blocked, so the usual loudness it is */ }
let ctx: AudioContext | null = null; const buses = {} as Record<Bus, GainNode>;
let ducked = false;
const loud = (b: Bus) => b === 'music' && ducked ? 0 : (volume[b] / 7) ** 2;
/** Keeps the music quiet while something else is to be heard. */
export function duck(on: boolean) { if (ducked === on) return; ducked = on; if (ctx) buses.music.gain.setTargetAtTime(loud('music'), ctx.currentTime, .12); }
/** Browsers only allow sound once the page has been touched, so before that this may be asleep. */
export function audio() {
  if (!ctx) {
    ctx = new AudioContext(); for (const b of ['music', 'sound'] as Bus[]) { buses[b] = ctx.createGain(); buses[b].gain.value = loud(b); buses[b].connect(ctx.destination); }
    const wake = () => { if (!document.hidden) ctx!.resume().catch(() => { /* not yet */ }); }; for (const e of ['pointerup', 'keydown', 'touchend']) addEventListener(e, () => { if (ctx!.state !== 'running') wake(); }, true);
    // Nothing plays on while the phone is locked or another tab is in front.
    document.addEventListener('visibilitychange', () => { if (document.hidden) ctx!.suspend(); else wake(); });
  }
  return { ctx, ...buses };
}
export function setVolume(b: Bus, v: number) { volume[b] = v; if (ctx) buses[b].gain.setTargetAtTime(loud(b), ctx.currentTime, .02); try { localStorage.setItem(KEPT, JSON.stringify(volume)); } catch { /* it lasts until the page closes */ } }
