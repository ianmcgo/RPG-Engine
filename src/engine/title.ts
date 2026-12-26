import type { Project, GameMap } from './project';
import type { Saved } from './play';
import { Art, MapView } from './render';
import { clock } from './menu';

/** How the game introduces itself. Its name is the project's name. */
export interface Title {
  /** A line under the name */
  line: string;
  /** The map to drift over, or 0 for the one the game starts on */
  map: number;
  /** A picture of the person's own instead of a map */
  image?: string;
  /** Play in the editor starts here too */
  always: boolean;
}
export const newTitle = (line = ''): Title => ({ line, map: 0, always: false });
/** Files from before there was a title screen get a plain one. */
export function tidyTitle(d: unknown): Title {
  const t = (d ?? {}) as Partial<Title>;
  return { line: String(t.line ?? '').slice(0, 80), map: Number(t.map) || 0, ...(typeof t.image === 'string' && t.image.startsWith('data:image/') ? { image: t.image } : {}), always: !!t.always };
}
export interface Ending { title: string; text: string }
export interface TitleHost { root: HTMLElement; p(): Project; art: Art; sound(kind: string): void; music(when: 'title' | 'ending'): void; saves(): Promise<(Saved | null)[]>; start(): void; load(s: Saved): void }

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The first and last thing a player sees. Knows nothing about the editor, so exported games can use it too. */
export function titleScreen(host: TitleHost) {
  const cv = make('canvas'), name = make('h1'), line = make('p', 'line'), list = make('div', 'list'), roll = make('div', 'roll'), box = make('div', 'front', make('div', 'names', name, line), list);
  host.root.append(cv, make('div', 'shade'), roll, box); host.root.hidden = true;
  let open: 'title' | 'end' | null = null, turn = 0, raf = 0, from = 0, last = 0, picture: HTMLImageElement | null = null, view: MapView | null = null, map: GameMap | null = null, undo: (() => void) | null = null, up = 0, hurry = false, rolling = false;
  const button = (text: string, fn: () => void, note = '') => { const b = make('button', '', make('span', '', text), ...(note ? [make('span', 'note', note)] : [])); b.type = 'button'; b.onclick = () => { host.sound('blip'); fn(); }; return b; };
  function put(...kids: HTMLElement[]) { list.replaceChildren(...kids); list.hidden = !kids.length; list.querySelector('button')?.focus({ preventScroll: true }); }

  // ---- What is behind the words
  function behind() {
    const p = host.p(), t = p.title, mine = ++turn; picture = null; map = p.maps.find(m => m.id === t.map) ?? p.maps.find(m => m.id === p.hero.map) ?? p.maps[0]; view = new MapView(p, map, host.art);
    if (t.image) { const i = new Image(); i.onload = () => { if (mine === turn) picture = i; }; i.src = t.image; }
  }
  function draw(now: number) {
    if (!open) return; raf = requestAnimationFrame(draw); const dt = Math.min(.05, (now - (last || now)) / 1000); last = now;
    const dpr = devicePixelRatio || 1, w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr), p = host.p(); if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const ctx = cv.getContext('2d', { alpha: false })!; ctx.fillStyle = '#120d1f'; ctx.fillRect(0, 0, w, h);
    if (picture) { const k = Math.max(w / picture.naturalWidth, h / picture.naturalHeight); ctx.imageSmoothingEnabled = picture.naturalWidth > 640; ctx.drawImage(picture, (w - picture.naturalWidth * k) / 2, (h - picture.naturalHeight * k) / 2, picture.naturalWidth * k, picture.naturalHeight * k); }
    else if (view && map && !p.title.image) {
      // Drifts over the whole map, starting near where the player will stand. A small map is made to fill the screen.
      const least = Math.max(w / map.w, h / map.h), cell = Math.max(16, Math.round(Math.min(w / 13, h / 11) / 16) * 16, least <= 160 * dpr ? Math.ceil(least / 16) * 16 : 0), t = calm() ? 0 : (now - from) / 1000, sets = new Map(p.tilesets.map(q => [q.id, q])), here = map.id === p.hero.map ? p.hero : { x: map.w / 2, y: map.h / 2 };
      const drift = (at: number, room: number, seen: number, speed: number) => { const free = room - seen; if (free <= 0) return Math.round(free / 2); const a = Math.asin(Math.max(-1, Math.min(1, (at * cell - seen / 2) / free * 2 - 1))); return Math.round(free * (.5 + .5 * Math.sin(a + t * speed))); };
      const x = drift(here.x, map.w * cell, w, .045), y = drift(here.y, map.h * cell, h, .032);
      view.clock = t; view.draw(ctx, w, h, x, y, cell, () => { for (const e of [...map!.events].sort((a, b) => a.y - b.y)) { if (e.when.length) continue; const ex = e.x * cell - x, ey = e.y * cell - y; if (e.tile) host.art.tile(ctx, sets, e.tile, ex, ey, cell, t); else if (e.look >= 0) host.art.person(ctx, e.look, e.dir, 1, ex, ey, cell); } });
    }
    if (rolling) { up += dt * (hurry ? 260 : 46); roll.style.transform = `translateY(${-up}px)`; if (up > roll.offsetHeight + host.root.clientHeight * .9) last_words(); }
  }
  function show(kind: 'title' | 'end') { open = kind; host.music(kind === 'end' ? 'ending' : 'title'); host.root.hidden = false; host.root.className = kind; host.root.parentElement?.classList.add('titled'); behind(); cancelAnimationFrame(raf); from = performance.now(); last = 0; undo = null; rolling = hurry = false; roll.hidden = true; box.hidden = false; raf = requestAnimationFrame(draw); }

  // ---- The title
  function title() {
    show('title'); const p = host.p(); name.textContent = p.name; line.textContent = p.title.line; line.hidden = !p.title.line; put();
    // The choices wait for the saved games, so that nothing moves under a finger.
    const mine = turn, late = new Promise<(Saved | null)[]>(ok => setTimeout(() => ok([]), 1500));
    Promise.race([host.saves(), late]).then(all => { if (mine !== turn || open !== 'title') return; main(all.filter(s => !!s).sort((a, b) => b.at - a.at)); });
  }
  function main(had: Saved[]) { undo = null; put(...(had.length ? [button('Continue', () => had.length > 1 ? slots(had) : host.load(had[0]), had.length > 1 ? '' : had[0].place)] : []), button('New game', host.start)); }
  function slots(had: Saved[]) { undo = () => main(had); put(...had.map(s => button(`${s.place}`, () => host.load(s), host.p().menu.hide.includes('level') ? clock(s.time) : `Level ${s.level}, ${clock(s.time)}`)), button('Back', undo)); }

  // ---- The ending
  let words: Ending = { title: '', text: '' };
  function end(e: Ending) {
    words = e; show('end'); if (!e.text.trim() || calm()) { last_words(); return; }
    box.hidden = true; roll.hidden = false; up = 0; roll.style.transform = ''; rolling = true;
    // A line on its own above others is a heading, as credits usually are.
    roll.replaceChildren(...e.text.trim().split(/\n\s*\n/).map(part => { const [head, ...rest] = part.split('\n'); return rest.length ? make('section', '', make('h2', '', head), ...rest.map(r => make('p', '', r))) : make('section', '', make('p', '', head)); }));
  }
  function last_words() { rolling = false; roll.hidden = true; box.hidden = false; name.textContent = words.title; line.hidden = !calm() || !words.text.trim(); line.textContent = words.text; put(button('Back to the title', title)); }
  // Hold anywhere, or any key, to get through the credits faster.
  host.root.addEventListener('pointerdown', () => { hurry = rolling; }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) host.root.addEventListener(n, () => { hurry = false; });

  function key(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.code === 'Tab') return; if (rolling) { if (!/^F\d/.test(e.code)) { e.preventDefault(); hurry = true; } return; }
    if (['Escape', 'KeyX', 'Backspace'].includes(e.code)) { e.preventDefault(); if (undo && !e.repeat) { host.sound('step'); undo(); } return; }
    const all = [...list.querySelectorAll('button')], at = all.indexOf(document.activeElement as HTMLButtonElement);
    if (['Enter', 'Space', 'KeyE', 'KeyZ'].includes(e.code)) { e.preventDefault(); if (!e.repeat) (all[at] ?? all[0])?.click(); return; }
    const way = ['ArrowUp', 'KeyW'].includes(e.code) ? -1 : ['ArrowDown', 'KeyS'].includes(e.code) ? 1 : 0; if (!way || !all.length) return;
    e.preventDefault(); all[at < 0 ? 0 : (at + way + all.length) % all.length].focus(); host.sound('step');
  }
  addEventListener('keyup', () => { hurry = false; });
  function close() { if (!open) return; open = null; turn++; cancelAnimationFrame(raf); host.root.hidden = true; host.root.parentElement?.classList.remove('titled'); view = null; picture = null; }
  return { title, end, close, key, get open() { return open; } };
}
