// Leaving out parts of the in-game menu, and where the player can save: anywhere, on some maps, from events, or never.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const open = async o => { const g = await (await b.newContext(o)).newPage(); g.setDefaultTimeout(8000); g.on('pageerror', e => { errors.push(e.stack); console.log(e.stack); }); await g.goto(new URL('../dist/index.html', import.meta.url).href); await g.waitForFunction(() => window.debug?.p); return g; };
let g = await open({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const shot = n => g.screenshot({ path: `/tmp/shots/r-${n}.png` }), key = async (...k) => { for (const q of k) { await g.keyboard.press(q); await g.waitForTimeout(30); } }, focus = () => g.evaluate(() => document.activeElement.textContent);
const cmds = () => g.locator('#menu .cmds button').allTextContents(), side = () => g.locator('#menu .side'), rules = () => g.evaluate(() => window.debug.p.menu), menu = () => g.click('#menuBtn'), shut = () => g.click('#menu .cmds >> text=Close');
const sheet = async () => { await g.click('#project'); await g.click('text=Edit menu and saving'); }, done = async () => { await g.click('.sheet .go >> text=Done'); await g.click('.sheet .go >> text=Done'); };
const set = r => g.evaluate(r => { const { p } = window.debug; Object.assign(p.menu, { hide: [], save: 'any' }, r.menu); for (const m of p.maps) { if (r.maps?.includes(m.id)) m.saves = true; else delete m.saves; } }, r);
const run = (...steps) => g.evaluate(steps => window.game.trial({ id: -1, name: 'T', look: -1, x: 0, y: 0, dir: 'down', wander: false, trigger: 'act', when: [], steps }), steps);

// ---- As before when nothing is changed
await g.click('#play'); await menu(); assert.deepEqual(await cmds(), ['Items', 'Equip', 'Status', 'Save', 'Settings', 'Close']); await shot('p-full'); await shut(); await g.click('#stop');

// ---- The editor, on a phone
await sheet(); await shot('p-sheet'); for (const k of ['equip', 'status', 'mp', 'time']) await g.uncheck(`#show-${k}`); assert.deepEqual((await rules()).hide, ['equip', 'status', 'mp', 'time']); assert.match(await g.locator('.sheet').textContent(), /nothing can be put on or taken off/);
await g.selectOption('#msave', 'maps'); assert.match(await g.locator('.sheet .bad').textContent(), /No map is ticked/); await g.check('#save-3'); assert.equal(await g.locator('.sheet .bad').count(), 0); await g.locator('#msave').scrollIntoViewIfNeeded(); await shot('p-maps'); assert.equal(await g.evaluate(() => document.documentElement.scrollWidth), 390);
await done(); assert.deepEqual(await g.evaluate(() => window.debug.p.maps.filter(m => m.saves).map(m => m.id)), [3]);
await g.click('#undo'); assert.equal(await g.evaluate(() => window.debug.p.maps.some(m => m.saves)), false); await g.click('#redo'); assert.equal(await g.evaluate(() => window.debug.p.maps.find(m => m.id === 3).saves), true);
await g.click('#project'); await g.locator('.maps .answer:has-text("Mossford") button').last().click(); assert.equal(await g.isChecked('#msaves'), false); await shot('p-map'); await g.click('.sheet .go >> text=Done');

// ---- Only on some maps
await g.click('#play'); await menu(); assert.deepEqual(await cmds(), ['Items', 'Save', 'Settings', 'Close']); let t = await side().textContent(); assert.match(t, /HeroLevel 1HP30\/30.*Place/); assert.doesNotMatch(t, /MP|Time/); await shot('p-less');
await g.click('#menu .row:has-text("Hand axe")'); assert.equal(await g.locator('#menu .act').count(), 0, 'no Equip, so nothing to wear'); await g.click('#menu [data-k=tab-save]'); assert.match(await g.locator('#menu .body').textContent(), /You can’t save here/); assert.equal(await g.locator('#menu .slot button').count(), 0); await shot('p-nosave'); await shut();
await g.evaluate(() => window.game.go(3, 6, 5, 'up')); await menu(); await g.click('#menu [data-k=tab-save]'); await g.click('#menu [data-k=s0]'); await g.waitForSelector('#menu .slot >> text=/level 1/'); await shut();
await g.evaluate(() => window.game.go(1, 13, 13, 'up')); await menu(); await g.click('#menu [data-k=tab-save]'); assert.deepEqual(await g.locator('#menu .slot button').allTextContents(), ['Load']); await g.click('#menu .slot >> text=Load'); await g.waitForFunction(() => window.game.where.map === 3); await g.click('#stop'); console.log('some maps');

// ---- The side panel, whole and in parts
g = await open({ viewport: { width: 1280, height: 800 } }); await set({ menu: { hide: ['panel'] } }); await g.click('#play'); await key('Escape'); assert.equal(await side().isVisible(), false); await shot('nopanel'); await key('Escape'); await g.click('#stop');
await set({ menu: { hide: ['who', 'level', 'hp', 'mp', 'money', 'place', 'time'] } }); await g.click('#play'); await key('Escape'); assert.equal(await side().isVisible(), false); await key('Escape'); await g.click('#stop');
await set({ menu: { hide: ['who', 'level', 'hp', 'mp'] } }); await g.click('#play'); await key('Escape'); assert.equal(await side().textContent(), 'Coins0PlaceMossfordTime0:00'); await shot('place'); await key('Escape'); await g.click('#stop');
await set({ menu: { hide: ['level', 'mp', 'place'] } }); await g.click('#play'); await g.evaluate(() => window.game.company(1, true)); await key('Escape'); t = await side().textContent(); assert.match(t, /HeroHP.*WrenHP/); assert.doesNotMatch(t, /Lv|MP|Place/); await shot('two'); await key('Escape'); await g.click('#stop');
// Everything gone still leaves a way out
await set({ menu: { hide: ['items', 'equip', 'status', 'party', 'settings', 'panel'], save: 'none' } }); await g.click('#play'); await key('Escape'); assert.deepEqual(await cmds(), ['Quit', 'Close']); await shot('bare'); await key('ArrowRight'); assert.match(await focus(), /Back to the title/); await key('Enter'); assert.match(await focus(), /not saved is lost/); await key('Enter'); await g.waitForSelector('#titles button'); await g.click('#stop'); console.log('panel and pages');

// ---- Only from events
await set({ menu: { save: 'events' } }); await g.click('#play'); await key('Escape'); assert.deepEqual(await cmds(), ['Items', 'Equip', 'Status', 'Quit', 'Settings', 'Close']); await key('Escape');
await run({ do: 'save' }, { do: 'switch', name: 'after', on: 'on' }); await g.waitForSelector('#menu [data-k=s0]:focus'); assert.deepEqual(await cmds(), ['Save', 'Close']); await shot('event'); const at = await g.evaluate(() => window.game.time); await key('Enter'); await g.waitForSelector('#menu .slot >> text=/Mossford, level 1/'); assert.equal(await g.evaluate(() => window.game.time), at, 'the world waits');
await key('Escape'); assert.equal(await g.evaluate(() => window.game.getSwitch('after')), false); await key('Escape'); await g.waitForFunction(() => window.game.getSwitch('after') && window.game.calm); assert.equal(await g.locator('#menu').isVisible(), false);
await key('Escape'); assert.deepEqual(await cmds(), ['Items', 'Equip', 'Status', 'Quit', 'Settings', 'Close'], 'the whole menu again'); await key('Escape');
// Loading from there, and stopping while it is open
await run({ do: 'save' }); await g.click('#menu .slot >> text=Load'); await g.waitForFunction(() => !window.game.getSwitch('after') && window.game.calm); await run({ do: 'save' }); await g.waitForSelector('#menu .slot'); await g.evaluate(() => document.getElementById('stop').click()); assert.equal(await g.locator('#menu').isVisible(), false);
// A save point from the editor
await g.click('[data-t=people]'); const spot = await g.evaluate(() => { const d = window.debug, c = document.getElementById('map').getBoundingClientRect(), k = devicePixelRatio; return [c.left + (15.5 * d.cell - d.cam.x) / k, c.top + (14.5 * d.cell - d.cam.y) / k]; }); await g.mouse.click(...spot); await g.click('.kinds >> text=Save point'); assert.match(await g.locator('[data-do=save]').textContent(), /last step/); await shot('point');
await g.click('#project'); await g.click('text=Edit menu and saving'); assert.match(await g.locator('.sheet').textContent(), /1 step opens the save screen/); await done();
await g.click('#play'); await g.evaluate(() => { window.game.go(1, 15, 15, 'up'); window.game.act(); }); await g.waitForSelector('#menu [data-k=s1]'); await shot('used'); await key('Escape', 'Escape'); await g.click('#stop'); console.log('events');

// ---- Never: the step is skipped and the title has no Continue
await set({ menu: { save: 'none' } }); await g.click('#play'); await run({ do: 'save' }, { do: 'switch', name: 'after', on: 'on' }); await g.waitForFunction(() => window.game.getSwitch('after')); assert.equal(await g.locator('#menu').isVisible(), false); await g.click('#stop');
const titles = async () => { await g.click('#project'); await g.click('text=Edit title screen'); await g.click('text=See it'); await g.waitForSelector('#titles button'); const all = await g.locator('#titles button').allTextContents(); await g.click('#stop'); await g.evaluate(() => document.getElementById('dlg').close()); return all; };
assert.deepEqual(await titles(), ['New game']); await set({ menu: { save: 'any' } }); assert.match((await titles())[0], /^Continue/); console.log('never');

// ---- Kept in files; old files keep everything, and nonsense is ignored
const file = async d => { await g.setInputFiles('#open', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(d)) }); await g.waitForFunction(n => window.debug.p.name === n, d.name); return g.evaluate(() => ({ menu: window.debug.p.menu, saves: window.debug.p.maps.map(m => m.saves ?? false) })); };
const old = JSON.parse(fs.readFileSync(new URL('v2.json', import.meta.url), 'utf8')); let r = await file({ ...old, name: 'Old' }); assert.deepEqual(r.menu, { hide: [], save: 'any' }); assert.ok(r.saves.every(s => !s));
r = await file({ ...old, name: 'New', version: 3, menu: { hide: ['time', 'equip', 'nonsense'], save: 'maps' }, maps: old.maps.map(m => ({ ...m, saves: true })) }); assert.deepEqual(r.menu, { hide: ['equip', 'time'], save: 'maps' }); assert.ok(r.saves.every(s => s)); r = await file({ ...old, name: 'Odd', menu: { hide: 'x', save: 'later' } }); assert.deepEqual(r.menu, { hide: [], save: 'any' });
assert.deepEqual(errors, []); await b.close(); console.log('rules ok');
