import { cross } from '../engine/cross';
import all from '../updates.json';
import { $, el } from './dom';

export interface Update { version: string; date: string; changes: string[] }
/** Newest first. Every release adds an entry at the top of src/updates.json; its version is what open pages compare with. */
export const updates: Update[] = all;
export const VERSION = updates[0].version;
/** Where the Settings links go. One without an address is left out. */
export const LINKS: { label: string; url: string }[] = [
  { label: 'Website', url: 'https://ianmcgo.github.io/website/' },
  { label: 'Patreon', url: 'https://www.patreon.com/cw/ianmcg' },
];

/** True if version a came out after b: 0.10 is newer than 0.9. */
export function newer(a: string, b: string) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d > 0; }
  return false;
}

/** What survives a refresh: where the person was, and the game they were playing. */
interface Hot { ready?(fn: (data: unknown) => void): void; snapshot?(fn: () => unknown): void }
const hot = () => (window as unknown as { claude?: { hot?: Hot } }).claude?.hot;
const KEPT = 'tile-rpg-maker-refresh', SEEN = 'tile-rpg-maker-version', EVERY = 5 * 60_000;
export const read = (s: () => Storage, k: string) => { try { return s().getItem(k); } catch { return null; } };
export const write = (s: () => Storage, k: string, v: string) => { try { s().setItem(k, v); } catch { /* storage is blocked: nothing is remembered */ } };

/**
 * On a website, asks the server for version.json now and then, and offers a refresh when it names a later version.
 * Inside Claude the page cannot see a later version, because Claude reloads it by itself, so there it only says what changed afterwards.
 */
export function updater(host: { save(): Promise<unknown>; state(): unknown; history(): void; playing(): boolean; panels(): void; colors(): void }) {
  const box = $('update'), inClaude = 'claude' in window, web = !inClaude && /^https?:$/.test(location.protocol);
  let found = '', later = '', last = 0;
  const popup = (title: string, text: string, shut: () => void, ...buttons: HTMLElement[]) => { box.replaceChildren(el('div', {}, el('b', { textContent: title }), el('span', { textContent: text })), el('div', { className: 'end' }, ...buttons), cross(shut)); box.hidden = false; };
  const hide = () => { box.hidden = true; };
  async function refresh(this: HTMLButtonElement) {
    this.disabled = true; this.textContent = 'Refreshing';
    await host.save(); write(() => sessionStorage, KEPT, JSON.stringify(host.state()));
    // Replaces the copy the browser keeps, which could otherwise be served again.
    try { await fetch(location.href, { cache: 'reload' }); } catch { /* offline: the reload shows what there is */ }
    location.reload();
  }
  function offer() {
    if (!found || found === later || host.playing()) return;
    const wait = () => { later = found; hide(); };
    popup(`Version ${found} is out`, 'Refresh to get it. Your project is saved first.', wait, el('button', { className: 'soft', textContent: 'Later', onclick: wait }), el('button', { className: 'go', textContent: 'Refresh', onclick: refresh }));
  }
  /** Null when there is no way to tell. */
  async function check(): Promise<boolean | null> {
    if (!web) return null;
    last = Date.now();
    try {
      const r = await fetch(`version.json?t=${last}`, { cache: 'no-store' }); if (!r.ok) return null;
      const v = String((await r.json()).version); if (!/^\d+(\.\d+)*$/.test(v)) return null;
      if (!newer(v, VERSION)) return false;
      found = v; offer(); return true;
    } catch { return null; }
  }
  return {
    web, offer, panels: host.panels, colors: host.colors,
    /** Asked for by hand, so it shows again after Later. */
    async ask() { later = ''; const r = await check(); return r; },
    /** Gives back what was kept over a refresh, once. */
    kept(): Promise<unknown> {
      const h = hot(); if (h?.ready) return new Promise(ok => { const t = setTimeout(() => ok(null), 1500); h.ready!(d => { clearTimeout(t); ok(d); }); });
      const s = read(() => sessionStorage, KEPT); try { sessionStorage.removeItem(KEPT); } catch { /* blocked */ }
      try { return Promise.resolve(s && JSON.parse(s)); } catch { return Promise.resolve(null); }
    },
    start(returning: boolean) {
      hot()?.snapshot?.(() => { host.save(); return host.state(); });
      const was = read(() => localStorage, SEEN); write(() => localStorage, SEEN, VERSION);
      // Someone with saved work and no remembered version last came before versions were counted.
      if (was ? newer(VERSION, was) : returning) popup(`Updated to version ${VERSION}`, updates[0].changes[0], hide, el('button', { className: 'soft', textContent: 'Close', onclick: hide }), el('button', { className: 'go', textContent: "What's new", onclick: () => { hide(); host.history(); } }));
      if (!web) return;
      check(); setInterval(() => { if (!document.hidden) check(); }, EVERY);
      document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 30_000) check(); });
    },
  };
}

const day = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
/** The Settings sheet. `at` is what to bring into view. */
export function settingsSheet(dlg: HTMLDialogElement, u: ReturnType<typeof updater>, close: () => void, at?: 'history') {
  const told = el('p', { className: 'help flat', role: 'status' }), links = LINKS.filter(l => l.url);
  const look = el('button', { className: 'soft', textContent: 'Check for updates', async onclick() { look.disabled = true; told.textContent = 'Checking.'; const r = await u.ask(); look.disabled = false; if (r) { close(); return; } told.textContent = r === false ? 'You have the newest version.' : 'Could not check. Try again when you are online.'; } });
  const history = el('h2', { textContent: 'Update history', tabIndex: -1 });
  dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: 'Settings' }),
    el('div', { className: 'row' }, el('p', { className: 'ver', textContent: `Version ${VERSION}` }), ...(u.web ? [look] : [])), told,
    ...(links.length ? [el('div', { className: 'row links' }, ...links.map(l => el('a', { className: 'soft', href: l.url, target: '_blank', rel: 'noopener', textContent: l.label })))] : []),
    el('div', { className: 'row links' }, el('button', { type: 'button', className: 'soft', textContent: 'Editor colors', onclick: u.colors }), el('button', { type: 'button', className: 'soft', textContent: 'Move or lock panels', onclick: u.panels })),
    history, el('div', { className: 'history' }, ...updates.map(v => el('section', {}, el('h3', { textContent: `Version ${v.version}` }), el('span', { textContent: day(v.date) }), el('ul', {}, ...v.changes.map(c => el('li', { textContent: c })))))),
    el('div', { className: 'end' }, el('button', { className: 'go', textContent: 'Done', onclick: close }))));
  if (!dlg.open) dlg.showModal();
  if (at) { history.scrollIntoView(); history.focus({ preventScroll: true }); } else dlg.scrollTop = 0;
}
