// Changing where equipment can be worn: old files, renaming, adding, ordering, removing with items in it, the game's menu, shops, saves and undo.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const g = await (await b.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })).newPage(); g.setDefaultTimeout(8000); g.on('pageerror', e => { errors.push(e.stack); console.log(e.stack); });
await g.goto(new URL('../dist/index.html', import.meta.url).href); await g.waitForFunction(() => window.debug?.p);
const shot = n => g.screenshot({ path: `/tmp/shots/spots-${n}.png` }), spots = () => g.evaluate(() => window.debug.p.spots), names = async () => (await spots()).map(s => s.name), item = n => g.evaluate(n => window.debug.p.items.find(i => i.name === n), n);
const sheet = async () => { await g.click('#project'); await g.click('text=Edit equipment spots'); }, close = async () => { await g.click('.sheet .go >> text=Done'); await g.click('.sheet .go >> text=Done'); };
const menu = async tab => { await g.click('#menuBtn'); await g.click(`#menu [data-k=tab-${tab}]`); }, equip = () => g.locator('#menu .body .row .num').allTextContents();
const wide = async () => assert.equal(await g.evaluate(() => document.documentElement.scrollWidth), 390);

// ---- The five from before
assert.deepEqual(await spots(), [{ id: 'weapon', name: 'Weapon', kind: 'weapon' }, { id: 'shield', name: 'Shield', kind: 'armor' }, { id: 'head', name: 'Head', kind: 'armor' }, { id: 'body', name: 'Body', kind: 'armor' }, { id: 'extra', name: 'Extra', kind: 'other' }]);
await g.click('#play'); await menu('equip'); assert.deepEqual(await equip(), ['Weapon', 'Shield', 'Head', 'Body', 'Extra']);
// A game saved now is loaded again after the spots have changed
await g.evaluate(() => { const G = window.game; G.self.give(6, 1); G.self.wear('shield', 6); G.self.give(9, 1); G.self.wear('extra', 9); }); await g.click('#menu [data-k=tab-save]'); await g.click('#menu [data-k=s0]'); await g.waitForSelector('#menu >> text=Saved.'); await g.click('#menu .cmds >> text=Close'); await g.click('#stop');

// ---- Rename, add, order
await sheet(); await shot('sheet'); await wide(); await g.fill('#at-head', 'Hat'); await g.click('.sheet >> text=New spot'); await g.keyboard.type('Feet'); assert.deepEqual(await names(), ['Weapon', 'Shield', 'Hat', 'Body', 'Extra', 'Feet']);
await g.click('[aria-label="Move Feet up"]'); assert.deepEqual(await names(), ['Weapon', 'Shield', 'Hat', 'Body', 'Feet', 'Extra']); const feet = (await spots())[4].id; assert.match(feet, /^spot-/);
// An unused one goes at once, a used one asks where its items go
await g.click('.sheet >> text=New spot'); await g.click('[aria-label="Remove New spot"]'); assert.equal((await names()).length, 6);
await g.click('[aria-label="Remove Shield"]'); await shot('remove'); await g.click('text=Keep it'); assert.equal((await names()).length, 6); await g.click('[aria-label="Remove Shield"]'); await g.selectOption('#spotto', 'extra'); await g.click('.sheet .bad >> text=Remove Shield'); assert.deepEqual(await names(), ['Weapon', 'Hat', 'Body', 'Feet', 'Extra']); assert.equal((await item('Wooden shield')).slot, 'extra'); await close();
await g.click('#undo'); assert.deepEqual((await names())[1], 'Shield'); assert.equal((await item('Wooden shield')).slot, 'shield'); await g.click('#redo'); assert.equal((await item('Wooden shield')).slot, 'extra');

// ---- An item goes in a new spot
await g.click('#project'); await g.click('text=Edit items'); await g.click('.item:has-text("Red cap")'); await g.click('.chip >> text=Feet'); await g.locator('.chip >> text=Edit spots').scrollIntoViewIfNeeded(); await shot('item'); await wide(); assert.equal((await item('Red cap')).slot, feet); assert.equal(await g.locator('text=A blow with it can make them').count(), 0);
await g.click('.chip >> text=Edit spots'); await g.locator('.spot:has(#at-' + feet + ') select').selectOption('weapon'); await g.click('.sheet .go'); assert.equal(await g.locator('text=A blow with it can make them').count(), 1); await g.click('.chip >> text=Edit spots'); await g.locator('.spot:has(#at-' + feet + ') select').selectOption('armor'); await g.click('.sheet .go');
await g.click('.sheet .go'); assert.match(await g.locator('.item:has-text("Red cap")').textContent(), /Feet, Defense \+1/); await g.click('.sheet >> text=Back'); await g.click('.sheet .go >> text=Done');

// ---- In the game
await g.click('#play'); await menu('equip'); assert.deepEqual(await equip(), ['Weapon', 'Hat', 'Body', 'Feet', 'Extra']); await g.click(`#menu [data-k=${feet}]`); await shot('choose'); await g.click('#menu .row >> text=Red cap'); assert.equal(await g.evaluate(f => window.game.self.worn[f], feet), 7); await shot('equip'); await g.click('#menu [data-k=tab-status]'); assert.match(await g.locator('#menu .wearing').textContent(), /Red capFeet/); await shot('status'); await wide();
// Saving and loading keeps it on
const kept = await g.evaluate(() => { const G = window.game, s = JSON.parse(JSON.stringify(G.snapshot())); G.self.strip(); const off = { ...G.self.worn }; G.party.unpack(s.self, s.party); return [off, { ...G.self.worn }]; }); assert.deepEqual(kept, [{}, { weapon: 4, body: 8, [feet]: 7 }]);
// Destroy armor takes what is in the new spot, one by one or with all of it, and leaves a spot that is gone alone
const wreck = what => g.evaluate(what => { const G = window.game, on = G.wreck(what, 0); const left = Object.keys(G.self.worn); return [on.length, left]; }, what);
assert.deepEqual(await wreck('shield'), [0, ['weapon', 'body', feet]]); assert.deepEqual(await wreck(feet), [1, ['weapon', 'body']]); await g.evaluate(f => { const s = window.game.self; s.give(7, 1); s.wear(f, 7); }, feet); assert.deepEqual(await wreck('all'), [1, ['weapon']]);
// The game saved with a shield on: that spot is gone, so the shield is in the bag
await g.click('#menu [data-k=tab-save]'); await g.click('#menu .slot >> text=Load'); await g.waitForFunction(() => window.game.self.worn.extra === 9); assert.deepEqual(await g.evaluate(() => [{ ...window.game.self.worn }, window.game.self.bag.get(6)]), [{ weapon: 4, body: 8, extra: 9 }, 2]);
await g.evaluate(() => window.game.trial({ id: -1, name: 'T', look: -1, x: 0, y: 0, dir: 'down', wander: false, trigger: 'act', when: [], steps: [{ do: 'shop', goods: [7], sell: true, percent: 100 }] })); await g.waitForSelector('#shop .row'); await g.locator('#shop .row:has-text("Red cap")').first().click(); assert.match(await g.locator('#shop .body').innerText(), /Feet, Defense \+1/); await shot('shop'); await g.evaluate(() => document.getElementById('stop').click());

// ---- The step in the editor: armor spots by name, and one that is gone
await g.click('[data-t=people]'); const at = await g.evaluate(() => { const d = window.debug, c = document.getElementById('map').getBoundingClientRect(), k = devicePixelRatio; d.m.events.push({ id: 900, name: 'Trap', look: -1, x: 15, y: 14, dir: 'down', wander: false, trigger: 'act', when: [], steps: [{ do: 'wreck', what: 'shield', who: 0, tell: true }] }); return [c.left + (15.5 * d.cell - d.cam.x) / k, c.top + (14.5 * d.cell - d.cam.y) / k]; }); await g.mouse.click(...at);
const what = g.locator('[data-do=wreck] [aria-label=What]'); assert.deepEqual(await what.locator('option').allTextContents(), ['All their armor', 'Hat', 'Body', 'Feet', 'Deleted spot']); assert.equal(await what.inputValue(), 'shield'); await what.selectOption({ label: 'Feet' }); await what.scrollIntoViewIfNeeded(); await shot('step');

// ---- Two starting things that end up in one spot: one stays on, the other goes in the bag
await sheet(); await g.click('[aria-label="Remove Body"]'); await g.selectOption('#spotto', 'weapon'); await g.click('.sheet .bad >> text=Remove Body'); await close(); let kit = await g.evaluate(() => window.debug.p.hero.kit); assert.deepEqual([kit.wears, kit.has.find(h => h[0] === 8)], [[4], [8, 1]]);
// The last one can't go
await sheet(); while (await g.locator('#spots [aria-label^="Remove "]').count()) { await g.locator('#spots [aria-label^="Remove "]').first().click(); if (await g.locator('#spotto').count()) await g.click('.sheet .bad'); } assert.equal((await spots()).length, 1); await close();

// ---- Files
const file = async d => { await g.setInputFiles('#open', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(d)) }); await g.waitForFunction(n => window.debug.p.name === n, d.name); return g.evaluate(() => [window.debug.p.spots, window.debug.p.items.map(i => i.slot)]); };
const old = JSON.parse(fs.readFileSync(new URL('v2.json', import.meta.url), 'utf8')), gear = slot => ({ id: slot.length + 20, name: slot, kind: 'gear', slot });
let r = await file({ ...old, name: 'Old', items: [gear('head'), gear('shield')] }); assert.deepEqual([r[0].map(s => s.id), r[1]], [['weapon', 'shield', 'head', 'body', 'extra'], ['head', 'shield']]);
r = await file({ ...old, name: 'New', version: 3, spots: [{ id: 'head', name: 'Hat' }, { id: 'spot-a1', name: ' Tail ', kind: 'armor' }, { id: 'head', name: 'Twice' }, { id: 'constructor', name: 'x' }, 7], items: [gear('head'), gear('weapon')] }); assert.deepEqual(r, [[{ id: 'head', name: 'Hat', kind: 'other' }, { id: 'spot-a1', name: 'Tail', kind: 'armor' }], ['head', 'spot-a1']]);
r = await file({ ...old, name: 'Odd', spots: [] }); assert.equal(r[0].length, 5);
assert.deepEqual(errors, []); await b.close(); console.log('spots ok');
