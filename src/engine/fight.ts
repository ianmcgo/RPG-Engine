import type { Saved } from './play';
import { type Item, acts, treats } from './items';
import type { Self } from './items';
import { Battle, Action, Beat, Due, HERO, ours } from './battle';
import { lower, mark } from './effects';
import { Monster, Scene, Skill, ELEMENT_NAMES } from './foes';
import { backdrop } from './backdrop';
import { cross } from './cross';
import { clock } from './menu';

/** One fight, as the game hands it over. */
export interface Bout {
  battle: Battle; scene: Exclude<Scene, 'auto'>; floor: HTMLCanvasElement | null;
  /** Losing ends the game, rather than letting the event carry on */
  over: boolean;
  /** Gives the player what was won, and says so */
  reward(): string[];
  /** Gives back what was used up, heals the player and starts the fight again */
  retry(): Battle;
  /** Runs events of monsters, and calls `done` after them */
  happen(list: Due[], done: () => void): void;
  /** Set by the screen: shakes it */
  shake?(seconds: number): void;
  close(): void;
}
export interface FightHost { root: HTMLElement; icon(n: number): HTMLElement; face(look: number): HTMLElement; pic(m: Monster): HTMLCanvasElement; sound(kind: string): void; saves(): Promise<(Saved | null)[]>; load(s: Saved): void; restart(): void }

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
const COLORS: Record<string, string[]> = { '': ['#ffffff', '#ffe9a0'], fire: ['#ff7a2c', '#ffcf5a', '#ffefb0'], ice: ['#8fe0ff', '#d8f6ff', '#5aa8f0'], bolt: ['#fff27a', '#ffffff', '#ffd23c'], holy: ['#fff6c8', '#ffffff', '#ffe08a'], dark: ['#9a5ad0', '#5a2a8a', '#d09aff'], heal: ['#8be67a', '#d8ffc8', '#ffffff'] };
interface Spark { x: number; y: number; vx: number; vy: number; life: number; color: string; size: number }
/** Art pixels. A bigger picture is shrunk to this height, and small ones keep their own size. */
const TALLEST = 72, SHRUNK = 64;

/** The battle screen. Knows nothing about the editor, so exported games can use it too. */
export function fightScreen(host: FightHost) {
  const cv = make('canvas'), marks = make('div', 'foes'), scene = make('div', 'scene', cv, marks), who = make('div', 'who'), body = make('div', 'body'), shut = cross(() => { host.sound('step'); undo?.(); }, 'Back'), panel = make('div', 'panel2', who, body, shut);
  host.root.append(scene, panel); host.root.hidden = true;
  let bout: Bout | null = null, raf = 0, last = 0, back: HTMLCanvasElement | null = null, backKey = '', s = 4, hurry: (() => void) | null = null, undo: (() => void) | null = null, turn = 0;
  /** Whose turn it is to choose, what the ones before chose, and who may be picked for healing */
  let mine = 0, plans: (Action | null)[] = [], tapUs: ((i: number) => void) | null = null;
  let shown = { hp: [] as number[], mp: [] as number[], foes: [] as number[], ready: [] as boolean[], ails: [] as number[][], foeAils: [] as number[][] }, sparks: Spark[] = [], jolt = 0, red = 0;
  let poses: { x: number; feet: number; flash: number; push: number; step: number; gone: number; swing: number }[] = [];
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const button = (text: string, fn: () => void, note = '', pic?: Node) => { const b = make('button', '', ...(pic ? [pic] : []), make('span', 'name', text), ...(note ? [make('span', 'note', note)] : [])); b.type = 'button'; b.onclick = fn; return b; };
  const focus = (e?: Element | null) => (e as HTMLElement)?.focus({ preventScroll: true });

  // ---- The picture
  const size = (m: Monster) => { const p = host.pic(m), k = p.height > TALLEST ? SHRUNK / p.height : 1; return { p, w: p.width * k, h: p.height * k, soft: k < 1 }; };
  function place() {
    if (!bout) return; const dpr = devicePixelRatio || 1, w = Math.round(scene.clientWidth * dpr), h = Math.round(scene.clientHeight * dpr); if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const foes = bout.battle.foes, all = foes.map(f => size(f.m)), wide = all.reduce((n, q) => n + q.w + 8, 8), tall = Math.max(...all.map(q => q.h)) + 58;
    s = Math.max(1, Math.floor(Math.min(w / Math.max(104, wide), h / Math.max(104, tall)))); const aw = Math.ceil(w / s), ah = Math.ceil(h / s), horizon = Math.round(ah * .55), key = [aw, ah, bout.scene, turn].join();
    if (key !== backKey) { backKey = key; back = backdrop(aw, ah, horizon, bout.scene, bout.floor); }
    const total = all.reduce((n, q) => n + q.w, 0), gap = Math.min(26, (aw - total) / (all.length + 1)), feet = Math.round(ah * (ah * s / dpr < 260 ? .76 : .8)); let x = (aw - total - gap * (all.length - 1)) / 2;
    all.forEach((q, i) => { Object.assign(poses[i], { x: x + q.w / 2, feet: feet - (i % 2 ? 6 : 0) }); const b = marks.children[i] as HTMLElement, wideEnough = Math.max(q.w + gap, 40); if (b) { b.style.left = `${(x + q.w / 2 - wideEnough / 2) * s / dpr}px`; b.style.width = `${wideEnough * s / dpr}px`; b.style.top = `${(feet - (i % 2 ? 6 : 0) - q.h - 4) * s / dpr}px`; b.style.height = `${(q.h + 4 + (i % 2 ? 6 : 0)) * s / dpr + 48}px`; } x += q.w + gap; });
  }
  const white = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
  const ghost = (p: HTMLCanvasElement) => { let c = white.get(p); if (!c) { c = make('canvas'); c.width = p.width; c.height = p.height; const x = c.getContext('2d')!; x.drawImage(p, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); white.set(p, c); } return c; };
  function draw(now: number) {
    if (!bout) return; raf = requestAnimationFrame(draw); const dt = Math.min(.05, (now - (last || now)) / 1000); last = now; place(); if (!back) return;
    const ctx = cv.getContext('2d', { alpha: false })!, still = calm(); jolt = Math.max(0, jolt - dt); red = Math.max(0, red - dt * 2.5);
    const shake = jolt && !still ? Math.round(Math.sin(now / 16) * 3) * s : 0; ctx.imageSmoothingEnabled = false; ctx.fillStyle = '#120d1f'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(back, shake, 0, back.width * s, back.height * s);
    bout.battle.foes.forEach((f, i) => {
      const q = poses[i], z = size(f.m); q.flash = Math.max(0, q.flash - dt); q.push = Math.max(0, q.push - dt * 5); q.step = Math.max(0, q.step - dt * 3.2); q.swing = Math.max(0, q.swing - dt * 3.6);
      if (shown.foes[i] <= 0) q.gone = Math.min(1, q.gone + dt * 1.8); if (q.gone >= 1) return;
      const breathe = still || q.gone ? 0 : Math.sin(now / 420 + i * 1.7) * .5 + .5 > .5 ? 1 : 0, tremble = shown.ready[i] && !still ? Math.round(Math.sin(now / 28)) : 0;
      // Breathing squashes a picture by one art pixel, so its feet stay where they are.
      const x = Math.round((q.x - z.w / 2 + tremble + Math.sin(q.push * 20) * q.push * 4) * s) + shake, tall = Math.round(z.h - breathe) * s, y = Math.round((q.feet + Math.sin(q.step * Math.PI) * 9 + q.gone * 6) * s) - tall;
      ctx.globalAlpha = 1 - q.gone; ctx.fillStyle = 'rgba(24,14,40,.34)'; ctx.beginPath(); ctx.ellipse(q.x * s + shake, (q.feet - .5) * s, z.w * .44 * s, Math.max(2.5, z.w * .1) * s, 0, 0, 7); ctx.fill();
      ctx.imageSmoothingEnabled = z.soft; ctx.drawImage(z.p, x, y, z.w * s, tall); if (q.flash > 0 || shown.ready[i] && !still && Math.sin(now / 130) > .4) { ctx.globalAlpha *= q.flash > 0 ? .85 : .35; ctx.drawImage(ghost(z.p), x, y, z.w * s, tall); } ctx.imageSmoothingEnabled = false; ctx.globalAlpha = 1;
      if (q.swing) { // a blade of light across it, thick in the middle
        const t = 1 - q.swing, r = Math.min(30, z.h * .55), cx = q.x, cy = q.feet - z.h / 2; ctx.fillStyle = '#fff'; for (let k = -10; k <= 10; k++) { const a = k / 10; if (a > t * 3 - 1 || a < t * 3 - 2.2) continue; const d = Math.max(1, Math.round((1 - Math.abs(a)) * 4)); ctx.fillRect(Math.round(cx + a * r) * s, Math.round(cy + a * r * .8 - Math.cos(a * 1.5) * 5) * s, 3 * s, d * s); }
      }
    });
    sparks = sparks.filter(k => (k.life -= dt) > 0); for (const k of sparks) { k.x += k.vx * dt; k.y += k.vy * dt; ctx.fillStyle = k.color; const d = k.life < .15 ? 1 : k.size; ctx.fillRect(Math.round(k.x) * s, Math.round(k.y) * s, d * s, d * s); }
    if (red) { ctx.fillStyle = `rgba(214,40,70,${red * .4})`; ctx.fillRect(0, 0, cv.width, cv.height); }
  }
  function burst(i: number, kind: string, many = 26) {
    const list = COLORS[kind] ?? COLORS[''], q = poses[i], z = i >= 0 ? size(bout!.battle.foes[i].m) : null, w = z?.w ?? cv.width / s * .8, h = z?.h ?? 20, x0 = q?.x ?? cv.width / s / 2, y0 = q?.feet ?? cv.height / s;
    if (kind === 'bolt') { let x = x0; for (let y = 0; y < y0 - 4; y += 2) { x += Math.round(Math.random() * 6 - 3); if (Math.abs(x - x0) > 9) x = x0; for (let d = 0; d < 2; d++) sparks.push({ x: x + d, y: y + d, vx: 0, vy: 0, life: .22 + Math.random() * .1, color: list[d], size: 2 }); } }
    for (let n = 0; n < many; n++) { const up = kind === 'fire' || kind === 'heal' || kind === 'holy'; sparks.push({ x: x0 + (Math.random() - .5) * w * .9, y: y0 - Math.random() * h, vx: (Math.random() - .5) * (up ? 14 : 70), vy: up ? -20 - Math.random() * 40 : (Math.random() - .6) * 60, life: .3 + Math.random() * .4, color: list[Math.floor(Math.random() * list.length)], size: Math.random() > .5 ? 2 : 1 }); }
  }
  function float(to: number, text: string, cls: string) {
    const e = make('b', 'float ' + cls, text), dpr = devicePixelRatio || 1;
    if (to < 0 && bout!.battle.us.length > 1) { const r = who.children[ours(to)].getBoundingClientRect(), z = host.root.getBoundingClientRect(); e.style.left = `${r.left - z.left + r.width / 2}px`; e.style.top = `${r.top - z.top + 8}px`; host.root.append(e); setTimeout(() => e.remove(), 1000); return; } const x = to >= 0 ? poses[to].x * s / dpr : scene.clientWidth / 2, y = to >= 0 ? (poses[to].feet - size(bout!.battle.foes[to].m).h * .7) * s / dpr : scene.clientHeight - 44;
    e.style.left = `${x}px`; e.style.top = `${y}px`; scene.append(e); setTimeout(() => e.remove(), 1000);
  }

  // ---- Who is doing how
  const bar = (name: string, now: number, most: number, cls: string) => { const fill = make('i'); fill.style.width = `${most ? Math.max(0, Math.min(100, now / most * 100)) : 0}%`; return make('div', 'bar ' + cls, make('span', '', name), make('div', 'track', fill), make('span', 'num', `${now}/${most}`)); };
  /** Little pictures of what is on someone */
  const signs = (ids: number[] = []) => { const all = bout!.battle.us[0].pool.effects.filter(e => ids.includes(e.id)); return all.length ? [make('span', 'marks', ...all.map(e => mark(e)))] : []; };
  function status() {
    if (!bout) return; const us = bout.battle.us, many = us.length > 1; who.classList.toggle('many', many);
    us.forEach((me, i) => {
      const t = me.stats(), hp = shown.hp[i], cls = hp <= t.hp * .25 ? 'hp low' : 'hp'; let card = who.children[i] as HTMLButtonElement;
      if (!card) { card = make('button', 'card', host.face(me.face), make('div', 'bars')); card.type = 'button'; card.tabIndex = -1; card.onclick = () => tapUs?.(i); who.append(card); }
      card.lastElementChild!.replaceChildren(make('div', 'title', make('b', '', me.name), make('span', '', many ? hp <= 0 ? 'Down' : `Lv ${me.level}` : `Level ${me.level}`), ...signs(shown.ails[i])), bar('HP', hp, t.hp, cls), bar('MP', shown.mp[i], t.mp, 'mp')); card.classList.toggle('down', hp <= 0);
    });
    [...marks.children].forEach((b, i) => { const f = bout!.battle.foes[i], hp = Math.max(0, shown.foes[i]); (b as HTMLElement).hidden = hp <= 0; (b.querySelector('i') as HTMLElement).style.width = `${Math.min(100, hp / f.m.hp * 100)}%`; b.querySelector('.marks')?.remove(); const on = hp > 0 ? signs(shown.foeAils[i]) : []; b.prepend(...on); b.setAttribute('aria-label', [`${f.name}, ${Math.ceil(hp / f.m.hp * 100)} percent health`, ...bout!.battle.us[0].pool.effects.filter(e => shown.foeAils[i]?.includes(e.id)).map(lower)].join(', ')); b.classList.toggle('ready', !!shown.ready[i]); });
  }
  const now = () => { const b = bout!.battle; shown = { hp: b.us.map(q => q.hp), mp: b.us.map(q => q.mp), foes: b.foes.map(f => f.hp), ready: b.foes.map(f => f.ready), ails: b.us.map(q => [...q.ails.keys()]), foeAils: b.foes.map(f => [...f.ails.keys()]) }; status(); };
  /** Marks whoever is choosing, and stops anyone from being picked. */
  const turnOf = (i: number) => { tapUs = null; who.classList.remove('pick'); [...who.children].forEach((c, k) => { c.classList.toggle('on', k === i && who.children.length > 1); (c as HTMLButtonElement).tabIndex = -1; (c as HTMLButtonElement).disabled = false; }); };
  const pickable = (on: boolean) => { marks.classList.toggle('pick', on); for (const b of marks.children) (b as HTMLButtonElement).tabIndex = on ? 0 : -1; };

  // ---- What the player can do
  let tap: ((i: number) => void) | null = null;
  /** Lists that can be left without choosing get an X as well as their Back button. */
  function list(kind: string, ...kids: Node[]) { shut.hidden = !kids.some(k => k.textContent === 'Back'); body.className = 'body ' + kind; body.replaceChildren(...kids); body.scrollTop = 0; }
  const uses = (id: number) => plans.slice(0, mine).filter(a => a?.do === 'item' && a.item.id === id).length;
  /** Notes what this one does, and goes on to the next, or starts the round. */
  function choose(a: Action) {
    plans[mine] = a; if (a.do === 'run') { act([a]); return; }
    const next = bout!.battle.able.find(i => i > mine); if (next === undefined) act(plans); else { mine = next; commands(); }
  }
  function first() { plans = bout!.battle.us.map(() => null); const able = bout!.battle.able; /* Nobody can do a thing: the round goes on without them. */ if (!able.length) { act(plans); return; } mine = able[0]; commands(); }
  function commands(at = 0) {
    const b = bout!.battle, me = b.us[mine], before = b.able.filter(i => i < mine).pop(), back = before === undefined ? null : () => { mine = before; plans[mine] = null; commands(); }; undo = back; pickable(false); turnOf(mine); tap = i => choose({ do: 'attack', at: i });
    const things = [...me.bag].map(([id, n]) => [me.item(id)!, n - uses(id)] as const).filter(([i, n]) => i?.kind === 'use' && n > 0 && (treats(i) || !acts(i))), known = me.known, hush = b.mute(ours(mine));
    const run = button('Run', () => choose({ do: 'run' }), b.canRun ? `${Math.round(b.odds * 100)}% chance` : 'No way out'); run.disabled = !b.canRun;
    const skills = button('Skills', () => skillList(known), hush ? hush.name : known.length ? '' : 'None yet'), items = button('Items', () => itemList(things), things.length ? '' : 'None'); skills.disabled = !known.length || !!hush; items.disabled = !things.length;
    list('cmds', button('Attack', () => target(i => ({ do: 'attack', at: i }), () => commands(0))), skills, items, button('Guard', () => choose({ do: 'guard' }), 'Half damage'), run, ...(back ? [button('Back', back, b.us[before!].name)] : [])); focus(body.children[at]);
  }
  const amount = (k: Skill) => { const n = bout!.battle.us[mine].amount(k), many = bout!.battle.us.length > 1; const all = bout!.battle.us[0].pool.effects, e = all.find(q => q.id === k.effect), cures = all.filter(q => k.cures?.includes(q.id)); return [k.power > 0 && (k.kind === 'heal' ? `Heals ${n}` : k.kind === 'magic' ? `${n} damage` : `${n}% attack`), cures.length && (cures.length > 2 ? 'cures' : `cures ${cures.map(lower).join(', ')}`), e && (k.odds! < 100 ? `${k.odds}% ${lower(e)}` : lower(e)), k.element && ELEMENT_NAMES[k.element], k.all && (many || k.kind !== 'heal') && 'everyone'].filter(Boolean).join(', '); };
  function skillList(known: Skill[]) {
    const b = bout!.battle, me = b.us[mine]; undo = () => commands(1); tap = null; turnOf(mine);
    list('list', ...known.map(k => {
      const use = (at: number): Action => ({ do: 'skill', skill: k, at }), again = () => skillList(known), can = (q: Self) => me.curable(k, [q], true);
      const e = button(k.name, () => k.kind === 'heal' ? k.all ? choose(use(0)) : ally(can, use, again) : k.all ? choose(use(0)) : target(use, again), amount(k)); e.append(make('span', 'cost', `${k.mp} MP`)); e.disabled = k.mp > me.mp || k.kind === 'heal' && !b.us.some(can); return e;
    }), button('Back', undo)); focus(body.querySelector('button:not(:disabled)'));
  }
  const cured = (i: Item) => { const all = bout!.battle.us[0].pool.effects.filter(e => i.cures!.includes(e.id)); return all.length > 2 ? 'cures' : all.length ? `cures ${all.map(lower).join(', ')}` : ''; };
  function itemList(things: (readonly [Item, number])[]) {
    const b = bout!.battle; undo = () => commands(2); tap = null; turnOf(mine);
    list('list', ...things.map(([i, n]) => { const e = button(i.name, () => ally(q => q.useful(i), at => ({ do: 'item', item: i, at }), () => itemList(things)), [i.hp && `${i.hp} HP`, i.mp && `${i.mp} MP`, i.raises && 'gets someone up', i.cures && cured(i)].filter(Boolean).join(', '), host.icon(i.icon)); e.append(make('span', 'cost', `×${n}`)); e.disabled = !b.us.some(q => q.useful(i)); return e; }), button('Back', undo)); focus(body.querySelector('button:not(:disabled)'));
  }
  function target(what: (i: number) => Action, from: () => void) {
    const up = bout!.battle.standing; if (up.length === 1) { choose(what(up[0])); return; }
    undo = from; tap = i => choose(what(i)); list('ask', make('p', '', 'Which one?'), button('Back', from)); pickable(true); focus(marks.children[up[0]]);
  }
  /** Picks someone in the party. Those it would do nothing for cannot be picked. */
  function ally(can: (q: Self) => boolean, what: (i: number) => Action, from: () => void) {
    const us = bout!.battle.us; if (us.length === 1) { choose(what(0)); return; }
    undo = from; tap = null; list('ask', make('p', '', 'For whom?'), button('Back', from)); turnOf(-1); who.classList.add('pick'); tapUs = i => choose(what(i));
    [...who.children].forEach((c, i) => { (c as HTMLButtonElement).disabled = !can(us[i]); (c as HTMLButtonElement).tabIndex = 0; }); const downed = us.findIndex(q => q.down && can(q)); focus(downed >= 0 ? who.children[downed] : who.querySelector('button:not(:disabled)'));
  }

  // ---- Showing a round
  const wait = (ms: number) => { const mine = turn; return new Promise<void>((ok, no) => { const end = () => { clearTimeout(t); hurry = null; mine === turn && bout ? ok() : no(new Error('closed')); }, t = setTimeout(end, ms); hurry = end; }); };
  const tell = (text: string) => list('say', make('p', '', text));
  async function show(b: Beat) {
    tell(b.text); turnOf(b.by < 0 ? ours(b.by) : -1); if (b.by >= 0 && b.kind !== 'ready') { poses[b.by].step = 1; await wait(200); }
    if (b.kind === 'ready') host.sound('charge'); if (b.kind === 'guard') host.sound('step'); if (b.kind === 'fail') host.sound('bad'); if (b.kind === 'run') host.sound('open');
    if (b.kind === 'heal') host.sound('good'); if (b.kind === 'magic') host.sound(b.element === 'bolt' ? 'zap' : 'magic'); if (b.kind === 'hit') host.sound(b.hits.some(h => h.crit) ? 'boom' : 'slash');
    if (b.kind === 'effect') host.sound(b.hits.length ? 'bad' : 'step');
    for (const h of b.hits) {
      if (h.miss) { float(h.to, 'Miss', ''); continue; }
      if (h.effect) { const text = h.effect; setTimeout(() => { if (bout) float(h.to, text, 'small'); }, h.n ? 320 : 0); }
      // Nothing but an effect, or not even that
      if (!h.n) { if (h.effect && h.to >= 0 && !h.good) burst(h.to, 'dark', 18); if (h.good && h.effect) burst(h.to, 'heal', 16); continue; }
      if (h.to >= 0 && !h.good) { const q = poses[h.to]; if (b.kind === 'hit') q.swing = 1; else burst(h.to, b.kind === 'effect' ? 'dark' : b.element); q.flash = .12; q.push = 1; } else if (h.good) burst(h.to, 'heal', 16); else { red = 1; jolt = h.crit ? .4 : .2; if (b.kind === 'magic') burst(HERO, b.element, 34); }
      float(h.to, h.good ? `+${h.n}` : String(h.n), h.good ? 'good' : h.crit || h.weak ? 'big' : ''); const more = h.weak ? 'Weak spot!' : h.crit && h.to >= 0 ? 'Critical!' : h.guarded ? 'Guarded' : ''; if (more) { const text = more; setTimeout(() => { if (bout) float(h.to, text, 'small'); }, 160); }
    }
    const fell = b.foes.some((n, i) => n <= 0 && shown.foes[i] > 0); shown = { hp: b.hp, mp: b.mp, foes: b.foes, ready: b.ready, ails: b.ails, foeAils: b.foeAils }; status(); if (fell) setTimeout(() => { if (bout) host.sound('fall'); }, 180);
    await wait((b.hits.length || b.kind === 'ready' ? 820 : 600) + Math.max(0, b.text.length - 34) * 14);
  }
  /** Lets the monsters' events happen that are due. What they say shows over the fight. */
  async function events() {
    for (;;) {
      const q = bout!, mine = turn, due = q.battle.due(); if (!due.length) return; const page = host.root.parentElement; page?.classList.add('happening');
      await new Promise<void>(ok => q.happen(due, ok)); if (mine !== turn || !bout) throw new Error('closed'); page?.classList.remove('happening'); now();
    }
  }
  /** Goes quietly when the fight is closed meanwhile */
  const quietly = (e: Error) => { if (e.message !== 'closed') throw e; };
  async function act(a: (Action | null)[]) {
    if (!bout) return; undo = null; tap = null; turnOf(-1); pickable(false); const b = bout.battle;
    try { for (const beats of b.turns(a)) { for (const beat of beats) await show(beat); await events(); } if (!b.result) { now(); first(); } else await end(); } catch (e) { quietly(e as Error); }
  }
  async function end() {
    const q = bout!, how = q.battle.result!; if (how === 'ran') { close(true); return; } await events();
    if (how === 'won') { host.sound('win'); const lines = q.reward(); now(); list('end won', make('p', '', 'You won!'), make('div', 'lines', ...lines.map(t => make('p', 'does', t))), button('Carry on', () => close(true))); focus(body.querySelector('button')); return; }
    host.sound('lose'); if (!q.over) { list('end', make('p', '', bout!.battle.us.length > 1 ? 'Everyone is down.' : 'You were beaten.'), button('Carry on', () => close(true))); focus(body.querySelector('button')); return; }
    beaten();
  }
  function beaten() {
    const again = button('Try again', () => { const q = bout!; q.battle = q.retry(); begin(q); }, 'With full health'), fresh = button('Start over', host.restart, 'From the beginning');
    list('list end', make('p', '', bout!.battle.us.length > 1 ? 'Everyone is down.' : 'You were beaten.'), again, fresh); focus(again); undo = null; const mine = turn;
    host.saves().then(all => { const had = all.filter(Boolean) as Saved[]; if (mine !== turn || !had.length || !again.isConnected) return; again.after(button('Load a save', () => { undo = beaten; list('list end', ...had.map(v => button(v.place, () => host.load(v), `Level ${v.level}, ${clock(v.time)} played`)), button('Back', beaten)); focus(body.querySelector('button')); })); });
  }

  function begin(q: Bout) {
    turn++; bout = q; sparks = []; jolt = red = 0; const b = q.battle; poses = b.foes.map(() => ({ x: 0, feet: 0, flash: 0, push: 0, step: 0, gone: 0, swing: 0 }));
    who.replaceChildren(); marks.replaceChildren(...b.foes.map((f, i) => { const e = make('button', '', make('span', '', f.name), make('div', 'track', make('i'))); e.type = 'button'; e.tabIndex = -1; e.onclick = () => tap?.(i); return e; }));
    host.root.hidden = false; host.root.parentElement?.classList.add('fighting'); now(); place(); cancelAnimationFrame(raf); last = 0; raf = requestAnimationFrame(draw); undo = null; tap = null; pickable(false);
    const names = b.foes.map(f => f.m.name), one = names.length === 1; tell(one ? `${names[0]} is in the way!` : `${names.length} monsters are in the way!`); q.shake = sec => { jolt = sec; }; wait(900).then(events).then(first).catch(quietly);
  }
  function close(done = false) { if (!bout) return; const q = bout; bout = null; turn++; hurry?.(); cancelAnimationFrame(raf); host.root.hidden = true; host.root.parentElement?.classList.remove('fighting', 'happening'); list(''); if (done) q.close(); }
  host.root.addEventListener('pointerdown', e => { if (hurry && !(e.target as HTMLElement).closest('.end')) hurry(); });

  function key(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return; const at = document.activeElement as HTMLElement | null;
    if (['Escape', 'KeyX', 'Backspace'].includes(e.code)) { e.preventDefault(); if (undo && !e.repeat) { host.sound('step'); undo(); } return; }
    if (['Enter', 'Space', 'KeyE', 'KeyZ'].includes(e.code)) { e.preventDefault(); if (e.repeat) return; if (hurry) hurry(); else if (at && host.root.contains(at) && at.matches('button')) { host.sound('blip'); at.click(); } return; }
    const k = ({ KeyW: 'ArrowUp', KeyS: 'ArrowDown', KeyA: 'ArrowLeft', KeyD: 'ArrowRight' } as Record<string, string>)[e.code] ?? e.code; if (!k.startsWith('Arrow')) return; e.preventDefault();
    const all = [...(marks.classList.contains('pick') ? marks : who.classList.contains('pick') ? who : body).querySelectorAll<HTMLButtonElement>('button:not(:disabled):not([hidden])')]; if (!all.length) return; if (!at || !all.includes(at as HTMLButtonElement)) { focus(all[0]); return; }
    // The nearest one that way, or round to the other end.
    const r = at.getBoundingClientRect(), up = k === 'ArrowUp' || k === 'ArrowDown', way = k === 'ArrowDown' || k === 'ArrowRight' ? 1 : -1, x = r.left + r.width / 2, y = r.top + r.height / 2; let best: HTMLElement | null = null, far = 1e9;
    for (const b of all) { const q = b.getBoundingClientRect(), dx = q.left + q.width / 2 - x, dy = q.top + q.height / 2 - y, ahead = (up ? dy : dx) * way, side = Math.abs(up ? dx : dy); if (ahead < 5) continue; const d = ahead + side * 2; if (d < far) { far = d; best = b; } }
    if (!best) best = all[(all.indexOf(at as HTMLButtonElement) + way + all.length) % all.length]; focus(best); best.scrollIntoView({ block: 'nearest' }); host.sound('step');
  }
  return { show: begin, close: () => close(), key, get open() { return !!bout; } };
}
