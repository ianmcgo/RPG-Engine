import { $, el, icon } from './dom';
import { read, write } from './updates';

type Edge = 'left' | 'right' | 'top' | 'bottom';
type Screen = 'wide' | 'narrow';
interface Place { side: Edge; tools: Edge; /** What was dragged, in CSS pixels, by what the panel shows and which way it is measured. Missing means the usual size. */ size: Record<string, number> }
interface Kept { locked: boolean; wide: Place; narrow: Place }

const KEY = 'tile-rpg-maker-panels', SMALL = '(max-width:700px)';
/** A phone has no room for a panel beside the map. */
const EDGES: Record<Screen, Edge[]> = { wide: ['left', 'right', 'top', 'bottom'], narrow: ['top', 'bottom'] };
const usual = (): Kept => ({ locked: false, wide: { side: 'right', tools: 'left', size: {} }, narrow: { side: 'bottom', tools: 'bottom', size: {} } });
const OPEN = 'M6 11h12v9H6zM9 11V8a3.5 3.5 0 016.8-1.2', SHUT = 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3', LAYOUT = 'M4 5h16v14H4zM14 5v14';
const NAMES: Record<Edge, string> = { left: 'Left', right: 'Right', top: 'Top', bottom: 'Bottom' };
const beside = (e: Edge) => e === 'left' || e === 'right';

/** What this browser remembers, with anything that makes no sense put back to usual. */
function remembered(): Kept {
  const k = usual(); let was: Partial<Kept> | null = null; try { was = JSON.parse(read(() => localStorage, KEY) ?? 'null'); } catch { /* unreadable: start over */ }
  if (!was || typeof was !== 'object') return k;
  k.locked = was.locked === true;
  for (const s of ['wide', 'narrow'] as Screen[]) {
    const w = was[s]; if (!w || typeof w !== 'object') continue;
    for (const part of ['side', 'tools'] as const) if (EDGES[s].includes(w[part])) k[s][part] = w[part];
    for (const [n, v] of Object.entries(w.size ?? {})) if (Number.isFinite(v)) k[s].size[n] = v;
  }
  return k;
}

/** Where the tools and the panel sit around the map, how big the panel is, and whether that is locked. Belongs to the browser, not to the project. */
export function panels(host: { dlg: HTMLDialogElement; close(): void; say(text: string): void }) {
  const app = $('app'), side = $('side'), tools = $('tools'), bar = $('sideBar'), grip = $('grip'), drop = $('dock'), small = matchMedia(SMALL);
  let kept = remembered(), limits: [number, number] = [0, 0], now = 0;
  const screen = (): Screen => small.matches ? 'narrow' : 'wide', place = () => kept[screen()];
  const keep = () => write(() => localStorage, KEY, JSON.stringify(kept));
  const kind = () => (app.classList.contains('events') ? 'events' : 'tiles') + (beside(place().side) ? '-w' : '-h');

  function draw() {
    const at = place(), across = beside(at.side), narrow = screen() === 'narrow', events = app.classList.contains('events');
    app.dataset.side = at.side; app.dataset.tools = beside(at.tools) ? 'column' : 'row'; app.classList.toggle('locked', kept.locked);
    // From the map outwards: the tools go next to it, then the panel, then the bar at the top of the page.
    const lay = () => {
      let grid = [['map']], cols = ['minmax(0,1fr)'], rows = ['minmax(0,1fr)'];
      const add = (name: string, e: Edge, size: string) => {
        if (beside(e)) { grid = grid.map(r => e === 'left' ? [name, ...r] : [...r, name]); cols = e === 'left' ? [size, ...cols] : [...cols, size]; }
        else { const r = grid[0].map(() => name); grid = e === 'top' ? [r, ...grid] : [...grid, r]; rows = e === 'top' ? [size, ...rows] : [...rows, size]; }
      };
      add('tools', at.tools, beside(at.tools) ? '84px' : 'auto'); add('side', at.side, now + 'px'); add('head', 'top', 'auto');
      app.style.gridTemplateAreas = grid.map(r => `"${r.join(' ')}"`).join(' '); app.style.gridTemplateColumns = cols.join(' '); app.style.gridTemplateRows = rows.join(' ');
    };
    lay(); // Before measuring, because a bar is only as high as it should be once it has its own row.
    const W = app.clientWidth, H = app.clientHeight, head = app.querySelector('header')!.offsetHeight, strip = beside(at.tools) ? 0 : tools.offsetHeight;
    const room = across ? W - (beside(at.tools) ? 84 : 0) : H - head - strip, least = across ? 240 : 130, most = room - (across ? 240 : 110);
    limits = [Math.max(80, Math.min(least, most)), Math.max(80, most)];
    const start = across ? events ? 440 : 380 : narrow ? events ? room - H * .3 : Math.max(210, H * .36 + 40) : events ? room * .55 : room * .4;
    now = Math.round(Math.max(limits[0], Math.min(limits[1], at.size[kind()] ?? start)));
    lay();
    grip.setAttribute('aria-orientation', across ? 'vertical' : 'horizontal');
    for (const [n, v] of [['min', limits[0]], ['max', limits[1]], ['now', now]] as const) grip.setAttribute('aria-value' + n, String(Math.round(v)));
    grip.hidden = kept.locked; $('sideName').textContent = !$('zonePane').hidden ? 'Random battles' : $('personPane').hidden ? 'Tiles' : 'Events';
    const text = kept.locked ? 'Unlock panels' : 'Lock panels', b = $('lock'); if (b.title !== text || !b.firstChild) { b.title = text; b.setAttribute('aria-label', text); b.innerHTML = icon(kept.locked ? SHUT : OPEN, 20); }
    b.setAttribute('aria-pressed', String(kept.locked));
  }
  const resize = (v: number) => { place().size[kind()] = Math.round(Math.max(limits[0], Math.min(limits[1], v))); draw(); };
  const lock = (on: boolean) => { kept.locked = on; keep(); draw(); };
  const move = (part: 'side' | 'tools', e: Edge) => { if (kept.locked) return; place()[part] = e; keep(); draw(); };

  /** Follows one finger or the mouse until it lets go. Escape and a lost touch call it off. */
  function follow(e: PointerEvent, on: HTMLElement, go: (e: PointerEvent) => void, end: (ok: boolean) => void) {
    if (e.button || kept.locked) return; e.preventDefault(); on.setPointerCapture(e.pointerId);
    const stop = new AbortController(), o = { signal: stop.signal }, done = (ok: boolean) => { stop.abort(); if (on.hasPointerCapture(e.pointerId)) on.releasePointerCapture(e.pointerId); end(ok); }, mine = (f: (q: PointerEvent) => void) => (q: PointerEvent) => { if (q.pointerId === e.pointerId) f(q); };
    on.addEventListener('pointermove', mine(go), o); on.addEventListener('pointerup', mine(() => done(true)), o); on.addEventListener('pointercancel', mine(() => done(false)), o);
    addEventListener('keydown', k => { if (k.key === 'Escape') { k.preventDefault(); done(false); } }, o);
  }
  grip.onpointerdown = e => {
    const { side: s, size } = place(), k = kind(), had = size[k], from = now, across = beside(s), at = across ? e.clientX : e.clientY, sign = s === 'left' || s === 'top' ? 1 : -1;
    follow(e, grip, q => resize(from + sign * ((across ? q.clientX : q.clientY) - at)), ok => { if (!ok) { if (had === undefined) delete size[k]; else size[k] = had; draw(); } keep(); });
  };
  // Without this, Chrome on a phone takes the end of a quick drag for a fling and swallows the next tap.
  for (const b of [grip, bar]) b.addEventListener('touchstart', e => { if (e.cancelable && !(e.target as HTMLElement).closest('button')) e.preventDefault(); }, { passive: false });
  grip.ondblclick = () => { delete place().size[kind()]; keep(); draw(); };
  grip.onkeydown = e => {
    const s = place().side, [grow, shrink] = { left: ['ArrowRight', 'ArrowLeft'], right: ['ArrowLeft', 'ArrowRight'], top: ['ArrowDown', 'ArrowUp'], bottom: ['ArrowUp', 'ArrowDown'] }[s];
    const to = e.key === grow ? now + 20 : e.key === shrink ? now - 20 : e.key === 'Home' ? limits[0] : e.key === 'End' ? limits[1] : null; if (to === null) return;
    e.preventDefault(); resize(to); keep();
  };
  // On a computer the top of the panel is picked up and dropped at another edge.
  bar.onpointerdown = e => {
    if (screen() === 'narrow' || (e.target as HTMLElement).closest('button')) return;
    let to: Edge | null = null; const x = e.clientX, y = e.clientY;
    follow(e, bar, q => {
      if (!to && Math.hypot(q.clientX - x, q.clientY - y) < 8) return;
      const r = app.getBoundingClientRect(), top = app.querySelector('header')!.getBoundingClientRect().bottom, far: Record<Edge, number> = { left: (q.clientX - r.left) / r.width, right: (r.right - q.clientX) / r.width, top: (q.clientY - top) / (r.bottom - top), bottom: (r.bottom - q.clientY) / (r.bottom - top) };
      to = EDGES.wide.reduce((a, b) => far[b] < far[a] ? b : a);
      const w = r.width * .3, h = (r.bottom - top) * .4; drop.hidden = false;
      Object.assign(drop.style, { left: (to === 'right' ? r.right - w : r.left) + 'px', top: (to === 'bottom' ? r.bottom - h : top) + 'px', width: (beside(to) ? w : r.width) + 'px', height: (beside(to) ? r.bottom - top : h) + 'px' });
    }, ok => { drop.hidden = true; if (ok && to) move('side', to); });
  };
  $('lock').onclick = () => { lock(!kept.locked); host.say(kept.locked ? 'Panels are locked in place.' : 'Panels are unlocked. Drag the edge to resize.'); };
  $('arrange').innerHTML = icon(LAYOUT, 20); $('arrange').onclick = () => sheet();

  function sheet() {
    const { dlg } = host, at = place(), again = () => { const id = (document.activeElement as HTMLElement)?.id; sheet(); if (id) document.getElementById(id)?.focus({ preventScroll: true }); };
    const pick = (part: 'side' | 'tools', title: string) => el('div', { className: 'field', role: 'group', 'aria-label': title }, el('b', { textContent: title }), el('div', { className: 'chips' }, ...EDGES[screen()].map(e => el('button', { type: 'button', id: `at-${part}-${e}`, className: 'chip', textContent: NAMES[e], disabled: kept.locked, 'aria-pressed': String(at[part] === e), onclick: () => { move(part, e); again(); } }))));
    const box = el('input', { type: 'checkbox', id: 'lockAll', checked: kept.locked }); box.onchange = () => { lock(box.checked); again(); };
    dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: 'Panels' }),
      el('label', { className: 'check' }, box, 'Lock panels in place'),
      pick('side', 'Tiles and events'), pick('tools', 'Tools'),
      el('p', { className: 'help flat', textContent: kept.locked ? 'Unlock to move or resize them.' : screen() === 'narrow' ? 'Drag the small bar on the panel to resize it. A wider screen keeps its own layout.' : 'Drag the edge of the panel to resize it, or drag its name to another side. Double-click the edge for the usual size.' }),
      el('div', { className: 'end' }, el('button', { type: 'button', id: 'usualPanels', className: 'soft', textContent: 'Back to usual', disabled: kept.locked, onclick: () => { kept[screen()] = usual()[screen()]; keep(); draw(); again(); } }), el('button', { type: 'button', className: 'go', textContent: 'Done', onclick: host.close }))));
    if (!dlg.open) dlg.showModal();
  }
  addEventListener('resize', draw); small.addEventListener('change', draw);
  return { draw, sheet };
}
