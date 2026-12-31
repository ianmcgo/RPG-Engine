// Eight directions: ticked in the project sheet, walked with keys, touch and a stand-in controller, kept out of corners, and used by the Walk step.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const open = async o => { const g = await (await b.newContext(o)).newPage(); g.setDefaultTimeout(8000); g.on('pageerror', e => { errors.push(e.stack); console.log(e.stack); }); await g.addInitScript(() => { window.pad = null; navigator.getGamepads = () => [window.pad]; }); await g.goto(new URL('../dist/index.html', import.meta.url).href); await g.waitForFunction(() => window.debug?.p); return g; };
/** A bare field of grass, with walls where asked, and the player at 5, 5 */
const field = (g, walls = []) => g.evaluate(walls => { const { p, m } = window.debug, t = p.tilesets[0]; delete t.sides; t.solid = [1]; m.events = []; delete m.wild; for (const l of ['ground', 'detail', 'object', 'above']) m[l].fill(l === 'ground' ? 65537 : 0); for (const [x, y] of walls) m.ground[y * m.w + x] = 65538; Object.assign(p.hero, { map: m.id, x: 5, y: 5, dir: 'down' }); }, walls);
let g = await open({ viewport: { width: 1280, height: 800 } }); const shot = n => g.screenshot({ path: `/tmp/shots/eight-${n}.png` });
const play = async () => { await g.click('#play'); if (await g.locator('#titles').isVisible()) await g.click('#titles >> text=New game'); await g.waitForFunction(() => window.game?.party); };
const at = () => g.evaluate(() => [window.game.hero.x, window.game.hero.y].join()), rest = () => g.waitForFunction(() => !window.game.hero.moving && !window.game.held.length);
const put = (x, y) => g.evaluate(([x, y]) => { const G = window.game; G.held = []; Object.assign(G.hero, { x, y, t: 0, moving: false, dir: 'down' }); }, [x, y]);
/** Holds keys until so many steps have begun, letting go of them one after the other as fingers do */
const walk = async (keys, steps = 1, gap = 20) => {
  await g.evaluate(() => { const G = window.game; window.begun = 0; let was = false; clearInterval(window.look); const f = G.move; delete G.move; G.move = function (a, dt, s) { const r = Object.getPrototypeOf(this).move.call(this, a, dt, s); if (a === this.hero && r) window.begun++; return r; }; });
  for (const k of keys) { await g.keyboard.down(k); await g.waitForTimeout(gap); }
  await g.waitForFunction(n => window.begun >= n && window.game.hero.t > .1 || window.begun > n || !n, steps - 1); if (!steps) await g.waitForTimeout(250);
  for (const k of keys) { await g.keyboard.up(k); await g.waitForTimeout(gap); } await rest(); await g.waitForTimeout(100); return at();
};

// ---- Off: two keys still mean the last one
await field(g); await play(); assert.equal(await walk(['ArrowUp', 'ArrowRight'], 0), await at()); { const [x, y] = (await at()).split(',').map(Number); assert.ok(x === 5 || y === 5 || x - 5 + 5 - y >= 1); assert.equal(await g.evaluate(() => window.game.hero.way.filter(Boolean).length), 1); } await g.click('#stop');

// ---- The tick, with undo, a file, and the sheet
await g.click('#project'); await g.locator('#eight').scrollIntoViewIfNeeded(); assert.equal(await g.isChecked('#eight'), false); await g.check('#eight'); await shot('sheet'); await g.click('.sheet >> text=Done >> nth=-1'); assert.equal(await g.evaluate(() => window.debug.p.eight), true);
await g.click('#undo'); assert.equal(await g.evaluate(() => window.debug.p.eight), undefined); await g.click('#redo'); assert.equal(await g.evaluate(() => window.debug.p.eight), true);
{ const [file] = await Promise.all([g.waitForEvent('download'), g.keyboard.press('Control+s')]); await file.saveAs('/tmp/shots/eight.json'); await g.evaluate(() => { delete window.debug.p.eight; }); await g.setInputFiles('#open', '/tmp/shots/eight.json'); await g.waitForFunction(() => window.debug.p.eight === true); }

// ---- Keys, on open ground
await field(g, [[10, 9], [11, 10], [15, 4], [16, 4], [17, 4], [18, 4], [20, 9]]); await play();
for (const [keys, to] of [[['ArrowUp', 'ArrowRight'], '6,4'], [['ArrowLeft', 'ArrowUp'], '4,4'], [['s', 'a'], '4,6'], [['ArrowDown', 'ArrowRight'], '6,6'], [['ArrowUp'], '5,4'], [['ArrowLeft'], '4,5']]) { await put(5, 5); assert.equal(await walk(keys), to, keys.join()); }
await put(5, 5); assert.equal(await walk(['ArrowDown', 'ArrowRight'], 3), '8,8', 'no odd step at the start or the end'); assert.ok(['right', 'down'].includes(await g.evaluate(() => window.game.hero.dir)));
await put(5, 5); await g.keyboard.press('ArrowUp'); await rest(); await g.waitForTimeout(300); assert.equal(await at(), '5,4', 'the quickest tap is still a step');
// The same pace: a diagonal takes 1.41 times as long
const secs = await g.evaluate(() => { const G = window.game, time = way => { const a = { ...G.hero, way, moving: true, t: 0 }; let n = 0; while (!G.move(a, .001, 5)) n++; return n; }; return time([1, 1]) / time([1, 0]); }); assert.ok(Math.abs(secs - Math.SQRT2) < .02, String(secs)); console.log('keys work');

// ---- Walls: two that touch at a corner stay shut, one corner is walked around, and a long wall is slid along
await put(10, 10); await g.evaluate(() => { const G = window.game; window.tries = G.slant(G.hero, 'up', 'right'); }); assert.equal(await g.evaluate(() => window.tries), false);
await put(15, 5); assert.equal(await walk(['ArrowUp', 'ArrowRight'], 3), '18,5', 'slides along'); await put(19, 10); const [cx, cy] = (await walk(['ArrowUp', 'ArrowRight'])).split(',').map(Number); assert.equal(cx - 19 + 10 - cy, 1, 'around a corner in one straight step');
// Closed sides of tiles hold on diagonals, from either square
const slant = (x, y, d, e) => g.evaluate(([x, y, d, e]) => { const G = window.game, a = G.hero; Object.assign(a, { x, y, t: 0, moving: false }); const ok = G.slant(a, d, e); a.moving = false; return ok; }, [x, y, d, e]);
const sides = s => g.evaluate(s => { const G = window.game; G.flags.get(1).sides = new Map(s ? [[1, s]] : []); G.flags.get(1).solid = new Set(s ? [] : [1]); }, s);
await sides(2); assert.equal(await slant(20, 9, 'up', 'right'), false, 'out by the closed right side'); assert.equal(await slant(20, 9, 'up', 'left'), true); assert.equal(await slant(20, 10, 'up', 'right'), false, 'past it'); await sides(32); assert.equal(await slant(21, 10, 'up', 'left'), false, 'in by it'); assert.equal(await slant(19, 10, 'up', 'right'), true); await sides(0);
await g.evaluate(() => { window.game.ghost = true; }); assert.equal(await slant(10, 10, 'up', 'right'), true); assert.equal(await slant(0, 0, 'up', 'left'), false, 'not off the map'); await g.evaluate(() => { window.game.ghost = false; }); console.log('walls hold');

// ---- A stick
const lean = (x, y) => g.evaluate(([x, y]) => { window.pad = { id: 'Xbox', mapping: 'standard', connected: true, axes: [x, y, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; }, [x, y]), held = () => g.evaluate(() => [...window.game.held].sort().join());
await put(5, 5); for (const [x, y, want] of [[.7, -.7, 'right,up'], [1, 0, 'right'], [1, .1, 'right'], [.7, .7, 'down,right'], [-1, 0, 'left'], [-.7, -.7, 'left,up'], [0, -1, 'up'], [0, 0, '']]) { await lean(x, y); await g.waitForTimeout(60); assert.equal(await held(), want, `${x} ${y}`); }
await rest(); await g.keyboard.press('Escape'); await g.waitForTimeout(80); assert.equal(await g.evaluate(() => window.game.slants), false, 'menus stay at four'); await g.keyboard.press('Escape'); await g.evaluate(() => { window.pad = null; }); await g.click('#stop'); console.log('stick works');

// ---- The Walk step, and stepping onto something from a corner
await g.evaluate(() => { const { m } = window.debug; m.events = [{ id: 1, name: 'Ann', look: 1, x: 12, y: 15, dir: 'down', wander: false, trigger: 'act', when: [], steps: [{ do: 'walk', who: 'this', path: 'eqzc' }, { do: 'walk', who: 'this', path: 'e' }, { do: 'walk', who: 'player', path: 'z' }] }, { id: 2, name: 'Plate', look: -1, x: 6, y: 4, dir: 'down', wander: false, trigger: 'touch', when: [], steps: [{ do: 'switch', name: 'Stepped', on: 'on' }] }]; });
await play(); assert.equal(await walk(['ArrowUp', 'ArrowRight']), '6,4'); assert.equal(await g.evaluate(() => window.game.switches.get('Stepped')), true);
await g.evaluate(() => { const G = window.game; G.begin(G.people[0]); }); await g.waitForFunction(() => !window.game.now); assert.deepEqual(await g.evaluate(() => [window.game.people[0].x, window.game.people[0].y]), [13, 14]); assert.equal(await at(), '5,5'); await g.click('#stop');
await g.click('[data-t=people]'); const spot = await g.evaluate(() => { const d = window.debug; d.cam.x = d.cam.y = 0; const c = document.getElementById('map').getBoundingClientRect(), k = devicePixelRatio; return [c.left + 12.5 * d.cell / k, c.top + 15.5 * d.cell / k]; }); await g.mouse.click(...spot); await g.locator('.arrows').first().scrollIntoViewIfNeeded(); await shot('step'); assert.equal(await g.locator('.path').first().textContent(), '↗↖↙↘'); await g.locator('.arrows').first().getByRole('button', { name: 'Down and left' }).click(); assert.equal(await g.evaluate(() => window.debug.m.events[0].steps[0].path), 'eqzcz'); console.log('steps work');

// ---- On a phone: the corners of the direction buttons, only when it is on
g = await open({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }); await field(g); await play(); assert.equal(await g.locator('#pad [data-d="up left"]').isVisible(), false); await g.click('#stop'); await g.evaluate(() => { window.debug.p.eight = true; }); await play(); assert.equal(await g.locator('#pad [data-d="up left"]').isVisible(), true);
const box = await g.locator('#pad').boundingBox(), cdp = await g.context().newCDPSession(g), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + x, y: box.y + y }] });
await touch('touchStart', 140, 28); await g.waitForTimeout(60); assert.equal(await held(), 'right,up'); await shot('phone'); await touch('touchMove', 150, 84); await g.waitForTimeout(40); assert.equal(await held(), 'right'); await touch('touchMove', 28, 140); await g.waitForTimeout(40); assert.equal(await held(), 'down,left'); await touch('touchEnd'); await g.waitForTimeout(30); assert.equal(await held(), ''); assert.equal(await g.locator('#pad .on').count(), 0);
await b.close(); assert.deepEqual(errors, []); console.log('eight ok');
