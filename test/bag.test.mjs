// Limits on the bag: spaces, weight, leaving things behind, shops, equipment, the room check and the step that changes the size.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const open = async o => { const g = await (await b.newContext(o)).newPage(); g.setDefaultTimeout(8000); g.on('pageerror', e => { errors.push(e.stack); console.log(e.stack); }); await g.goto(new URL('../dist/index.html', import.meta.url).href); await g.waitForFunction(() => window.debug?.p); return g; };
let g = await open({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const shot = n => g.screenshot({ path: `/tmp/shots/bag-${n}.png` }), bag = () => g.evaluate(() => window.debug.p.bag), text = s => g.locator(s).textContent();
const run = (...steps) => g.evaluate(steps => window.game.trial({ id: -1, name: 'T', look: -1, x: 0, y: 0, dir: 'down', wander: false, trigger: 'act', when: [], steps }), steps);
const id = n => g.evaluate(n => window.debug.p.items.find(i => i.name === n).id, n), has = n => g.evaluate(n => window.game.self.bag.get(window.game.self.item(n).id) ?? 0, n);
/** Sets the limits and what is carried, then plays. */
const play = async (limit, things = [], wears = []) => { await g.evaluate(([limit, things, wears]) => { const { p } = window.debug, no = n => p.items.find(i => i.name === n).id; if (limit) p.bag = limit; else delete p.bag; p.hero.kit.has = things.map(([n, c]) => [no(n), c]); p.hero.kit.wears = wears.map(no); }, [limit, things, wears]); await g.click('#play'); await g.waitForFunction(() => window.game?.running); };
const stop = () => g.evaluate(() => document.getElementById('stop').click()), shown = () => g.locator('#menu').isVisible(), give = async (n, count = 1) => { await run({ do: 'item', op: 'give', item: await id(n), count, tell: false }); await g.waitForFunction(() => !window.game.now); }, pick = n => g.click(`#menu .row:has-text("${n}")`);

// ---- Nothing changes without limits
assert.equal(await bag(), undefined); await play(null, [['Potion', 3]]); await g.click('#menuBtn'); await pick('Potion'); assert.equal(await g.locator('#menu .holds, #menu [data-k=d21]').count(), 0); await g.click('#menu .cmds >> text=Close'); await give('Potion', 90); await g.waitForFunction(() => window.game.calm); assert.equal(await shown(), false); await stop();

// ---- The editor, on a phone
await g.click('#project'); await g.click('text=Edit bag'); await g.check('#bag-size'); assert.deepEqual(await bag(), { spaces: 20, stack: 99 }); await g.fill('#bag-spaces', '4'); await g.fill('#bag-stack', '10'); assert.deepEqual(await bag(), { spaces: 4, stack: 10 }); assert.match(await text('.sheet'), /More than 10 of one thing take another space/);
await g.check('#bag-heavy'); await g.fill('#bag-weight', '12.5'); assert.deepEqual(await bag(), { spaces: 4, stack: 10, weight: 12.5 }); assert.ok(await g.evaluate(() => window.debug.p.items.filter(i => i.kind !== 'key').every(i => i.weight > 0) && window.debug.p.items.filter(i => i.kind === 'key').every(i => !i.weight)));
const potion = await id('Potion'); await g.fill(`#weight-${potion}`, '0.3'); assert.equal(await g.evaluate(i => window.debug.p.items.find(q => q.id === i).weight, potion), .3); assert.equal(await g.evaluate(() => document.documentElement.scrollWidth), 390); await shot('sheet');
await g.fill('#bag-weight', '0.1'); assert.match(await text('.sheet .bad'), /That is too much/); await g.fill('#bag-weight', '12.5');
await g.uncheck('#bag-size'); assert.deepEqual(await bag(), { weight: 12.5 }); await g.uncheck('#bag-heavy'); assert.equal(await bag(), undefined);
await g.click('.sheet .go >> text=Done'); assert.match(await text('.sheet'), /No limits/); await g.click('.sheet .go >> text=Done'); await g.click('#undo'); assert.deepEqual(await bag(), { weight: 12.5 }); await g.click('#redo'); assert.equal(await bag(), undefined); console.log('editor');

// ---- Too much in the bag: the player picks what to leave behind
await play({ spaces: 2, stack: 10 }, [['Potion', 10], ['Ether', 1]]); await give('Hand axe'); await g.waitForSelector('#menu .tight'); assert.deepEqual(await g.locator('#menu .cmds button').allTextContents(), ['Items', 'Done']); assert.match(await text('#menu .holds'), /Spaces 3\/2/); assert.equal(await g.locator('#menu .cmds >> text=Done').isDisabled(), true);
await g.keyboard.press('Escape'); await g.keyboard.press('Escape'); await g.keyboard.press('Escape'); assert.equal(await shown(), true, 'no way around it'); await pick('Potion'); await shot('full');
await g.click('#menu [data-k=d21]'); assert.equal(await has('Potion'), 10, 'the first tap only asks'); await g.click('#menu [data-k=d21]'); assert.equal(await has('Potion'), 9); assert.equal(await g.evaluate(() => window.game.self.crowded), true); await g.click('#menu [data-k=d22]'); await g.click('#menu [data-k=d22]'); assert.equal(await has('Potion'), 0);
assert.match(await text('#menu .tight'), /Everything fits/); await g.click('#menu .cmds >> text=Done'); assert.equal(await shown(), false); await g.waitForTimeout(100); assert.equal(await shown(), false);
// Key items always fit, and so does more of what shares a space
const key = await g.evaluate(() => window.debug.p.items.find(i => i.kind === 'key').name); await give(key); await give('Ether', 9); await g.waitForFunction(() => window.game.calm); await g.waitForTimeout(100); assert.equal(await shown(), false); await give('Ether'); await g.waitForSelector('#menu .tight');
// Using something up makes room as well
await g.evaluate(() => { window.game.self.mp = 0; }); await pick('Ether'); await g.click('#menu .act >> text=Use it'); assert.equal(await g.evaluate(() => window.game.self.crowded), false); await g.click('#menu .cmds >> text=Done');
// The check, the step, and a saved game that remembers it
const check = async (n, count) => { await run({ do: 'switch', name: 'fits', on: 'off' }, { do: 'if', test: { test: 'room', item: await id(n), count }, then: [{ do: 'switch', name: 'fits', on: 'on' }], else: [] }, { do: 'switch', name: 'ran', on: 'on' }); await g.waitForFunction(() => window.game.getSwitch('ran') && window.game.calm); return g.evaluate(() => { window.game.setSwitch('ran', false); return window.game.getSwitch('fits'); }); };
assert.equal(await check('Potion', 1), false); await run({ do: 'bag', what: 'spaces', op: 'add', value: 2, tell: true }); await g.waitForFunction(() => window.game.speaking); assert.match(await g.evaluate(() => window.game.speech.text), /4 spaces now/); await g.evaluate(() => { while (window.game.speaking) window.game.act(); }); await g.waitForFunction(() => window.game.calm);
assert.equal(await check('Potion', 20), true); assert.equal(await check('Potion', 21), false);
await g.click('#menuBtn'); await g.click('#menu [data-k=tab-save]'); await g.click('#menu [data-k=s0]'); await g.waitForSelector('#menu .slot >> text=Load'); await g.click('#menu .cmds >> text=Close'); await run({ do: 'bag', what: 'spaces', op: 'set', value: 9, tell: false }); await g.waitForFunction(() => window.game.self.limit('spaces') === 9); await g.click('#menuBtn'); await g.click('#menu [data-k=tab-save]'); await g.click('#menu .slot >> text=Load'); await g.waitForFunction(() => window.game?.self.limit('spaces') === 4); await stop(); console.log('spaces');

// ---- Weight, which counts what is worn
await g.evaluate(() => { for (const i of window.debug.p.items) if (i.kind !== 'key') i.weight = 1; window.debug.p.items.find(i => i.name === 'Potion').weight = .1; window.debug.p.items.find(i => i.name === 'Hand axe').weight = 4; });
await play({ weight: 5 }, [['Potion', 3]], ['Hand axe']); assert.equal(await g.evaluate(() => window.game.self.load), 4.3); assert.equal(await g.evaluate(() => window.game.self.room(window.game.self.item('Potion'))), 7); assert.equal(await g.evaluate(() => window.game.self.room(window.game.self.item('Ether'))), 0);
await give('Potion', 7); await g.waitForFunction(() => window.game.calm); await g.waitForTimeout(80); assert.equal(await shown(), false, 'exactly full'); await give('Potion'); await g.waitForSelector('#menu .tight'); assert.match(await text('#menu .holds'), /Weight 5.1\/5/); await pick('Potion'); assert.match(await text('#menu .about'), /Weighs 0.1 each, 1.1 together/); await shot('heavy'); await g.click('#menu [data-k=d21]'); await g.click('#menu [data-k=d21]'); await g.click('#menu .cmds >> text=Done');
await run({ do: 'bag', what: 'spaces', op: 'add', value: 2, tell: true }); await g.waitForFunction(() => window.game.calm); assert.equal(await g.evaluate(() => window.game.self.limit('spaces')), undefined, 'a limit that is off stays off'); await stop();
// Only worn things are too heavy: nothing to leave behind, so nothing opens
await play({ weight: 1 }, [], ['Hand axe']); await g.waitForTimeout(150); assert.equal(await shown(), false); await stop(); console.log('weight');

// ---- Shops only sell what fits, and taking something off needs a space
await play({ spaces: 1, stack: 5 }, [['Potion', 3]], ['Hand axe']); await run({ do: 'number', name: 'coins', op: 'set', value: 9999 }, { do: 'shop', goods: [potion, await id('Ether')], sells: true, percent: 100 }); await g.waitForSelector('#shop .row'); await g.click('#shop .row:has-text("Ether")'); assert.match(await text('#shop [data-k=deal]'), /Bag is full/); await shot('shop');
await g.click('#shop .row:has-text("Potion")'); await g.click('#shop [data-k=more]'); assert.equal(await g.locator('#shop [data-k=more]').isDisabled(), true); await g.click('#shop [data-k=deal]'); assert.equal(await has('Potion'), 5); assert.match(await text('#shop [data-k=deal]'), /Bag is full/); await g.click('#shop [data-k=leave]'); await g.waitForFunction(() => window.game.calm);
await g.click('#menuBtn'); await g.click('#menu [data-k=tab-equip]'); await g.click('#menu .row:has-text("Hand axe")'); assert.equal(await g.locator('#menu .row:has-text("Take off")').isDisabled(), true); await shot('equip'); await stop();
await g.evaluate(() => { for (const i of window.debug.p.items) if (i.name === 'Ether') i.weight = 9; }); await play({ weight: 8 }); await run({ do: 'number', name: 'coins', op: 'set', value: 9999 }, { do: 'shop', goods: [await id('Ether')], sells: true, percent: 100 }); await g.waitForSelector('#shop .row'); await g.click('#shop .row'); assert.match(await text('#shop [data-k=deal]'), /Too heavy/); await stop(); console.log('shop and equipment');

// ---- Trying a lost fight again takes back what it did to the bag, and what a fight puts in a full bag is sorted out after it
await play({ spaces: 1, stack: 5 }, [['Potion', 5]]); await run({ do: 'battle', foes: [await g.evaluate(() => window.debug.p.monsters[0].id)], run: true, lose: 'on', win: [], lost: [] }); await g.waitForFunction(() => window.game.fighting); assert.deepEqual(await g.evaluate(() => { const { game } = window, me = game.self; game.stretch('spaces', 'add', 3); const up = me.limit('spaces'); game.fighting.retry(); me.give(me.item('Ether').id, 1); return [up, me.limit('spaces')]; }), [4, 1]); assert.equal(await shown(), false);
await g.evaluate(() => window.game.fighting.close()); await g.waitForSelector('#menu .tight'); await stop(); console.log('fights');

// ---- With a keyboard on a computer, and the check in the event editor
g = await open({ viewport: { width: 1280, height: 800 } }); await play({ spaces: 1, stack: 1, weight: 20 }, [['Potion', 2]]); await g.waitForSelector('#menu .tight'); await g.keyboard.press('Enter'); await shot('desktop'); for (let i = 0; i < 6 && !(await g.evaluate(() => document.activeElement.dataset.k === 'd21')); i++) await g.keyboard.press('ArrowRight').then(() => g.evaluate(() => document.activeElement.dataset.k === 'd21')).then(on => on || g.keyboard.press('ArrowDown')); assert.equal(await g.evaluate(() => document.activeElement.dataset.k), 'd21'); await g.keyboard.press('Enter'); await g.keyboard.press('Enter'); assert.equal(await has('Potion'), 1); await g.keyboard.press('Escape'); await g.keyboard.press('Escape'); await g.keyboard.press('Escape'); assert.equal(await shown(), false); await stop();

// ---- Kept in files; old files have no limits, and nonsense is ignored
const file = async d => { await g.setInputFiles('#open', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(d)) }); await g.waitForFunction(n => window.debug.p.name === n, d.name); return g.evaluate(() => JSON.parse(JSON.stringify({ bag: window.debug.p.bag, w: window.debug.p.items[0]?.weight }))); };
const old = JSON.parse(fs.readFileSync(new URL('v2.json', import.meta.url), 'utf8')); assert.equal((await file({ ...old, name: 'Old' })).bag, undefined);
assert.deepEqual(await file({ ...old, version: 3, name: 'New', bag: { spaces: 12, stack: 5, weight: 30.04 }, items: [{ id: 1, name: 'Rock', kind: 'use', weight: 2.51 }] }), { bag: { spaces: 12, stack: 5, weight: 30 }, w: 2.5 }); assert.deepEqual(await file({ ...old, name: 'Odd', bag: { spaces: 'x', weight: null }, items: [{ id: 1, name: 'Rock', weight: -4 }] }), {});
assert.deepEqual(errors, []); await b.close(); console.log('bag ok');
