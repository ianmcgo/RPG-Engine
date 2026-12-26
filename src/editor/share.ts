import { Project, save } from '../engine/project';
import { el } from './dom';

/** The page that plays a finished game, put in place by build.mjs */
declare const PLAYER: string;
const plain = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
/** The whole game as one page, without the editor. */
export function gamePage(p: Project) {
  // Notes on variables are for whoever makes the game, and would give things away.
  const data = JSON.stringify(JSON.parse(save({ ...p, vars: p.vars.map(v => ({ ...v, about: '' })) }))).replaceAll('<', '\\u003c');
  return PLAYER.replaceAll('/*NAME*/', () => plain(p.name)).replace('/*PROJECT*/', () => data);
}
export interface ShareHost { p(): Project; dlg: HTMLDialogElement; back(): void; /** Hands over a file, and says whether that worked */ file(name: string, data: string, type: string): Promise<boolean> }

/** Turns the project into a game that others can play. */
export function shareSheet(host: ShareHost) {
  const { dlg } = host, p = host.p(), page = gamePage(p), told = el('p', { className: 'help flat', role: 'status' }), size = page.length / 1e6;
  const make = el('button', { type: 'button', className: 'go', textContent: 'Save the game', onclick: async () => { make.disabled = true; const ok = await host.file(`${p.name.replace(/[^\p{L}\p{N} _-]+/gu, '').replace(/ +/g, ' ').trim() || 'game'}.html`, page, 'text/html'); make.disabled = false; told.textContent = ok ? 'Saved. Open the file to try it before you share it.' : 'The file was not saved.'; } });
  const words = (s: string) => el('p', { className: 'help flat', textContent: s });
  dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: 'Share your game' }), words(`This makes one file of ${size < 1 ? 'about 1' : Math.round(size)} MB with all of ${p.name} in it. Whoever gets it opens it in a browser on Windows, Mac, Linux or a phone. They don’t need this editor or the internet.`),
    make, told, el('h3', { textContent: 'Ways to share it' }), words('Send the file itself, by email or a shared folder.'), words('Or put it on itch.io: make a new project, choose HTML as the kind, and upload this file. People then play it from a link, and that is the easiest way on a phone.'),
    el('h3', { textContent: 'Good to know' }), words('A player’s saved games stay in the browser they play in. After changing your game, save it again here and send the new file. Saved games carry on in it.'), words('The file holds your maps, story and pictures, so somebody curious could look inside it.'),
    el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft', textContent: 'Back', onclick: host.back }))));
  dlg.scrollTop = 0;
}
