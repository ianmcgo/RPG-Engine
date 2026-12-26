// Plugins: the bundled ones, three written from plain requests, ones that are broken on purpose, and the screens around them.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8'), url = new URL('../dist/index.html', import.meta.url).href;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const errors = [];
const open = async (o, claude) => { const g = await (await b.newContext(o)).newPage(); g.on('pageerror', e => { errors.push(e.stack); console.log(e.stack); }); if (claude) await g.addInitScript(claude.fn, claude.data); await g.goto(url); await g.waitForFunction(() => window.debug?.p); return g; };
const phone = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
let g = await open(phone);
const shot = n => g.screenshot({ path: `/tmp/shots/p-${n}.png` });
const add = async code => { await g.click('#project'); await g.click('text=New plugin'); await g.click('summary:has-text("somewhere else")'); await g.fill('#paste', code); await g.click('text=Test and add'); await g.waitForFunction(() => document.querySelector('.top') || /broke/.test([...document.querySelectorAll('.sheet [role=status]')].map(e => e.textContent).join()), null, { timeout: 60000 }); };
const plugs = () => g.evaluate(() => window.debug.p.plugins.map(q => ({ id: q.id, name: q.meta.name, on: q.on, fault: q.fault, steps: Object.keys(q.meta.steps) })));
const shut = () => g.evaluate(() => document.getElementById('dlg').close());

// Bundled ones, by tapping them
for (const n of ['Day and night', 'Fishing', 'Follower']) {
  await g.click('#project'); await g.click('text=New plugin'); if (n === 'Fishing') await shot('new'); const t = Date.now(); await g.click(`.kinds button:has-text("${n}")`); await g.waitForSelector('.top', { timeout: 60000 });
  const m = await g.locator('.sheet [role=status]').first().textContent(); console.log(n, Date.now() - t, 'ms:', m); if (n === 'Day and night') await shot('detail'); assert.equal(m, 'The test game ran it without errors.'); await shut();
}
// Written from plain requests
for (const f of ['run', 'rain', 'shop']) { const t = Date.now(); await add(read(`plugins/${f}.js`)); const m = await g.locator('.sheet [role=status]').first().textContent(); console.log(f, Date.now() - t, 'ms:', m); assert.equal(m, 'The test game ran it without errors.'); await shut(); }
assert.equal((await plugs()).filter(q => q.on).length, 6);
await g.click('#project'); await shot('project'); await shut();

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
await g.click('#project'); await g.uncheck('.flip[aria-label="Shop is on"]'); await shut();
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
assert.match((await plugs()).at(-1).fault, /Boom/); assert.match(await g.locator('#hint').textContent(), /Late broke/); await g.click('#project'); await shot('list'); await g.click('.maps button:has-text("Late")'); await shot('fault'); await shut(); console.log('late fault is contained');

// Asking Claude, with a stand-in that first answers with a mistake
g = await open(phone, { fn: ([good, wrong]) => { const calls = window.calls = []; window.claude = { hot: null, use: async n => n !== 'sample' ? null : async (turns, o) => { calls.push(JSON.parse(JSON.stringify(turns))); const last = turns.at(-1).content.split('# The request').at(-1).split('keep everything else').at(-1); if (/teleport/.test(last)) return { text: 'CANNOT: The game has no internet. I could make a sign instead.' }; if (/slow/.test(last)) return new Promise((_, no) => o.signal.addEventListener('abort', () => no({ code: 'cancelled' }))); if (/busy/.test(last)) throw { code: 'rate_limited' }; const text = '```js\n' + (/broke/.test(last) ? good : wrong) + '\n```'; for (let i = 0; i < 4; i++) { await new Promise(r => setTimeout(r, 200)); o.onText({ text: text.slice(0, text.length * i / 4) }); } return { text }; } }; }, data: [read('plugins/run.js'), `plugin({ name: 'Run', tick(game) { game.boost(2); } });`] });
await g.click('#project'); await g.click('text=New plugin'); await g.fill('#want', 'hold a button to run, with stamina'); await g.click('text=Ask Claude >> nth=0'); await g.waitForSelector('.job'); await g.waitForTimeout(500); await shot('asking'); await g.waitForSelector('.top', { timeout: 60000 }); await shot('made');
assert.equal(await g.evaluate(() => window.calls.length), 2); assert.match(await g.evaluate(() => window.calls[1].at(-1).content), /game\.boost is not a function \(line 1\)/); list = await plugs(); assert.deepEqual([list.length, list[0].name, list[0].on], [1, 'Run with stamina', true]);
const size = await g.evaluate(() => window.calls[0][0].content.length); console.log('first request is', size, 'letters');
await g.fill('#want', 'teleport to the internet'); await g.click('text=Ask Claude to change it'); await g.waitForSelector('.sheet:has-text("I could make a sign")'); await g.fill('#want', 'slow'); await g.click('text=Ask Claude to change it'); await g.click('.job >> text=Stop'); await g.waitForSelector('.sheet:has-text("Stopped.")');
await g.fill('#want', 'busy'); await g.click('text=Ask Claude to change it'); await g.waitForSelector('.sheet:has-text("too many requests")'); assert.equal((await plugs()).length, 1); assert.equal(await g.inputValue('#want'), 'busy');
await shut(); await g.click('#undo'); assert.equal((await plugs()).length, 0); await g.click('#redo'); assert.equal((await plugs()).length, 1); console.log('asking, fixing, refusing, stopping and undo work');
assert.deepEqual(errors, []); await b.close(); console.log('plugins ok');
