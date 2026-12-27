import type { Join } from '../engine/project';
import type { Move } from '../engine/moves';
import { moveFinder } from './moves';
import type { Grid, Pixels } from './detect';

/** RPG Maker's sheets of joining tiles always have the same layout, 16 tiles wide. */
export type Sheet = 'A1' | 'A2' | 'A3' | 'A4';
export const SHEET_NAMES: Record<Sheet, string> = { A1: 'Water (A1)', A2: 'Ground (A2)', A3: 'Roofs and house walls (A3)', A4: 'Walls (A4)' };
const ROWS: Record<Sheet, number> = { A1: 12, A2: 12, A3: 8, A4: 15 };
/** Which of these sheets an image could be by its shape, the tile size that goes with it, and which one its name says it is. */
export function sheetFor(name: string, w: number, h: number): { size: number; could: Sheet[]; named: Sheet | '' } {
  const size = w / 16, could = size >= 8 && size % 2 === 0 ? (Object.keys(ROWS) as Sheet[]).filter(k => h === ROWS[k] * size) : [];
  return { size, could, named: could.find(k => new RegExp(`(?:^|[^a-z0-9])${k}(?:[^0-9]|$)`, 'i').test(name)) ?? '' };
}
export interface Setup { found: (Omit<Join, 'from'> & { name?: string })[]; moves: Move[]; solid: number[] }
/** Every block on the sheet, by its place. Null when the sheet is empty. */
export function layout(kind: Sheet, p: Pixels, g: Grid): Setup | null {
  const film = moveFinder(p, g); if (kind === 'A1') return film.a1();
  const found: Setup['found'] = [], solid: number[] = [];
  const add = (join: '2x3' | '2x2', c: number, r: number, name: string) => {
    const h = join === '2x3' ? 3 : 2; if (film.blank(c, r, 2, h)) return; found.push({ kind: join, c, r, name });
    if (kind !== 'A2') for (let y = 0; y < h; y++) solid.push((r + y) * 16 + c, (r + y) * 16 + c + 1);
  };
  // A roof and the wall below it, or a wall's top and its face, belong together and get the same number.
  for (let r = 0, n = 1; r < ROWS[kind]; r += kind === 'A2' ? 3 : kind === 'A3' ? 4 : 5) for (let c = 0; c < 16; c += 2, n++) {
    if (kind === 'A2') add('2x3', c, r, `Ground ${n}`);
    else if (kind === 'A3') { add('2x2', c, r, `Roof ${n}`); add('2x2', c, r + 2, `House wall ${n}`); }
    else { add('2x3', c, r, `Wall top ${n}`); add('2x2', c, r + 3, `Wall face ${n}`); }
  }
  return found.length ? { found, moves: [], solid } : null;
}
