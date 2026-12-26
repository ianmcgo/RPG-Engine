// The variable editor: starting values, renaming everywhere, notes, jumping to events, undo, saved games and older files.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const open = async o => { const g = await (await b.newContext(o)).newPage(); g.on('pageerror', e => { errors.push(e.stack); console.log(e.stack); }); await g.goto(new URL('../dist/index.html', import.meta.url).href); await g.waitForFunction(() => window.debug?.p); return g; };
const g = await open({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const shot = n => g.screenshot({ path: `/tmp/shots/v-${n}.png` }), vars = () => g.evaluate(() => window.debug.p.vars), row = n => g.locator(`.varrow:has(b:text-is("${n}"))`);
const list = async () => { await g.click('#project'); await g.click('text=Edit variables'); }, leave = async () => { await g.click('.sheet >> text=Back'); await g.click('.sheet .go >> text=Done'); };

// Names used in events are there without any setup
await list(); await shot('list'); assert.equal(await g.locator('.varrow').count(), 6); assert.match(await row('Found the book').textContent(), /Used in 3 events/);
assert.equal(await g.evaluate(() => document.querySelector('.sheet').scrollWidth <= document.querySelector('.sheet').clientWidth), true);
// Starting values straight from the list, also for one that was not set up
await row('coins').locator('input').fill('50'); await row('Looking for the book').locator('input').check();
assert.equal((await vars()).find(v => v.name === 'coins').start, 50); assert.equal((await vars()).find(v => v.name === 'Looking for the book').start, true);
// New ones, and names that do not work
await g.click('text=New number'); await g.click('text=Add number'); assert.match(await g.locator('.sheet .bad').textContent(), /Give it a name/);
for (const [n, why] of [['coins', /already a number called coins/], ['12', /at least one letter/], ['player', /already the player/]]) { await g.fill('#vname', n); await g.click('text=Add number'); assert.match(await g.locator('.sheet .bad').textContent(), why); }
await shot('new'); await g.fill('#vname', '{keys}'); await g.fill('label:has-text("Starts at") input', '-2.5'); await g.fill('#vabout', 'For the cellar'); await g.click('text=Add number');
assert.deepEqual((await vars()).find(v => v.name === 'keys'), { kind: 'number', name: 'keys', about: 'For the cellar', start: -2.5 });
await g.click('text=New switch'); await g.fill('#vname', 'coins'); await g.check('.sheet .flip'); await g.click('text=Add switch'); assert.equal(await row('coins').count(), 2, 'a switch and a number may share a name');
// Rename: events, conditions and text follow, and a taken name is refused
await row('coins').first().locator('button').click(); await shot('detail'); await g.fill('#vname', 'keys'); await g.click('.sheet >> text=Done'); assert.match(await g.locator('.sheet .bad').textContent(), /already a number/); assert.equal(await g.locator('.sheet >> text=Remove').count(), 0);
await g.fill('#vname', 'gold'); await g.click('.sheet >> text=Done'); const text = await g.evaluate(() => JSON.stringify(window.debug.p.maps.map(m => m.events))); assert.match(text, /You have \{gold\}/); assert.doesNotMatch(text, /"name":"coins"|\{coins\}/); assert.equal((await vars()).find(v => v.name === 'gold').start, 50);
// Jump to an event, on another map
await row('gold').locator('button').click(); await g.click('.sheet .maps button:has-text("Merchant")'); assert.equal(await g.inputValue('#pname'), 'Merchant'); assert.equal(await g.evaluate(() => window.debug.m.name), 'Blue house'); await shot('event');
assert.ok((await g.evaluate(() => [...document.querySelectorAll('#list-number option')].map(o => o.value))).includes('keys'), 'offered while typing in events');
// Undo and redo take the rename with them
await g.click('#undo'); assert.ok((await vars()).some(v => v.name === 'coins' && v.start === 50)); await g.click('#redo'); assert.ok((await vars()).some(v => v.name === 'gold'));
// Remove, for one that nothing uses
await list(); await row('keys').locator('button').click(); await g.click('.sheet >> text=Remove'); assert.equal(await row('keys').count(), 0); await leave();
// The game starts with them
await g.click('#play'); await g.waitForTimeout(150); assert.deepEqual(await g.evaluate(() => [window.game.numbers.get('gold'), window.game.getSwitch('Looking for the book'), window.game.getSwitch('coins'), window.game.money()]), [50, true, true, ['Gold', 50]]);
// A saved game keeps its own values, and learns ones that came later
await g.evaluate(() => { window.game.setNumber('gold', 7); window.game.setSwitch('coins', false); }); await g.tap('#menuBtn'); await g.tap('#menu [data-k=tab-save]'); await g.tap('#menu .slot >> nth=0 >> text=Save'); await g.waitForSelector('#menu .slot:has-text("level 1")'); await g.tap('#menu >> text=Close'); await g.click('#stop');
await list(); await g.click('text=New number'); await g.fill('#vname', 'later'); await g.fill('label:has-text("Starts at") input', '3'); await g.click('text=Add number'); await leave();
await g.click('#play'); await g.tap('#menuBtn'); await g.tap('#menu [data-k=tab-save]'); await g.tap('#menu .slot >> nth=0 >> text=Load'); await g.waitForFunction(() => window.game.numbers.get('gold') === 7); assert.deepEqual(await g.evaluate(() => [window.game.getSwitch('coins'), window.game.numbers.get('later')]), [false, 3]); await g.click('#stop');
// Kept after a reload
await g.waitForTimeout(700); await g.reload(); await g.waitForFunction(() => window.debug?.p); assert.equal((await vars()).find(v => v.name === 'gold').start, 50);
// Plugins: names in their code are listed too
await g.evaluate(() => { const p = window.debug.p; p.plugins = [{ id: 1, code: 'game.setSwitch("night", true); game.addNumber(\'fish\', 1); game.getSwitch(name)', on: false, asked: '', values: {}, meta: { name: 'Sky', about: '', how: '', settings: {}, steps: {}, buttons: {} } }]; });
await list(); await g.fill('input[type=search]', 'NIGHT'); assert.equal(await g.locator('.varrow').count(), 1); assert.match(await row('night').textContent(), /Used in Sky/); await row('night').locator('button').click(); await shot('plugin'); assert.match(await g.locator('.sheet').textContent(), /does not change it there/); await g.click('.sheet >> text=Done'); await leave();
// Files from before there were variables, and odd ones
for (const f of ['v1.json', 'v2.json']) { await g.setInputFiles('#open', { name: f, mimeType: 'application/json', buffer: fs.readFileSync(new URL(f, import.meta.url)) }); await g.waitForFunction(() => window.debug.p.vars.length === 0); await list(); await leave(); }
const odd = { ...JSON.parse(fs.readFileSync(new URL('v2.json', import.meta.url), 'utf8')), vars: [null, { kind: 'number', name: 'a', start: 'x' }, { kind: 'number', name: 'a', start: 4 }, { kind: 'word', name: 'b' }, { kind: 'switch', name: 'c', start: 1 }] };
await g.setInputFiles('#open', { name: 'odd.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(odd)) }); await g.waitForFunction(() => window.debug.p.vars.length === 2); assert.deepEqual((await vars()).map(v => v.start), [0, false]);
// On a computer
const w = await open({ viewport: { width: 1280, height: 800 } }); await w.click('#project'); await w.click('text=Edit variables'); await w.screenshot({ path: '/tmp/shots/v-wide.png' });
assert.deepEqual(errors, []); await b.close(); console.log('variables ok');
