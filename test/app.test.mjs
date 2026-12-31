import { chromium } from 'playwright-core';
import assert from 'node:assert';
const shots = process.env.SHOTS || '/tmp/shots', sheet = process.argv[2];
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const errors = [];
const open = async o => { const c = await b.newContext(o), g = await c.newPage(); g.on('pageerror', e => errors.push(e.message)); g.on('console', m => m.type() === 'error' && !/ERR_|Failed to load/.test(m.text()) && errors.push(m.text())); await g.goto('file://' + process.cwd() + '/dist/index.html'); await g.waitForFunction(() => window.debug?.p); await g.waitForTimeout(400); return g; };
const at = (g, x, y) => g.evaluate(([x, y]) => { const d = window.debug, r = document.getElementById('map').getBoundingClientRect(), k = devicePixelRatio; return [r.left + ((x + .5) * d.cell - d.cam.x) / k, r.top + ((y + .5) * d.cell - d.cam.y) / k]; }, [x, y]);
const cellAt = (g, l, x, y) => g.evaluate(([l, x, y]) => window.debug.m[l][y * window.debug.m.w + x], [l, x, y]);

const g = await open({ viewport: { width: 1280, height: 800 } });
await g.screenshot({ path: shots + '/desk.png' });
// Tap a tree in the palette: the whole tree is picked, painted on the object layer, and undone in one go.
const pal = await g.locator('#pal').boundingBox(), pc = pal.width / 16;
await g.mouse.click(pal.x + pc * .5, pal.y + pc * 5.5);
const [tx, ty] = await at(g, 9, 21); await g.mouse.click(tx, ty);
assert.equal(await cellAt(g, 'object', 9, 21), 65536 + 4 * 16 + 1); assert.equal(await cellAt(g, 'object', 10, 23), 65536 + 6 * 16 + 2);
await g.click('#undo'); assert.equal(await cellAt(g, 'object', 9, 21), 0); await g.click('#redo'); assert.notEqual(await cellAt(g, 'object', 9, 21), 0);
// Add a person, type a line, play, walk to them, talk.
await g.click('[data-t=people]'); const [px, py] = await at(g, 13, 11); await g.mouse.click(px, py); await g.click('text=Stands or wanders');
await g.fill('.step textarea', 'First box.\n\nSecond box.'); await g.screenshot({ path: shots + '/person.png' });
await g.click('#play'); await g.waitForTimeout(300); await g.keyboard.down('ArrowUp'); await g.waitForTimeout(700); await g.keyboard.up('ArrowUp');
let w = await g.evaluate(() => window.game.where); assert.deepEqual([w.x, w.y], [13, 12], 'person blocks the way');
await g.keyboard.press('Space'); await g.waitForTimeout(500); assert.equal(await g.textContent('#speech p'), 'First box.'); await g.screenshot({ path: shots + '/play.png' });
await g.keyboard.press('Space'); await g.waitForTimeout(600); assert.equal(await g.textContent('#speech p'), 'Second box.'); await g.keyboard.press('Space'); assert(await g.locator('#speech').isHidden());
await g.click('#stop');
// Reload keeps the work.
await g.waitForTimeout(700); await g.reload(); await g.waitForFunction(() => window.debug?.p); assert.equal(await g.evaluate(() => window.debug.m.events.length), 10);
// Round trip through a file.
if (sheet) {
  await g.setInputFiles('#file', sheet); await g.waitForSelector('dialog[open]'); await g.waitForTimeout(200); await g.screenshot({ path: shots + '/import.png' });
  await g.click('dialog .go'); await g.waitForTimeout(300); await g.screenshot({ path: shots + '/imported.png' });
  console.log('tileset', await g.evaluate(() => { const t = window.debug.p.tilesets.findLast(t => !t.join); return { tw: t.tw, gap: t.gap, cols: t.cols, rows: t.rows, solid: t.solid.length, objects: t.objects.length, joins: window.debug.p.tilesets.filter(q => q.join?.from === t.id).length }; }));
}
// 500 by 500: load, scroll, zoom out, play.
await g.evaluate(async () => { const d = window.debug; await d.use(d.blankProject(500, 500)); }); await g.click('[data-t=move]'); await g.waitForTimeout(300);
const scroll = await g.evaluate(async () => { const m = document.getElementById('map'), t = []; let last = performance.now(); const go = (type, x, y) => m.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: x, clientY: y, bubbles: true })); m.setPointerCapture = () => {}; for (let k = 0; k < 6; k++) { go('pointerdown', 900, 700); for (let i = 0; i < 40; i++) { go('pointermove', 900 - i * 18, 700 - i * 14); await new Promise(requestAnimationFrame); const n = performance.now(); t.push(n - last); last = n; } go('pointerup', 180, 140); } t.sort((a, b) => a - b); return { median: t[t.length >> 1].toFixed(1), p95: t[Math.floor(t.length * .95)].toFixed(1) }; });
for (let i = 0; i < 14; i++) await g.click('#zout'); await g.waitForTimeout(1500); await g.screenshot({ path: shots + '/big.png' });
const t0 = Date.now(); await g.click('#play'); await g.waitForFunction(() => window.game?.frames.length > 0); const start = Date.now() - t0;
await g.evaluate(() => { window.game.frames.length = 0; }); await g.keyboard.down('ArrowRight'); await g.waitForTimeout(3000); await g.keyboard.up('ArrowRight');
console.log('500x500', { scrollFrameMs: scroll, playStartMs: start, playFrameWork: await g.evaluate(() => { const f = [...window.game.frames].sort((a, b) => a - b); return { frames: f.length, median: f[f.length >> 1].toFixed(1), max: f.at(-1).toFixed(1) }; }) });
await g.click('#stop'); await g.waitForTimeout(800); console.log('save bytes', await g.evaluate(() => new Promise(r => { const o = indexedDB.open('tile-rpg-maker', 1); o.onsuccess = () => { const q = o.result.transaction('projects').objectStore('projects').get('current'); q.onsuccess = () => r(q.result.length); }; })));

const m = await open({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2.6, hasTouch: true, isMobile: true });
await m.screenshot({ path: shots + '/phone.png' });
await m.tap('[data-t=people]'); await m.waitForTimeout(100); await m.screenshot({ path: shots + '/phone-people.png' });
await m.tap('#play'); await m.waitForTimeout(400);
const pad = await m.locator('#pad').boundingBox(); await m.touchscreen.tap(pad.x + 84, pad.y + 10); await m.waitForTimeout(400); await m.screenshot({ path: shots + '/phone-play.png' });
await m.tap('#stop'); await m.tap('#project'); await m.waitForTimeout(100); await m.screenshot({ path: shots + '/phone-project.png' });
assert.equal(await m.evaluate(() => document.documentElement.scrollWidth), 390);
const d = await open({ viewport: { width: 720, height: 700 }, colorScheme: 'dark' }); await d.screenshot({ path: shots + '/dark.png' });
await b.close(); assert.deepEqual(errors, []); console.log('ok');
