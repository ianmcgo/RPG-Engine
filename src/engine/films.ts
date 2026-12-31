import { audio, duck } from './audio';
import { blob } from './music';

export type Media = 'image' | 'gif' | 'video';
/** An image, GIF or video that the person added */
export interface Film { id: number; name: string; kind: Media; /** data: URL */ data: string; w: number; h: number; /** How long it runs once, 0 when that is not known */ secs: number; /** Whether it can be heard */ sound: boolean }
export const tidyFilms = (d: unknown): Film[] => (Array.isArray(d) ? d : []).filter(f => f && Number.isInteger(f.id) && f.id > 0 && typeof f.data === 'string' && /^data:(image\/(gif|png|jpeg|webp|avif)|video\/[\w.+-]+)[;,]/.test(f.data)).map(f => ({
  id: f.id, name: String(f.name ?? 'Video').slice(0, 40), kind: f.data.startsWith('data:image/gif') ? 'gif' : f.data.startsWith('data:image/') ? 'image' : 'video', data: f.data, w: Math.max(1, Number(f.w) || 16), h: Math.max(1, Number(f.h) || 9), secs: Math.max(0, Number(f.secs) || 0), sound: f.sound === true,
}));

export const PLACES = ['full', 'mid', 'top', 'this', 'player'] as const;
export type Place = typeof PLACES[number];
export interface Showing { film: Film; where: Place; /** Squares on the map, or percent of the screen */ wide: number; /** Stop at the end, instead of going round */ once: boolean; /** `alone` quiets the music meanwhile */ sound: 'alone' | 'mix' | 'no'; /** The game waits for it, and the player may skip it */ skip: boolean; /** The game waits for it */ waits: boolean; /** It stays until the player taps */ tap: boolean }
/** One film on the screen */
export interface Reel { /** It came to its end, or could not be shown */ readonly over: boolean; /** Where its foot stands and how wide it is, in page pixels, or null when out of sight. Only for films on the map. */ at(x: number, y: number, wide: number, seen: boolean): void; hold(on: boolean): void; end(): void }

const files = new WeakMap<Film, Promise<Blob>>();
export const fileOf = (f: Film) => { let b = files.get(f); if (!b) files.set(f, b = blob(f.data)); return b; };

/** Shows films over the map, underneath the text boxes and buttons. */
export function filmScreen(root: HTMLElement, tap: () => void) {
  const game = root.parentElement!, loud = new Set<object>(), waiting = new Set<object>();
  const settle = () => { duck(loud.size > 0); game.classList.toggle('filming', waiting.size > 0); };
  return (s: Showing): Reel => {
    const { film } = s, me = {}, box = document.createElement('div'), pic = document.createElement(film.kind === 'video' ? 'video' : 'img'), onMap = s.where === 'this' || s.where === 'player';
    box.className = `reel ${onMap ? 'onmap' : s.where}`; box.append(pic); pic.draggable = false; if (film.w <= 160) pic.classList.add('tiny'); pic.style.aspectRatio = `${film.w}/${film.h}`;
    if (onMap) box.hidden = true; else if (s.where !== 'full') box.style.setProperty('--wide', `${Math.max(5, Math.min(100, s.wide))}%`);
    if (s.waits) box.onclick = tap;
    if (s.waits && s.skip && (s.where === 'full' || s.tap && !onMap)) { const b = document.createElement('button'); b.type = 'button'; b.className = 'soft skip'; b.textContent = s.tap ? 'Continue' : 'Skip'; b.tabIndex = -1; box.append(b); }
    if (s.waits && s.where === 'full') waiting.add(me);
    let over = false, ended = false, held = false, url = '', from = 0; const sounds = film.kind === 'video' && film.sound && s.sound !== 'no';
    root.append(box); settle();
    const v = pic instanceof HTMLVideoElement ? pic : null; let last = -1, stuck = 0, began = performance.now(), wire: AudioNode | null = null;
    const start = () => { if (!v || ended || held || document.hidden) return; v.play().catch(e => { if (ended || held || e?.name === 'AbortError') return; if (!v.muted) { v.muted = true; start(); } else over = true; }); };
    pic.onerror = () => { if (!ended) over = true; };
    if (v) { v.playsInline = true; v.loop = !s.once; v.muted = !sounds; v.preload = 'auto'; v.disablePictureInPicture = true; v.onended = () => { over = true; }; document.addEventListener('visibilitychange', see); }
    else pic.onload = () => { from = performance.now(); };
    function see() { if (document.hidden) v!.pause(); else { stuck = 0; start(); } }
    if (sounds) { if (s.sound === 'alone') loud.add(me); try { const { ctx, sound } = audio(); wire = ctx.createMediaElementSource(v!); wire.connect(sound); } catch { /* it plays by itself then */ } settle(); }
    fileOf(film).then(b => { if (ended) return; url = URL.createObjectURL(b); pic.src = url; start(); }, () => { over = true; });
    // A film that never gets going, or gets stuck, must not hold up the game.
    const watch = window.setInterval(() => { const now = performance.now(), gone = now - began; began = now; if (held || document.hidden || over) return; const at = v ? v.currentTime : from; if (at !== last) { last = at; stuck = 0; } else if (v || !from) stuck += gone; if (stuck > 8000) over = true; }, 500);
    return {
      // A still picture has no end of its own, so it gets three seconds.
      get over() { return over || !v && s.once && from > 0 && performance.now() - from >= (film.secs || 3) * 1000 - 40; },
      at(x, y, wide, seen) { box.hidden = !seen; if (seen) { box.style.width = `${wide}px`; box.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`; } },
      hold(on) { if (held === on || ended) return; held = on; box.style.visibility = on ? 'hidden' : ''; if (on) { v?.pause(); loud.delete(me); } else { stuck = 0; if (sounds && s.sound === 'alone') loud.add(me); start(); } settle(); },
      end() { if (ended) return; ended = true; clearInterval(watch); document.removeEventListener('visibilitychange', see); loud.delete(me); waiting.delete(me); settle(); if (v) { v.pause(); wire?.disconnect(); } box.remove(); pic.removeAttribute('src'); v?.load(); if (url) URL.revokeObjectURL(url); root.hidden = false; },
    };
  };
}
