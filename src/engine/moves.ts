import type { Join, Tileset } from './project';

/** Tiles that show one picture after another, like water. The pictures sit side by side or under each other in the sheet, each `w` by `h` tiles, `step` apart. */
export interface Move { c: number; r: number; w: number; h: number; frames: number; step: [number, number]; ms: number; /** Goes back the way it came instead of starting over */ back?: boolean }
export const MOST_FRAMES = 32;
/** Which picture shows after so many beats */
export const turn = (beat: number, frames: number, back?: boolean) => { if (!back || frames < 3) return beat % frames; const n = beat % (2 * frames - 2); return n < frames ? n : 2 * frames - 2 - n; };
export const beatAt = (clock: number, ms: number) => Math.floor(clock * 1000 / ms);
/** The movement a tile is part of, and which of its pictures the tile is on. */
export function moveOf(t: Tileset, n: number): { mv: Move; at: number } | null {
  const c = n % t.cols, r = Math.floor(n / t.cols);
  for (const mv of t.moves ?? []) for (let at = 0; at < mv.frames; at++) { const x = c - mv.c - at * mv.step[0], y = r - mv.r - at * mv.step[1]; if (x >= 0 && y >= 0 && x < mv.w && y < mv.h) return { mv, at }; }
  return null;
}
/** The tile that shows in place of `n`. One painted from a later picture starts there. */
export function frameOf(t: Tileset, n: number, clock: number) { const m = moveOf(t, n); return m ? n + (turn(beatAt(clock, m.mv.ms) + m.at, m.mv.frames, m.mv.back) - m.at) * (m.mv.step[1] * t.cols + m.mv.step[0]) : n; }
export const joinSize = (j: Pick<Join, 'kind'>): [number, number] => j.kind === '3x3' ? [3, 3] : j.kind === '2x3' ? [2, 3] : j.kind === 'fall' ? [2, 1] : j.kind === '2x2' ? [2, 2] : [4, 1];
/** The movement that a whole block of joining edges is the first picture of */
export const joinMove = (t: Tileset, j: Pick<Join, 'kind' | 'c' | 'r'>) => { const [w, h] = joinSize(j); return t.moves?.find(m => j.c >= m.c && j.r >= m.r && j.c + w <= m.c + m.w && j.r + h <= m.r + m.h); };
/** The same edges, cut from picture `k`. Inside corners move along if they lie between one picture and the next. */
export function shifted(j: Join, m: Move, k: number, cols: number): Join {
  const [dc, dr] = m.step, [, h] = joinSize(j), along = (n: number) => { const c = n % cols - m.c, r = Math.floor(n / cols) - m.r; return dc ? c >= 0 && c < dc && r > -3 && r < h + 3 : r >= 0 && r < dr; };
  return { ...j, c: j.c + dc * k, r: j.r + dr * k, ...(j.inner ? { inner: j.inner.map(n => along(n) ? n + k * (dr * cols + dc) : n) } : {}) };
}
/** Movements from a file, without the ones that would run off the sheet. */
export function tidyMoves(list: unknown, cols: number, rows: number): Move[] {
  const whole = (...v: unknown[]) => v.every(n => Number.isInteger(n) && (n as number) >= 0);
  return (Array.isArray(list) ? list : []).filter(m => m && Array.isArray(m.step) && whole(m.c, m.r, m.w, m.h, m.frames, ...m.step) && m.w > 0 && m.h > 0 && m.frames > 1 && m.frames <= MOST_FRAMES && m.step[0] + m.step[1] > 0 && m.c + m.w + m.step[0] * (m.frames - 1) <= cols && m.r + m.h + m.step[1] * (m.frames - 1) <= rows)
    .map(m => ({ c: m.c, r: m.r, w: m.w, h: m.h, frames: m.frames, step: [m.step[0], m.step[1]], ms: Math.max(50, Math.min(5000, Number(m.ms) || 250)), ...(m.back ? { back: true } : {}) }));
}
