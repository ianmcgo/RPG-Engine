import { GameEvent, GameMap, LAYERS, Project, Tileset, setOf } from '../engine/project';
import { el } from './dom';

export interface Use { map: GameMap; squares: number; events: GameEvent[] }
/** A tileset and the joining edges cut from it, which can't do without it. */
export const familyOf = (p: Project, t: Tileset) => new Set([t.id, ...p.tilesets.filter(q => q.join?.from === t.id).map(q => q.id)]);
/** The maps that show any of these tilesets. */
export function usesOf(p: Project, ids: Set<number>): Use[] {
  return p.maps.map(map => {
    let squares = 0; for (let i = 0; i < map.w * map.h; i++) if (LAYERS.some(l => ids.has(setOf(map[l][i])))) squares++;
    return { map, squares, events: map.events.filter(e => e.tile && ids.has(setOf(e.tile))) };
  }).filter(u => u.squares || u.events.length);
}
/** Empties every square that shows one of these tilesets. Gives back a way to undo and redo that. */
export function wipe(p: Project, ids: Set<number>) {
  const cells = p.maps.flatMap(map => LAYERS.flatMap(l => { const layer = map[l], at: [number, number][] = []; layer.forEach((v, i) => { if (ids.has(setOf(v))) at.push([i, v]); }); return at.length ? [{ layer, at }] : []; }));
  return { undo: () => cells.forEach(c => c.at.forEach(([i, v]) => { c.layer[i] = v; })), redo: () => cells.forEach(c => c.at.forEach(([i]) => { c.layer[i] = 0; })) };
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** Asks first, and says what would be lost. */
export function deleteSheet(dlg: HTMLDialogElement, p: Project, t: Tileset, go: () => void) {
  const uses = usesOf(p, familyOf(p, t)), close = () => dlg.close();
  dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: `Delete ${t.name}?` }),
    ...(uses.length ? [
      el('p', { className: 'bad', textContent: `It is used on ${uses.length === 1 ? 'a map' : `${uses.length} maps`}:` }),
      el('ul', { className: 'uses' }, ...uses.map(u => el('li', {}, el('b', { textContent: u.map.name }), `: ${[u.squares ? count(u.squares, 'square') : '', u.events.length ? count(u.events.length, 'event') : ''].filter(Boolean).join(' and ')}`))),
      el('p', { textContent: `Its tiles disappear from ${uses.length === 1 ? 'that map' : 'those maps'}.${uses.some(u => u.events.length) ? ' Events that look like one of its tiles stay and still work, but can’t be seen.' : ''}` }),
    ] : [el('p', { textContent: 'No map uses it.' })]),
    ...(t.image === 'starter' ? [el('p', { textContent: 'These are the starter tiles. Without them, new maps start empty.' })] : []),
    el('p', { className: 'help flat', textContent: 'Undo brings it back, until you close or reload the app.' }),
    el('div', { className: 'end' }, el('button', { type: 'button', className: 'soft', textContent: 'Cancel', onclick: close }), el('button', { type: 'button', className: 'soft bad', textContent: 'Delete tileset', onclick: () => { close(); go(); } }))));
  dlg.showModal();
}
