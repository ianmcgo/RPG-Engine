// Colors of text boxes and menus: picked in the editor, and used by everything with writing in it in the game.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const open = async (o, url = new URL('../dist/index.html', import.meta.url).href) => { const g = await (await b.newContext(o)).newPage(); g.setDefaultTimeout(8000); g.on('pageerror', e => { errors.push(e.stack); console.log(e.stack); }); await g.goto(url); return g; };
let g = await open({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }); await g.waitForFunction(() => window.debug?.p);
const shot = n => g.screenshot({ path: `/tmp/shots/c-${n}.png` }), colors = () => g.evaluate(() => window.debug.p.colors), css = (s, k) => g.locator(s).first().evaluate((e, k) => getComputedStyle(e)[k], k), rgb = h => `rgb(${[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(', ')})`;
const sheet = async () => { await g.click('#project'); await g.click('text=Edit colors'); }, done = async () => { await g.click('.sheet .go >> text=Done'); await g.click('.sheet .go >> text=Done'); };
const run = (...steps) => g.evaluate(steps => { window.game.trial({ id: -1, name: 'T', look: -1, x: 0, y: 0, dir: 'down', wander: false, trigger: 'act', when: [], steps }); }, steps);
/** The least contrast of any writing that can be seen in a part of the page, against the nearest filled background. */
const worst = s => g.locator(s).first().evaluate(root => {
  const nums = c => c.match(/[\d.]+/g).map(Number), lum = c => { const [r, g, b] = nums(c).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; }; let least = [99, ''];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) { const e = walk.currentNode.parentElement; if (!walk.currentNode.data.trim() || !e.getClientRects().length || e.closest(':disabled,.float')) continue; let q = e; while (q && (nums(getComputedStyle(q).backgroundColor)[3] ?? 1) < .5) q = q.parentElement; if (!q) continue; const [x, y] = [lum(getComputedStyle(e).color), lum(getComputedStyle(q).backgroundColor)].sort((a, b) => b - a), k = (x + .05) / (y + .05); if (k < least[0]) least = [k, `${walk.currentNode.data} (${e.className} on ${q.className || q.id})`]; }
  return least;
});
const reads = async (s, what) => { const [k, t] = await worst(s); console.log(' ', what, k.toFixed(1), t); assert.ok(k >= 3, `${what}: ${t} has contrast ${k.toFixed(1)}`); };

// ---- In the editor, on a phone
await sheet(); assert.equal(await colors(), undefined); await shot('sheet'); await g.click('text=Parchment'); assert.equal((await colors()).talk.box, '#f0dfb8'); assert.equal(await css('.sampler>div', 'backgroundColor'), rgb('#f0dfb8')); assert.equal(await g.getAttribute('button:has-text("Parchment")', 'aria-pressed'), 'true'); await shot('parchment');
await g.click('.palettes >> text=Purple'); assert.equal(await colors(), undefined, 'the usual colors leave nothing behind'); await g.click('text=Parchment');
await g.fill('#talk-text', '#f0d0a0'); assert.match(await g.locator('.sheet .bad').first().textContent(), /hard to read/); await g.fill('#talk-text', '#3a2418'); assert.equal(await g.locator('.sheet .bad').first().isVisible(), false);
await g.check('#menuown'); await g.click('#menu-ready2'); await g.fill('#menu-edge', '#ff0000'); assert.equal((await colors()).menu.edge, '#ff0000'); assert.equal((await colors()).talk.box, '#f0dfb8'); await shot('apart'); assert.equal(await g.evaluate(() => document.documentElement.scrollWidth), 390);
await done(); await g.click('#undo'); assert.equal((await colors()).menu.edge, '#e4f2d8'); await g.click('#redo'); assert.equal((await colors()).menu.edge, '#ff0000');
{ const [file] = await Promise.all([g.waitForEvent('download'), g.keyboard.press('Control+s')]); await file.saveAs('/tmp/shots/colors.json'); await g.evaluate(() => { delete window.debug.p.colors; }); await g.setInputFiles('#open', '/tmp/shots/colors.json'); await g.waitForFunction(() => window.debug.p.colors?.menu.edge === '#ff0000'); }
await g.click('#play'); await run({ do: 'say', text: 'Hello there' }); assert.equal(await css('#speech', 'backgroundColor'), rgb('#f0dfb8')); await g.click('#speech'); await g.click('#speech').catch(() => {}); await g.waitForFunction(() => !window.game.current); await g.click('#menuBtn'); assert.equal(await css('#menu .body', 'borderTopColor'), 'rgb(255, 0, 0)'); await g.click('#stop', { force: true }).catch(() => {}); console.log('in the editor');

// ---- Everywhere in the game, in every ready-made set
g = await open({ viewport: { width: 1280, height: 800 } }); await g.waitForFunction(() => window.debug?.p);
const sets = {}; await sheet(); for (let i = 0; i < 8; i++) { await g.click(`#talk-ready${i}`); sets[(await g.textContent(`#talk-ready${i}`)).slice(1)] = await colors(); } await done();
for (const [name, c] of Object.entries(sets)) {
  console.log(name); await g.evaluate(c => { if (c) window.debug.p.colors = c; else delete window.debug.p.colors; }, c); await g.click('#play'); const box = rgb(c?.talk.box ?? '#33285c'), pick = rgb(c?.talk.pick ?? '#6a53c8');
  await run({ do: 'say', text: 'The old mill is just past the bridge.' }); await g.waitForSelector('#speech.done'); assert.equal(await css('#speech', 'backgroundColor'), box); await reads('#speech', 'talk'); await shot(name + '-talk'); await g.keyboard.press('Enter'); await g.waitForFunction(() => !window.game.current);
  await run({ do: 'ask', text: 'Which way?', options: [{ text: 'Left', steps: [] }, { text: 'Right', steps: [] }] }); await g.waitForSelector('#choices .at'); assert.equal(await css('#choices .at', 'backgroundColor'), pick); await reads('#choices', 'choices'); await g.keyboard.press('Enter'); await g.waitForFunction(() => !window.game.current);
  await g.keyboard.press('x'); await g.waitForSelector('#menu .row'); assert.equal(await css('#menu .body', 'backgroundColor'), box); await g.click('#menu .row >> nth=0'); await reads('#menu', 'items'); await shot(name + '-items');
  for (const t of ['equip', 'status', 'settings', 'save']) { await g.click(`#menu [data-k=tab-${t}]`); await g.waitForTimeout(60); await reads('#menu', t); } await shot(name + '-save'); await g.click('#menu .cmds >> text=Close');
  await g.evaluate(() => window.game.setNumber('coins', 50)); await run({ do: 'shop', goods: [1, 4, 5], sell: true, percent: 100 }); await g.waitForSelector('#shop .row:focus'); await g.keyboard.press('ArrowDown'); await g.keyboard.press('ArrowDown'); await g.keyboard.press('Enter'); await reads('#shop', 'shop'); await shot(name + '-shop'); await g.evaluate(() => window.game.setNumber('coins', 0));
  for (let i = 0; i < 6 && await g.locator('#shop').isVisible(); i++) await g.keyboard.press('x'); await g.waitForFunction(() => !window.game.shopping && !window.game.current);
  await run({ do: 'battle', foes: [1], run: true, lose: 'over', win: [], lost: [] }); await g.waitForSelector('#battle .cmds', { timeout: 20000 }); assert.equal(await css('#battle .body', 'backgroundColor'), box); await reads('#battle', 'fight'); await shot(name + '-fight'); await g.click('#stop', { force: true }).catch(() => {}); if (await g.locator('#game').isVisible()) await g.evaluate(() => document.getElementById('stop').click());
}
// ---- The title screen, and back to the usual colors
await g.evaluate(() => { window.debug.p.title.always = true; }); await g.click('#play'); await g.waitForSelector('#titles .list button'); assert.equal(await css('#titles .list', 'backgroundColor'), rgb('#fbdfe9')); await reads('#titles .list', 'title'); await shot('title'); await g.evaluate(() => document.getElementById('stop').click());
await g.evaluate(() => { delete window.debug.p.colors; }); await g.click('#play'); await g.waitForSelector('#titles .list button'); assert.equal(await css('#titles .list', 'backgroundColor'), rgb('#33285c')); await g.evaluate(() => document.getElementById('stop').click());
assert.deepEqual(errors, []); await b.close(); console.log('ok');
