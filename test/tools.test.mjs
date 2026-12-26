// Area, fill, erase, walls, hand-set tile size, save and open, touch painting and pinch zoom.
import { chromium } from 'playwright-core';
import assert from 'node:assert';
import fs from 'node:fs';
import { PNG } from 'pngjs';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const open = async o => { const c = await b.newContext({ acceptDownloads: true, ...o }), g = await c.newPage(); g.on('pageerror', e => errors.push(e.message)); await g.goto('file://' + process.cwd() + '/dist/index.html'); await g.waitForFunction(() => window.debug?.p); await g.waitForTimeout(400); return g; };
const at = (g, x, y) => g.evaluate(([x, y]) => { const d = window.debug, r = document.getElementById('map').getBoundingClientRect(), k = devicePixelRatio; return [r.left + ((x + .5) * d.cell - d.cam.x) / k, r.top + ((y + .5) * d.cell - d.cam.y) / k]; }, [x, y]);
const cell = (g, l, x, y) => g.evaluate(([l, x, y]) => window.debug.m[l][y * window.debug.m.w + x], [l, x, y]);
const g = await open({ viewport: { width: 1280, height: 800 } });
await g.evaluate(() => window.debug.use(window.debug.blankProject(20, 14))); await g.waitForTimeout(200);
const pal = async (c, r, cols = 16) => { await g.locator('#palWrap').evaluate(e => { e.scrollTop = 0; }); const q = await g.locator('#pal').boundingBox(), s = q.width / cols; await g.mouse.click(q.x + s * (c + .5), q.y + s * (r + .5)); };
const drag = async (a, z) => { await g.mouse.move(...await at(g, ...a)); await g.mouse.down(); await g.mouse.move(...await at(g, ...z), { steps: 6 }); await g.mouse.up(); };
const T = n => 65537 + n;
await pal(6, 0); await g.click('[data-t=box]'); await drag([2, 2], [6, 5]);
assert.equal(await cell(g, 'ground', 2, 2), T(6)); assert.equal(await cell(g, 'ground', 6, 5), T(6)); assert.notEqual(await cell(g, 'ground', 7, 5), T(6));
await pal(8, 0); await g.click('[data-t=fill]'); await g.mouse.click(...await at(g, 4, 4));
assert.equal(await cell(g, 'ground', 2, 2), T(8)); assert.notEqual(await cell(g, 'ground', 7, 5), T(8));
await g.click('#undo'); assert.equal(await cell(g, 'ground', 2, 2), T(6)); await g.click('#redo');
await g.click('[data-t=erase]'); await drag([2, 2], [4, 2]); assert.equal(await cell(g, 'ground', 3, 2), 0); await g.click('#undo'); assert.equal(await cell(g, 'ground', 3, 2), T(8));
// Walls: none, red, blue, none. Tile 6 is walkable to start with.
await g.click('#walls'); const flags = () => g.evaluate(() => { const t = window.debug.p.tilesets[0]; return [t.solid.includes(6), t.over.includes(6)]; });
assert.deepEqual(await flags(), [false, false]); await pal(6, 0); assert.deepEqual(await flags(), [true, false]); await g.screenshot({ path: '/tmp/shots/walls.png' });
await pal(6, 0); assert.deepEqual(await flags(), [false, true]); await pal(6, 0); assert.deepEqual(await flags(), [false, false]); await g.click('#walls');
// A sheet set up by hand, whose first square is empty.
const im = new PNG({ width: 100, height: 60 }); for (let y = 0; y < 60; y++) for (let x = 20; x < 100; x++) { const i = (y * 100 + x) * 4, k = Math.floor(x / 20) + Math.floor(y / 20) * 5; im.data.set([k * 16, 255 - k * 15, (x * y) % 90, 255], i); } fs.writeFileSync('/tmp/hand.png', PNG.sync.write(im));
await g.setInputFiles('#file', '/tmp/hand.png'); await g.waitForSelector('dialog[open]'); console.log('guess for a 20 px sheet:', await g.textContent('dialog .sheet > p:not(.help) >> nth=1'));
await g.click('summary'); await g.fill('#gtw', '20'); await g.fill('#ggap', '0'); await g.fill('#gmargin', '0'); await g.screenshot({ path: '/tmp/shots/hand.png' }); await g.click('dialog .go'); await g.waitForTimeout(200);
await g.mouse.click(...await at(g, 10, 10)); assert.equal(await cell(g, 'ground', 10, 10), 8 * 65536 + 2, 'first tile with art is picked');
// Save, wipe, open.
const snap = () => g.evaluate(() => { const p = window.debug.p; return JSON.stringify([p.name, p.hero, p.tilesets, p.maps.map(m => ({ ...m, ground: [...m.ground], detail: [...m.detail], object: [...m.object], above: [...m.above] }))]); }), before = await snap();
await g.click('#project'); const [dl] = await Promise.all([g.waitForEvent('download'), g.click('text=Save to file')]); await dl.saveAs('/tmp/save.json');
await g.evaluate(() => window.debug.use(window.debug.blankProject(5, 5))); await g.setInputFiles('#open', '/tmp/save.json'); await g.waitForFunction(() => window.debug.m.w === 20); assert.equal(await snap(), before);
fs.writeFileSync('/tmp/bad.json', '{"hello":1}'); await g.setInputFiles('#open', '/tmp/bad.json'); await g.waitForTimeout(200); console.log('bad file says:', await g.textContent('#hint')); assert.equal(await snap(), before);
// Resize and undo.
await g.click('#project'); await g.click('[aria-label="Edit First map"]'); await g.fill('#mw', '40'); await g.click('text=Resize'); assert.equal(await g.evaluate(() => window.debug.m.w), 40); await g.click('#undo'); assert.equal(await snap(), before);
// Touch: paint with one finger, pinch to zoom without leaving paint behind.
const m = await open({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2.6, hasTouch: true, isMobile: true }), cdp = await m.context().newCDPSession(m);
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
const all = () => m.evaluate(() => ['ground', 'detail', 'object', 'above'].map(l => window.debug.m[l].join()).join('|')), was = await all(), z = await m.evaluate(() => window.debug.cell);
await touch('touchStart', [[150, 200]]); await touch('touchStart', [[150, 200], [250, 200]]); for (let i = 1; i <= 8; i++) await touch('touchMove', [[150 - i * 8, 200], [250 + i * 8, 200]]); await touch('touchEnd', []);
assert.equal(await all(), was, 'pinch paints nothing'); assert((await m.evaluate(() => window.debug.cell)) > z, 'pinch zooms in');
const q = await m.locator('#pal').boundingBox(); await m.touchscreen.tap(q.x + q.width / 16 * 6.5, q.y + 8); await m.touchscreen.tap(195, 200); assert.notEqual(await all(), was, 'tap paints');
await b.close(); assert.deepEqual(errors, []); console.log('tools ok');
