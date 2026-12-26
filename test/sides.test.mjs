// Sides of tiles that cannot be crossed: marked in Edit walls, kept to by everyone in the game, saved, and undone.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const open = async o => { const g = await (await b.newContext(o)).newPage(); g.setDefaultTimeout(8000); g.on('pageerror', e => { errors.push(e.stack); console.log(e.stack); }); await g.goto(new URL('../dist/index.html', import.meta.url).href); await g.waitForFunction(() => window.debug?.p); return g; };
let g = await open({ viewport: { width: 1280, height: 800 } }); const shot = n => g.screenshot({ path: `/tmp/shots/s-${n}.png` });
const tap = async (c, r) => { const [x, y] = await g.evaluate(([c, r]) => { const e = document.getElementById('pal'), w = document.getElementById('palWrap'), t = window.debug.p.tilesets[0], s = e.getBoundingClientRect().width / t.cols; w.scrollTop = Math.max(0, r * s - 60); const q = e.getBoundingClientRect(); return [q.left + (c + .5) * s, q.top + (r + .5) * s]; }, [c, r]); if (g.touch) await g.touchscreen.tap(x, y); else await g.mouse.click(x, y); };
const tile = n => g.evaluate(n => { const t = window.debug.p.tilesets[0]; return { solid: t.solid.includes(n), over: t.over.includes(n), sides: t.sides?.find(q => q[0] === n)?.[1] ?? 0 }; }, n), side = d => g.click(`#ways [aria-label="Can't go ${d}"]`);
const play = async () => { await g.click('#play'); if (await g.locator('#titles').isVisible()) await g.click('#titles >> text=New game'); await g.waitForFunction(() => window.game?.party); };
const UP = 1, RIGHT = 2, DOWN = 4, LEFT = 8, IN = 16;

// ---- Marking tiles: tile 0 is plain grass
assert.equal(await g.locator('#ways').isVisible(), false); await g.click('#walls'); const plain = await tile(0); assert.deepEqual(plain, { solid: false, over: false, sides: 0 });
await side('left'); await tap(0, 0); assert.equal((await tile(0)).sides, LEFT); await side('up'); await tap(0, 0); assert.equal((await tile(0)).sides, LEFT | UP); await tap(0, 0); assert.equal((await tile(0)).sides, LEFT, 'a second tap opens it');
await g.click('#wallsHelp >> text=Both ways'); await side('right'); await tap(0, 0); assert.equal((await tile(0)).sides, LEFT | RIGHT | RIGHT * IN); await side('left'); await tap(0, 0); assert.equal((await tile(0)).sides, (LEFT | RIGHT) * (IN + 1), 'one way becomes both ways'); await shot('marks');
await g.click('#undo'); assert.equal((await tile(0)).sides, LEFT | RIGHT | RIGHT * IN); await g.click('#redo'); assert.equal((await tile(0)).sides, (LEFT | RIGHT) * (IN + 1));
// A wall that gets a closed side can be stepped on, and a tile that becomes a wall loses its sides
await g.click('#ways >> text=Whole'); await tap(0, 0); assert.deepEqual(await tile(0), { solid: true, over: false, sides: 0 }); await side('down'); await g.click('#wallsHelp >> text=Both ways'); await tap(0, 0); assert.deepEqual(await tile(0), { solid: false, over: false, sides: DOWN });
for (let i = 0; i < 6; i++) await g.click('#undo'); console.log(JSON.stringify(await tile(0)));

// ---- In the game: one marked square on an empty field, tried from and to every side
const DIRS = ['up', 'right', 'down', 'left'], STEP = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };
await g.evaluate(() => { const { p, m } = window.debug, t = p.tilesets[0]; delete t.sides; t.solid = t.solid.filter(n => n > 1); m.events = []; delete m.wild; for (const l of ['ground', 'detail', 'object', 'above']) for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) m[l][y * m.w + x] = l === 'ground' ? 65537 : 0; m.ground[4 * m.w + 4] = 65538; });
await play(); const mark = s => g.evaluate(s => { window.game.flags.get(1).sides = new Map(s ? [[1, s]] : []); }, s), id = await g.evaluate(() => window.debug.m.id);
const go = (x, y, d, who = 'hero') => g.evaluate(([x, y, d, who, id]) => { const G = window.game; if (G.map.id !== id) throw new Error('other map'); const a = who === 'hero' ? G.hero : { ...G.hero, ev: { id: 99, name: 'Cow', trigger: 'act', steps: [] }, look: 1, there: true }; if (who !== 'hero') { G.hero.x = 8; G.hero.y = 8; } a.x = x; a.y = y; a.moving = false; a.t = 0; const ok = G.start(a, d); a.moving = false; return ok; }, [x, y, d, who, id]);
const out = async (d, who) => go(4, 4, d, who), into = async (d, who) => go(4 - STEP[d][0], 4 - STEP[d][1], d, who);
await g.evaluate(() => { window.game.halt?.(); });
for (const who of ['hero', 'cow']) for (const [i, d] of DIRS.entries()) {
  const back = DIRS[(i + 2) % 4]; await mark(1 << i);
  for (const e of DIRS) { assert.equal(await out(e, who), e !== d, `${who}: can't go ${d}, tries ${e}`); assert.equal(await into(e, who), true, `${who}: can always step on`); }
  await mark(1 << i | 16 << i); for (const e of DIRS) { assert.equal(await out(e, who), e !== d); assert.equal(await into(e, who), e !== back, `${who}: ${d} side closed both ways, enters going ${e}`); }
}
// The debug switch for walking through walls goes through these too, and a bridge on top hides what is below it
await mark(255); assert.equal(await out('up'), false); await g.evaluate(() => { window.game.ghost = true; }); assert.equal(await out('up'), true); await g.evaluate(() => { window.game.ghost = false; const { map } = window.game; map.object[4 * map.w + 4] = 65537; }); assert.equal(await out('up'), true); await g.evaluate(() => { window.game.flags.get(1).over = new Set([0]); }); assert.equal(await out('up'), false, 'something drawn in front does not hide it');
await g.evaluate(() => { window.game.flags.get(1).over = new Set(); const { map } = window.game; map.object[4 * map.w + 4] = 0; }); await g.click('#stop');

// ---- With real keys, through saving and loading
await g.evaluate(() => { const { p, m } = window.debug; p.tilesets[0].sides = [[1, 8]]; Object.assign(p.hero, { map: m.id, x: 5, y: 4 }); }); await play(); const walk = async k => { await g.keyboard.press(k, { delay: 60 }); await g.waitForTimeout(350); return g.evaluate(() => [window.game.hero.x, window.game.hero.y].join()); };
assert.equal(await walk('ArrowLeft'), '4,4'); assert.equal(await walk('ArrowLeft'), '4,4', 'stays'); assert.equal(await walk('ArrowUp'), '4,3'); assert.equal(await walk('ArrowLeft'), '3,3'); assert.equal(await walk('ArrowDown'), '3,4'); assert.equal(await walk('ArrowRight'), '4,4', 'comes in through the side it cannot leave by'); await g.click('#stop');
await g.evaluate(() => { window.debug.p.tilesets[0].sides.push([-1, 4], [2, 999], 'no'); }); const [file] = await Promise.all([g.waitForEvent('download'), g.keyboard.press('Control+s')]), where = '/tmp/shots/sides.json'; await file.saveAs(where); await g.setInputFiles('#open', where); await g.waitForFunction(() => window.debug.p.tilesets[0].sides?.length === 1); assert.deepEqual(await g.evaluate(() => window.debug.p.tilesets[0].sides), [[1, 8]]);
console.log('game works');

// ---- On a phone
g = await open({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }); g.touch = true; await g.locator('#walls').scrollIntoViewIfNeeded(); await g.click('#walls'); await shot('phone0'); await side('left'); await tap(1, 0); await shot('phone1'); await side('down'); await tap(2, 0); await g.click('#wallsHelp >> text=Both ways'); await tap(3, 0); assert.equal((await tile(1)).sides, 8); assert.equal((await tile(2)).sides, 4); assert.equal((await tile(3)).sides, 68); await shot('phone'); assert.ok(await g.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await b.close(); assert.deepEqual(errors, []); console.log('sides ok');
