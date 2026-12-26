// The title screen by keys and by touch, Continue, the ending with its credits, and setting it all up in the editor.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const open = async o => { const g = await (await b.newContext(o)).newPage(); g.on('pageerror', e => { errors.push(e.stack); console.log(e.stack); }); await g.goto(new URL('../dist/index.html', import.meta.url).href); await g.waitForFunction(() => window.debug?.p); return g; };
let g = await open({ viewport: { width: 1280, height: 800 } });
const shot = n => g.screenshot({ path: `/tmp/shots/t-${n}.png` }), key = async (...k) => { for (const q of k) { await g.keyboard.press(q); await g.waitForTimeout(40); } }, focus = () => g.evaluate(() => document.activeElement.textContent), up = () => g.locator('#titles').isVisible();
const sheet = async () => { await g.click('#project'); await g.click('text=Edit title screen'); };

// Play goes straight in, unless the title is asked for
await g.click('#play'); assert.equal(await up(), false); await g.evaluate(() => { window.game.setNumber('coins', 7); }); await key('Escape'); await g.click('#menu >> text=Save'); await g.click('#menu .slot >> nth=0 >> text=Save'); await g.waitForSelector('#menu >> text=Saved.'); await shot('quit');
// Leaving for the title asks once
await g.click('[data-k=quit]'); assert.match(await focus(), /not saved is lost/); await key('Enter'); assert.equal(await up(), true); await g.waitForSelector('#titles >> text=Continue'); await g.waitForTimeout(300); await shot('title');
assert.equal(await g.locator('#titles h1').textContent(), 'Mossford'); assert.match(await focus(), /Continue/); await key('ArrowDown'); assert.equal(await focus(), 'New game'); await key('ArrowDown'); assert.match(await focus(), /Continue/); await key('Enter');
assert.equal(await up(), false); assert.equal(await g.evaluate(() => window.game.numbers.get('coins')), 7); await g.click('#stop'); assert.equal(await g.locator('#game').isVisible(), false);
// Set up in the editor, and undone
await sheet(); await shot('sheet'); await g.fill('#tname', 'The Long Walk Home'); await g.fill('#tline', 'A tale of sore feet'); await g.selectOption('#tmap', { label: 'Quackwood' }); await g.check('#talways'); await g.click('text=See it'); await g.waitForTimeout(400); await shot('wood');
assert.equal(await g.locator('#titles h1').textContent(), 'The Long Walk Home'); await g.click('#stop'); assert.equal(await g.locator('#tname').isVisible(), true); await g.click('.sheet >> text=Back'); await g.click('.sheet >> text=Done');
await g.click('#play'); assert.equal(await up(), true); await g.waitForSelector('#titles >> text=Continue'); await key('ArrowDown', 'z'); assert.equal(await up(), false); assert.equal(await g.evaluate(() => window.game.numbers.get('coins') ?? 0), 0);
// The ending, from a step
const end = more => g.evaluate(more => window.game.trial({ id: -1, name: 'End', look: -1, x: 0, y: 0, dir: 'down', wander: false, trigger: 'act', when: [], steps: [{ do: 'end', title: 'The End', text: 'Made by\n{player}\n\nThank you', ...more }, { do: 'number', name: 'after', op: 'set', value: 1 }] }), more);
await end({}); await g.waitForSelector('#titles .roll'); await g.waitForTimeout(2500); await shot('credits'); assert.equal(await g.locator('.roll h2').textContent(), 'Made by'); assert.equal(await g.locator('.roll section p').first().textContent(), 'Hero');
await g.keyboard.down('Enter'); await g.waitForSelector('text=Back to the title', { timeout: 15000 }); await g.keyboard.up('Enter'); await shot('end'); assert.equal(await g.locator('#titles h1').textContent(), 'The End'); await key('Enter'); await g.waitForSelector('#titles >> text=New game'); assert.equal(await g.locator('#titles h1').textContent(), 'The Long Walk Home');
await g.click('#stop'); for (let i = 0; i < 9 && !(await g.locator('#undo').isDisabled()); i++) await g.click('#undo'); assert.deepEqual(await g.evaluate(() => [debug.p.name, debug.p.title.map, debug.p.title.always]), ['Mossford', 0, false]);
// A picture of one's own, kept over a reload
await sheet(); await g.locator('.sheet input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: fs.readFileSync('/tmp/shots/t-title.png') }); await g.waitForSelector('.titlepic'); await g.click('text=See it'); await g.waitForTimeout(400); await shot('own'); await g.click('#stop'); await g.waitForTimeout(700); await g.reload(); await g.waitForFunction(() => window.debug?.p); assert.match(await g.evaluate(() => debug.p.title.image), /^data:image\/jpeg/);

// Phone, held both ways, with a long name
for (const [n, w, h] of [['phone', 390, 780], ['small', 320, 568], ['side', 780, 360]]) {
  g = await open({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await g.evaluate(() => { debug.p.name = 'Chronicles of the Forgotten Lighthouse'; debug.p.title.always = true; }); await g.tap('#play'); await g.waitForTimeout(400); await shot(n);
  const [t, l, wide] = await g.evaluate(() => [document.querySelector('.names').getBoundingClientRect().bottom, document.querySelector('#titles .list').getBoundingClientRect(), document.querySelector('.front').scrollWidth].map(q => typeof q === 'number' ? q : { top: q.top, bottom: q.bottom })); assert.ok(t <= l.top, `${n}: the name runs into the menu`); assert.ok(l.bottom <= h, `${n}: menu is off screen`); assert.ok(wide <= w);
  await g.tap('text=New game'); await g.waitForFunction(() => window.game?.running); assert.equal(await up(), false);
}
await b.close(); assert.deepEqual(errors, []); console.log('title ok');
