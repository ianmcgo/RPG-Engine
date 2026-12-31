import { Effect, newEffect } from '../engine/effects';
import { Paint, INK } from './art';
import { Monster, Skill, newMonster, newSkill } from '../engine/foes';

/** Monster pictures, drawn by code like the rest of the starter art. Ramps run from outline to brightest. */
type Ramp = [string, string, string, string, string];
type Point = [number, number];
/** Middle and radius across and down */
type Ball = [number, number, number, number];
const R = (...c: Ramp): Ramp => c;
const SLIME = R('#1d3f5e', '#1f7a86', '#2fae9f', '#67d9a8', '#c4f7c8'), FUR = R('#2b1d38', '#463066', '#6a4a96', '#9270c0', '#c0a2e4'), SKIN = R('#3a2140', '#8a4a78', '#c0709a', '#e69ab4', '#f8c8cc');
const CAP = R('#4a1a38', '#97303f', '#cf4b43', '#ea7a55', '#f8ab78'), STEM = R('#5a3a40', '#b08a78', '#e0c4a0', '#f6e4c0', '#fffaf0'), HIDE = R('#33202c', '#5e3a34', '#8a5a40', '#b4825a', '#d8ae80'), SNOUT = R('#4a2433', '#a85c60', '#dc8c84', '#f2b4a4', '#fbdaca');
const MIST = R('#3b3f78', '#7484c4', '#a9bcec', '#d6e2fb', '#ffffff'), BONE = R('#3a3048', '#9a8c98', '#d2c8bc', '#f2ecdc', '#ffffff'), ROCK = R('#2c2740', '#54506e', '#7d7a96', '#a9a8bc', '#d6d6e0'), STEEL = R('#2b2844', '#5d6488', '#98a2c2', '#dfe6f5', '#ffffff');
const SCALE = R('#3a1430', '#8a2440', '#c43c44', '#e8704c', '#fab070'), BELLY = R('#5a3030', '#c08850', '#eabc70', '#fbe2a0', '#fff6d4'), WEB = R('#3a1430', '#5a1e44', '#7e2c50', '#a84458', '#cf6a62'), HORN = R('#40303c', '#8c7a78', '#c8b8a0', '#f0e6c8', '#ffffff');
const DOWN = R('#4a4468', '#a8a4c8', '#dcdcec', '#f8f8ff', '#ffffff'), BILL = R('#5a2a28', '#c0602c', '#f0922e', '#ffbe4a', '#ffe48c'), GOLD = R('#5a3428', '#b0702c', '#e8ac3c', '#ffd964', '#fff4b4');

/** One picture in the making. Every part is outlined and lit from the top left, so parts read against each other. */
class Body extends Paint {
  private put(on: (x: number, y: number) => boolean, tone: (x: number, y: number) => number, ramp: Ramp) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (on(x, y)) this.set(x, y, on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1) ? ramp[Math.max(1, Math.min(4, tone(x, y)))] : ramp[0]);
  }
  /** Round forms run together into one part. Nothing is drawn from row `floor` down. */
  balls(list: Ball[], ramp: Ramp, floor = 999, rough = 0) {
    const w = this.w, h = this.h, on = new Uint8Array(w * h), tone = new Uint8Array(w * h);
    for (let y = 0; y < Math.min(h, floor); y++) for (let x = 0; x < w; x++) {
      let best = -1, light = 0;
      for (const [cx, cy, rx, ry] of list) { const nx = (x + .5 - cx) / rx, ny = (y + .5 - cy) / ry, d = nx * nx + ny * ny; if (d >= 1) continue; const z = Math.sqrt(1 - d) * Math.min(rx, ry); if (z > best) { best = z; light = -nx * .5 - ny * .7 + Math.sqrt(1 - d) * .45; } }
      if (best < 0) continue; const n = Math.imul((x >> 1) * 73 ^ (y >> 1) * 151, 2654435761) >>> 28;
      on[y * w + x] = 1; const v = light + (n / 15 - .5) * rough; tone[y * w + x] = v < -.12 ? 1 : v < .5 ? 2 : v < .95 ? 3 : 4;
    }
    this.put((x, y) => x >= 0 && y >= 0 && x < w && y < h && !!on[y * w + x], (x, y) => tone[y * w + x], ramp);
  }
  poly(points: Point[], ramp: Ramp) {
    const top = Math.min(...points.map(q => q[1])), tall = Math.max(1, Math.max(...points.map(q => q[1])) - top);
    const on = (x: number, y: number) => { let c = false; for (let i = 0, j = points.length - 1; i < points.length; j = i++) { const [ax, ay] = points[i], [bx, by] = points[j]; if (ay > y + .5 !== by > y + .5 && x + .5 < (bx - ax) * (y + .5 - ay) / (by - ay) + ax) c = !c; } return c; };
    this.put(on, (_, y) => 3 - Math.floor((y - top) / tall * 2.4), ramp);
  }
  /** The same thing on both sides */
  pair(fn: (flip: (x: number) => number) => void) { fn(x => x); fn(x => this.w - x); }
  line(a: Point, b: Point, c: string) { const n = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), 1); for (let i = 0; i <= n; i++) this.set(Math.round(a[0] + (b[0] - a[0]) * i / n), Math.round(a[1] + (b[1] - a[1]) * i / n), c); }
  dots(c: string, ...at: Point[]) { for (const [x, y] of at) this.set(x, y, c); }
}

const DRAWN: [string, number, number, (p: Body) => void][] = [
  ['Slime', 28, 22, p => {
    p.balls([[14, 14, 13, 9], [14, 9, 8, 8]], SLIME, 22);
    p.rect(8, 11, 3, 5, INK); p.rect(17, 11, 3, 5, INK); p.dots('#ffffff', [8, 11], [9, 11], [8, 12], [17, 11], [18, 11], [17, 12]);
    p.rect(12, 16, 4, 1, INK); p.dots(INK, [11, 15], [16, 15]); p.rect(9, 5, 3, 1, '#ffffff'); p.rect(8, 6, 2, 2, '#ffffff');
  }],
  ['Bat', 42, 28, p => {
    p.pair(f => { p.poly([[f(17), 12], [f(11), 3], [f(2), 5], [f(0), 19], [f(5), 15], [f(8), 21], [f(12), 17], [f(16), 22]], FUR); p.line([f(16) - (f(16) > 21 ? 1 : 0), 13], [f(5) - (f(5) > 21 ? 1 : 0), 15], FUR[0]); p.line([f(15) - (f(15) > 21 ? 1 : 0), 12], [f(8) - (f(8) > 21 ? 1 : 0), 19], FUR[0]); });
    p.pair(f => { p.poly([[f(14), 10], [f(14), 1], [f(20), 8]], FUR); }); p.pair(f => p.poly([[f(16), 27], [f(16), 21], [f(20), 21], [f(18), 27]], FUR));
    p.balls([[21, 15, 8, 9]], FUR); p.balls([[21, 19, 4.5, 4.5]], SKIN);
    p.rect(16, 11, 4, 3, '#ffdf7a'); p.rect(22, 11, 4, 3, '#ffdf7a'); p.rect(18, 12, 1, 2, INK); p.rect(23, 12, 1, 2, INK); p.dots(INK, [16, 11], [17, 11], [25, 11], [24, 11]);
    p.rect(18, 17, 6, 2, INK); p.rect(18, 18, 1, 2, '#ffffff'); p.rect(23, 18, 1, 2, '#ffffff');
  }],
  ['Mushroom', 30, 30, p => {
    p.pair(f => p.balls([[f(10), 27, 4, 3]], STEM, 30)); p.balls([[15, 21, 8, 8]], STEM, 29);
    p.balls([[15, 11, 14.5, 11]], CAP, 16); p.rect(3, 15, 24, 1, CAP[0]);
    p.balls([[9, 7, 3.4, 2.8]], STEM); p.balls([[20, 5, 2.6, 2.2]], STEM); p.balls([[23, 12, 2.6, 2.2]], STEM); p.balls([[15, 12, 2, 1.8]], STEM);
    p.rect(10, 20, 2, 3, INK); p.rect(18, 20, 2, 3, INK); p.line([8, 18], [11, 19], INK); p.line([21, 18], [18, 19], INK); p.rect(13, 25, 4, 1, INK); p.dots(INK, [12, 26], [17, 26]);
  }],
  ['Boar', 44, 34, p => {
    p.pair(f => p.poly([[f(8), 24], [f(16), 24], [f(15), 34], [f(9), 34]], HIDE));
    p.poly([[8, 14], [10, 5], [14, 8], [17, 1], [21, 6], [25, 0], [28, 6], [33, 4], [36, 14]], R('#2b1d38', '#3a2430', '#4c3038', '#6a4644', '#8a6050'));
    p.balls([[22, 18, 18, 12]], HIDE, 34, .5); p.balls([[22, 20, 13, 11]], HIDE, 34);
    p.pair(f => p.poly([[f(11), 16], [f(6), 5], [f(18), 11]], HIDE)); p.balls([[22, 24, 8, 6]], SNOUT);
    p.rect(18, 23, 2, 3, SNOUT[0]); p.rect(24, 23, 2, 3, SNOUT[0]); p.pair(f => p.poly([[f(14), 30], [f(9), 26], [f(9), 18], [f(12), 23], [f(17), 27]], HORN));
    p.rect(14, 15, 3, 2, '#ffdf7a'); p.rect(27, 15, 3, 2, '#ffdf7a'); p.rect(16, 15, 1, 2, INK); p.rect(27, 15, 1, 2, INK); p.line([12, 12], [17, 14], INK); p.line([31, 12], [26, 14], INK);
  }],
  ['Ghost', 32, 36, p => {
    p.poly([[5, 14], [27, 14], [29, 30], [31, 35], [25, 31], [22, 36], [18, 31], [14, 36], [10, 31], [6, 35], [1, 35], [4, 28]], MIST); p.balls([[16, 14, 12, 13]], MIST, 24);
    p.rect(4, 18, 1, 9, MIST[0]); for (let y = 21; y < 25; y++) for (let x = 6; x < 26; x++) p.set(x, y, x < 9 ? MIST[3] : x > 22 ? MIST[1] : MIST[2]);
    p.pair(f => p.balls([[f(3.5), 21, 3.5, 3]], MIST)); p.balls([[11, 13, 2.6, 3.6]], R(INK, INK, INK, INK, INK)); p.balls([[21, 13, 2.6, 3.6]], R(INK, INK, INK, INK, INK)); p.balls([[16, 21, 2.6, 3.6]], R(INK, INK, INK, '#5e1f3b', '#97303f')); p.dots('#8fe8ff', [11, 12], [21, 12], [11, 13], [21, 13]);
  }],
  ['Skeleton', 36, 42, p => {
    p.poly([[4, 1], [7, 1], [8, 5], [8, 25], [3, 25], [3, 5]], STEEL); p.rect(5, 4, 1, 20, STEEL[4]); p.rect(1, 25, 9, 2, GOLD[2]); p.rect(1, 27, 9, 1, GOLD[0]); p.rect(4, 28, 3, 5, HIDE[1]);
    const bone = (x: number, y: number, w: number, h: number) => { p.box(x, y, w, h, BONE[3], BONE[0]); p.rect(x + 1, y + h - 2, w - 2, 1, BONE[2]); };
    bone(13, 29, 4, 11); bone(20, 29, 4, 11); bone(11, 38, 6, 4); bone(20, 38, 6, 4); bone(17, 15, 4, 14); for (const [y, w] of [[17, 14], [20, 14], [23, 10]]) bone(19 - w / 2, y, w, 4); bone(12, 27, 14, 4);
    bone(7, 17, 5, 4); bone(5, 19, 4, 10); bone(26, 17, 5, 4); bone(28, 19, 4, 9); bone(27, 27, 6, 5);
    p.balls([[19, 8, 8, 8]], BONE); p.balls([[19, 13, 5.5, 3.6]], BONE); p.rect(14, 11, 10, 1, BONE[2]);
    p.rect(14, 7, 4, 4, INK); p.rect(20, 7, 4, 4, INK); p.dots('#ff6a5a', [16, 9], [21, 9]); p.rect(18, 11, 2, 1, INK); for (const x of [16, 18, 20, 22]) p.rect(x, 13, 1, 2, BONE[0]);
  }],
  ['Golem', 52, 46, p => {
    p.pair(f => p.balls([[f(18), 39, 7, 7]], ROCK, 46, .7)); p.pair(f => p.balls([[f(8), 24, 6, 9]], ROCK, 99, .7)); p.balls([[26, 24, 15, 14]], ROCK, 99, .7);
    p.pair(f => p.balls([[f(11), 14, 9, 8]], ROCK, 99, .7)); p.pair(f => p.balls([[f(8), 35, 7.5, 7.5]], ROCK, 99, .7)); p.balls([[26, 11, 9, 9]], ROCK, 99, .4);
    p.rect(20, 10, 12, 4, INK); p.rect(21, 11, 3, 2, '#ffcf5a'); p.rect(28, 11, 3, 2, '#ffcf5a'); p.dots('#fff6d4', [22, 11], [29, 11]);
    p.line([24, 20], [27, 25], ROCK[0]); p.line([27, 25], [25, 29], ROCK[0]); p.line([27, 25], [31, 27], ROCK[0]);
    for (const [x, y, w] of [[5, 7, 8], [38, 8, 7], [21, 3, 6], [33, 18, 5]]) { p.rect(x, y, w, 2, '#3f9447'); p.rect(x + 1, y, w - 3, 1, '#8bd45f'); p.dots('#2b6e48', [x + 1, y + 2], [x + w - 2, y + 2]); }
  }],
  ['Dragon', 68, 56, p => {
    p.poly([[44, 48], [55, 48], [60, 43], [60, 37], [64, 37], [65, 46], [58, 55], [44, 55]], SCALE); p.poly([[56, 38], [62, 28], [68, 38], [62, 40]], WEB);
    p.pair(f => { p.poly([[f(27), 27], [f(18), 6], [f(4), 1], [f(0), 28], [f(6), 24], [f(9), 32], [f(14), 27], [f(18), 35], [f(25), 36]], WEB); const q = (x: number) => f(x) - (f(x) > 34 ? 1 : 0); p.line([q(18), 7], [q(6), 24], SCALE[2]); p.line([q(18), 7], [q(13), 28], SCALE[2]); p.line([q(18), 7], [q(5), 2], SCALE[3]); p.line([q(18), 7], [q(26), 27], SCALE[3]); });
    p.pair(f => p.balls([[f(21), 47, 8, 8]], SCALE, 56)); p.balls([[34, 38, 14, 16]], SCALE, 56); p.balls([[34, 42, 8.5, 13]], BELLY, 55); for (let y = 34; y < 54; y += 4) p.rect(28, y, 12, 1, BELLY[1]);
    p.pair(f => { p.balls([[f(18), 53, 6, 3]], SCALE, 56); const q = f(18) > 34 ? 46 : 14; for (const x of [q, q + 4, q + 8]) p.rect(x, 53, 1, 3, HORN[4]); }); p.pair(f => p.balls([[f(23), 36, 4, 5]], SCALE)); 
    p.pair(f => p.poly([[f(27), 12], [f(19), 0], [f(20), 10], [f(26), 18]], HORN)); p.pair(f => p.poly([[f(25), 17], [f(18), 15], [f(25), 22]], SCALE));
    p.balls([[34, 17, 10, 9]], SCALE); p.balls([[34, 24, 8, 6]], SCALE);
    p.rect(26, 15, 5, 3, '#ffdf7a'); p.rect(37, 15, 5, 3, '#ffdf7a'); p.rect(29, 15, 1, 3, INK); p.rect(38, 15, 1, 3, INK); p.line([25, 13], [31, 15], SCALE[0]); p.line([42, 13], [36, 15], SCALE[0]); p.rect(30, 22, 2, 2, INK); p.rect(36, 22, 2, 2, INK);
    p.rect(28, 26, 12, 1, INK); for (const x of [28, 31, 36, 39]) p.rect(x, 27, 1, 2, '#ffffff');
  }],
  ['Duck', 52, 50, p => {
    p.pair(f => p.poly([[f(14), 46], [f(20), 43], [f(24), 46], [f(24), 50], [f(12), 50]], BILL)); p.pair(f => p.poly([[f(12), 27], [f(4), 22], [f(0), 29], [f(2), 31], [f(1), 35], [f(4), 36], [f(4), 40], [f(9), 40], [f(14), 38]], DOWN));
    p.balls([[26, 34, 16, 13]], DOWN); for (const [x, y] of [[21, 34], [27, 33], [32, 36], [24, 39], [30, 41], [18, 38]]) { p.rect(x, y, 2, 1, DOWN[1]); p.dots(DOWN[1], [x - 1, y - 1], [x + 2, y - 1]); } p.balls([[26, 18, 11, 11]], DOWN);
    p.balls([[26, 23, 9, 4.5]], BILL); p.rect(18, 23, 16, 1, BILL[0]); p.dots(BILL[0], [23, 20], [28, 20]);
    p.rect(18, 13, 4, 5, INK); p.rect(30, 13, 4, 5, INK); p.rect(19, 14, 1, 2, '#ff6a5a'); p.rect(31, 14, 1, 2, '#ff6a5a'); p.line([16, 11], [22, 13], INK); p.line([35, 11], [29, 13], INK); p.line([16, 12], [22, 14], INK); p.line([35, 12], [29, 14], INK);
    p.poly([[17, 10], [15, 1], [21, 5], [26, 0], [31, 5], [37, 1], [35, 10]], GOLD); p.rect(25, 5, 2, 3, '#cf4b43'); p.dots('#4a86dc', [20, 7], [31, 7]);
  }],
];
export const MONSTER_NAMES = DRAWN.map(d => d[0]);
export const drawMonster = (n: number): Paint => { const [, w, h, fn] = DRAWN[n] ?? DRAWN[0], p = new Body(w, h); fn(p); return p; };

const pic = (n: string) => MONSTER_NAMES.indexOf(n);
/** What a new project starts with. Everything can be changed or removed in the editor. */
export const starterEffects = (): Effect[] => [
  newEffect(1, 'Poisoned', { mark: 0, hp: -8, turns: [4, 6], stays: true }),
  newEffect(2, 'Asleep', { mark: 1, still: true, turns: [2, 3], wakes: true }),
  newEffect(3, 'Blinded', { mark: 2, miss: 50, turns: [3, 4] }),
  newEffect(4, 'Silenced', { mark: 3, quiet: true, turns: [3, 4] }),
  newEffect(5, 'Slowed', { mark: 4, adds: { speed: -50 }, turns: [3, 5] }),
  newEffect(6, 'Mending', { mark: 5, hp: 8, turns: [4, 4] }),
  newEffect(7, 'Brave', { mark: 6, adds: { attack: 30 }, turns: [4, 4] }),
];
export const starterSkills = (): Skill[] => [
  newSkill(1, 'Fire', { about: 'A small flame, thrown hard.', kind: 'magic', power: 11, element: 'fire', mp: 4, level: 1 }),
  newSkill(2, 'Power slash', { about: 'One heavy swing.', kind: 'hit', power: 170, mp: 3, level: 2 }),
  newSkill(3, 'Heal', { about: 'Closes wounds. Works outside battles too.', kind: 'heal', power: 16, mp: 4, level: 3 }),
  newSkill(4, 'Frost ring', { about: 'Cold air around everyone who deserves it.', kind: 'magic', power: 9, element: 'ice', all: true, mp: 6, level: 5 }),
  newSkill(5, 'Lightning', { about: 'Loud, bright and hard to dodge.', kind: 'magic', power: 19, element: 'bolt', mp: 7, level: 7 }),
  newSkill(6, 'Whirlwind', { about: 'A swing at everyone.', kind: 'hit', power: 90, all: true, mp: 5, level: 9 }),
  newSkill(7, 'Bite', { about: 'For monsters.', kind: 'hit', power: 140, mp: 0, level: 0 }),
  newSkill(8, 'Spores', { about: 'For monsters. Ignores defense, and can poison.', kind: 'magic', power: 6, mp: 0, level: 0, effect: 1, odds: 45 }),
  newSkill(9, 'Chill', { about: 'For monsters. Ignores defense.', kind: 'magic', power: 9, element: 'ice', mp: 0, level: 0 }),
  newSkill(10, 'Dragon fire', { about: 'For monsters. Ignores defense, and hits everyone.', kind: 'magic', power: 24, element: 'fire', all: true, mp: 0, level: 0 }),
  newSkill(11, 'Wake up', { about: 'Gets a friend back on their feet.', kind: 'heal', power: 14, raises: true, mp: 9, level: 0 }),
  newSkill(12, 'Soft rain', { about: 'Heals everyone a little.', kind: 'heal', power: 9, all: true, mp: 8, level: 0 }),
  newSkill(13, 'Lullaby', { about: 'Puts one of them to sleep, if it listens.', kind: 'magic', power: 0, mp: 5, level: 4, effect: 2, odds: 65 }),
  newSkill(14, 'Cleanse', { about: 'Ends everything bad. Works outside battles too.', kind: 'heal', power: 0, mp: 4, level: 0, cures: [1, 2, 3, 4, 5] }),
  newSkill(15, 'Battle cry', { about: 'Makes everyone brave for a while.', kind: 'heal', power: 0, all: true, mp: 6, level: 8, effect: 7, odds: 100 }),
  newSkill(16, 'Dust', { about: 'For monsters. Straight in the eyes.', kind: 'hit', power: 60, mp: 0, level: 0, effect: 3, odds: 60 }),
];
export const starterMonsters = (): Monster[] => [
  newMonster(1, 'Slime', { art: pic('Slime'), hp: 18, attack: 7, defense: 3, speed: 3, xp: 7, coins: 3, loot: [{ item: 3, n: 1, odds: 15 }], weak: 'fire' }),
  newMonster(2, 'Bat', { art: pic('Bat'), hp: 14, attack: 8, defense: 2, speed: 8, xp: 8, coins: 3, weak: 'bolt', skills: [7] }),
  newMonster(3, 'Mushroom', { art: pic('Mushroom'), hp: 26, attack: 7, defense: 6, speed: 2, xp: 12, coins: 5, loot: [{ item: 1, n: 1, odds: 20 }], weak: 'fire', skills: [8] }),
  newMonster(4, 'Boar', { art: pic('Boar'), hp: 38, attack: 11, defense: 5, speed: 5, xp: 22, coins: 8, loot: [{ item: 3, n: 1, odds: 30 }], weak: 'ice', heavy: true }),
  newMonster(5, 'Ghost', { art: pic('Ghost'), hp: 34, attack: 11, defense: 14, speed: 7, xp: 28, coins: 12, loot: [{ item: 2, n: 1, odds: 20 }], weak: 'fire', skills: [9, 13] }),
  newMonster(6, 'Skeleton', { art: pic('Skeleton'), hp: 48, attack: 15, defense: 8, speed: 6, xp: 38, coins: 16, loot: [{ item: 1, n: 1, odds: 25 }], weak: 'holy', skills: [16], safe: [1] }),
  newMonster(7, 'Golem', { art: pic('Golem'), hp: 120, attack: 20, defense: 26, speed: 2, xp: 80, coins: 40, loot: [{ item: 9, n: 1, odds: 10 }], weak: 'bolt', heavy: true, safe: [1, 3] }),
  newMonster(8, 'Dragon', { art: pic('Dragon'), hp: 230, attack: 30, defense: 20, speed: 9, xp: 400, coins: 200, weak: 'ice', heavy: true, skills: [10, 7], safe: [1, 2] }),
  newMonster(9, 'The Duck', { art: pic('Duck'), hp: 82, attack: 14, defense: 8, speed: 6, xp: 120, coins: 60, loot: [{ item: 9, n: 1, odds: 100 }], weak: 'bolt', heavy: true, skills: [7], safe: [2] }),
];
