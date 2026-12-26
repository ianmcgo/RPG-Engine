// The person's own pictures: for people, items and single things on the map; walking sheets, size, undo, deleting, reloading, and in a shared game.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PNG } from 'pngjs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const OWN = 1e6, b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const png = (file, w, h, at) => { const im = new PNG({ width: w, height: h }); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) im.data.set(at(x, y) ?? [0, 0, 0, 0], (y * w + x) * 4); fs.writeFileSync(file, PNG.sync.write(im)); };
const ball = (x, y, cx, cy, r, c) => (x - cx) ** 2 + (y - cy) ** 2 < r * r ? c : null;
png('/tmp/knight.png', 300, 400, (x, y) => ball(x, y, 150, 110, 70, [240, 200, 160, 255]) ?? (x > 80 && x < 220 && y > 170 && y < 380 ? [200, 30, 60, 255] : null));
png('/tmp/gem.png', 24, 24, (x, y) => Math.abs(x - 12) + Math.abs(y - 12) < 10 ? [20, 230, 220, 255] : null);
png('/tmp/crate.png', 64, 64, (x, y) => [255, x < 32 ? 120 : 0, 255, 255]);
// Every cell its own colour: red is the column, green the row.
const sheet = (file, cols, rows, s = 32) => png(file, cols * s, rows * s, (x, y) => ball(x % s, y % s, s / 2, s / 2, s / 2 - 4, [40 + Math.floor(x / s) * 15, 40 + Math.floor(y / s) * 20, 255, 255]));
sheet('/tmp/walk3.png', 3, 4); sheet('/tmp/walk4.png', 4, 4); sheet('/tmp/eight.png', 12, 8, 24); png('/tmp/empty.png', 8, 8, () => null); fs.writeFileSync('/tmp/broken.png', 'no picture');
const open = async o => { const c = await b.newContext(o), g = await c.newPage(); g.setDefaultTimeout(8000); g.on('pageerror', e => { errors.push(e.message); console.log(e.stack); }); await g.goto(new URL('../dist/index.html', import.meta.url).href); await g.waitForFunction(() => window.debug?.p); await g.waitForTimeout(300); return g; };
const tap = async (g, x, y) => { const [a, c] = await g.evaluate(([x, y]) => { const d = debug, r = document.getElementById('map').getBoundingClientRect(), k = devicePixelRatio; return [r.left + ((x + .5) * d.cell - d.cam.x) / k, r.top + ((y + .5) * d.cell - d.cam.y) / k]; }, [x, y]); await g.mouse.click(a, c); };
const give = async (g, where, file) => { const [f] = await Promise.all([g.waitForEvent('filechooser'), g.locator(where).click()]); await f.setFiles(file); await g.waitForTimeout(400); };
const P = (g, f) => g.evaluate(f), mine = g => P(g, () => debug.p.pics.map(q => [q.id, q.name, q.walk ?? 0, q.tall]));
/** The colour on the play screen or the editor's map, `up` squares above the foot of a square */
const colour = (g, id, x, y, up) => g.evaluate(([id, x, y, up]) => { const c = document.getElementById(id), d = debug; return [...c.getContext('2d').getImageData(Math.round((x + .5) * d.cell - d.cam.x), Math.round((y + 1 - up) * d.cell - d.cam.y), 1, 1).data]; }, [id, x, y, up]);

let g = await open({ viewport: { width: 1280, height: 800 } }); await g.evaluate(() => { debug.use(debug.blankProject(20, 14)); }); await g.waitForTimeout(300);
// One thing on the map: from an empty square, and the one beside it stays as it is.
await g.click('[data-t=people]'); await tap(g, 5, 5); await give(g, '#personPane >> text=Your own picture', '/tmp/crate.png');
assert.deepEqual(await mine(g), [[1, 'crate', 0, 1]]); assert.deepEqual(await P(g, () => [debug.m.events[0].look, debug.m.events[0].name]), [OWN + 1, 'crate']);
await g.waitForTimeout(200); assert.deepEqual(await colour(g, 'map', 5, 5, .5).then(c => c.slice(2)), [255, 255]);
await g.click('#undo'); assert.deepEqual(await P(g, () => [debug.p.pics.length, debug.m.events.length]), [0, 0], 'one undo takes both away'); await g.click('#redo'); assert.deepEqual(await P(g, () => [debug.p.pics.length, debug.m.events.length]), [1, 1]);
await tap(g, 8, 5); await g.click('#personPane >> text=Chest'); await give(g, '#personPane .ownpics .add', '/tmp/gem.png'); assert.deepEqual(await P(g, () => debug.m.events.map(e => [e.look, e.tile ?? 0])), [[OWN + 1, 0], [OWN + 2, 0]]);
// How tall it is
await g.fill('#personPane .ownpics input[type=number]', '3'); assert.equal((await mine(g))[1][3], 3); await g.waitForTimeout(150); assert.deepEqual((await colour(g, 'map', 8, 5, 1.5)).slice(0, 3), [20, 230, 220]); await g.screenshot({ path: '/tmp/shots/pic-event.png' }); await g.fill('#personPane .ownpics input[type=number]', '1');
// Files that are no use say so and change nothing.
await give(g, '#personPane .ownpics .add', '/tmp/empty.png'); assert.match(await g.textContent('#personPane .ownpics .bad'), /empty/); await give(g, '#personPane .ownpics .add', '/tmp/broken.png'); assert.match(await g.textContent('#personPane .ownpics .bad'), /could not be opened/); assert.equal((await mine(g)).length, 2);
// Items
await g.click('#project'); await g.click('dialog >> text=/^Edit items/'); await g.click('dialog .item >> nth=0'); await give(g, 'dialog .ownpics .add', '/tmp/gem.png'); assert.deepEqual(await P(g, () => debug.p.items.slice(0, 2).map(i => i.icon >= 1e6)), [true, false]); assert.equal(await g.locator('dialog .ownpics .chip').count(), 0); await g.screenshot({ path: '/tmp/shots/pic-item.png' }); await g.click('dialog >> text=Done'); await g.screenshot({ path: '/tmp/shots/pic-items.png' }); await g.click('dialog >> text=Back');
// Party members: a drawing, a walking sheet, and another picture for menus
await g.click('dialog >> text=/^Edit party/'); await g.click('dialog >> text=New party member'); await g.fill('#fname', 'Rosa'); await give(g, 'dialog .ownpics .add >> nth=0', '/tmp/walk3.png'); assert.deepEqual((await mine(g))[3], [4, 'walk3', 3, 1.5]);
await give(g, 'dialog .ownpics .add >> nth=1', '/tmp/knight.png'); assert.deepEqual(await P(g, () => { const f = debug.p.friends[0]; return [f.look, f.face]; }), [OWN + 4, OWN + 5]); await g.check('dialog >> text=In the party from the start'); await g.screenshot({ path: '/tmp/shots/pic-friend.png' }); await g.click('dialog >> text=Done'); await g.screenshot({ path: '/tmp/shots/pic-friends.png' }); await g.evaluate(() => document.querySelector('dialog').close());
// The player, from a sheet four across, and a sheet of eight people
await tap(g, ...await P(g, () => [debug.p.hero.x, debug.p.hero.y])); await give(g, '#personPane .ownpics .add >> nth=0', '/tmp/eight.png'); assert.equal((await mine(g)).length, 13); assert.equal((await mine(g))[12][1], 'eight 8'); await give(g, '#personPane .ownpics .add >> nth=0', '/tmp/walk4.png'); assert.deepEqual((await mine(g))[13].slice(1), ['walk4', 4, 1.5]);
// Each step and direction comes from its own cell.
const cells = await g.evaluate(() => { const out = {}; for (const look of [1000004, 1000014]) for (const dir of ['down', 'left', 'right', 'up']) out[look + dir] = [0, 1, 2].map(f => { const c = document.createElement('canvas'); c.width = c.height = 96; const x = c.getContext('2d'); debug.art.person(x, look, dir, f, 32, 48, 32); const d = x.getImageData(48, 56, 1, 1).data; return [(d[0] - 40) / 15, (d[1] - 40) / 20]; }); return out; });
['down', 'left', 'right', 'up'].forEach((d, r) => { assert.deepEqual(cells[1000004 + d], [[0, r], [1, r], [2, r]]); assert.deepEqual(cells[1000014 + d], [[1, r], [0, r], [3, r]]); });
// Kept through a reload, and apart from the text that is written with every change
const before = await P(g, () => JSON.stringify([debug.p.pics, debug.p.friends, debug.p.items, debug.p.hero, debug.m.events])); await g.waitForTimeout(900);
const text = await g.evaluate(() => new Promise(ok => { const r = indexedDB.open('tile-rpg-maker'); r.onsuccess = () => { const q = r.result.transaction('projects').objectStore('projects').get('current'); q.onsuccess = () => ok(typeof q.result === 'string' ? q.result : JSON.stringify(q.result)); }; })); assert.ok(!/"data": ?"data:image/.test(text));
await g.reload(); await g.waitForFunction(() => window.debug?.p); await g.waitForTimeout(400); // The order inside may change, but not what is there.
const now = JSON.parse(await P(g, () => JSON.stringify([debug.p.pics, debug.p.friends, debug.p.items, debug.p.hero, debug.m.events]))); JSON.parse(before).forEach((v, i) => { try { assert.deepEqual(now[i], v); } catch { throw new Error(`part ${i} changed: ${JSON.stringify(now[i]).replace(/base64,[^"]+/g, '')} was ${JSON.stringify(v).replace(/base64,[^"]+/g, '')}`); } });
// In the game
await g.click('#play'); await g.waitForTimeout(700); await g.screenshot({ path: '/tmp/shots/pic-play.png' }); await g.keyboard.press('Escape'); await g.waitForSelector('#menu:not([hidden])'); assert.ok(await g.locator('#menu .pic.mine').count() > 0); await g.click('#menu .cmds >> text=Status'); await g.click('#menu .folk >> text=Rosa'); assert.equal(await g.locator('#menu .portrait .face.mine').count(), 1); await g.screenshot({ path: '/tmp/shots/pic-status.png' }); await g.evaluate(() => document.getElementById('stop').click()); await g.waitForTimeout(200);
await g.evaluate(() => { const m = debug.m; m.events.push({ id: 90, name: 'x', look: -1, x: debug.p.hero.x, y: debug.p.hero.y, dir: 'down', wander: false, trigger: 'start', when: [], steps: [{ do: 'battle', foes: [1], run: true, lose: 'over', win: [], lost: [] }] }); }); await g.click('#play'); await g.waitForSelector('#battle:not([hidden]) .face.mine'); await g.waitForTimeout(900); await g.screenshot({ path: '/tmp/shots/pic-fight.png' }); await g.evaluate(() => document.getElementById('stop').click()); await g.evaluate(() => { debug.m.events.pop(); });
// Deleting one: everything that showed it lets go, and undo puts it back.
await g.click('[data-t=people]'); await tap(g, 5, 5); const was = await P(g, () => JSON.stringify([debug.p.pics, debug.m.events])); await g.click('#personPane .ownpics >> text=Delete this picture'); assert.equal((await mine(g)).length, 14); await g.click('#personPane .ownpics >> text=Delete it everywhere'); assert.equal((await mine(g)).length, 13); assert.equal(await P(g, () => debug.m.events[0].look), -1); await g.click('#undo'); assert.equal(await P(g, () => JSON.stringify([debug.p.pics, debug.m.events])), was);
// A shared game brings them along.
await g.click('#project'); await g.click('text=Make a game to share'); const [d] = await Promise.all([g.waitForEvent('download'), g.click('text=Save the game')]); await d.saveAs('/tmp/shots/pics-game.html'); const s = await (await b.newContext()).newPage(); s.on('pageerror', e => errors.push(e.message)); await s.goto('file:///tmp/shots/pics-game.html'); await s.click('#start:not([disabled])'); await s.click('#titles >> text=New game'); await s.waitForTimeout(800); await s.keyboard.press('Escape'); await s.waitForSelector('#menu .pic.mine'); await s.close();
// On a phone
g = await open({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }); await g.tap('[data-t=people]'); await g.evaluate(() => { }); await tap(g, ...await P(g, () => [debug.p.hero.x, debug.p.hero.y])); await give(g, '#personPane .ownpics .add >> nth=0', '/tmp/knight.png'); await g.locator('#personPane .ownpics').first().scrollIntoViewIfNeeded(); await g.screenshot({ path: '/tmp/shots/pic-phone.png' }); assert.ok(await P(g, () => document.documentElement.scrollWidth <= innerWidth));
await g.tap('#project'); await g.tap('dialog >> text=/^Edit items/'); await g.tap('dialog .item >> nth=0'); await give(g, 'dialog .ownpics .add', '/tmp/crate.png'); await g.locator('dialog .ownpics').scrollIntoViewIfNeeded(); await g.screenshot({ path: '/tmp/shots/pic-phone-item.png' });
await b.close(); assert.deepEqual(errors, []); console.log('pics ok');
