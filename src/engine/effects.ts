/** What can come over someone in a fight: poison, sleep, courage. As they are kept in the project. */
export const TOUCHES = ['attack', 'defense', 'speed'] as const;
export type Touched = typeof TOUCHES[number];
export interface Effect {
  id: number;
  /** How someone is, so that "Wren is …" makes a sentence */
  name: string;
  /** Number of a little picture */
  mark: number;
  /** Percent of full HP gained every round. Below 0 it is lost. */
  hp: number;
  /** Cannot do anything */
  still: boolean;
  /** Cannot use skills */
  quiet: boolean;
  /** How many blows out of 100 go wide. Magic never does. */
  miss: number;
  /** Percent more or less of a stat */
  adds: Partial<Record<Touched, number>>;
  /** The least and the most rounds it lasts, counting the one it starts in. 0 is until it is cured. */
  turns: [number, number];
  /** Ends as soon as they are hurt by a blow or by magic */
  wakes: boolean;
  /** The party keeps it after a fight, until it is cured or they are healed in full */
  stays: boolean;
}
export const newEffect = (id: number, name: string, more: Partial<Effect> = {}): Effect => ({ id, name, mark: 0, hp: 0, still: false, quiet: false, miss: 0, adds: {}, turns: [3, 4], wakes: false, stays: false, ...more });
const n = (v: unknown, low: number, high: number, or = 0) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.max(low, Math.min(high, x)) : or; };
export function tidyEffects(list: unknown): Effect[] {
  const out: Effect[] = [];
  for (const e of Array.isArray(list) ? list : []) if (e && Number.isInteger(e.id) && e.id > 0 && !out.some(o => o.id === e.id)) {
    const low = n(e.turns?.[0], 0, 99, 3);
    out.push({ id: e.id, name: String(e.name ?? 'Strange').slice(0, 24), mark: n(e.mark, 0, MARKS.length - 1), hp: n(e.hp, -100, 100), still: e.still === true, quiet: e.quiet === true, miss: n(e.miss, 0, 100), adds: Object.fromEntries(TOUCHES.filter(s => e.adds?.[s]).map(s => [s, n(e.adds[s], -100, 900)])), turns: [low, low && n(e.turns?.[1], low, 99, low)], wakes: e.wakes === true, stays: e.stays === true });
  }
  return out;
}
/** A part of a skill or an item that lays an effect on someone, or takes some away. */
export interface Lays { /** Effect id */ effect?: number; /** Out of 100 */ odds?: number; /** Effects it ends. On something worn: effects it keeps off. */ cures?: number[] }
export const tidyLays = (d: any): Lays => ({ ...(Number.isInteger(d.effect) && d.effect > 0 ? { effect: d.effect, odds: n(d.odds, 0, 100, 100) } : {}), ...(Array.isArray(d.cures) && d.cures.some(Number.isInteger) ? { cures: [...new Set(d.cures.filter((i: unknown) => Number.isInteger(i)))] as number[] } : {}) });

/** The name in the middle of a sentence */
export const lower = (e: Effect) => e.name.toLowerCase();
const TITLES: Record<Touched, string> = { attack: 'Attack', defense: 'Defense', speed: 'Speed' };
/** What it does, in a few words. */
export const explain = (e: Effect) => [e.hp && `${e.hp < 0 ? 'loses' : 'gains'} ${Math.abs(e.hp)}% HP each round`, e.still && 'cannot act', e.quiet && 'cannot use skills', e.miss && `${e.miss}% of blows miss`, ...TOUCHES.filter(s => e.adds[s]).map(s => `${TITLES[s]} ${e.adds[s]! > 0 ? '+' : '−'}${Math.abs(e.adds[s]!)}%`)].filter(Boolean).join(', ');
export const lasts = (e: Effect) => e.turns[0] ? `${e.turns[0] === e.turns[1] ? e.turns[0] : `${e.turns[0]} to ${e.turns[1]}`} round${e.turns[1] > 1 ? 's' : ''}` : 'until cured';
/** "Hero and Wren" */
export const listed = (all: string[]) => all.length < 2 ? all[0] ?? '' : `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`;

/** Name, color, and nine rows of nine dots */
export const MARKS: [string, string, string][] = [
  ['Drop', '#c08bff', '....#....|....#....|...###...|..#####..|..#####..|.##.####.|.##.####.|..#####..|...###...'],
  ['Zs', '#9fd0ff', '.#####...|....#....|...#.....|..#......|.#####...|......###|.......#.|......#..|......###'],
  ['Shut eye', '#d8cfe8', '.........|.........|#.......#|.#.....#.|..#####..|.#..#..#.|#...#...#|....#....|.........'],
  ['No words', '#ffdf7a', '.#######.|#.......#|#.#...#.#|#..#.#..#|#...#...#|#..#.#..#|#.#...#.#|.#######.|..##.....'],
  ['Down arrow', '#ff9f6a', '...###...|...###...|...###...|...###...|#########|.#######.|..#####..|...###...|....#....'],
  ['Cross', '#8be67a', '...###...|...###...|...###...|#########|#########|#########|...###...|...###...|...###...'],
  ['Up arrow', '#ffcf5a', '....#....|...###...|..#####..|.#######.|#########|...###...|...###...|...###...|...###...'],
  ['Flame', '#ff8a4c', '....#....|...##....|...###.#.|.#.####..|.#######.|########.|###..###.|.##...##.|..##.##..'],
  ['Snowflake', '#a8ecff', '....#....|.#..#..#.|..#.#.#..|...###...|#########|...###...|..#.#.#..|.#..#..#.|....#....'],
  ['Skull', '#f4efff', '..#####..|.#######.|#########|#..###..#|#..###..#|####.####|.#######.|..#.#.#..|..#.#.#..'],
  ['Shield', '#7ab8ff', '#########|#########|#########|#########|#########|.#######.|.#######.|..#####..|....#....'],
  ['Star', '#fff27a', '....#....|....#....|...###...|#########|.#######.|..#####..|..#####..|.##...##.|.#.....#.'],
  ['Heart', '#ff7aa0', '.##...##.|####.####|#########|#########|#########|.#######.|..#####..|...###...|....#....'],
];
/** The little picture, with a dark edge so that it shows on anything. */
export function mark(e: Effect, scale = 2) {
  const [, color, rows] = MARKS[e.mark] ?? MARKS[0], c = document.createElement('canvas'), x = c.getContext('2d')!, dots = rows.split('|').flatMap((r, y) => [...r].flatMap((q, i) => q === '#' ? [[i, y]] : [])); c.width = c.height = 11; c.className = 'mark'; c.style.cssText = `width:${11 * scale}px;height:${11 * scale}px;image-rendering:pixelated;flex:none`; c.title = e.name; c.setAttribute('role', 'img'); c.setAttribute('aria-label', e.name);
  x.fillStyle = '#1c1433'; for (const [i, y] of dots) x.fillRect(i, y, 3, 3); x.fillStyle = color; for (const [i, y] of dots) x.fillRect(i + 1, y + 1, 1, 1); return c;
}
