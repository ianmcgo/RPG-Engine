// RPG Maker's A2, A3 and A4 sheets: every quarter tile on the map is checked against the lookup tables RPG Maker itself draws with.
import { chromium } from 'playwright-core';
import { PNG } from 'pngjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const open = async o => { const g = await (await b.newContext(o)).newPage(); g.setDefaultTimeout(8000); g.on('pageerror', e => { errors.push(e.stack); console.log(e.stack); }); await g.goto(new URL('../dist/index.html', import.meta.url).href); await g.waitForFunction(() => window.debug?.p); return g; };
let g = await open({ viewport: { width: 1280, height: 800 } }); const shot = n => g.screenshot({ path: `/tmp/shots/sh-${n}.png` });

/** A sheet whose every quarter tile has its own colour: red is its column, green its row */
const coded = (T, rows, skip = () => false) => { const s = new PNG({ width: 16 * T, height: rows * T }), q = T / 2; for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) if (!skip(Math.floor(x / T), Math.floor(y / T))) s.data.set([Math.floor(x / q) * 7, Math.floor(y / q) * 7, 200, 255], (y * s.width + x) * 4); return PNG.sync.write(s); };
const add = async (name, buffer, before) => { await g.setInputFiles('#file', { name, mimeType: 'image/png', buffer }); await g.waitForSelector('.sheet .go'); await before?.(); await g.click('.sheet .go'); const base = name.replace('.png', ''); await g.waitForFunction(n => window.debug.p.tilesets.some(t => t.name === n), base); return g.evaluate(n => { const p = window.debug.p, t = p.tilesets.find(t => t.name === n); return { id: t.id, tw: t.tw, solid: t.solid.length, all: p.tilesets.filter(q => q.join?.from === t.id).map(q => ({ id: q.id, name: q.name, kind: q.join.kind, c: q.join.c, r: q.join.r })) }; }, base); };
const wipe = () => g.evaluate(() => { const d = window.debug, { m } = d; d.cam.x = d.cam.y = 0; m.events.length = 0; for (const l of ['ground', 'detail', 'object', 'above']) m[l].fill(0); });
const at = (x, y) => g.evaluate(([x, y]) => { const d = window.debug, c = document.getElementById('map').getBoundingClientRect(), k = devicePixelRatio; return [c.left + ((x + .5) * d.cell - d.cam.x) / k, c.top + ((y + .5) * d.cell - d.cam.y) / k]; }, [x, y]);
const pick = name => g.locator('.brush', { hasText: new RegExp(`^${name}$`) }).first().click();
const box = async (name, a, z) => { await pick(name); await g.click('[data-t=box]'); await g.mouse.move(...await at(...a)); await g.mouse.down(); await g.mouse.move(...await at(...z), { steps: 4 }); await g.mouse.up(); };
/** Which quarter of the sheet each quarter of a map square shows, counted from the corner of its block */
const quarters = (x, y, j) => g.evaluate(([x, y, j]) => { const d = window.debug, { m, p } = d, c = document.createElement('canvas'); c.width = c.height = 32; const k = c.getContext('2d', { willReadFrequently: true }), sets = new Map(p.tilesets.map(t => [t.id, t])); d.art.tile(k, sets, m.detail[y * m.w + x] || m.ground[y * m.w + x], 0, 0, 32); return [[8, 8], [24, 8], [8, 24], [24, 24]].map(([a, b]) => { const v = k.getImageData(a, b, 1, 1).data; return [Math.round(v[0] / 7) - j.c * 2, Math.round(v[1] / 7) - j.r * 2]; }); }, [x, y, j]);

// Tables as published in RPG Maker's Tilemap reference. For walls, 1 is an edge on the left, 2 above, 4 on the right, 8 below.
const WALL = [[[2, 2], [1, 2], [2, 1], [1, 1]], [[0, 2], [1, 2], [0, 1], [1, 1]], [[2, 0], [1, 0], [2, 1], [1, 1]], [[0, 0], [1, 0], [0, 1], [1, 1]], [[2, 2], [3, 2], [2, 1], [3, 1]], [[0, 2], [3, 2], [0, 1], [3, 1]], [[2, 0], [3, 0], [2, 1], [3, 1]], [[0, 0], [3, 0], [0, 1], [3, 1]], [[2, 2], [1, 2], [2, 3], [1, 3]], [[0, 2], [1, 2], [0, 3], [1, 3]], [[2, 0], [1, 0], [2, 3], [1, 3]], [[0, 0], [1, 0], [0, 3], [1, 3]], [[2, 2], [3, 2], [2, 3], [3, 3]], [[0, 2], [3, 2], [0, 3], [3, 3]], [[2, 0], [3, 0], [2, 3], [3, 3]], [[0, 0], [3, 0], [0, 3], [3, 3]]];
// The floor shapes that a plain rectangle needs, by the same edge numbers
const FLOOR = { 0: 0, 1: 16, 2: 20, 4: 24, 8: 28, 3: 34, 6: 36, 12: 38, 9: 40 }, TABLE = { 0: [[2, 4], [1, 4], [2, 3], [1, 3]], 16: [[0, 4], [1, 4], [0, 3], [1, 3]], 20: [[2, 2], [1, 2], [2, 3], [1, 3]], 24: [[2, 4], [3, 4], [2, 3], [3, 3]], 28: [[2, 4], [1, 4], [2, 5], [1, 5]], 34: [[0, 2], [1, 2], [0, 3], [1, 3]], 36: [[2, 2], [3, 2], [2, 3], [3, 3]], 38: [[2, 4], [3, 4], [2, 5], [3, 5]], 40: [[0, 4], [1, 4], [0, 5], [1, 5]] };
const rect = async (j, [x0, y0], [x1, y1]) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const e = (x === x0 ? 1 : 0) | (y === y0 ? 2 : 0) | (x === x1 ? 4 : 0) | (y === y1 ? 8 : 0); assert.deepEqual(await quarters(x, y, j), j.kind === '2x2' ? WALL[e] : TABLE[FLOOR[e]], `${j.name} at ${x},${y}`); } };

// ---- A4 at 48 pixels: 24 wall tops with 24 faces. One pair is left empty.
const a4 = await add('Dungeon_A4.png', coded(48, 15, (c, r) => c >> 1 === 7 && r >= 10)); assert.equal(a4.tw, 48); assert.equal(a4.all.length, 46); assert.equal(a4.solid, 46 / 2 * 10); assert.match(await g.locator('#hint').textContent(), /All of it blocks the player.*46 sets of edges join up/); await shot('a4');
const of = (s, n) => s.all.find(q => q.name === n); assert.deepEqual([of(a4, 'Wall top 10'), of(a4, 'Wall face 10')].map(q => [q.kind, q.c, q.r]), [['2x3', 2, 5], ['2x2', 2, 8]]);
await wipe(); await box('Wall top 10', [1, 1], [4, 3]); await box('Wall face 10', [1, 4], [4, 6]); await rect(of(a4, 'Wall top 10'), [1, 1], [4, 3]); await rect(of(a4, 'Wall face 10'), [1, 4], [4, 6]);
// One square high, one wide, one alone, and a missing inside corner on the top
await box('Wall face 1', [6, 1], [8, 1]); await rect(of(a4, 'Wall face 1'), [6, 1], [8, 1]); await box('Wall face 1', [10, 1], [10, 3]); await rect(of(a4, 'Wall face 1'), [10, 1], [10, 3]); await box('Wall face 1', [12, 1], [12, 1]); await rect(of(a4, 'Wall face 1'), [12, 1], [12, 1]);
await box('Wall top 1', [6, 5], [7, 5]); await box('Wall top 1', [6, 6], [6, 6]); assert.deepEqual((await quarters(6, 5, of(a4, 'Wall top 1')))[3], [3, 1], 'inside corner');
await shot('a4-map'); console.log('walls work');

// The player is stopped, and one tap in Edit walls opens the whole block
const blocked = () => g.evaluate(() => { const { p, m } = window.debug, id = Math.floor((m.ground[4 * m.w + 1] || m.detail[4 * m.w + 1]) / 65536), j = p.tilesets.find(t => t.id === id).join, t = p.tilesets.find(t => t.id === j.from); return [0, 1, 16, 17].map(k => t.solid.includes(j.r * 16 + j.c + k)); });
assert.deepEqual(await blocked(), [true, true, true, true]); await g.click('#walls'); const tap = async (c, r) => { await g.evaluate(r => { const e = document.getElementById('pal'), k = e.getBoundingClientRect(), w = document.getElementById('palWrap'); w.scrollTop += k.top + (r + .5) * k.height / 15 - w.getBoundingClientRect().top - 60; }, r); const q = await g.evaluate(([c, r]) => { const k = document.getElementById('pal').getBoundingClientRect(); return [k.left + (c + .5) * k.width / 16, k.top + (r + .5) * k.height / 15]; }, [c, r]); await g.mouse.click(...q); };
await tap(3, 9); assert.deepEqual(await blocked(), [false, false, false, false]); await tap(3, 9); await tap(2, 8); assert.deepEqual(await blocked(), [true, true, true, true]); await shot('walls'); await g.click('#walls');

// ---- A3 at 32 pixels, as in VX Ace
const a3 = await add('Outside_A3.png', coded(32, 8)); assert.equal(a3.tw, 32); assert.equal(a3.all.length, 32); assert.ok(a3.all.every(q => q.kind === '2x2')); assert.deepEqual([of(a3, 'Roof 9').r, of(a3, 'House wall 9').r], [4, 6]);
await wipe(); await box('Roof 9', [1, 1], [5, 2]); await box('House wall 9', [1, 3], [5, 5]); await rect(of(a3, 'Roof 9'), [1, 1], [5, 2]); await rect(of(a3, 'House wall 9'), [1, 3], [5, 5]); console.log('houses work');

// ---- A2, and an A4 sheet whose name says nothing
const a2 = await add('World A2.png', coded(48, 12)); assert.equal(a2.all.length, 32); assert.equal(a2.solid, 0); await wipe(); await box('Ground 20', [1, 1], [4, 4]); await rect(of(a2, 'Ground 20'), [1, 1], [4, 4]);
const plain = await add('castle.png', coded(48, 15), async () => { assert.equal(await g.inputValue('#made'), ''); await g.selectOption('#made', 'A4'); await shot('ask'); assert.equal(await g.inputValue('#gtw'), '48'); }); assert.equal(plain.all.length, 48);
await g.setInputFiles('#file', { name: 'x_A4.png', mimeType: 'image/png', buffer: coded(48, 15) }); await g.waitForSelector('#made'); assert.equal(await g.inputValue('#made'), 'A4'); await g.click('summary:has-text("Set it by hand")'); await g.fill('#gtw', '24'); assert.equal(await g.inputValue('#made'), '', 'another tile size means another kind of sheet'); await g.click('.sheet >> text=Cancel');
await g.setInputFiles('#file', { name: 'poster_A4.png', mimeType: 'image/png', buffer: coded(16, 9) }); await g.waitForSelector('.sheet .go'); assert.equal(await g.locator('#made').count(), 0, 'only asked when the shape fits'); await g.click('.sheet >> text=Cancel');

// ---- Kept in the saved project, and drawn the same after a reload
await g.waitForTimeout(1500); await g.reload(); await g.waitForFunction(() => window.debug?.p?.tilesets.some(t => t.name === 'castle')); await rect(of(a2, 'Ground 20'), [1, 1], [4, 4]); console.log('saving works');

// ---- On a phone, with a sheet that looks like walls
const T = 48, art = new PNG({ width: 16 * T, height: 15 * T }), hue = [[120, 110, 130], [150, 100, 70], [90, 120, 100], [90, 100, 150], [160, 140, 100], [130, 80, 90], [100, 130, 140], [110, 110, 110]];
for (let y = 0; y < art.height; y++) for (let x = 0; x < art.width; x++) { const c = Math.floor(x / T / 2), r = Math.floor(y / T) % 5, u = x % (2 * T), top = r < 3, v = top ? y % (5 * T) - T : y % (5 * T) - 3 * T, h = hue[c].map(k => k - Math.floor(y / T / 5) * 20); let q = h; if (top) { const rim = v < 0 ? (u >= T && ((u - T < 8 || u >= 2 * T - 8) && (v + T < 8 || v >= -8)) || u < T && (u < 8 || u >= T - 8 || v + T < 8 || v >= -8)) : u < 8 || u >= 2 * T - 8 || v < 8 || v >= 2 * T - 8; q = rim ? h.map(k => k + 80) : h.map(k => k * .45); } else { const row = Math.floor(v / 12), gap = v % 12 < 2 || (u + row % 2 * 12) % 24 < 2; q = gap ? h.map(k => k * .6) : h; if (u < 5 || u >= 2 * T - 5 || v < 5) q = q.map(k => k * .75); if (v >= 2 * T - 10) q = q.map(k => k * .5); } art.data.set([...q.map(k => Math.max(0, Math.min(255, k))), 255], (y * art.width + x) * 4); }
g = await open({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }); const wall = await add('Castle_A4.png', PNG.sync.write(art), () => shot('phone-add')); await shot('phone-brushes');
assert.ok(await g.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await wipe(); await g.evaluate(() => { const { m } = window.debug; m.ground.fill(65536 + 1); }); await box('Wall top 2', [1, 1], [6, 2]); await box('Wall top 2', [1, 3], [2, 5]); await box('Wall face 2', [3, 3], [6, 4]); await box('Wall face 2', [1, 6], [2, 7]); await shot('phone-map');
assert.equal(wall.all.length, 48); assert.deepEqual(errors, []); await b.close(); console.log('all good');
