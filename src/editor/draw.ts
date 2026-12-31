import type { Project, Tileset } from '../engine/project';
import { BEAST, Monster } from '../engine/foes';
import { OWN, Pic, TALL, filled } from '../engine/pics';
import { Art, loadImage } from '../engine/render';
import { cross } from '../engine/cross';
import { FRAME_H, FRAME_W, LOOKS } from '../starter/art';
import { ICON_NAMES } from '../starter/icons';
import { Cells, LARGEST, Subject, editPixels } from './pixels';
import { el } from './dom';

export interface DrawHost {
  p(): Project; dlg: HTMLDialogElement; art: Art; edit(fn: () => void, merge?: string): void; /** Undone in one go */ together(fn: () => void): void; say(s: string): void; back(): void;
  /** Gives a tileset other pixels */ repaint(id: number, image: HTMLCanvasElement, rows: number): void;
  /** Adds a tileset that was drawn here */ addSet(t: Omit<Tileset, 'id'>): Promise<void>;
  /** Makes a monster and asks what to draw for it */ newFoe(): void; /** The tiles that are picked in a tileset, in pixels */ picked(t: Tileset): Subject['at'];
}
type Put = (look: number) => void;
const sheet = (w: number, h: number) => el('canvas', { width: Math.max(1, w), height: Math.max(1, h) });
const all = (c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
const steps = (c: HTMLCanvasElement, walk?: number): Cells | undefined => walk ? { w: Math.floor(c.width / walk), h: Math.floor(c.height / 4), margin: 0, gap: 0, cols: walk, rows: 4 } : undefined;
const inked = (c: HTMLCanvasElement) => { const d = all(c).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 8) return true; return false; };
const EMPTY = 'There is nothing in it yet. Draw something first.', MORE = 'It is too big to change pixel by pixel. Make the file smaller first.';
/** The height of what is drawn, in the tallest step */
const height = (c: HTMLCanvasElement, walk?: number) => { const s = steps(c, walk); return filled(all(c), s?.w, s?.h)[3]; };
const fits = (n: number) => Math.max(TALL[0], Math.min(TALL[1], Math.round(n * 100) / 100));

/** Opens whatever has a picture in the pixel editor, and puts it back where it came from. */
export function drawScreens(host: DrawHost) {
  const { art } = host, P = () => host.p(), open = (s: Subject, done: () => void) => { if (!editPixels(s, done)) host.say(MORE); };
  const known = async (q: Pic) => { await art.decode([q]); };
  /** A new picture of the person's own, from what was drawn. `tall`: how many squares a full step or picture is high. */
  async function add(name: string, c: HTMLCanvasElement, walk: Pic['walk'], tall: number, put?: Put): Promise<string | void> {
    if (!inked(c)) return EMPTY; const p = P(), cell = walk ? Math.floor(c.height / 4) : c.height, q: Pic = { id: Math.max(0, ...p.pics.map(o => o.id)) + 1, name, data: c.toDataURL('image/png'), tall: fits(tall * height(c, walk) / cell), ...(walk ? { walk } : {}), clear: false };
    await known(q); host.together(() => { host.edit(() => { P().pics = [...P().pics, q]; }); put?.(OWN + q.id); });
  }
  /** One of the person's own pictures */
  async function pic(id: number, done: () => void) {
    const q = P().pics.find(o => o.id === id), c = q && await art.whole(q); if (!q || !c) { host.say('That picture could not be opened.'); return; }
    const was = height(c, q.walk);
    open({ name: q.name, image: c, cells: steps(c, q.walk), kind: q.walk && 'walk', grow: 'size', async save(o) {
      if (!inked(o)) return EMPTY; const now = P().pics.find(k => k.id === id); if (!now) return 'It was deleted.';
      // Its pixels keep their size on the map, so drawing a hat doesn't make the rest smaller. A background that was left out stays out.
      const next = { ...now, data: o.toDataURL('image/png'), clear: false, tall: fits(now.tall * height(o, now.walk) / was) }; await known(next); host.edit(() => { const p = P(); p.pics = p.pics.map(k => k.id === id ? next : k); });
    } }, done);
  }
  /** Someone's look: their own picture, or a copy of a built-in one, which then takes its place here. */
  function look(n: number, put: Put, done: () => void) {
    if (n >= OWN) { pic(n - OWN, done); return; } if (n >= BEAST) { monster(n - BEAST, done); return; }
    const k = Math.max(0, Math.min(LOOKS.length - 1, n)), c = person(k); open({ name: LOOKS[k].name, about: 'This is a copy. The built-in one stays as it is.', image: c, cells: steps(c, 3), kind: 'walk', grow: 'size', save: o => add(`My ${LOOKS[k].name.toLowerCase()}`, o, 3, 1.5, put) }, done);
  }
  /** A built-in person as a walking sheet: they are kept with all their steps in one line. */
  function person(k: number) { const c = sheet(FRAME_W * 3, FRAME_H * 4), x = c.getContext('2d')!; for (let r = 0; r < 4; r++) x.drawImage(art.people, r * 3 * FRAME_W, k * FRAME_H, FRAME_W * 3, FRAME_H, 0, r * FRAME_H, FRAME_W * 3, FRAME_H); return c; }
  function thing(n: number, put: Put, done: () => void) {
    if (n >= OWN) { pic(n - OWN, done); return; } const k = n < ICON_NAMES.length ? n : 0, c = sheet(16, 16); c.getContext('2d')!.drawImage(art.icons, k * 16, 0, 16, 16, 0, 0, 16, 16);
    open({ name: ICON_NAMES[k], about: 'This is a copy. The built-in one stays as it is.', image: c, grow: 'size', save: o => add(`My ${ICON_NAMES[k].toLowerCase()}`, o, undefined, 1, put) }, done);
  }
  async function wear(id: number, o: HTMLCanvasElement): Promise<string | void> {
    if (!inked(o)) return EMPTY; const [x, y, w, h] = filled(all(o)), c = sheet(w, h); c.getContext('2d')!.drawImage(o, x, y, w, h, 0, 0, w, h); const image = c.toDataURL('image/png'), m = P().monsters.find(q => q.id === id); if (!m) return 'That monster was removed.';
    await art.beasts({ ...P(), monsters: [...P().monsters, { ...m, image }] }); host.edit(() => { const q = P().monsters.find(q => q.id === id); if (q) q.image = image; });
  }
  /** Monsters are kept without empty edges, so some room to draw in goes around them. From 72 pixels up they are made smaller on maps, which the room should not lead to. */
  function monster(id: number, done: () => void) {
    const m = P().monsters.find(q => q.id === id); if (!m) return; const own = art.pic(m), side = Math.max(4, Math.round(own.width / 8)), up = own.height > 72 ? side : Math.min(side, 72 - own.height >> 1), c = sheet(own.width + side * 2, own.height + up * 2); c.getContext('2d')!.drawImage(own, side, up);
    open({ name: m.name, about: m.image ? '' : 'Only this monster changes. The built-in picture stays.', image: c, grow: 'size', save: o => wear(id, o) }, done);
  }
  async function film(id: number, done: () => void) {
    const f = P().films.find(q => q.id === id); if (!f) return; const i = await loadImage(f.data).catch(() => null); if (!i) { host.say('That picture could not be opened.'); return; } const c = sheet(i.naturalWidth, i.naturalHeight); c.getContext('2d')!.drawImage(i, 0, 0);
    open({ name: f.name, image: c, async save(o) { const data = o.toDataURL('image/png'); host.edit(() => { const p = P(); p.films = p.films.map(q => q.id === id ? { ...q, data } : q); }); } }, done);
  }
  function tiles(t: Tileset, done: () => void, at = host.picked(t)) {
    const from = art.sheets.get(t.id); if (!from) return; const starter = t.image === 'starter';
    open({ name: t.name, about: starter ? 'Maps change right away when you save. Water that you repaint stops moving.' : 'Maps change right away when you save.', image: from, cells: { w: t.tw, h: t.th, margin: t.margin, gap: t.gap, cols: t.cols, rows: t.rows }, kind: 'tiles', grow: starter ? undefined : 'rows', at, async save(o, cells) { host.repaint(t.id, o, cells?.rows ?? t.rows); } }, done);
  }

  // ---- New ones
  type What = 'person' | 'thing' | 'monster' | 'tiles';
  const SIZES: Record<What, [number, number][]> = { person: [[16, 24], [24, 32], [32, 48], [48, 64]], thing: [[16, 16], [24, 24], [32, 32], [48, 48], [64, 64]], monster: [[24, 24], [32, 32], [48, 48], [64, 64]], tiles: [[16, 16], [24, 24], [32, 32], [48, 48]] };
  const TITLES: Record<What, string> = { person: 'New walking person', thing: 'New picture', monster: 'New monster picture', tiles: 'New tileset' };
  /** Asks what it should be like, and opens an empty one. `kinds`: what it can be, the first one to begin with. */
  function fresh(kinds: What[], { put, id = 0, done = () => {}, name: usual = '' }: { put?: Put; /** The monster it is for */ id?: number; done?: () => void; name?: string }) {
    const dlg = el('dialog'), shut = () => { dlg.remove(); }, box = el('div', { className: 'sheet' }); let what = kinds[0], at = what === 'monster' ? 1 : 0, from = -1;
    const name = el('input', { type: 'text', id: 'artname', maxLength: 40, value: usual }), cols = el('input', { type: 'number', min: '1', max: '64', value: '8', inputMode: 'numeric' }), rows = el('input', { type: 'number', min: '1', max: '256', value: '8', inputMode: 'numeric' });
    const paint = () => {
      const chip = (text: string, on: boolean, tap: () => void) => el('button', { type: 'button', className: 'chip', 'aria-pressed': on, textContent: text, onclick: () => { tap(); paint(); } }), start = el('select', { id: 'artfrom' }, el('option', { value: '-1', textContent: 'Empty' }), ...LOOKS.map((l, i) => el('option', { value: String(i), textContent: l.name, selected: i === from }))); start.onchange = () => { from = Number(start.value); paint(); };
      box.replaceChildren(el('h2', { textContent: TITLES[what] }), ...(kinds.length > 1 ? [el('div', { className: 'chips' }, ...kinds.map(k => chip({ person: 'Walking person', thing: 'One picture', monster: 'Monster', tiles: 'Tileset' }[k], k === what, () => { what = k; at = 0; })))] : []), ...(id ? [] : [el('label', {}, 'Name', name)]),
        ...(what === 'person' ? [el('label', {}, 'Start from', start)] : []),
        ...(what === 'person' && from >= 0 ? [] : [el('b', { className: 'cap', textContent: { person: 'Size of every step, in pixels', thing: 'Size, in pixels', monster: 'Size, in pixels', tiles: 'Size of a tile, in pixels' }[what] }), el('div', { className: 'chips' }, ...SIZES[what].map(([w, h], i) => chip(w === h && what === 'tiles' ? `${w}` : `${w} by ${h}`, i === at, () => { at = i; })))]),
        ...(what === 'tiles' ? [el('div', { className: 'row' }, el('label', {}, 'Tiles across', cols), el('label', {}, 'Tiles down', rows))] : []),
        el('p', { className: 'help flat', textContent: { person: 'Three steps across, and four rows: down, left, right, up.', thing: 'For things on maps, items and people. You can change the size later.', monster: 'You can change the size later.', tiles: `Your maps use ${[...new Set(P().tilesets.map(t => t.tw))].join(' and ')}-pixel tiles. The same size looks best. You can add rows later.` }[what] }),
        el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft', textContent: 'Cancel', onclick: shut }), el('button', { type: 'button', className: 'go', textContent: 'Start drawing', onclick: go })));
    };
    function go() {
      const [w, h] = SIZES[what][at], title = name.value.trim() || { person: 'My person', thing: 'My picture', monster: 'My monster', tiles: 'My tiles' }[what], base = { name: id ? P().monsters.find(q => q.id === id)?.name ?? title : title, fresh: true };
      if (what === 'tiles') {
        const whole = (i: HTMLInputElement) => Math.max(1, Math.min(+i.max, Math.floor(+i.value) || 1)), c = whole(cols), r = whole(rows); if (c * w * r * h > LARGEST) return; shut();
        open({ ...base, image: sheet(c * w, r * h), cells: { w, h, margin: 0, gap: 0, cols: c, rows: r }, kind: 'tiles', grow: 'rows', at: [0, 0, w, h], async save(o, cells) { await host.addSet({ name: title, image: o.toDataURL('image/png'), tw: w, th: h, margin: 0, gap: 0, cols: c, rows: cells?.rows ?? r, solid: [], over: [], objects: [] }); } }, done);
      } else {
        shut(); const walk = what === 'person' ? 3 as const : undefined, c = walk ? from >= 0 ? person(from) : sheet(w * 3, h * 4) : sheet(w, h);
        open({ ...base, image: c, cells: steps(c, walk), kind: walk && 'walk', grow: 'size', at: walk && from < 0 ? [0, 0, w, h] : undefined, save: o => id ? wear(id, o) : add(title, o, walk, walk ? 1.5 : 1, put) }, done);
      }
    }
    paint(); dlg.append(box, cross(shut)); dlg.addEventListener('cancel', e => { e.preventDefault(); shut(); }); dlg.addEventListener('click', e => { if (e.target === dlg) shut(); }); document.body.append(dlg); dlg.showModal();
  }

  // ---- Everything in one place
  const shot = (from: HTMLCanvasElement, x = 0, y = 0, w = from.width, h = from.height) => { const k = Math.min(1, 112 / Math.max(w, h)), c = sheet(Math.round(w * k), Math.round(h * k)), g = c.getContext('2d')!; c.className = 'shot'; g.imageSmoothingEnabled = k < 1; g.drawImage(from, x, y, w, h, 0, 0, c.width, c.height); return c; };
  function hub(told = '') {
    const { dlg } = host, p = P(), again = () => { const top = dlg.scrollTop; hub(); dlg.scrollTop = top; }, one = (face: HTMLElement, name: string, tap: () => void) => el('button', { type: 'button', onclick: tap }, face, el('span', { textContent: name }));
    const part = (title: string, ...kids: HTMLElement[]) => kids.length ? [el('h3', { textContent: title }), el('div', { className: 'artlist' }, ...kids)] : [], made = (text: string, kinds: What[]) => el('button', { type: 'button', className: 'soft', textContent: text, onclick: () => fresh(kinds, { done: again }) });
    dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: 'Pixel editor' }), el('p', { className: 'help flat', role: 'status', textContent: told || 'Change pictures pixel by pixel, or draw new ones. Parts you copy can be pasted into another picture.' }),
      el('h3', { textContent: 'Draw something new' }), el('div', { className: 'row' }, made('Walking person', ['person']), made('Picture', ['thing']), el('button', { type: 'button', className: 'soft', textContent: 'Monster', onclick: host.newFoe }), made('Tileset', ['tiles'])),
      ...part('Tilesets', ...p.tilesets.filter(t => !t.join && art.sheets.has(t.id)).map(t => { const c = art.sheets.get(t.id)!, s = Math.min(c.width, c.height, t.tw * 4); return one(shot(c, 0, 0, s, s), t.name, () => tiles(t, again)); })),
      ...part('People', one(art.face(p.hero.look), p.hero.name, () => look(p.hero.look, n => host.edit(() => { P().hero.look = n; }), again)), ...p.friends.map(f => one(art.face(f.look), f.name, () => look(f.look, n => host.edit(() => { const q = P().friends.find(o => o.id === f.id); if (q) q.look = n; }), again)))),
      ...part('Monsters', ...p.monsters.map(m => one(shot(art.pic(m)), m.name, () => monster(m.id, again)))),
      ...part('Your pictures', ...p.pics.map(q => one(art.face(OWN + q.id), q.name, () => pic(q.id, again)))),
      ...part('Images for events', ...p.films.filter(f => f.kind === 'image').map(f => one(el('img', { src: f.data, alt: '', className: 'shot' }), f.name, () => film(f.id, again)))),
      el('p', { className: 'help flat', textContent: 'People in events have their button on the event itself, under their picture. GIFs and videos can’t be changed here.' }),
      el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft', textContent: 'Back', onclick: host.back })))); dlg.scrollTop = 0;
  }
  return { pic, look, thing, monster, tiles, fresh, hub };
}
export type DrawScreens = ReturnType<typeof drawScreens>;
