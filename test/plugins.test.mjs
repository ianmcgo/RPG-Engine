// Plugins: the built-in ones, three written from plain requests, ones that are broken on purpose, and the screens around them.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8'), url = new URL('../dist/index.html', import.meta.url).href;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const errors = [];
const open = async (o) => { const g = await (await b.newContext(o)).newPage(); g.setDefaultTimeout(8000); g.on('pageerror', e => { errors.push(e.stack); console.log(e.stack); }); await g.goto(url); await g.waitForFunction(() => window.debug?.p); return g; };
const phone = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
let g = await open(phone);
const shot = n => g.screenshot({ path: `/tmp/shots/p-${n}.png` });
const add = async code => { await g.click('#project'); await g.click('button:has-text("Edit plugins")'); await g.click('text=Add a plugin'); await g.fill('#paste', code); await g.click('text=Test and add'); await g.waitForFunction(() => document.querySelector('.top') || /broke/.test([...document.querySelectorAll('.sheet [role=status]')].map(e => e.textContent).join()), null, { timeout: 60000 }); };
const plugs = () => g.evaluate(() => window.debug.p.plugins.map(q => ({ id: q.id, name: q.meta.name, on: q.on, fault: q.fault, steps: Object.keys(q.meta.steps) })));
const shut = () => g.evaluate(() => document.getElementById('dlg').close());

// Built-in ones: all listed, off, and not in the project until switched on. Each passes the same test as an added one.
await g.click('#project'); await shot('project0'); await g.click('button:has-text("Edit plugins")'); await shot('builtin'); assert.equal((await plugs()).length, 0);
const names = await g.locator('.plug b').allTextContents(); console.log(names.join(', ')); assert.equal(names.length, 13); assert.equal(await g.locator('dialog:has-text("Claude")').count(), 0);
for (const n of names) {
  const r = await g.evaluate(async n => { const b = window.debug.builtin.find(b => b.meta.name === n); return window.debug.check(b.code, window.debug.p); }, n); console.log(n, JSON.stringify([r.errors, r.notes])); assert.deepEqual([r.errors, r.notes], [[], []]);
}
await g.click('.plug button:has-text("Fishing")'); await shot('detail'); assert.equal((await plugs()).length, 0); await g.fill('.sheet input[type=number]', '2'); assert.deepEqual((await plugs()).map(q => [q.name, q.on]), [['Fishing', false]]); await g.click('text=Back');
for (const n of ['Day and night', 'Fishing', 'Follower']) await g.check(`.flip[aria-label="${n} is on"]`);
assert.deepEqual((await plugs()).map(q => [q.id, q.on]), [[1, true], [2, true], [3, true]]); assert.deepEqual(await g.evaluate(() => window.debug.p.plugins[0].values), { speed: 2 });
// Changed code can go back to the original, and old copies of built-in ones are renewed when a project opens
await g.click('.plug button:has-text("Follower")'); await g.click('summary'); const src = await g.inputValue('.code'); await g.fill('.code', src.replace('Someone walks', 'Somebody walks')); await g.click('text=Test and keep'); await g.waitForSelector('text=Undo my code changes', { timeout: 60000 }); await g.click('text=Undo my code changes'); await g.click('text=Go back to the original'); assert.equal(await g.evaluate(() => window.debug.p.plugins[2].code), src); await shut();
await g.evaluate(async () => { const p = structuredClone(window.debug.p); p.plugins[2].code = 'plugin({ name: "Follower" })'; p.plugins[2].meta.steps = {}; await window.debug.use(p); }); assert.equal(await g.evaluate(() => window.debug.p.plugins[2].code), src); console.log('built-in ones switch on, change, go back and renew');
// Written from plain requests
for (const f of ['run', 'rain', 'shop']) { const t = Date.now(); await add(read(`plugins/${f}.js`)); const m = await g.locator('.sheet [role=status]').first().textContent(); console.log(f, Date.now() - t, 'ms:', m); assert.equal(m, 'The test game ran it without errors.'); await shut(); }
assert.equal((await plugs()).filter(q => q.on).length, 6);
await g.click('#project'); await shot('project'); await g.click('button:has-text("Edit plugins")'); await shot('own'); await shut();

// All of them in one game
await g.click('#play'); await g.waitForFunction(() => window.game.runners.every(r => r.meta), null, { timeout: 8000 });
const at = () => g.evaluate(() => ({ ...window.game.where, t: window.game.time }));
const go = async (k, ms) => { await g.keyboard.down(k); await g.waitForTimeout(ms); await g.keyboard.up(k); };
// One of them asks for X, which belongs to the menu
await g.keyboard.press('x'); assert.equal(await g.locator('#menu').isVisible(), true); await g.keyboard.press('x'); assert.equal(await g.locator('#menu').isVisible(), false); assert.deepEqual(await g.evaluate(() => window.debug.p.plugins.flatMap(q => Object.values(q.meta.buttons).map(b => b.key)).filter(k => k === 'x')), []);
await go('ArrowDown', 500); await go('ArrowRight', 1500); await g.waitForTimeout(6500); await shot('play');
assert.equal(await g.evaluate(() => window.game.getSwitch('raining')), true);
const tiles = async run => { const a = await at(); if (run) await g.dispatchEvent('#extra button', 'pointerdown', { pointerId: 1 }).catch(() => {}); if (run) await g.keyboard.down('c'); await go('ArrowLeft', 700); if (run) await g.keyboard.up('c'); await g.waitForTimeout(250); return a.x - (await at()).x; };
const slow = await tiles(false); await go('ArrowRight', 1100); await g.waitForTimeout(300); const fast = await tiles(true); console.log('squares walked', slow, 'running', fast); assert.ok(fast > slow);
const ms = await g.evaluate(() => { const f = [...window.game.frames].sort((a, b) => a - b); return [f[f.length >> 1], f[Math.floor(f.length * .95)]].map(n => +n.toFixed(1)); }); console.log('frame ms with 6 plugins', ms);
await g.click('#stop');
// Shop step inside an event, added by typing its name
await g.evaluate(() => { const d = window.debug, id = d.p.plugins.find(q => q.meta.name === 'Shop').id; const e = d.m.events[0]; e.trigger = 'start'; e.when = []; e.steps = [{ do: 'number', name: 'coins', op: 'set', value: 12 }, { do: `${id}.shop`, goods: 'Apple 5\nCrown 90', money: 'coins' }, { do: 'switch', name: 'after', on: 'on' }]; });
await g.click('#play'); await g.waitForSelector('#choices button'); await shot('shop'); assert.match(await g.locator('#choices p').textContent(), /You have 12 coins/); await g.click('#choices button >> nth=0'); 
const read1 = async () => { for (let i = 0; i < 40; i++) { if (await g.locator('#choices button').count()) return; if (await g.evaluate(() => window.game.where.talking)) await g.evaluate(() => window.game.act()); await g.waitForTimeout(60); } };
await read1(); assert.equal(await g.evaluate(() => window.game.numbers.get('coins')), 7); assert.equal(await g.evaluate(() => window.game.numbers.get('Apple')), 1);
await g.click('#choices button >> nth=1'); await read1(); assert.equal(await g.evaluate(() => window.game.numbers.get('coins')), 7);
await g.click('#choices button >> nth=2'); await g.waitForFunction(() => window.game.getSwitch('after')); await g.click('#stop'); console.log('shop sells');
// Its fields show in the editor, a switched off plugin is skipped, and saving keeps it
await g.click('[data-t=people]'); await g.evaluate(() => { const d = window.debug, e = d.m.events[0]; const c = document.getElementById('map').getBoundingClientRect(), k = devicePixelRatio; window.spot = [c.left + ((e.x + .5) * d.cell - d.cam.x) / k, c.top + ((e.y + .5) * d.cell - d.cam.y) / k]; });
await g.mouse.click(...await g.evaluate(() => window.spot)); await g.waitForSelector('.step[data-do$=".shop"] textarea'); await g.locator('.step[data-do$=".shop"]').scrollIntoViewIfNeeded(); await shot('step');
await g.locator('.add input').last().fill('fish'); assert.equal(await g.locator('.menu:visible button >> nth=0').textContent(), 'Fish'); await g.keyboard.press('Escape');
await g.click('#project'); await g.click('button:has-text("Edit plugins")'); await g.uncheck('.flip[aria-label="Shop is on"]'); await shut();
await g.click('#play'); await g.waitForFunction(() => window.game.getSwitch('after')); assert.equal(await g.locator('#choices button').count(), 0); await g.click('#stop');
await g.waitForTimeout(700); await g.reload(); await g.waitForFunction(() => window.debug?.p); let list = await plugs(); assert.equal(list.length, 6); assert.equal(list.find(q => q.name === 'Shop').on, false); assert.ok(await g.evaluate(() => window.debug.m.events[0].steps[1].goods)); console.log('kept after reload');

// Broken on purpose
g = await open(phone);
const bad = {
  loop: [`plugin({ name: 'Loop', tick() { for (;;); } });`, /never ends/], load: [`while (true) {}`, /too long to load|never finished/], syntax: [`plugin({ name: 'S', tick() { const = 3; } });`, /line 1/], throws: [`plugin({\n name: 'T',\n tick(game) {\n  game.nothing();\n }\n});`, /line 4.*tick/],
  forgot: [`plugin({ name: 'F', steps: { a: { label: 'A', *run(s, game) { game.say('hi'); } } } });`, /yield\*/], none: [`const a = 1;`, /never called plugin|not called/], net: [`plugin({ name: 'N', start() { fetch('https://example.com'); } });`, /fetch/], spin: [`plugin({ name: 'P', steps: { a: { label: 'A', *run(s, game) { let n = 0; while (true) n++; } } } });`, /never ends/], kind: [`plugin({ name: 'K', settings: { a: { label: 'A', kind: 'slider', value: 1 } } });`, /slider/],
};
for (const [k, [code, want]] of Object.entries(bad)) { await add(code); const t = await g.locator('.sheet').textContent(); assert.match(t, want, k); console.log(k, '->', /(It broke in the test|Switched off because it broke): [^.]*/.exec(t)?.[0].slice(0, 150)); await shut(); }
assert.ok((await plugs()).every(q => !q.on && q.fault)); assert.equal(await g.evaluate(() => Object.keys(window.debug.p.plugins).length > 0), true);
// One that passes the test and breaks later: the game goes on, and it is switched off
await add(`plugin({ name: 'Late', tick(game) { if (game.getSwitch('boom')) throw new Error('Boom'); game.memory.a = 1; } , hud(game, pen) { pen.text('ok', 4, 4); } });`); assert.equal((await plugs()).at(-1).on, true); await shut();
await g.click('#play'); await g.waitForTimeout(400); await g.evaluate(() => window.game.setSwitch('boom', true)); await g.waitForSelector('#note:visible'); await shot('broke'); const t0 = (await at()).t; await g.waitForTimeout(200); assert.ok((await at()).t > t0); await g.click('#stop');
assert.match((await plugs()).at(-1).fault, /Boom/); assert.match(await g.locator('#hint').textContent(), /Late broke/); await g.click('#project'); await g.click('button:has-text("Edit plugins")'); await shot('list'); await g.click('.maps button:has-text("Late")'); await shot('fault'); await shut(); console.log('late fault is contained');

// The built-in ones at work together, and what they keep in a saved game
g = await open(phone); await g.click('#project'); await g.click('button:has-text("Edit plugins")'); for (const n of names) await g.check(`.flip[aria-label="${n} is on"]`); await shut();
await g.click('#play'); const ready = () => g.waitForFunction(() => window.game?.runners.length && window.game.runners.every(r => r.meta && !r.dead), null, { timeout: 15000 }); await ready(); await g.waitForTimeout(900); await shot('all');
const step = (name, key, o) => g.evaluate(([name, key, o]) => { const id = window.debug.p.plugins.find(q => q.meta.name === name).id; window.game.trial({ id: 5, name: 'T', look: -1, x: 0, y: 0, dir: 'down', wander: false, trigger: 'act', when: [], steps: [{ do: `${id}.${key}`, ...o }] }); }, [name, key, o]), calm = () => g.waitForFunction(() => window.game.calm);
await step('Quest log', 'quest', { name: 'Find the book', what: 'new', about: 'Tobin lost it in a house.' }); await calm(); await step('Quest log', 'quest', { name: 'Feed the duck', what: 'done', about: '' }); await calm();
await step('Weather', 'weather', { to: 'snow' }); await calm(); await step('Feelings', 'feel', { what: 'heart', who: 'player', name: '', wait: 'no' }); await calm(); await g.waitForTimeout(500); await shot('feel');
await step('Countdown', 'count', { what: 'go', secs: 3, then: [{ do: 'switch', name: 'late', on: 'on' }] }); await calm(); await g.waitForTimeout(500);
const save = await g.evaluate(() => window.game.snapshot()); assert.ok(JSON.stringify(save.plugins).includes('Find the book')); 
await g.waitForFunction(() => window.game.getSwitch('late') && window.game.getSwitch('snowing'), null, { timeout: 12000 }); await shot('snow');
await g.locator('#extra button:has-text("Quests")').dispatchEvent('pointerdown', { pointerId: 1 }); await g.waitForSelector('#choices button'); assert.deepEqual(await g.locator('#choices button').allTextContents(), ['Find the book', 'Feed the duck (done)', 'Close']); await shot('quests'); await g.click('#choices button >> nth=2');
assert.deepEqual(await g.evaluate(() => window.game.runners.filter(r => r.dead).map(r => r.dead)), []);
await g.evaluate(s => { window.debug.play({ map: s.map, x: s.x, y: s.y, dir: s.dir, saved: s }); }, save); await ready(); await g.waitForSelector('#extra button:has-text("Quests")'); assert.equal(await g.evaluate(() => window.game.getSwitch('late')), false); await g.waitForFunction(() => window.game.getSwitch('late'), null, { timeout: 12000 }); console.log('quests, weather and a countdown survive saving and loading');
assert.deepEqual(errors, []); await b.close(); console.log('plugins ok');
