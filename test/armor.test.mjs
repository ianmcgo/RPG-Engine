// The Destroy armor step: what goes, what stays, what is told, saves, and the editor on a phone.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const g = await (await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true })).newPage(); g.setDefaultTimeout(8000); g.on('pageerror', e => { errors.push(e.stack); console.log(e.stack); });
await g.goto(new URL('../dist/index.html', import.meta.url).href); await g.waitForFunction(() => window.debug?.p);
const shot = n => g.screenshot({ path: `/tmp/shots/a-${n}.png` });
const play = async () => { await g.click('#play'); if (await g.locator('#titles').isVisible()) await g.click('#titles >> text=New game'); await g.waitForFunction(() => window.game?.party); };
const wreck = (what, who = 0, tell = true) => g.evaluate(s => window.game.trial({ id: -1, name: 'T', look: -1, x: 0, y: 0, dir: 'down', wander: false, trigger: 'act', when: [], steps: [s, { do: 'switch', name: 'after', on: 'flip' }] }), { do: 'wreck', what, who, tell });
const said = async () => { await g.waitForFunction(() => window.game.speaking); await g.waitForSelector('#speech.done'); return g.locator('#speech p').textContent(); };
const done = async () => { await g.waitForTimeout(80); for (let n = 0; n < 40 && await g.evaluate(() => !!window.game.current); n++) { await g.keyboard.press('Enter'); await g.waitForTimeout(60); } };
const worn = () => g.evaluate(() => window.game.party.all.map(s => ({ ...s.worn }))), has = id => g.evaluate(id => window.game.self.count(id), id);

// ---- Alone: a sword, a shield, a cap, a shirt and a ring, with a spare cap in the bag
await play(); await g.evaluate(() => { const s = window.game.self; s.give(7, 1); s.give(9, 1); s.wear('shield', 6); s.wear('head', 7); s.wear('extra', 9); });
assert.deepEqual(await worn(), [{ weapon: 4, shield: 6, head: 7, body: 8, extra: 9 }]); assert.equal(await has(7), 2); const before = await g.evaluate(() => window.game.self.stats().defense);
await wreck('head'); assert.equal(await said(), 'Your Red cap was destroyed!'); await done(); assert.deepEqual(await worn(), [{ weapon: 4, shield: 6, body: 8, extra: 9 }]); assert.equal(await has(7), 1, 'the spare stays in the bag'); assert.equal(await g.evaluate(() => window.game.self.stats().defense), before - 1);
await wreck('all'); assert.equal(await said(), 'Your Wooden shield and Green shirt were destroyed!'); await shot('told'); await done(); assert.deepEqual(await worn(), [{ weapon: 4, extra: 9 }]); assert.deepEqual([await has(6), await has(8)], [0, 0], 'gone, not in the bag');
// Nothing on: nothing is said and the event goes on
const flag = await g.evaluate(() => window.game.getSwitch('after')); await wreck('all'); await g.waitForFunction(f => window.game.getSwitch('after') !== f, flag); assert.equal(await g.evaluate(() => window.game.speaking), false);

// ---- A party: one of them, everyone, someone who is not there, armor that adds HP, and a save
await g.evaluate(() => { const G = window.game; G.company(1, true); G.self.items.find(i => i.id === 8).adds.hp = 20; G.party.all.forEach(s => { s.strip(); s.give(8, 1); s.wear('body', 8); s.full(); }); G.self.give(7, 1); G.self.wear('head', 7); });
await wreck('body', 1); assert.equal(await said(), 'Wren’s Green shirt was destroyed!'); await done(); assert.deepEqual(await worn(), [{ head: 7, body: 8 }, {}]); assert.ok(await g.evaluate(() => window.game.party.all.every(s => s.hp <= s.stats().hp && s.hp > 0)), 'HP comes down with the most they can have');
await g.evaluate(() => { const q = window.game.party.all[1]; q.give(6, 1); q.wear('shield', 6); }); await wreck('all', -1); assert.equal(await said(), 'Hero’s Red cap and Green shirt were destroyed!\nWren’s Wooden shield was destroyed!'); await shot('both'); await done(); assert.deepEqual(await worn(), [{}, {}]);
assert.deepEqual(await g.evaluate(() => { const G = window.game, s = JSON.parse(JSON.stringify(G.snapshot())); G.self.give(8, 1); G.self.wear('body', 8); G.party.unpack(s.self, s.party); return G.party.all.map(q => ({ ...q.worn })); }), [{}, {}], 'a save remembers it');
await g.evaluate(() => { const G = window.game; G.self.give(8, 1); G.self.wear('body', 8); G.company(1, false); }); await wreck('all', 1); await done(); assert.equal((await worn())[0].body, 8, 'someone who is not there takes nobody else’s'); await wreck('all', 0, false); await g.waitForTimeout(200); assert.equal(await g.evaluate(() => window.game.speaking), false); assert.deepEqual(await worn(), [{}]); await g.click('#stop');

// ---- The editor
await g.click('[data-t=people]'); const spot = await g.evaluate(() => { const d = window.debug, c = document.getElementById('map').getBoundingClientRect(), k = devicePixelRatio; return [c.left + (15.5 * d.cell - d.cam.x) / k, c.top + (14.5 * d.cell - d.cam.y) / k]; }); await g.mouse.click(...spot); await g.click('.kinds button >> nth=0');
const add = g.locator('[placeholder^="Type a line"]').first(); await add.fill('armor'); assert.ok(await g.locator('.menu >> text=Destroy armor').count(), 'found by typing armor'); await add.fill('destroy'); await add.press('Enter');
const box = g.locator('[data-do=wreck]'); await box.scrollIntoViewIfNeeded(); await box.locator('[aria-label=What]').selectOption('shield'); await box.locator('[aria-label="Party member"]').selectOption({ label: 'Everyone' }); await shot('step'); assert.deepEqual(await g.evaluate(() => { const { do: d, what, who, tell } = window.debug.m.events.at(-1).steps.find(q => q.do === 'wreck'); return [d, what, who, tell]; }), ['wreck', 'shield', -1, true]); assert.equal(await g.evaluate(() => document.documentElement.scrollWidth), 390);
assert.deepEqual(errors, []); await b.close(); console.log('armor ok');
