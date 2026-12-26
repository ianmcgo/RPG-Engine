// Settings in the in-game menu: loudness, full screen, changed keys, and a stand-in controller through the whole game.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const page = async (o, url) => { const g = await (await b.newContext(o)).newPage(); g.on('pageerror', e => { errors.push(e.stack); console.log(e.stack); }); await g.addInitScript(() => { window.pad = null; navigator.getGamepads = () => [window.pad]; }); await g.goto(url); return g; };
const open = async o => { const g = await page(o, new URL('../dist/index.html', import.meta.url).href); await g.waitForFunction(() => window.debug?.p); return g; };
let g = await open({ viewport: { width: 1280, height: 800 } });
const shot = n => g.screenshot({ path: `/tmp/shots/set-${n}.png` }), key = async (...k) => { for (const q of k) { await g.keyboard.press(q); await g.waitForTimeout(40); } };
const focus = () => g.evaluate(() => document.activeElement.dataset.k ?? document.activeElement.textContent), visible = () => g.locator('#menu').isVisible(), at = () => g.evaluate(() => [window.game.where.x, window.game.where.y]);
const plug = (id = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', mapping = 'standard') => g.evaluate(([id, mapping]) => { window.pad = { id, mapping, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; dispatchEvent(new Event('gamepadconnected')); }, [id, mapping]);
const hold = (i, on) => g.evaluate(([i, on]) => { window.pad.buttons[i] = { pressed: on, value: +on }; }, [i, on]), press = async (...n) => { for (const i of n) { await hold(i, true); await g.waitForTimeout(60); await hold(i, false); await g.waitForTimeout(60); } }, lean = (x, y) => g.evaluate(([x, y]) => { window.pad.axes = [x, y, 0, 0]; }, [x, y]);
const settings = async () => { await g.click('#menu [data-k=tab-settings]'); }, line = a => g.locator(`#menu [data-k="c-${a}"]`);
const A = 0, B = 1, X = 2, START = 9, UP = 12, DOWN = 13, RIGHT = 15;

// ---- Loudness, by keys alone, and the button at the top agrees
await g.click('#play'); await g.waitForTimeout(200); await key('Escape'); for (let i = 0; i < 9 && await focus() !== 'tab-settings'; i++) await key('ArrowDown'); await key('Enter'); assert.equal(await focus(), 'music-1'); await shot('page');
await key('Enter', 'Enter'); assert.equal(await g.locator('#menu .loud >> nth=0 >> .level .on').count(), 5); await key('ArrowRight', 'Enter'); assert.equal(await focus(), 'music1'); for (let i = 0; i < 8; i++) await key('Enter'); assert.equal(await g.evaluate(() => JSON.parse(localStorage.getItem('tile-rpg-maker-volume')).music), 10);
await key('Escape', 'Escape'); assert.equal(await visible(), false); await g.click('#volBtn'); assert.equal(await g.locator('#volume input').first().inputValue(), '10'); await g.click('#volBtn'); await g.evaluate(() => document.activeElement.blur());

// ---- Full screen
await key('x'); await settings(); await g.click('#menu [data-k=full]'); await g.waitForFunction(() => document.fullscreenElement); await g.waitForFunction(() => /On/.test(document.querySelector('#menu [data-k=full]').textContent)); await g.click('#menu [data-k=full]'); await g.waitForFunction(() => !document.fullscreenElement); console.log('full screen goes on and off');

// ---- Changing keys: the new one works, the old one does not, and a key that was in use is swapped
const walks = async k => { const [x, y] = await at(); await g.keyboard.down(k); await g.waitForTimeout(260); await g.keyboard.up(k); await g.waitForTimeout(300); const [u, v] = await at(); return [Math.sign(u - x), Math.sign(v - y)].join(); };
await g.keyboard.press('Escape'); await g.keyboard.press('Escape'); await g.waitForTimeout(50); assert.equal(await visible(), false); await g.evaluate(() => window.game.go(1, 13, 14, 'down')); await g.waitForTimeout(300);
assert.equal(await walks('a'), '-1,0'); assert.equal(await walks('d'), '1,0');
await key('x'); await settings(); await line('left').click(); assert.match(await line('left').textContent(), /Press a key/); await shot('ask'); await key('j'); assert.match(await line('left').textContent(), /J$/); assert.equal(await focus(), 'c-left');
await line('right').click(); await key('Escape'); assert.match(await line('right').textContent(), /D$/, 'Escape changes nothing'); assert.equal(await visible(), true);
await line('right').click(); await key('ArrowUp'); assert.match(await line('right').textContent(), /Press/, 'arrows cannot be given away'); await key('Escape');
await line('ok').click(); await key('x'); assert.match(await line('ok').textContent(), /X$/); assert.match(await line('menu').textContent(), /Space$/, 'swapped');
await line('up').click(); await g.click('#menu h3 >> nth=0'); assert.doesNotMatch(await line('up').textContent(), /Press/, 'a click elsewhere gives up');
await key('Space'); if (await visible()) await key('Space'); assert.equal(await visible(), false, 'Space is back now');
assert.equal(await walks('a'), '0,0'); assert.equal(await walks('j'), '-1,0'); assert.equal(await walks('ArrowRight'), '1,0');
await key('x'); assert.equal(await visible(), false); await key('z'); assert.equal(await visible(), false, 'Z is free now'); await key('Space'); assert.equal(await visible(), true); await settings();
await g.click('#menu [data-k=reset]'); assert.match(await line('left').textContent(), /A$/); assert.equal(await g.locator('#menu [data-k=reset]').count(), 0); await key('Escape', 'Escape'); console.log('keys can be changed');
await g.click('#stop');

// ---- A plugin's button gets a line, a key and a controller button
await g.evaluate(async () => { const { p, builtin, use } = window.debug, r = builtin.find(q => q.meta.name === 'Run'); p.plugins.push({ id: 1, code: r.code, on: true, asked: r.from, values: {}, meta: r.meta }); await use(p); });
await g.click('#play'); await g.waitForFunction(() => window.game.keys.length); await plug(); await g.waitForTimeout(60);
const running = () => g.evaluate(() => Object.values(window.game.heldButtons).some(Boolean));
await g.keyboard.down('r'); assert.equal(await running(), true); await g.keyboard.up('r'); assert.equal(await running(), false);
await key('x'); await settings(); await line('b:r').click(); await g.keyboard.press('ShiftLeft'); assert.match(await line('b:r').textContent(), /Left Shift/); await line('b:r').scrollIntoViewIfNeeded(); await shot('pad-page');
await key('Escape', 'Escape'); await g.keyboard.down('Shift'); assert.equal(await running(), true); await g.keyboard.up('Shift'); assert.equal(await running(), false); await g.keyboard.down('r'); assert.equal(await running(), false); await g.keyboard.up('r');
await hold(X, true); await g.waitForTimeout(60); assert.equal(await running(), true); await hold(X, false); await g.waitForTimeout(60); assert.equal(await running(), false); console.log('plugin buttons too');

// ---- The controller: walking, the menu, changing a button with nothing else
await g.evaluate(() => window.game.go(1, 13, 14, 'down')); await g.waitForTimeout(300); let was = await at(); await lean(-.9, .2); await g.waitForTimeout(600); await lean(0, 0); await g.waitForTimeout(300); let now = await at(); assert.ok(now[0] < was[0]); assert.equal(now[1], was[1]);
was = now; await hold(RIGHT, true); await g.waitForTimeout(260); await hold(RIGHT, false); await g.waitForTimeout(300); assert.ok((await at())[0] > was[0]);
await press(START); assert.equal(await visible(), true); for (let i = 0; i < 9 && await focus() !== 'tab-settings'; i++) await press(DOWN); await press(A); assert.equal(await focus(), 'music-1'); await press(A);
for (let i = 0; i < 14 && await focus() !== 'c-ok'; i++) await press(DOWN); assert.equal(await focus(), 'c-ok'); await press(A); assert.match(await line('ok').textContent(), /Press a key or button/); await press(B); assert.match(await line('ok').textContent(), /B$/); assert.match(await line('menu').textContent(), /AMenu$/, 'swapped, and Start still opens the menu');
await press(B); assert.match(await line('ok').textContent(), /Press/); await press(A); assert.match(await line('ok').textContent(), /A$/); assert.match(await line('menu').textContent(), /BMenu$/); await press(START, START); assert.equal(await visible(), false);
// Holding a direction in the menu goes on by itself
await press(START); await hold(DOWN, true); await g.waitForTimeout(640); await hold(DOWN, false); assert.notEqual(await focus(), 'tab-items'); await press(B); if (await visible()) await press(B); assert.equal(await visible(), false);
// Talking, choosing and fighting
await g.evaluate(() => window.game.trial({ id: 99, name: 'T', look: -1, x: 0, y: 0, dir: 'down', wander: false, trigger: 'act', when: [], steps: [{ do: 'say', who: '', text: 'Hi' }] })); await g.waitForFunction(() => window.game.where.talking); await g.waitForTimeout(200); await press(A); await press(A); await g.waitForFunction(() => !window.game.where.talking);
await press(START); await g.evaluate(() => { window.pad = null; }); await settings(); await g.waitForTimeout(60); assert.doesNotMatch(await g.locator('#menu .body').textContent(), /connected/); await g.click('#menu >> text=Close');
// One that the browser does not know: buttons by number, the D-pad as an axis
await plug('Generic USB Joystick', ''); was = await at(); await g.evaluate(() => { window.pad.axes = [0, 0, 0, 0, 0, 0, 0, 0, 0, 5 / 7]; }); await g.waitForTimeout(300); await g.evaluate(() => { window.pad.axes[9] = 1.2857; }); await g.waitForTimeout(300); assert.ok((await at())[0] < was[0]); await press(START); await settings(); assert.match(await line('ok').textContent(), /Button 1$/);
await plug('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'); await press(DOWN); await g.waitForTimeout(60); assert.match(await line('ok').textContent(), /Cross$/); console.log('controllers work');

// ---- On a phone: everything fits, and the buttons on the screen make way for a controller
g = await open({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
await g.click('#play'); await g.waitForTimeout(200); await g.tap('#menuBtn'); await shot('phone-items'); await g.tap('#menu [data-k=tab-settings]'); await shot('phone'); await g.tap('#menu [data-k=sound1]');
await plug(); await press(DOWN); await line('menu').scrollIntoViewIfNeeded(); await shot('phone-pad'); assert.equal(await g.evaluate(() => { const q = document.querySelector('#menu .body'); return q.scrollWidth <= q.clientWidth && document.documentElement.scrollWidth <= 390; }), true);
await press(B); if (await visible()) await press(B); assert.equal(await g.locator('#pad').isVisible(), false); await g.touchscreen.tap(200, 300); assert.equal(await g.locator('#pad').isVisible(), true); console.log('phone ok');

// ---- A shared game starts and plays with nothing but a controller
await g.click('#stop'); await g.click('#project'); await g.click('text=Make a game to share'); const [d] = await Promise.all([g.waitForEvent('download'), g.click('text=Save the game')]); await d.saveAs('/tmp/shots/pad-game.html');
g = await page({ viewport: { width: 1280, height: 800 } }, 'file:///tmp/shots/pad-game.html'); await g.waitForSelector('#start:not([disabled])'); await plug(); await press(A); await g.waitForSelector('#titles button'); await press(A); await g.waitForFunction(() => document.querySelector('#titles').hidden); await g.waitForTimeout(200); await press(START); assert.equal(await visible(), true); await settings(); await shot('shared'); console.log('shared game ok');
assert.deepEqual(errors, []); await b.close(); console.log('settings ok');
