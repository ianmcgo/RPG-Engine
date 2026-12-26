// Deleting tilesets: the warning, what goes with them, undo and redo, the starter tiles, and the last one.
import { chromium } from 'playwright-core';
import assert from 'node:assert';
import fs from 'node:fs';
import { PNG } from 'pngjs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const open = async o => { const c = await b.newContext(o), g = await c.newPage(); g.on('pageerror', e => errors.push(e.message)); await g.goto('file://' + process.cwd() + '/dist/index.html'); await g.waitForFunction(() => window.debug?.p); await g.waitForTimeout(400); return g; };
const snap = g => g.evaluate(() => { const p = window.debug.p; return JSON.stringify([p.tilesets, p.maps.map(m => ({ ...m, ground: [...m.ground], detail: [...m.detail], object: [...m.object], above: [...m.above] }))]); });
const sheet = (file, seed) => { const im = new PNG({ width: 80, height: 48 }); for (let y = 0; y < 48; y++) for (let x = 0; x < 80; x++) { const k = Math.floor(x / 16) + Math.floor(y / 16) * 5; im.data.set([(k * 16 + seed) % 256, 255 - k * 15, (x * y + seed) % 90, 255], (y * 80 + x) * 4); } fs.writeFileSync(file, PNG.sync.write(im)); };
sheet('/tmp/meadow.png', 0); sheet('/tmp/desert.png', 90);
const add = async (g, file) => { await g.setInputFiles('#file', file); await g.waitForSelector('dialog[open]'); await g.click('dialog .go'); await g.waitForTimeout(200); };
const names = g => g.evaluate(() => [...document.querySelectorAll('#sets option')].map(o => o.textContent.replace(/ \(.*/, '')));
const shown = g => g.evaluate(() => document.querySelector('#sets').selectedOptions[0].textContent.replace(/ \(.*/, ''));
const tap = async (g, x, y) => { const [a, c] = await g.evaluate(([x, y]) => { const d = window.debug, r = document.getElementById('map').getBoundingClientRect(), k = devicePixelRatio; return [r.left + ((x + .5) * d.cell - d.cam.x) / k, r.top + ((y + .5) * d.cell - d.cam.y) / k]; }, [x, y]); await g.mouse.click(a, c); };

const g = await open({ viewport: { width: 1280, height: 800 } });
await g.evaluate(() => window.debug.use(window.debug.blankProject(20, 14))); await g.waitForTimeout(200);
// The only tileset stays.
await g.click('#drop'); assert.equal(await g.locator('dialog[open]').count(), 0); assert.match(await g.textContent('#hint'), /only tileset/);
// One that no map uses.
await add(g, '/tmp/meadow.png'); const clean = await snap(g), first = await g.evaluate(() => +document.querySelector('#sets').value);
await g.click('#drop'); assert.match(await g.textContent('dialog'), /No map uses it/); await g.click('dialog >> text=Cancel'); assert.equal(await snap(g), clean, 'cancel changes nothing');
await g.click('#drop'); await g.click('dialog >> text=Delete tileset'); assert(!(await names(g)).includes('meadow'));
await g.click('#undo'); assert.equal(await snap(g), clean);
// Used on two maps and by an event.
await g.selectOption('#sets', String(first)); await tap(g, 3, 3); await tap(g, 4, 3);
await g.evaluate(id => { const { p, m } = window.debug, v = id * 65536 + 3; const q = { ...structuredClone(m), id: 2, name: 'Second' }; q.above[7] = q.object[9] = v; p.maps.push(q); m.events.push({ id: 1, name: 'Crate', look: -1, tile: v, x: 5, y: 5, dir: 'down', wander: false, trigger: 'act', when: [], steps: [] }); }, first);
const full = await snap(g); await g.click('#drop'); const text = await g.innerText('dialog'); assert.match(text, /used on 2 maps/); assert.match(text, /First map: 2 squares and 1 event/); assert.match(text, /Second: 4 squares/); await g.screenshot({ path: '/tmp/shots/drop.png' });
await g.click('dialog >> text=Delete tileset'); const left = await snap(g);
const strays = g => g.evaluate(() => { const { p } = window.debug, ids = new Set(p.tilesets.map(t => t.id)); let n = 0; for (const m of p.maps) { for (const l of ['ground', 'detail', 'object', 'above']) for (const v of m[l]) if (v && !ids.has(Math.floor(v / 65536))) n++; for (const e of m.events) if (e.tile && !ids.has(Math.floor(e.tile / 65536))) n++; } for (const t of p.tilesets) if (t.join && !ids.has(t.join.from)) n++; return n; });
assert.equal(await strays(g), 0, 'nothing points at it any more'); assert.equal(await g.evaluate(() => window.debug.m.events[0].look), -1);
await tap(g, 8, 8); await g.click('#undo');
await g.click('#undo'); assert.equal(await snap(g), full, 'one undo brings it all back');
// The number is not given to the next one, or its pictures would mix with the old ones.
await g.evaluate(() => window.debug.use(window.debug.blankProject(20, 14))); await add(g, '/tmp/meadow.png'); const one = await g.evaluate(() => +document.querySelector('#sets').value); await g.click('#drop'); await g.click('dialog >> text=Delete tileset'); await add(g, '/tmp/desert.png');
assert.notEqual(await g.evaluate(() => +document.querySelector('#sets').value), one); assert.equal(await shown(g), 'desert');
// Redo with the deleted tileset in hand: it lets go, and painting still works.
const has = await snap(g); await tap(g, 2, 2); await g.click('#undo'); await g.click('#drop'); await g.click('dialog >> text=Delete tileset'); const gone = await snap(g); await g.click('#undo'); assert.equal(await snap(g), has); await g.selectOption('#sets', { label: 'desert (16 px)' }); await g.click('#redo'); assert.equal(await snap(g), gone); assert.notEqual(await shown(g), 'desert'); await tap(g, 2, 2); assert.equal(await strays(g), 0);
// The starter tiles can go too, with their joining edges, and the rest of the app copes.
await add(g, '/tmp/desert.png'); await g.selectOption('#sets', '1'); await g.click('#drop'); assert.match(await g.innerText('dialog'), /starter tiles/); await g.click('dialog >> text=Delete tileset'); assert.deepEqual(await names(g), ['desert']); assert.equal(await strays(g), 0);
await g.click('[data-t=people]'); await tap(g, 5, 5); await g.click('#personPane >> text=Chest'); assert.equal(await strays(g), 0, 'a new chest does not use the missing starter chest');
await g.click('[data-t=paint]'); await tap(g, 7, 7); await g.click('#play'); await g.waitForTimeout(600); await g.evaluate(() => document.getElementById('stop').click()); await g.waitForTimeout(200);
await g.waitForTimeout(700); const kept = await snap(g); await g.reload(); await g.waitForFunction(() => window.debug?.p); await g.waitForTimeout(400); assert.equal(await snap(g), kept, 'still gone after a reload');
// The sample village on a phone.
const m = await open({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }); await add(m, '/tmp/meadow.png'); await m.screenshot({ path: '/tmp/shots/drop-bar.png' }); const box = await m.locator('#drop').boundingBox(); assert(box.width >= 38 && box.height >= 38); assert(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await m.selectOption('#sets', '1'); await m.tap('#drop'); await m.screenshot({ path: '/tmp/shots/drop-phone.png' }); const village = await snap(m); await m.tap('dialog >> text=Delete tileset'); await m.waitForTimeout(200); assert.equal(await strays(m), 0); await m.screenshot({ path: '/tmp/shots/drop-after.png' }); await m.tap('#undo'); assert.equal(await snap(m), village);
await b.close(); assert.deepEqual(errors, []); console.log('tilesets ok');
