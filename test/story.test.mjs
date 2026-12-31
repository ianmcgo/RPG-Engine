// Plays the sample errand from start to finish with real keys, then checks the event tools in the editor.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = async (o = { viewport: { width: 1280, height: 800 } }) => { const g = await (await b.newContext(o)).newPage(); g.on('pageerror', e => { console.log(e.stack); process.exitCode = 1; }); await g.goto(new URL('../dist/index.html', import.meta.url).href); await g.waitForFunction(() => window.debug?.p); return g; };
let g = await page();
const where = () => g.evaluate(() => window.game.where), num = n => g.evaluate(n => window.game.numbers.get(n) ?? 0, n), sw = n => g.evaluate(n => window.game.switches.get(n) ?? false, n);
const calm = () => g.waitForFunction(() => { const w = window.game.where; return w.talking || !w.busy; });
/** Walks to a square with the arrow keys, one step at a time, around walls. */
async function walk(x, y) {
  const home = (await where()).map;
  for (let n = 0; n < 80; n++) {
    await calm(); const w = await where(); if (w.x === x && w.y === y || w.map !== home || w.talking) return;
    const key = await g.evaluate(([tx, ty]) => {
      const G = window.game, w = G.where, q = [[tx, ty]], seen = new Map([[`${tx},${ty}`, null]]);
      for (const [a, c] of q) for (const [k, dx, dy] of [['ArrowRight', -1, 0], ['ArrowLeft', 1, 0], ['ArrowDown', 0, -1], ['ArrowUp', 0, 1]]) { const p = [a + dx, c + dy], id = p.join(); if (seen.has(id)) continue; if (!(p[0] === w.x && p[1] === w.y) && (!G.free(p[0], p[1], G.hero) || G.people.some(a => a.there && a.ev.trigger === 'touch' && a.x === p[0] && a.y === p[1]))) continue; seen.set(id, k); if (p[0] === w.x && p[1] === w.y) return k; q.push(p); }
      return null;
    }, [x, y]);
    assert.ok(key, `no way to ${x},${y} from ${JSON.stringify(w)}`);
    await g.keyboard.down(key); await g.waitForFunction(() => window.game.hero.moving || window.game.where.talking, null, { timeout: 3000 }); await g.keyboard.up(key); await g.waitForFunction(w => { const n = window.game.where; return n.x !== w.x || n.y !== w.y || n.map !== w.map || n.talking; }, w, { timeout: 3000 }); await g.waitForTimeout(30);
  }
  assert.fail('walked too long');
}
const face = async k => { await g.keyboard.press(k, { delay: 30 }); await g.waitForTimeout(220); };
const talk = async () => { await g.keyboard.press('Enter'); await g.waitForTimeout(80); };
const finish = async () => { for (let i = 0; i < 24; i++) { await g.waitForTimeout(60); const w = await where(); if (!w.talking && !w.busy) return; if (w.talking) await g.keyboard.press('Enter'); } };

await g.click('#play');
await walk(9, 11); await face('ArrowUp'); await talk(); await g.waitForSelector('#choices button'); await g.screenshot({ path: '/tmp/shots/s2-choice.png' });
await g.keyboard.press('Enter'); await finish(); assert.equal(await sw('Looking for the book'), true);
await walk(7, 9); await walk(7, 8); await g.waitForFunction(() => window.game.where.map === 2); await calm(); assert.deepEqual([(await where()).x, (await where()).y], [5, 7]);
await walk(3, 6); await face('ArrowLeft'); await talk(); await g.screenshot({ path: '/tmp/shots/s2-room.png' }); await finish(); assert.equal(await sw('Found the book'), true);
await walk(5, 8); await g.waitForFunction(() => window.game.where.map === 1); await calm();
await walk(20, 11); await face('ArrowUp'); await talk(); await finish(); assert.equal(await num('coins'), 20); assert.equal(await sw('Tobin has his book'), true);
await walk(13, 18); await face('ArrowDown'); await talk(); await g.waitForSelector('#choices button'); await g.click('#choices button >> nth=0'); await finish(); assert.equal(await num('coins'), 10); assert.equal(await sw('Road is open'), true);
await walk(13, 20); await g.waitForFunction(() => window.game.where.map === 4); await calm(); await g.evaluate(() => window.game.go(1, 13, 19, 'up')); await calm(); console.log('errand done');
// Pause, step, change a switch while it runs
await g.click('text=Debug'); await g.click('.panel .row button >> nth=0'); await walk(12, 19).catch(() => {}); for (const k of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) await g.keyboard.up(k); 
await g.click('.panel .row button >> nth=0'); await finish(); 
await g.click('.panel .row button >> nth=0'); assert.equal(await g.evaluate(() => window.game.paused), true);
await g.screenshot({ path: '/tmp/shots/s2-debug.png' });
await g.uncheck('.vars label:has-text("Road is open") input'); assert.equal(await sw('Road is open'), false);
// One step at a time through the closed road
const press = () => g.click('.panel .row button >> nth=1'); await g.click('.panel .row button >> nth=0'); await walk(13, 18); await face('ArrowDown'); await g.click('.panel .row button >> nth=0'); await talk(); await g.waitForTimeout(250);
const first = await g.evaluate(() => window.game.current?.step.do); assert.equal(first, 'if'); await press(); await g.waitForTimeout(250); assert.equal(await g.evaluate(() => window.game.current.step.do), 'ask'); assert.equal(await g.locator('#choices').isVisible(), false, 'holds before the step');
await g.screenshot({ path: '/tmp/shots/s2-step.png' }); await press(); await g.waitForSelector('#choices button'); await g.click('#choices button >> nth=1'); await g.click('.panel .row button >> nth=0'); await finish(); console.log('stepping works');
await g.click('#stop');

// Editor: a door that makes its own room, then through it and back
const at = (x, y) => g.evaluate(([x, y]) => { const d = window.debug, r = document.getElementById('map').getBoundingClientRect(), k = devicePixelRatio; return [r.left + ((x + .5) * d.cell - d.cam.x) / k, r.top + ((y + .5) * d.cell - d.cam.y) / k]; }, [x, y]);
await g.click('[data-t=people]'); await g.mouse.click(...await at(14, 14)); await g.click('text=Leads to another map');
await g.screenshot({ path: '/tmp/shots/s2-door.png' });
await g.click('text=Make a new room for it'); assert.equal(await g.evaluate(() => window.debug.p.maps.length), 6); assert.equal(await g.evaluate(() => window.debug.m.id), 6);
await g.click('#undo'); assert.equal(await g.evaluate(() => window.debug.p.maps.length), 5); await g.click('#redo'); assert.equal(await g.evaluate(() => window.debug.p.maps.length), 6);
await g.evaluate(() => window.debug.open(1)); await g.waitForTimeout(100);
await g.click('#play'); await walk(14, 13); await walk(14, 14); await g.waitForFunction(() => window.game.where.map === 6); await calm(); await walk(5, 8); await g.waitForFunction(() => window.game.where.map === 1); await calm(); await g.click('#stop'); console.log('new room works both ways');
// Joining brush, layers, copy and stamp
const cellOf = (l, x, y) => g.evaluate(([l, x, y]) => { const m = window.debug.m; return m[l][y * m.w + x]; }, [l, x, y]);
await g.click('[data-t=box]'); await g.click('.brush:has-text("Water")'); let [x, y] = await at(5, 16); await g.mouse.move(x, y); await g.mouse.down(); [x, y] = await at(7, 18); await g.mouse.move(x, y, { steps: 5 }); await g.mouse.up();
const pond = []; for (let j = 16; j < 19; j++) for (let i = 5; i < 8; i++) pond.push(await cellOf('detail', i, j)); assert.equal(new Set(pond).size, 9, 'every square of a 3 by 3 pond is a different piece'); assert.ok(pond.every(v => v >> 16 === 3));
await g.click('[data-t=copy]'); [x, y] = await at(5, 16); await g.mouse.move(x, y); await g.mouse.down(); [x, y] = await at(7, 18); await g.mouse.move(x, y, { steps: 5 }); await g.mouse.up(); await g.waitForTimeout(100);
[x, y] = await at(8, 20); await g.mouse.click(x, y); await g.waitForTimeout(100);
const stamped = []; for (let j = 20; j < 23; j++) for (let i = 8; i < 11; i++) stamped.push(await cellOf('detail', i, j)); assert.deepEqual(stamped, pond, 'a copied pond stamps whole'); await g.screenshot({ path: '/tmp/shots/s2-stamp.png' });
// Type to add a step
await g.click('[data-t=people]'); await g.mouse.click(...await at(9, 10)); const before = await g.evaluate(() => window.debug.m.events[0].steps.length);
await g.fill('.add input >> nth=-1', 'sha'); await g.keyboard.press('Enter'); assert.equal(await g.evaluate(() => window.debug.m.events[0].steps.at(-1).do), 'shake'); assert.equal(await g.evaluate(() => window.debug.m.events[0].steps.length), before + 1);
await g.click('#undo'); assert.equal(await g.evaluate(() => window.debug.m.events[0].steps.length), before);
await g.evaluate(() => { document.getElementById('personPane').scrollTop = 520; }); await g.screenshot({ path: '/tmp/shots/s2-steps.png' });
// A save from the first version still opens
if (fs.existsSync(new URL('./v1.json', import.meta.url))) { await g.setInputFiles('#open', new URL('./v1.json', import.meta.url).pathname); await g.waitForFunction(() => window.debug.p.maps.length === 1); await g.click('#play'); await g.waitForTimeout(200); await g.click('#stop'); assert.ok(await g.evaluate(() => window.debug.m.events.length) > 0); console.log('old save opens'); }
// Water placed by hand in an older save joins up with painted water, and lily pads bring their own water
await g.setInputFiles('#open', new URL('./v2.json', import.meta.url).pathname); await g.waitForFunction(() => window.debug.p.name === 'Pond');
const set = (l, x, y) => cellOf(l, x, y).then(v => v >> 16), water = 3, middle = await cellOf('detail', 9, 5);
for (const [x, y] of [[7, 5], [8, 4], [8, 5], [8, 6], [9, 4]]) assert.equal(await cellOf('detail', x, y), middle, `no shoreline inside the pond at ${x},${y}`);
assert.equal(await cellOf('object', 8, 5), 65537 + 56); assert.equal(await set('detail', 5, 1), water);
await g.click('[data-t=box]'); await g.locator('#palWrap').evaluate(e => { e.scrollTop = 0; }); const pal = await g.locator('#pal').boundingBox(); await g.mouse.click(pal.x + pal.width / 16 * 8.5, pal.y + pal.width / 16 * 3.5);
[x, y] = await at(4, 9); await g.mouse.move(x, y); await g.mouse.down(); [x, y] = await at(5, 10); await g.mouse.move(x, y, { steps: 5 }); await g.mouse.up(); assert.equal(await set('detail', 4, 9), water);
await g.click('#undo'); assert.equal(await cellOf('detail', 4, 9), 0); assert.equal(await cellOf('object', 4, 9), 0); console.log('old water joins');
await b.close(); console.log('story ok');
