import type { Dir, Project } from './project';
import type { Art } from './render';
import { Game, Start, Choice, Saved } from './play';
import { gameMenu } from './menu';
import { fightScreen } from './fight';
import { titleScreen } from './title';
import { shopScreen } from './shop';
import { sound, ownSounds } from './sound';
import { jukebox } from './music';
import { filmScreen } from './films';
import { Bus, setVolume, volume } from './audio';
import { controls } from './input';
import { full as fullScreen } from './settings';
import { paintOn } from './colors';
import { cross } from './cross';

/** What the play screen needs from the page around it: the editor, or an exported game. */
export interface ShellHost {
  p(): Project; art: Art;
  saves: { get(key: string, slot: number): Promise<Saved | null>; put(key: string, slot: number, s: Saved): Promise<boolean> };
  /** A game has started */
  began?(g: Game): void;
  /** The last game has stopped, though another may start at once */
  ended?(): void;
  /** The play screen has closed */
  left?(): void;
  /** Keys and controller buttons are wanted before the play screen is up */
  early?(): boolean;
  /** A plugin broke. Gives back what to tell the player. */
  fault?(id: number, why: string): string;
}
const $ = (id: string) => document.getElementById(id)!;
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };

/** Everything on the play screen: the game with its text boxes, menu, fights and touch buttons. Knows nothing about the editor, so exported games use it unchanged. */
export function gameShell(host: ShellHost) {
  const { art } = host; let game: Game | null = null;

  // ---- Music
  const music = jukebox(host.p); ownSounds.find = id => host.p().clips.find(c => c.id === id);
  /** The end of a fight has whole tunes, if the project wants them. */
  const fightSound = (k: string) => { const tune = k === 'win' || k === 'lose' ? host.p().music[k] : ''; if (tune) music.play(tune, { fade: .1 }); else { if (k === 'win' || k === 'lose') music.play(''); sound(k); } };
  const vol = $('volume'), volBtn = $('volBtn');
  function volumes(on: boolean) { if (on) for (const r of vol.querySelectorAll('input')) r.value = String(volume[r.name as Bus]); vol.hidden = !on; volBtn.setAttribute('aria-expanded', String(on)); }
  volBtn.onclick = () => volumes(!!vol.hidden); addEventListener('pointerdown', e => { if (!vol.hidden && !(e.target as HTMLElement).closest?.('#volume,#volBtn')) volumes(false); });
  vol.append(make('div', 'head', make('b', '', 'Loudness'), cross(() => volumes(false))));
  for (const [b, t] of [['music', 'Music'], ['sound', 'Sounds']] as [Bus, string][]) { const r = make('input'); r.type = 'range'; r.name = b; r.min = '0'; r.max = '10'; r.value = String(volume[b]); r.oninput = () => { setVolume(b, Number(r.value)); if (b === 'sound') sound('blip'); }; vol.append(make('label', '', t, r)); }

  // ---- Talking and choosing
  let typing = 0, full = '';
  function speech(s: { name: string; text: string } | null) {
    const box = $('speech'), out = box.querySelector('p')!; clearInterval(typing); box.hidden = !s; if (!s) return;
    box.querySelector('strong')!.textContent = s.name; full = s.text; let n = 0; box.classList.remove('done'); out.textContent = '';
    const quick = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tick = () => { n = quick ? full.length : n + 1; out.textContent = full.slice(0, n); if (n >= full.length) { clearInterval(typing); box.classList.add('done'); } };
    tick(); typing = window.setInterval(tick, 24);
  }
  function typed() { const box = $('speech'); if (box.classList.contains('done')) return true; clearInterval(typing); box.querySelector('p')!.textContent = full; box.classList.add('done'); return false; }
  function choice(c: Choice | null) {
    const box = $('choices'); if (!c) { box.hidden = true; box.replaceChildren(); return; }
    box.hidden = false; box.replaceChildren(...(c.text ? [make('p', '', c.text)] : []), ...c.options.map((o, i) => { const b = make('button', i === c.at ? 'at' : '', o); b.type = 'button'; b.onclick = () => game?.pick(i); return b; })); if (c.options.length > 6) box.querySelector('.at')?.scrollIntoView({ block: 'nearest' });
  }
  let hinting = 0;
  function hint(s: string) { const h = $('note'); h.textContent = s; h.hidden = !s; clearTimeout(hinting); if (s) hinting = window.setTimeout(() => { h.hidden = true; }, 2200 + s.length * 45); }
  /** Buttons that plugins add, beside Talk. */
  function buttons(list: { plugin: number; id: string; label: string }[]) {
    $('extra').replaceChildren(...list.map(b => { const k = make('button', '', b.label), up = () => game?.button(b.plugin, b.id, false); k.type = 'button'; k.tabIndex = -1; k.onpointerdown = e => { e.preventDefault(); k.setPointerCapture(e.pointerId); game?.button(b.plugin, b.id, true); }; k.onpointerup = k.onpointercancel = up; return k; }));
  }

  // ---- Menu and fights
  const icon = (n: number) => art.icon(n), face = (look: number) => art.face(look);
  /** Without saving, games saved earlier are left alone but not offered. */
  const saves = () => Promise.all([0, 1, 2].map(n => host.p().menu.save === 'none' ? null : host.saves.get(host.p().key, n)));
  const fight = fightScreen({ root: $('battle'), icon, face, sound: fightSound, pic: q => art.pic(q), saves, load: s => load(s), restart: () => play() });
  const blur = () => { (document.activeElement as HTMLElement)?.blur(); }, shop = shopScreen({ root: $('shop'), icon, face, sound, closed: blur });
  const input = controls({ on: () => !$('game').hidden || !!host.early?.(), extra: () => game?.keys ?? [], changed: () => menu.fresh(), slants: () => !!game?.slants, hands: pad => $('game').classList.toggle('padded', pad) });
  const menu = gameMenu({ input, root: $('menu'), game: () => game, icon, face, sound, closed: blur, saves, save: (n, s) => host.saves.put(host.p().key, n, s), load: s => load(s), quit: () => title() });
  const titles = titleScreen({ root: $('titles'), p: host.p, art, sound, music: when => { music.play(host.p().music[when]); }, saves, start: () => play(), load: s => load(s) });
  const film = filmScreen($('films'), () => game?.act());
  const openMenu = () => { if (game?.skip()) return; if (game && !menu.show()) hint('The menu opens once this is over.'); };

  // ---- Starting and stopping
  /** The project's colors, on everything with writing in it */
  function dress() { const c = host.p().colors; for (const id of ['speech', 'choices', 'note']) paintOn($(id), c?.talk); for (const id of ['menu', 'shop', 'battle', 'titles']) paintOn($(id), c?.menu ?? c?.talk); }
  /** Takes the running game off the screen. */
  function clear() { volumes(false); titles.close(); menu.close(); fight.close(); shop.close(); if (!game) return; game.stop(); game = null; speech(null); hint(''); buttons([]); choice(null); host.ended?.(); }
  function play(start?: Start) {
    clear(); music.stop(); dress(); $('game').hidden = false; $('pad').classList.toggle('eight', !!host.p().eight);
    game = new Game(host.p(), art, $('screen') as HTMLCanvasElement, { say: speech, typed, battle: b => { hint(''); fight.show(b); }, shop: v => { hint(''); shop.show(v); }, save: done => { hint(''); menu.show(done); }, room: () => { hint(''); menu.show(undefined, true); }, end: e => { clear(); titles.end(e); }, choose: choice, sound, music: (k, again) => { music.play(k, again ? { fade: .3, again } : {}); }, film, hint, buttons, fault: (id, why) => hint(host.fault?.(id, why) ?? '') }, start);
    (document.activeElement as HTMLElement)?.blur(); host.began?.(game);
    // So that the first fight does not start in silence.
    const { battle, win } = host.p().music, g = game; setTimeout(() => { if (game === g) music.ready([battle, win]); }, 3000); return game;
  }
  /** Shows the title screen, with no game running yet. */
  function title() { clear(); dress(); $('game').hidden = false; titles.title(); }
  function stop() { clear(); music.stop(); $('game').hidden = true; fullScreen.leave(); host.left?.(); }
  function load(s: Saved) { const p = host.p(), known = p.maps.some(q => q.id === s.map); play(known ? { map: s.map, x: s.x, y: s.y, dir: s.dir, saved: s } : { map: p.hero.map, x: p.hero.x, y: p.hero.y, saved: s }); if (!known) hint('That map is gone, so you are back at the start.'); }

  // ---- Touch and keys
  $('menuBtn').onclick = openMenu;
  $('talk').onpointerdown = e => { e.preventDefault(); game?.act(); };
  $('speech').onclick = () => game?.act();
  // While a monster's event talks, a tap anywhere on the fight moves on.
  $('battle').addEventListener('click', () => { if (game?.happening && game.speaking) game.act(); });
  const pad = $('pad'); let thumb: Dir[] = [];
  /** What the thumb points at: one direction, or two for a diagonal, the upright one first */
  function aim(x: number, y: number): Dir[] {
    if (Math.hypot(x, y) < 14) return []; const flat: Dir = x < 0 ? 'left' : 'right', up: Dir = y < 0 ? 'up' : 'down', a = Math.abs(x), b = Math.abs(y);
    return game?.slants && Math.min(a, b) > Math.max(a, b) * .414 ? [up, flat] : [a > b ? flat : up];
  }
  function point(to: Dir[]) { for (const d of thumb) if (!to.includes(d)) game?.release(d, to.length > 0); for (const d of to) if (!thumb.includes(d)) game?.press(d); thumb = to; for (const k of pad.children) k.classList.toggle('on', (k as HTMLElement).dataset.d === to.join(' ')); }
  const steer = (e: PointerEvent) => { const b = pad.getBoundingClientRect(); point(aim(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2)); };
  pad.addEventListener('pointerdown', e => { pad.setPointerCapture(e.pointerId); steer(e); }); pad.addEventListener('pointermove', e => { if (pad.hasPointerCapture(e.pointerId)) steer(e); });
  for (const n of ['pointerup', 'pointercancel']) pad.addEventListener(n, () => point([]));
  $('game').addEventListener('contextmenu', e => e.preventDefault());
  /** Goes first with every key press. True means that the play screen is up, so nobody else should use it. */
  function key(e: KeyboardEvent) {
    if ($('game').hidden) return false;
    if (!vol.hidden && e.key === 'Escape') { e.preventDefault(); volumes(false); volBtn.focus(); return true; }
    if (vol.contains(e.target as Node) || e.target === volBtn) return true;
    if (titles.open) titles.key(e); else if (fight.open && !game?.happening) fight.key(e); else if (shop.open) shop.key(e); else if (menu.open) menu.key(e);
    else if ((e.key === 'Escape' || e.code === 'KeyX' && !e.ctrlKey && !e.metaKey && !e.altKey) && !e.repeat && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName ?? '')) { e.preventDefault(); openMenu(); }
    return true;
  }
  return { music, play, title, stop, load, hint, key, get game() { return game; }, /** The play screen is up, whatever is on it */ get open() { return !$('game').hidden; } };
}
