// The panel and the tools: resizing, moving to another side, locking, and what the browser remembers.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const ready = async g => { await g.waitForFunction(() => window.debug?.p); await g.waitForTimeout(300); };
const open = async (o, before) => { const g = await (await b.newContext(o)).newPage(); g.setDefaultTimeout(5000); g.on('pageerror', e => errors.push(e.stack)); if (before) await g.addInitScript(before); await g.goto('file://' + process.cwd() + '/dist/index.html'); await ready(g); return g; };
const box = (g, s) => g.locator(s).boundingBox();
const near = (a, z, why) => assert(Math.abs(a - z) <= 2, `${why}: ${a}, not ${z}`);
/** Nothing overlaps or hangs off the page. */
const whole = async g => { const v = g.viewportSize(), all = await Promise.all(['header', '#tools', '#stage', '#side'].map(s => box(g, s))); near(all.reduce((n, r) => n + r.width * r.height, 0), v.width * v.height, 'the parts fill the page'); for (const r of all) assert(r.x >= -.5 && r.y >= -.5 && r.x + r.width <= v.width + .5 && r.y + r.height <= v.height + .5); };
const drag = async (g, from, to) => { await g.mouse.move(...from); await g.mouse.down(); await g.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 3 }); await g.mouse.move(...to, { steps: 3 }); await g.mouse.up(); await g.waitForTimeout(60); };
const mid = r => [r.x + r.width / 2, r.y + r.height / 2];

const g = await open({ viewport: { width: 1280, height: 800 } });
near((await box(g, '#side')).width, 380, 'usual width'); await whole(g);
// Resize by the edge, stop at both ends, with the keyboard, and Escape to call it off.
const by = async dx => { const [x, y] = mid(await box(g, '#grip')); await drag(g, [x, y], [x + dx, y]); };
await by(-150); near((await box(g, '#side')).width, 530, 'dragged wider'); await whole(g);
await by(900); near((await box(g, '#side')).width, 240, 'smallest'); await by(-1200); near((await box(g, '#stage')).width, 240, 'the map keeps some room');
await g.focus('#grip'); await g.keyboard.press('Home'); await g.keyboard.press('ArrowLeft'); near((await box(g, '#side')).width, 260, 'arrow keys');
{ const [x, y] = mid(await box(g, '#grip')); await g.mouse.move(x, y); await g.mouse.down(); await g.mouse.move(x - 200, y); await g.keyboard.press('Escape'); await g.mouse.move(x - 250, y); await g.mouse.up(); near((await box(g, '#side')).width, 260, 'Escape'); }
await g.reload(); await ready(g); near((await box(g, '#side')).width, 260, 'kept after a reload');
await g.locator('#grip').dblclick(); near((await box(g, '#side')).width, 380, 'double-click');
// An event has its own width.
await g.click('[data-t=people]'); const hero = await g.evaluate(() => { const d = window.debug, r = document.getElementById('map').getBoundingClientRect(), k = devicePixelRatio, h = d.p.hero; return [r.left + ((h.x + .5) * d.cell - d.cam.x) / k, r.top + ((h.y + .5) * d.cell - d.cam.y) / k]; });
await g.mouse.click(...hero); await g.waitForTimeout(100); near((await box(g, '#side')).width, 440, 'event width'); assert.equal(await g.textContent('#sideName'), 'Events'); await g.click('[data-t=paint]'); near((await box(g, '#side')).width, 380, 'back to tiles');
// Drag the name to each side.
const name = async to => drag(g, mid(await box(g, '#sideName')), to);
await name([30, 420]); let s = await box(g, '#side'); assert.equal(s.x, 0); near(s.width, 380, 'left'); await whole(g); await by(100); near((await box(g, '#side')).width, 480, 'grows to the right');
await name([700, 790]); s = await box(g, '#side'); near(s.y + s.height, 800, 'bottom'); near(s.width, 1280, 'full width'); await whole(g); await g.screenshot({ path: '/tmp/shots/panels-bottom.png' });
await name([700, 70]); s = await box(g, '#side'); assert(s.y < 80 && s.width === 1280, 'top'); await whole(g);
{ const [x, y] = mid(await box(g, '#sideName')); await g.mouse.move(x, y); await g.mouse.down(); await g.mouse.move(1200, 420, { steps: 4 }); assert(await g.isVisible('#dock')); await g.screenshot({ path: '/tmp/shots/panels-drop.png' }); await g.mouse.up(); assert(!await g.isVisible('#dock')); assert.equal((await box(g, '#side')).x, 800, 'dropped on the right, as wide as before'); }
// Tools to every side, with the panel at every side.
await g.click('#arrange'); await g.screenshot({ path: '/tmp/shots/panels-sheet.png' });
for (const t of ['top', 'right', 'bottom', 'left']) for (const e of ['left', 'top', 'bottom', 'right']) { await g.click(`#at-tools-${t}`); await g.click(`#at-side-${e}`); await whole(g); }
// Locked: nothing moves until it is unlocked.
await g.check('#lockAll'); assert(await g.isDisabled('#at-side-left')); await g.click('dialog .go'); assert(!await g.isVisible('#grip'));
await name([30, 420]); assert.equal((await box(g, '#side')).x, 800, 'locked in place'); await g.screenshot({ path: '/tmp/shots/panels-locked.png' });
await g.reload(); await ready(g); assert(!await g.isVisible('#grip')); assert.equal(await g.getAttribute('#lock', 'aria-label'), 'Unlock panels'); await g.click('#lock'); assert(await g.isVisible('#grip'));
// From Settings, and back to usual. Painting still lands where the mouse is.
await g.click('#settings'); await g.click('text=Move or lock panels'); await g.click('#at-side-left'); await g.click('#at-tools-top'); await g.click('dialog .go');
await g.evaluate(() => window.debug.use(window.debug.blankProject(20, 14))); await g.waitForTimeout(100); await g.click('[data-t=erase]');
const cell = () => g.evaluate(() => window.debug.m.ground[5 * 20 + 7]); assert(await cell()); await g.mouse.click(...await g.evaluate(() => { const d = window.debug, r = document.getElementById('map').getBoundingClientRect(); return [r.left + 7.5 * d.cell - d.cam.x, r.top + 5.5 * d.cell - d.cam.y]; })); assert.equal(await cell(), 0);
await g.click('#arrange'); await g.click('#usualPanels'); await g.click('dialog .go'); assert.equal((await box(g, '#side')).x, 900); assert.equal((await box(g, '#tools')).x, 0);
// A smaller window squeezes the panel, and a bigger one gives the width back.
await by(-300); await g.setViewportSize({ width: 800, height: 600 }); await g.waitForTimeout(100); await whole(g); near((await box(g, '#stage')).width, 240, 'squeezed'); await g.setViewportSize({ width: 1280, height: 800 }); await g.waitForTimeout(100); near((await box(g, '#side')).width, 680, 'given back');

// Phone.
const m = await open({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }), cdp = await m.context().newCDPSession(m);
const swipe = async (from, to) => { const go = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1], id: 1 }] : [] }); await go('touchStart', from); for (let i = 1; i <= 5; i++) await go('touchMove', from.map((v, n) => v + (to[n] - v) * i / 5)); await go('touchEnd'); await m.waitForTimeout(80); };
const pull = async dy => { const [x, y] = mid(await box(m, '#grip')); await swipe([x, y], [x, y + dy]); };
await whole(m); await m.screenshot({ path: '/tmp/shots/panels-phone.png' });
near(await m.evaluate(() => { const d = window.debug; return (d.p.hero.y - 1) * d.cell - d.cam.y; }), (await box(m, '#stage')).height, 'the first map is fitted to the space it really has'); const h = (await box(m, '#side')).height;
await pull(-120); near((await box(m, '#side')).height, h + 120, 'taller on a phone'); await whole(m); await pull(600); near((await box(m, '#side')).height, 130, 'smallest on a phone'); await m.screenshot({ path: '/tmp/shots/panels-phone-small.png' });
await m.tap('#arrange'); assert.equal(await m.locator('#at-side-left').count(), 0); await m.screenshot({ path: '/tmp/shots/panels-phone-sheet.png' }); await m.tap('#at-side-top'); await m.tap('#at-tools-top'); await m.tap('dialog .go'); await whole(m);
await pull(150); near((await box(m, '#side')).height, 280, 'pulled down from the top'); await m.screenshot({ path: '/tmp/shots/panels-phone-top.png' });
await m.tap('#lock'); { const q = await box(m, '#sideBar'); await swipe(mid(q), [180, 600]); } near((await box(m, '#side')).height, 280, 'locked on a phone'); await m.tap('#lock');
await m.tap('#arrange'); await m.tap('#usualPanels'); await m.tap('dialog .go'); near((await box(m, '#side')).height, h, 'usual again');
await m.tap('[data-t=people]'); await m.evaluate(() => document.activeElement?.blur()); const at = await m.evaluate(() => { const d = window.debug, r = document.getElementById('map').getBoundingClientRect(), k = devicePixelRatio, h = d.p.hero; return [r.left + ((h.x + .5) * d.cell - d.cam.x) / k, r.top + ((h.y + .5) * d.cell - d.cam.y) / k]; });
await m.touchscreen.tap(...at); await m.waitForTimeout(150); near((await box(m, '#stage')).height, 222, 'the map above an open event'); await whole(m); await m.screenshot({ path: '/tmp/shots/panels-phone-event.png' });
// Turned on its side it is a wide screen, with a layout of its own.
await m.setViewportSize({ width: 844, height: 390 }); await m.waitForTimeout(150); await whole(m); await m.screenshot({ path: '/tmp/shots/panels-phone-side.png' });

// Nonsense in storage, and storage that is blocked.
const odd = await open({ viewport: { width: 1280, height: 800 } }, () => localStorage.setItem('tile-rpg-maker-panels', '{"locked":"x","wide":{"side":"middle","size":{"tiles-w":"a"}},"narrow":4}')); near((await box(odd, '#side')).width, 380, 'nonsense is ignored');
const shut = await open({ viewport: { width: 1280, height: 800 } }, () => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } })); await shut.click('#lock'); assert(!await shut.isVisible('#grip'));
await b.close(); assert.deepEqual(errors, []); console.log('panels ok');
