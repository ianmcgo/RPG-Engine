// The in-game menu by keys and by touch, items in the editor, saved games, and projects from before there were items.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const open = async o => { const g = await (await b.newContext(o)).newPage(); g.on('pageerror', e => { errors.push(e.stack); console.log(e.stack); }); await g.goto(new URL('../dist/index.html', import.meta.url).href); await g.waitForFunction(() => window.debug?.p); return g; };
let g = await open({ viewport: { width: 1280, height: 800 } });
const shot = n => g.screenshot({ path: `/tmp/shots/m-${n}.png` }), key = async (...k) => { for (const q of k) { await g.keyboard.press(q); await g.waitForTimeout(30); } };
const self = () => g.evaluate(() => { const s = window.game.self; return { hp: s.hp, mp: s.mp, level: s.level, t: s.stats(), bag: Object.fromEntries(s.bag), worn: { ...s.worn } }; }), focus = () => g.evaluate(() => document.activeElement.textContent);
const visible = () => g.locator('#menu').isVisible();

await g.click('#play'); await g.waitForTimeout(200); await key('Escape'); assert.equal(await visible(), true); await shot('items');
// X opens and closes it too, but not Ctrl+X
await key('Escape', 'x'); assert.equal(await visible(), true); await key('x'); assert.equal(await visible(), false); await key('Control+x'); assert.equal(await visible(), false); await key('x'); assert.equal(await visible(), true);
// The world stands still
const at = await g.evaluate(() => window.game.time); await key('ArrowDown', 'ArrowUp'); await g.waitForTimeout(200); assert.equal(await g.evaluate(() => window.game.time), at); assert.deepEqual(await g.evaluate(() => [window.game.where.x, window.game.where.y]), [13, 13]);
// Use a potion once hurt; with full health it stays
await key('Escape'); assert.equal(await visible(), false); await g.evaluate(() => window.game.heal('hp', -25)); await key('Escape', 'ArrowRight'); assert.match(await focus(), /Potion/); await key('Enter'); assert.equal(await focus(), 'Use it'); await shot('use'); await key('Enter');
let s = await self(); assert.equal(s.hp, 25); assert.equal(s.bag[1], 2); await key('Enter'); s = await self(); assert.equal(s.hp, 30); assert.equal(s.bag[1], 1); assert.equal(await g.locator('#menu .act').isDisabled(), true);
// Equipment, with what changes shown first
await key('Escape'); if (!/Items/.test(await focus())) await key('Escape'); await key('ArrowDown', 'Enter'); await g.waitForSelector('#menu [data-k=weapon]:focus'); await shot('equip'); await key('Enter'); assert.match(await focus(), /Hand axe/); await shot('choose'); assert.match(await g.locator('#menu .stats').textContent(), /Attack11▲ 14.*Speed5▼ 3/); await key('Enter');
s = await self(); assert.equal(s.worn.weapon, 5); assert.equal(s.t.attack, 14); assert.equal(s.bag[4], 1); assert.equal(s.bag[5], undefined);
await key('ArrowDown', 'Enter'); assert.match(await focus(), /Wooden shield/); await key('Enter'); assert.equal((await self()).t.defense, 10);
await key('Enter'); await key('Enter'); assert.equal((await self()).worn.shield, undefined, 'taken off');
await key('Escape', 'ArrowDown', 'Enter'); await shot('status'); assert.match(await g.locator('#menu .body').textContent(), /Attack146 \+8/);
// Save, change things, load
await key('ArrowDown', 'Enter'); assert.equal(await focus(), 'Save'); await key('Enter'); await g.waitForSelector('#menu .slot:has-text("Mossford, level 1")'); await shot('save'); await key('Escape', 'Escape'); assert.equal(await visible(), false);
await g.evaluate(() => { const G = window.game; G.give(1, 9); G.setSwitch('later', true); G.gain(500); G.go(2, 5, 6, 'up'); }); s = await self(); assert.ok(s.level > 3); assert.ok(s.t.hp > 30); assert.equal(s.hp, s.t.hp);
await key('Escape'); await g.click('#menu [data-k=tab-save]'); await g.click('#menu .slot >> nth=0 >> text=Load'); await g.waitForFunction(() => window.game.where.map === 1); s = await self(); assert.deepEqual([s.level, s.bag[1], s.worn.weapon, await g.evaluate(() => window.game.getSwitch('later'))], [1, 1, 5, false]); console.log('save and load work');
// Not while someone is talking; the Edit button still leaves
await g.evaluate(() => window.game.trial({ id: 99, name: 'T', look: -1, x: 0, y: 0, dir: 'down', wander: false, trigger: 'act', when: [], steps: [{ do: 'item', op: 'give', item: 2, count: 2, tell: true }, { do: 'xp', value: 30 }] })); await g.waitForFunction(() => window.game.where.talking); await g.waitForTimeout(700); await shot('speech'); assert.match(await g.locator('#speech').textContent(), /Got Ether ×2!/); await key('Escape'); assert.equal(await visible(), false); await key('Enter'); await g.waitForTimeout(1500); assert.match(await g.locator('#speech').textContent(), /You are level 2.*Learned/s); await key('Enter'); await g.waitForTimeout(100);
await g.click('#menuBtn'); assert.equal(await visible(), true); await g.click('#menu >> text=Close'); await g.click('#stop'); assert.equal(await g.locator('#game').isVisible(), false);

// On a phone: make an item, let the player start with it, use it in an event
g = await open({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
await g.click('#project'); await g.click('text=Edit items'); await shot('p-list'); await g.click('text=New item'); await g.fill('#iname', 'Moon staff'); await g.click('[aria-label=Staff]'); await g.click('text=Wear it'); await g.fill('label:has-text("Attack +") input', '9'); await g.fill('label:has-text("MP +") input', '7'); await shot('p-item'); await g.click('.sheet >> text=Done'); await g.click('.sheet >> text=Back'); await g.click('.sheet .go >> text=Done');
await g.click('[data-t=people]'); const tap = async sel => { const [x, y] = await g.evaluate(sel => { const d = window.debug, e = sel === 'hero' ? d.p.hero : d.m.events.find(e => e.name === sel), c = document.getElementById('map').getBoundingClientRect(), k = devicePixelRatio; return [c.left + ((e.x + .5) * d.cell - d.cam.x) / k, c.top + ((e.y + .5) * d.cell - d.cam.y) / k]; }, sel); await g.mouse.click(x, y); await g.waitForTimeout(80); };
await tap('hero'); await g.selectOption('select[aria-label="Add something the player starts with"]', { label: 'Moon staff' }); await g.locator('.start:has-text("Moon staff")').scrollIntoViewIfNeeded(); await shot('p-kit'); await g.check('.start:has-text("Moon staff") input[type=checkbox]');
let kit = await g.evaluate(() => window.debug.p.hero.kit); assert.deepEqual([kit.wears.sort(), kit.has.find(h => h[0] === 4)], [[16, 8], [4, 1]]); await g.click('#undo'); kit = await g.evaluate(() => window.debug.p.hero.kit); assert.ok(kit.wears.includes(4));
await tap('Maren'); await g.locator('.add input').last().fill('if'); await g.locator('.menu:visible button >> nth=0').click(); await g.locator('select[aria-label="Kind of check"]').last().selectOption('item'); await g.locator('.cond select[aria-label=Item]').last().selectOption({ label: 'Moon staff' }); await g.locator('.cond').last().scrollIntoViewIfNeeded(); await shot('p-cond');
assert.equal(await g.evaluate(() => window.debug.m.events[0].steps.at(-1).test.item), 17);
await g.locator('.add input').last().fill('inventory'); await g.locator('.menu:visible button >> nth=0').click(); await g.locator('.step[data-do=item] select[aria-label=Item]').selectOption('new'); await g.fill('#iname', 'Pebble'); await g.click('.sheet >> text=Done'); assert.equal(await g.locator('.step[data-do=item] select[aria-label=Item]').evaluate(e => e.selectedOptions[0].textContent), 'Pebble');
await g.click('#play'); await g.waitForTimeout(200); await g.tap('#menuBtn'); await shot('p-items'); await g.tap('#menu .row >> nth=0'); await shot('p-use'); await g.tap('#menu [data-k=tab-equip]'); await shot('p-equip'); await g.tap('#menu [data-k=weapon]'); await shot('p-choose'); await g.tap('#menu .row:has-text("Moon staff")'); s = await self(); assert.equal(s.t.attack, 15); assert.equal(s.t.mp, 17); await g.tap('#menu [data-k=tab-status]'); await shot('p-status'); await g.tap('#menu [data-k=tab-save]'); await shot('p-save'); await g.tap('#menu >> text=Close');
const wide = await g.evaluate(() => document.documentElement.scrollWidth); assert.equal(wide, 390); await g.click('#stop');
// A project saved before there were items
const old = fs.readFileSync(new URL('v2.json', import.meta.url), 'utf8'); await g.setInputFiles('#open', { name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(old) }); await g.waitForFunction(() => window.debug.p.items.length === 14); await g.click('#play'); await g.waitForTimeout(150); await g.tap('#menuBtn'); assert.ok(await g.locator('#menu .row').count() > 3); await g.tap('#menu >> text=Close'); await g.click('#stop'); console.log('old project has a menu');
assert.deepEqual(errors, []); await b.close(); console.log('menu ok');
