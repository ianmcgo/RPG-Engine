/** Original 16-pixel starter art, drawn by code so the app ships no image files. Swap it by replacing `drawTiles` and `drawPeople`. */
export const TILE = 16, COLS = 16, ROWS = 12;

type RGB = [number, number, number];
const hex = (s: string): RGB => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const hash = (x: number, y: number, k = 0) => { let n = (x * 374761393 + y * 668265263 + k * 2147483647) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };

export const INK = '#2b1d38';
const GRASS = ['#3b8a48', '#4fa84a', '#66bd4e', '#8bd45f'];
const LEAF = ['#1f4a46', '#2b6e48', '#3f9447', '#63b84c', '#a0da62'];
const PINE = ['#17384a', '#1f5650', '#2b7a58', '#45a062', '#7cc873'];
const PATH = ['#a87848', '#cfa264', '#e6c384', '#f4dca6'];
const WATER = ['#2558a0', '#357fc9', '#4aa0e2', '#86cdf4', '#e4f8ff'];
const WOOD = ['#4a2a35', '#7a4638', '#a96b42', '#d19a58', '#ecc684'];
const STONE = ['#3d3a55', '#625f80', '#8d8ba6', '#b8b8c9', '#e2e2ea'];
const RED = ['#5e1f3b', '#97303f', '#cf4b43', '#ea7a55', '#f8ab78'];
const BLUE = ['#28285e', '#38478f', '#4f70c0', '#769ddd', '#a9cbf0'];
const WALL = ['#a98a74', '#d6b993', '#f0dcb4', '#fcf1d4'];
const CAVE = ['#231c35', '#3a3050', '#564a6c', '#75698a', '#9a90a9'];

class Paint {
  px: Uint8ClampedArray;
  constructor(public w: number, public h: number) { this.px = new Uint8ClampedArray(w * h * 4); }
  set(x: number, y: number, c: string) { if (x < 0 || y < 0 || x >= this.w || y >= this.h) return; const i = (y * this.w + x) * 4, [r, g, b] = hex(c); this.px[i] = r; this.px[i + 1] = g; this.px[i + 2] = b; this.px[i + 3] = 255; }
  clear(x: number, y: number) { this.px[(y * this.w + x) * 4 + 3] = 0; }
  has(x: number, y: number) { return x >= 0 && y >= 0 && x < this.w && y < this.h && this.px[(y * this.w + x) * 4 + 3] > 0; }
  rect(x: number, y: number, w: number, h: number, c: string) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c); }
  box(x: number, y: number, w: number, h: number, c: string, line = INK) { this.rect(x, y, w, h, line); this.rect(x + 1, y + 1, w - 2, h - 2, c); }
  /** Text grid: one character per pixel, `.` is see-through. */
  grid(x: number, y: number, rows: string[], key: Record<string, string>) { rows.forEach((r, j) => [...r].forEach((k, i) => key[k] && this.set(x + i, y + j, key[k]))); }
}

/** Shaded, outlined round shapes lit from the top left. Used for trees, bushes and rocks. */
function mound(p: Paint, x0: number, y0: number, w: number, h: number, balls: number[][], ramp: string[], rough: number, seed: number) {
  const on = new Uint8Array(w * h), tone = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let best = -1, light = 0;
    for (const [cx, cy, rx, ry] of balls) {
      const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry, d = nx * nx + ny * ny;
      if (d >= 1) continue;
      const z = Math.sqrt(1 - d) * Math.min(rx, ry) + cy * -0.15;
      if (z > best) { best = z; light = -nx * 0.45 - ny * 0.75 + Math.sqrt(1 - d) * 0.45; }
    }
    if (best < 0) continue;
    on[y * w + x] = 1;
    const v = light + (hash(x >> 1, y >> 1, seed) - 0.5) * rough;
    tone[y * w + x] = v < -0.15 ? 1 : v < 0.45 ? 2 : v < 0.88 ? 3 : 4;
  }
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && on[y * w + x];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (at(x, y)) {
    const rim = !at(x - 1, y) || !at(x + 1, y) || !at(x, y - 1) || !at(x, y + 1);
    p.set(x0 + x, y0 + y, rim ? ramp[0] : ramp[Math.min(tone[y * w + x], ramp.length - 1)]);
  }
}

function grass(p: Paint, c: number, r: number, kind: number) {
  const x = c * 16, y = r * 16;
  p.rect(x, y, 16, 16, GRASS[2]);
  const tuft = (a: number, b: number) => { p.set(x + a, y + b, GRASS[1]); p.set(x + a + 1, y + b + 1, GRASS[1]); p.set(x + a + 2, y + b, GRASS[1]); p.set(x + a + 1, y + b - 1, GRASS[3]); };
  const spots = [[[3, 4], [10, 11]], [[8, 3], [2, 12], [12, 8]], [[2, 3], [7, 7], [12, 3], [4, 12], [11, 13]]][Math.min(kind, 2)];
  spots.forEach(([a, b]) => tuft(a, b));
}

/** Rounded patch of path or water laid over grass: a 3 by 3 block plus the four inside corners. */
function patch(p: Paint, c: number, r: number, water: boolean, cut = false, phase = 0) {
  const wob = (n: number) => [0, 0, 1, 1, 1, 0, 0, -1, -1, 0, 0, 1, 0, 0, -1, 0][((n % 16) + 16) % 16];
  const inside = (x: number, y: number) => {
    const l = x - 4 - wob(y), t = y - 4 - wob(x + 5), a = 43 - wob(y + 7) - x, b = 43 - wob(x) - y;
    if (l < 0 || t < 0 || a < 0 || b < 0) return -1;
    const dx = Math.min(l, a), dy = Math.min(t, b), R = 8;
    if (dx < R && dy < R) return R - Math.hypot(R - dx, R - dy);
    return Math.min(dx, dy);
  };
  const body = (px: number, py: number, d: number, top: boolean) => {
    if (d < 0) return;
    if (water) {
      // Rows of ripples slide past each other, and the foam along the shore comes and goes.
      const row = py >> 3, x = px + row * 5 + (row % 2 ? -phase : phase) * 2 + 16, wave = (py % 8 === 3 && x % 16 < 5 - phase % 2) || (py % 8 === 4 && (x + 15) % 16 === 5);
      p.set(px, py, d < 1 ? GRASS[0] : top && d < 4 ? (d < 3 ? PATH[0] : WATER[4]) : d < 2 + phase * .6 ? WATER[4] : d < 4 + phase * .5 ? WATER[3] : wave ? WATER[3] : WATER[2]);
    } else p.set(px, py, d < 1 ? PATH[0] : d < 2 ? PATH[1] : hash(px % 16 >> 1, py % 16, 3) > 0.94 ? PATH[1] : hash(px % 16, py % 16, 9) > 0.96 ? PATH[3] : PATH[2]);
  };
  if (!cut) for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) grass(p, c + i, r + j, 0);
  for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
    const d = inside(x, y);
    body(c * 16 + x, r * 16 + y, d, y < 24 && d === y - 4 - wob(x + 5));
  }
  // Inside corners: solid tile with one rounded bite of grass.
  [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([i, j]) => {
    const tx = (c + 3 + i) * 16, ty = (r + j) * 16;
    if (!cut) grass(p, c + 3 + i, r + j, 0);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const cx = i ? x : 15 - x, cy = j ? y : 15 - y;
      const ex = cx - 4, ey = cy - 4;
      const d = ex < 0 && ey < 0 ? -1 : ex >= 0 && ey >= 0 ? Math.hypot(ex, ey) : Math.max(ex, ey);
      body(tx + x, ty + y, d, j === 1 && ey >= ex && d >= 0);
    }
  });
}

function house(p: Paint, x: number, y: number, roof: string[]) {
  // walls
  p.box(x + 5, y + 40, 70, 39, WALL[2]);
  p.rect(x + 6, y + 41, 68, 5, WALL[0]); p.rect(x + 6, y + 46, 68, 1, WALL[1]);
  p.rect(x + 6, y + 73, 68, 5, STONE[2]); for (let i = 0; i < 68; i += 7) { p.rect(x + 6 + i, y + 73, 1, 5, STONE[1]); p.rect(x + 7 + i, y + 73, 5, 1, STONE[3]); }
  for (const bx of [6, 27, 50, 71]) { p.rect(x + bx, y + 42, 3, 31, WOOD[2]); p.rect(x + bx, y + 42, 1, 31, WOOD[3]); p.rect(x + bx + 2, y + 42, 1, 31, WOOD[1]); }
  // door
  p.box(x + 32, y + 53, 16, 26, WOOD[2]); p.rect(x + 33, y + 54, 14, 1, WOOD[4]);
  for (const a of [36, 40, 44]) p.rect(x + a, y + 55, 1, 23, WOOD[1]);
  p.rect(x + 44, y + 66, 2, 2, '#f7d354');
  // windows
  for (const wx of [12, 55]) {
    p.box(x + wx, y + 52, 13, 14, BLUE[3], WOOD[0]); p.rect(x + wx + 1, y + 53, 5, 5, BLUE[4]);
    p.rect(x + wx + 6, y + 53, 1, 12, WOOD[3]); p.rect(x + wx + 1, y + 58, 11, 1, WOOD[3]); p.rect(x + wx - 1, y + 66, 15, 2, WOOD[3]); p.rect(x + wx - 1, y + 68, 15, 1, WOOD[0]);
  }
  // roof
  for (let j = 0; j < 43; j++) {
    const inset = Math.max(0, Math.round((26 - j) * 0.35)), l = inset, r = 80 - inset;
    for (let i = l; i < r; i++) {
      const row = Math.floor(j / 6), k = (i + (row % 2) * 4) % 8, edge = i === l || i === r - 1 || j === 0 || j === 42;
      let c = j % 6 === 5 ? roof[1] : k === 0 ? roof[1] : j % 6 === 0 ? roof[3] : roof[2];
      if (j < 4) c = j < 2 ? roof[4] : roof[3];
      if (i > r - 8 && c === roof[3]) c = roof[2];
      if (j > 38) c = roof[1];
      p.set(x + i, y + j, edge ? INK : c);
    }
  }
  p.box(x + 57, y + 2, 11, 14, STONE[2]); p.rect(x + 58, y + 3, 9, 2, STONE[4]); p.rect(x + 58, y + 9, 9, 1, STONE[1]); p.rect(x + 65, y + 5, 2, 10, STONE[1]);
}

/** `cut` leaves out the grass behind paths and water. */
export function drawTiles(cut = false): Paint {
  const p = new Paint(COLS * TILE, ROWS * TILE), T = 16;
  // Row 0: ground
  grass(p, 0, 0, 0); grass(p, 1, 0, 1); grass(p, 2, 0, 2);
  [['#e8506a', '#ffd0d6'], ['#f6c945', '#fff3c0'], ['#8a6be0', '#ded2ff']].forEach(([a, b], n) => {
    grass(p, 3 + n, 0, 0);
    [[3, 9], [10, 4], [12, 12], [6, 3]].forEach(([x, y]) => { const X = (3 + n) * T + x, Y = y; p.set(X, Y - 1, a); p.set(X - 1, Y, a); p.set(X + 1, Y, a); p.set(X, Y + 1, a); p.set(X, Y, b); p.set(X, Y + 2, GRASS[0]); });
  });
  for (let c = 6; c < 8; c++) for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(c * T + x, y, hash(x >> 1, y, c) > 0.94 ? PATH[1] : hash(x, y, c + 9) > 0.96 ? PATH[3] : PATH[2]);
  // cobbles, planks, cave floors
  for (const [c, R] of [[8, STONE], [9, CAVE]] as const) for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const row = y >> 3, k = (x + row * 4) % 8, j = y % 8, m = R === CAVE ? 0 : 1;
    p.set(c * T + x, y, k === 0 || j === 0 ? R[m + 0] : k === 1 || j === 1 ? R[m + 2] : R[m + 1]);
  }
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(10 * T + x, y, y % 8 === 7 ? WOOD[1] : (x === (y < 8 ? 4 : 12)) ? WOOD[1] : y % 8 === 0 ? WOOD[4] : hash(x >> 2, y, 4) > 0.8 ? WOOD[2] : WOOD[3]);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(11 * T + x, y, hash(x >> 1, y >> 1, 7) > 0.86 ? CAVE[3] : hash(x >> 1, y >> 1, 8) > 0.88 ? CAVE[1] : CAVE[2]);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(12 * T + x, y, y % 5 === 0 ? PATH[0] : y % 5 === 1 ? '#c98f58' : '#b98250');
  p.rect(13 * T, 0, 16, 16, '#120d1f');
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const k = (x + (y >> 2) * 4) % 8; p.set(14 * T + x, y, y % 4 === 3 || k === 0 ? CAVE[0] : y % 4 === 0 ? CAVE[3] : CAVE[2]); }
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(15 * T + x, y, y < 11 ? (x % 8 === 0 ? WALL[1] : WALL[2]) : y === 11 ? WOOD[3] : y < 15 ? WOOD[2] : WOOD[0]);

  patch(p, 0, 1, false, cut); patch(p, 5, 1, true, cut);
  // Under the path's inside corners: two spare grass tiles. Under the water's: things that float, with nothing behind them.
  for (const c of [3, 4]) { grass(p, c, 3, c - 2); }
  mound(p, 8 * T + 2, 3 * T + 4, 12, 9, [[6, 4.5, 5.5, 4]], LEAF, 0.1, 1); p.rect(8 * T + 9, 3 * T + 8, 4, 1, WATER[2]); p.rect(8 * T + 10, 3 * T + 5, 2, 2, '#f7a8c4');
  mound(p, 9 * T + 1, 3 * T + 2, 14, 11, [[7, 6, 6.5, 5]], STONE, 0.3, 2);

  // Trees (2 by 3)
  const trunk = (x: number, y: number) => { p.grid(x, y, ['..OBBMMLMBBO..', '..OBMMLLMBBO..', '..OBMMLMMBBO..', '.OBBMLLMMBBBO.', 'OBBOBMMBOBBOBO', '.OO.OOOO.OO.O.'], { O: WOOD[0], B: WOOD[1], M: WOOD[2], L: WOOD[3] }); };
  trunk(9, 4 * T + 37);
  mound(p, 0, 4 * T, 32, 44, [[16, 14, 11, 12], [8, 22, 8, 9], [24, 22, 8, 9], [11, 31, 9, 9], [21, 31, 10, 9], [16, 24, 10, 10]], LEAF, 0.55, 5);
  trunk(41, 4 * T + 41);
  for (const [cy, rx] of [[33, 14], [24, 12], [15, 9], [8, 6]]) mound(p, 32, 4 * T, 32, 46, [[16, cy, rx, 10]], PINE, 0.5, cy);

  // Small things
  const at = (c: number, r: number) => [c * T, r * T];
  let [x, y] = at(4, 4); mound(p, x, y, 16, 16, [[5.5, 9, 5, 6], [10.5, 9, 5, 6], [8, 6.5, 5.5, 5.5]], LEAF, 0.5, 11);
  [x, y] = at(5, 4); mound(p, x, y, 16, 16, [[5.5, 9, 5, 6], [10.5, 9, 5, 6], [8, 6.5, 5.5, 5.5]], LEAF, 0.5, 12); [[4, 6], [9, 4], [11, 9], [6, 11]].forEach(([a, b]) => { p.rect(x + a, y + b, 2, 2, RED[2]); p.set(x + a, y + b, RED[4]); });
  [x, y] = at(6, 4); mound(p, x, y, 16, 16, [[8, 9, 7, 6]], STONE, 0.35, 13);
  [x, y] = at(7, 4); p.box(x + 1, y + 2, 14, 9, WOOD[3]); p.rect(x + 2, y + 3, 12, 1, WOOD[4]); p.rect(x + 4, y + 5, 8, 1, WOOD[1]); p.rect(x + 4, y + 8, 6, 1, WOOD[1]); p.box(x + 6, y + 10, 4, 6, WOOD[2]);
  [x, y] = at(8, 4); p.grid(x, y, ['................', '...OOOOOOOOOO...', '..OLLLLMMMMMBO..', '..OBBBBBBBBBBO..', '..OSSSSSSSSSSO..', '.OLLMMBMMMBMMBO.', '.OLLMMBMMMBMMBO.', '.OLLMMBMMMBMMBO.', '.OLLMMBMMMBMMBO.', '.OSSSSSSSSSSSSO.', '.OLLMMBMMMBMMBO.', '..OLMMBMMMBMBO..', '..OSSSSSSSSSSO..', '..OLMMBMMMBMBO..', '...OOOOOOOOOO...', '................'], { O: INK, L: WOOD[4], M: WOOD[3], B: WOOD[2], S: STONE[1] });
  [x, y] = at(9, 4); p.box(x + 1, y + 1, 14, 14, WOOD[3]); p.rect(x + 2, y + 2, 12, 1, WOOD[4]); p.rect(x + 2, y + 5, 12, 1, WOOD[1]); p.rect(x + 2, y + 10, 12, 1, WOOD[1]); p.rect(x + 2, y + 2, 2, 12, WOOD[2]); p.rect(x + 12, y + 2, 2, 12, WOOD[2]);
  // fence: left, middle, right, then post
  for (let i = 0; i < 4; i++) { [x, y] = at(4 + i, 5); const post = (a: number) => { p.box(x + a, y + 2, 4, 13, WOOD[3]); p.set(x + a + 1, y + 3, WOOD[4]); p.rect(x + a + 2, y + 4, 1, 10, WOOD[2]); }; const rail = (a: number, w: number) => [5, 10].forEach(j => { p.rect(x + a, y + j - 1, w, 4, INK); p.rect(x + a, y + j, w, 1, WOOD[4]); p.rect(x + a, y + j + 1, w, 1, WOOD[2]); }); if (i === 0) rail(6, 10); if (i === 1) rail(0, 16); if (i === 2) rail(0, 10); post(6); }
  // stump, pot, chest, lamp
  [x, y] = at(8, 5); mound(p, x, y + 4, 16, 11, [[8, 6, 6.5, 5]], WOOD, 0, 1); p.rect(x + 4, y + 6, 8, 4, WOOD[4]); p.rect(x + 6, y + 7, 4, 2, WOOD[3]);
  [x, y] = at(9, 5); mound(p, x, y + 3, 16, 13, [[8, 7, 5.5, 5.5]], RED, 0.1, 1); p.box(x + 4, y + 2, 8, 4, RED[3]); p.rect(x + 5, y + 3, 6, 1, RED[4]);
  [x, y] = at(4, 6); p.box(x + 1, y + 3, 14, 12, RED[2]); p.rect(x + 2, y + 4, 12, 2, RED[3]); p.rect(x + 1, y + 8, 14, 1, INK); p.box(x + 6, y + 7, 4, 4, '#f7d354'); p.rect(x + 2, y + 9, 1, 5, RED[4]);
  [x, y] = at(5, 6); p.rect(x + 7, y + 3, 2, 12, WOOD[1]); p.rect(x + 5, y + 14, 6, 1, WOOD[0]); mound(p, x + 3, y, 10, 9, [[5, 5, 3.5, 4]], ['#a33b32', '#e8803a', '#f7b845', '#fbe37a', '#fffbd6'], 0.1, 3);
  // pond stone basin, two tiles wide
  [x, y] = at(6, 6); mound(p, x, y + 1, 32, 15, [[16, 7, 14, 6.5]], STONE, 0.25, 21); p.rect(x + 8, y + 4, 16, 5, WATER[1]); p.rect(x + 9, y + 4, 14, 1, WATER[0]); p.rect(x + 12, y + 6, 6, 1, WATER[3]);
  [x, y] = at(8, 6); p.box(x + 1, y + 5, 14, 9, PATH[2]); p.rect(x + 3, y + 7, 10, 1, PATH[0]); p.rect(x + 3, y + 10, 10, 1, PATH[0]);
  [x, y] = at(9, 6); for (let j = 0; j < 4; j++) { p.rect(x + 1, y + j * 4, 14, 4, STONE[3 - Math.min(j, 2)]); p.rect(x + 1, y + j * 4 + 3, 14, 1, STONE[0]); p.rect(x + 1, y + j * 4, 14, 1, STONE[4]); }

  // Cave walls: 3 by 3 of rock around a dark top, plus face
  for (let c = 10; c < 13; c++) for (let r = 1; r < 4; r++) for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
    const X = c * T + i, Y = r * T + j, gx = (c - 10) * 16 + i, gy = (r - 1) * 16 + j;
    const face = gy > 31;
    p.set(X, Y, face ? (gy === 47 || (gy - 32) % 5 === 0 || (gx + Math.floor((gy - 32) / 5) * 4) % 8 === 0 ? CAVE[0] : (gy - 32) % 5 === 1 ? CAVE[4] : CAVE[gy > 41 ? 2 : 3]) : gx < 2 || gx > 45 || gy < 2 ? CAVE[4] : gx < 4 || gx > 43 || gy < 4 ? CAVE[2] : CAVE[0]);
  }
  // Rug (3 by 3)
  for (let j = 0; j < 48; j++) for (let i = 0; i < 48; i++) { const d = Math.min(i, j, 47 - i, 47 - j); p.set(13 * T + i, T + j, d < 1 ? INK : d < 3 ? '#f7d354' : d < 5 ? RED[1] : (Math.abs(i - 23.5) + Math.abs(j - 23.5)) % 16 < 2 ? RED[3] : RED[2]); }
  // Furniture
  [x, y] = at(10, 4); p.box(x, y + 1, 32, 11, WOOD[3]); p.rect(x + 1, y + 2, 30, 2, WOOD[4]); p.rect(x + 1, y + 9, 30, 2, WOOD[2]); p.box(x + 2, y + 11, 4, 5, WOOD[2]); p.box(x + 26, y + 11, 4, 5, WOOD[2]); p.rect(x + 12, y + 4, 7, 4, WALL[3]); p.rect(x + 14, y + 5, 3, 2, RED[2]);
  [x, y] = at(12, 4); p.box(x + 3, y + 1, 10, 9, WOOD[2]); p.box(x + 2, y + 8, 12, 5, WOOD[3]); p.rect(x + 3, y + 12, 2, 4, INK); p.rect(x + 11, y + 12, 2, 4, INK);
  [x, y] = at(13, 4); p.box(x + 1, y, 14, 32, WOOD[2]); p.rect(x + 2, y + 1, 12, 3, WOOD[4]); p.box(x + 3, y + 5, 10, 7, WALL[3], STONE[2]); p.box(x + 1, y + 13, 14, 17, BLUE[2]); p.rect(x + 2, y + 14, 12, 3, BLUE[4]); p.rect(x + 2, y + 17, 2, 12, BLUE[3]);
  for (let n = 0; n < 2; n++) { [x, y] = at(14 + n, 4); p.box(x, y, 16, 32, WOOD[2]); p.rect(x + 1, y + 1, 14, 2, WOOD[4]); [5, 14, 23].forEach((s, a) => { p.rect(x + 2, y + s, 12, 7, WOOD[0]); let b = 2; while (b < 13) { const wd = 2 + (hash(b, a, n) > 0.6 ? 1 : 0), col = [RED[2], BLUE[2], LEAF[3], '#f7d354', WALL[2]][Math.floor(hash(b, a, n + 5) * 5)], hgt = 5 + (hash(b, a, 9) > 0.5 ? 1 : 0); p.rect(x + b, y + s + 7 - hgt, Math.min(wd, 14 - b), hgt, col); b += wd + (hash(a, b, 3) > 0.75 ? 1 : 0); } }); }
  [x, y] = at(10, 5); p.box(x + 1, y, 14, 15, STONE[1]); p.rect(x + 2, y + 1, 12, 2, STONE[3]); p.box(x + 4, y + 6, 8, 8, RED[1]); p.rect(x + 6, y + 10, 4, 3, '#f7b845'); p.rect(x + 7, y + 9, 2, 2, '#fbe37a');
  [x, y] = at(11, 5); mound(p, x, y, 16, 11, [[8, 6, 6, 5]], LEAF, 0.5, 31); p.box(x + 4, y + 9, 8, 6, RED[2]); p.rect(x + 5, y + 10, 6, 1, RED[4]);
  [x, y] = at(12, 5); p.box(x + 2, y + 2, 12, 11, BLUE[4], WOOD[1]); p.rect(x + 8, y + 3, 1, 9, WOOD[3]); p.rect(x + 3, y + 7, 10, 1, WOOD[3]);

  house(p, 0, 7 * T, RED); house(p, 5 * T, 7 * T, BLUE);
  // Doorway pieces and stairs for the last block
  [x, y] = at(10, 6); p.box(x + 1, y, 14, 16, INK); p.rect(x + 3, y + 2, 10, 14, '#120d1f'); p.rect(x + 1, y, 2, 16, WOOD[2]); p.rect(x + 13, y, 2, 16, WOOD[2]); p.rect(x + 1, y, 14, 2, WOOD[3]);
  // Room walls: a plain wall, one with a window and one with a shelf; then stairs down, a doormat and a counter
  const wall = (c: number, r: number, foot: boolean) => { for (let b = 0; b < 16; b++) for (let a = 0; a < 16; a++) p.set(c * T + a, r * T + b, !foot && b < 2 ? WOOD[b] : foot && b > 11 ? (b === 12 ? WOOD[3] : b < 15 ? WOOD[2] : WOOD[0]) : a % 8 === 0 ? WALL[1] : WALL[2]); };
  wall(11, 6, false); wall(12, 6, true);
  wall(13, 6, false); [x, y] = at(13, 6); p.box(x + 2, y + 4, 12, 11, BLUE[4], WOOD[1]); p.rect(x + 8, y + 5, 1, 9, WOOD[3]); p.rect(x + 3, y + 9, 10, 1, WOOD[3]);
  [x, y] = at(14, 6); for (let j = 0; j < 4; j++) { p.rect(x + 1, y + j * 4, 14, 4, STONE[Math.max(0, 2 - j)]); p.rect(x + 1, y + j * 4, 14, 1, STONE[3 - j]); } p.rect(x, y, 1, 16, INK); p.rect(x + 15, y, 1, 16, INK);
  [x, y] = at(15, 6); p.box(x + 1, y + 3, 14, 10, BLUE[2]); p.rect(x + 3, y + 5, 10, 6, BLUE[1]); p.rect(x + 4, y + 7, 8, 1, BLUE[3]);
  // open chest, and a counter to join in a row
  [x, y] = at(10, 7); p.box(x + 1, y + 1, 14, 6, RED[1]); p.rect(x + 2, y + 2, 12, 1, RED[2]); p.box(x + 1, y + 6, 14, 9, RED[2]); p.rect(x + 2, y + 7, 12, 3, INK); p.rect(x + 2, y + 10, 1, 4, RED[4]); p.rect(x + 7, y + 10, 2, 2, '#f7d354');
  for (let n = 0; n < 4; n++) { [x, y] = at(11 + n, 7); const l = n === 0 || n === 3 ? 1 : 0, e = n >= 2 ? 1 : 0; p.rect(x, y, 16, 16, INK); p.rect(x + l, y + 1, 16 - l - e, 6, WOOD[3]); p.rect(x + l, y + 1, 16 - l - e, 1, WOOD[4]); p.rect(x + l, y + 8, 16 - l - e, 7, WOOD[2]); p.rect(x + 7, y + 9, 1, 6, WOOD[1]); }
  return p;
}

const BODY: Record<string, string[]> = {
  down: ['................', '.....oooooo.....', '...oohhhhhhoo...', '..ohhHHHhhhhho..', '..ohHHhhhhhhho..', '.ohhhhhhhhhhhho.', '.ohhhhhhhhhhhho.', '.ohhshhsshhshho.', '.ohssssssssssho.', '.oSsessssssesSo.', '.oSsessssssesSo.', '..oSssssssssSo..', '...oSSssssSSo...', '..oooCccccCooo..', '.oCcoccLLccocCo.', '.oCcoccLLccocCo.', '.oCcoccccccocCo.', '.oSsoCccccCosSo.', '..oooyyyyyyooo..', '...oppppppppo...', '...oppppppppo...', '...oppPooPppo...', '...obbo..obbo...', '...oooo..oooo...'],
  up: ['................', '.....oooooo.....', '...oohhhhhhoo...', '..ohhHHHhhhhho..', '..ohHHhhhhhhho..', '.ohhhhhhhhhhhho.', '.ohhhhhhhhhhhho.', '.ohhhhhhhhhhhho.', '.ohhhhhhhhhhhho.', '.ohhhhhhhhhhhho.', '.ohhhhhhhhhhhho.', '..ohhhhhhhhhho..', '...ooshhhhsoo...', '..oooCccccCooo..', '.oCcoccccccocCo.', '.oCcoccccccocCo.', '.oCcoccccccocCo.', '.oSsoCccccCosSo.', '..oooyyyyyyooo..', '...oppppppppo...', '...oppppppppo...', '...oppPooPppo...', '...obbo..obbo...', '...oooo..oooo...'],
  left: ['................', '.....ooooooo....', '...oohhhhhhho...', '..ohhHHHhhhhho..', '..ohHHhhhhhhhho.', '..ohhhhhhhhhhho.', '..ohhhhhhhhhhho.', '..oshsshhhhhhho.', '..osssssshhhhho.', '..ossesssSshhho.', '..ossesssSshhho.', '...osssssSshho..', '....oSSSSSSoo...', '....oCccccCo....', '....occooccCo...', '....ococcocCo...', '....ococcocCo...', '....ocossocCo...', '....oyyooyyo....', '....oppppppo....', '....oppppppo....', '....oppPpppo....', '....obbbbbo.....', '....ooooooo.....'],
};
const STEP: Record<string, string[]> = {
  down: ['...oppppppppo...', '...opppppPppo...', '...oooPooPppo...', '......o..obbo...', '.........oooo...'],
  left: ['....oppppppo....', '...oppppPppo....', '..oppPoopppo....', '..obbo..obbbo...', '..oooo..ooooo...'],
};
const flip = (rows: string[]) => rows.map(r => [...r].reverse().join(''));

export interface Look { name: string; hair: string[]; shirt: string[]; pants: string; long?: boolean; beard?: boolean }
export const LOOKS: Look[] = [
  { name: 'Hero', hair: ['#7a4638', '#b5713f'], shirt: BLUE.slice(1, 4), pants: '#6b5a86' },
  { name: 'Villager', hair: ['#c9683a', '#f0a05a'], shirt: [LEAF[1], LEAF[3], LEAF[4]], pants: '#8a5a48', long: true },
  { name: 'Elder', hair: ['#b8b8c9', '#eeeef4'], shirt: ['#5b3a86', '#8157b5', '#ab86d6'], pants: '#5b3a86', beard: true },
  { name: 'Merchant', hair: ['#3a2a40', '#6a4a5a'], shirt: RED.slice(1, 4), pants: '#4f4a6a' },
  { name: 'Guard', hair: [STONE[2], STONE[4]], shirt: STONE.slice(1, 4), pants: STONE[1] },
  { name: 'Traveler', hair: ['#f0c850', '#fdeaa0'], shirt: ['#a8456e', '#dc6c92', '#f4a4bc'], pants: '#6b4a5a', long: true },
];
export const FRAME_W = 16, FRAME_H = 24, FRAMES = 3;

/** One row of 12 frames per look: down, left, right, up with three frames each (step, stand, other step). */
export function drawPeople(): Paint {
  const p = new Paint(FRAME_W * 12, FRAME_H * LOOKS.length);
  LOOKS.forEach((k, n) => {
    const key: Record<string, string> = { o: INK, h: k.hair[0], H: k.hair[1], s: '#f6c79a', S: '#d9956c', e: INK, C: k.shirt[0], c: k.shirt[1], L: k.shirt[2], y: WOOD[1], p: k.pants, P: INK, b: WOOD[2] };
    ['down', 'left', 'right', 'up'].forEach((dir, d) => {
      const base = BODY[dir === 'right' ? 'left' : dir], legs = STEP[dir === 'up' ? 'down' : dir === 'right' ? 'left' : dir];
      for (let f = 0; f < 3; f++) {
        let rows = [...base];
        if (f !== 1) {
          const l = f === 2 && dir !== 'left' && dir !== 'right' ? flip(legs) : legs;
          rows.splice(19, 5, ...l);
        }
        if (k.long && dir === 'down') [11, 12, 13, 14].forEach(i => { const r = [...rows[i]]; r[1] = i === 14 ? 'o' : 'o'; r[2] = 'h'; r[3] = i < 13 ? 'h' : r[3]; r[13] = 'h'; r[12] = i < 13 ? 'h' : r[12]; r[14] = 'o'; rows[i] = r.join(''); });
        if (k.long && dir === 'up') [11, 12, 13, 14, 15].forEach(i => { rows[i] = i < 15 ? '.ohhhhhhhhhhhho.' : rows[i].slice(0, 4) + 'ohhhhhho' + rows[i].slice(12); });
        if (k.long && (dir === 'left' || dir === 'right')) [11, 12, 13, 14, 15].forEach(i => { rows[i] = rows[i].slice(0, 10) + (i < 15 ? 'hhhho.' : 'ohho..'); });
        if (k.beard && dir === 'down') { rows[11] = '..oHhhSSSShhHo..'; rows[12] = '..oHhhhhhhhhHo..'; rows[13] = '..oooHhhhhHooo..'; rows[14] = rows[14].slice(0, 5) + 'cHhhHc' + rows[14].slice(11); }
        if (k.beard && (dir === 'left' || dir === 'right')) { rows[11] = '...ohhhhsSshho..'; rows[12] = '...oHhhhhSoo....'; rows[13] = '....oHhhcCo.....'; }
        if (dir === 'right') rows = flip(rows);
        p.grid((d * 3 + f) * FRAME_W, n * FRAME_H, rows, key);
      }
    });
  });
  return p;
}
export { Paint };

/** Where the water is on the starter sheet, in tiles */
export const WAVES = { c: 5, r: 1, w: 5, h: 3, frames: 3, ms: 520 };
/** The starter water at a later moment, with nothing around it */
export function drawWaves(phase: number, cut = false): Paint { const p = new Paint(COLS * TILE, ROWS * TILE); patch(p, WAVES.c, WAVES.r, true, cut, phase); return p; }
