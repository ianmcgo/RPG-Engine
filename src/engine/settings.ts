import { Bus, setVolume, volume } from './audio';
import { Act, Controls, keyName } from './input';

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };

/** Older Safari has these under other names, and iPhones do not have them at all. */
type Doc = Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element; webkitExitFullscreen?(): void };
/** Looked up when needed, because the rules of the game are also tested without a page. */
const page = () => document as Doc;
export const full = {
  get can() { const doc = page(); return !!(doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled); }, get on() { const doc = page(); return !!(doc.fullscreenElement ?? doc.webkitFullscreenElement); },
  async enter() {
    const root = document.documentElement as HTMLElement & { webkitRequestFullscreen?(): void };
    if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: 'hide' }); else root.webkitRequestFullscreen?.();
    // Where the browser allows it, Escape goes on opening the menu, and holding it leaves full screen.
    await (navigator as { keyboard?: { lock?(k: string[]): Promise<void> } }).keyboard?.lock?.(['Escape']).catch(() => { /* Escape leaves full screen then */ });
  },
  async leave() { if (!this.on) return; const doc = page(); try { if (doc.exitFullscreen) await doc.exitFullscreen(); else doc.webkitExitFullscreen?.(); } catch { /* it had just been left */ } },
};

export interface SettingsHost { input: Controls; sound(kind: string): void; /** Draws the page again, with the focus on the part of this name */ redraw(focus: string): void }
/** The Settings page of the in-game menu: loudness, full screen, keys and controller buttons. */
export function settingsPage(host: SettingsHost) {
  const { input } = host; let asking: Act | null = null, told = '';
  const button = (key: string, cls: string, fn: () => void, ...kids: (Node | string)[]) => { const b = make('button', cls, ...kids); b.type = 'button'; b.onclick = fn; b.dataset.k = key; return b; };
  function loud(b: Bus, name: string) {
    const set = (by: number) => () => { setVolume(b, Math.max(0, Math.min(10, volume[b] + by))); host.sound('blip'); host.redraw(`${b}${by}`); }, less = button(b + '-1', 'act', set(-1), '−'), more = button(b + '1', 'act', set(1), '+'), level = make('span', 'level', ...Array.from({ length: 10 }, (_, i) => make('i', i < volume[b] ? 'on' : '')));
    less.ariaLabel = `${name}: quieter`; more.ariaLabel = `${name}: louder`; level.role = 'img'; level.ariaLabel = `${volume[b]} of 10`; return make('div', 'loud', make('span', 'name', name), less, level, more);
  }
  async function change(a: Act) {
    asking = a; told = ''; host.sound('blip'); const wait = input.ask(); host.redraw('c-' + a); const got = await wait; if (asking !== a) return;
    asking = null; if (got) { input.bind(got[0], a, got[1]); host.sound('good'); } else host.sound('step'); host.redraw('c-' + a);
  }
  function draw(): Node[] {
    const pad = input.pad, chips = (names: string[], cls: string) => names.length ? names.map(n => make('kbd', cls, n)) : [make('span', 'num', '–')];
    return [
      make('h3', '', 'Sound'), loud('music', 'Music'), loud('sound', 'Sounds'),
      make('h3', '', 'Screen'), ...(full.can ? [button('full', 'row', async () => { told = ''; try { if (full.on) await full.leave(); else await full.enter(); host.sound('blip'); } catch { told = 'The browser wants a tap, a click or a key for this, not a controller button.'; host.sound('bad'); } host.redraw('full'); }, make('span', 'name', 'Full screen'), make('span', 'num', full.on ? 'On' : 'Off'))] : [make('p', 'does', 'Full screen is not possible in this browser or on this page.')]), ...(told ? [make('p', 'does', told)] : []),
      make('h3', '', 'Controls'), make('p', 'does', pad ? `${pad} connected. Pick a line, then press the key or button you want for it.` : 'Pick a line, then press the key you want for it. To use a controller, connect it and press any button on it.'),
      make('div', 'list one', ...input.all().map(([a, name]) => button('c-' + a, 'row' + (asking === a ? ' on' : ''), () => { change(a); }, make('span', 'name', name), ...(asking === a ? [make('span', 'num', pad ? 'Press a key or button' : 'Press a key')] : [make('span', 'keys', ...chips(input.bound('keys', a).map(keyName), '')), ...(pad ? [make('span', 'keys', ...(input.bound('pad', a).length || !['up', 'down', 'left', 'right'].includes(a) ? chips(input.bound('pad', a).map(i => input.padName(i)), 'pad') : [make('kbd', 'pad', 'Stick')]))] : [])])))),
      make('p', 'does', `The arrow keys, Enter and Esc always work too${pad ? ', and so do the stick and the D-pad' : ''}.`),
      ...(input.changed ? [button('reset', 'row', () => { input.reset(); host.sound('blip'); host.redraw('c-up'); }, 'Put the usual controls back')] : []),
    ];
  }
  return { draw, /** The page is gone */ leave() { told = ''; if (asking) { asking = null; input.enough(); } } };
}
