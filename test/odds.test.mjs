// Chances for the groups in random battles: the sums, the boxes in a map's settings, saving, undo, and what turns up in the game.
import { chromium } from 'playwright-core';
import { build } from 'esbuild';
import assert from 'node:assert';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const { outputFiles: [f] } = await build({ entryPoints: ['src/engine/foes.ts'], bundle: true, format: 'esm', write: false }), { shares, draw, tidyWild } = await import('data:text/javascript;base64,' + Buffer.from(f.text).toString('base64'));
const mob = [{ id: 1 }, { id: 2 }, { id: 3 }], of = (odds, groups = [[1], [2], [3]]) => shares({ every: 20, groups, odds }, mob).map(n => Math.round(n * 10) / 10);

// ---- The sums
assert.deepEqual(of(undefined), [33.3, 33.3, 33.3], 'even without any chances'); assert.deepEqual(of([70, 25, 5]), [70, 25, 5]); assert.deepEqual(of([50, null, null]), [50, 25, 25]);
assert.deepEqual(of([100, null, null]), [100, 0, 0]); assert.deepEqual(of([100, 50, 50]), [50, 25, 25], 'over 100'); assert.deepEqual(of([30, 10, 0]), [75, 25, 0], 'under 100'); assert.deepEqual(of([0, 0, 0]), [0, 0, 0]);
assert.deepEqual(of([50, 50, null], [[1], [99], []]), [100, 0, 0], 'groups without monsters do not count');
assert.deepEqual([0, .69, .71, .949, .951, .9999999].map(r => draw([70, 25, 5], r)), [0, 0, 1, 1, 2, 2]); assert.equal(draw([0, 100, 0], 0), 1); assert.equal(draw([0, 0], .5), -1);
assert.deepEqual(tidyWild({ groups: [[1], [2], [3], [1]], odds: [500, 'x', 0.04, 12.34] }).odds, [100, null, 0, 12.3]); assert.ok(!('odds' in tidyWild({ groups: [[1]], odds: [null] }))); assert.ok(!('odds' in tidyWild({ groups: [[1]] })));

// ---- The boxes, on a phone
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [], c = await b.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, acceptDownloads: true }), g = await c.newPage(); g.on('pageerror', e => errors.push(e.message));
await g.goto('file://' + process.cwd() + '/dist/index.html'); await g.waitForFunction(() => window.debug?.p); await g.waitForTimeout(400); await g.evaluate(() => window.debug.use(window.debug.blankProject(20, 14))); await g.waitForTimeout(200);
const wild = () => g.evaluate(() => window.debug.m.wild), box = i => g.locator('.odds input').nth(i), holds = () => g.$$eval('.odds input', l => l.map(q => q.placeholder)), says = () => g.textContent('.wild [role=status]'), sheet = async () => { await g.click('#project'); await g.click('[aria-label="Edit First map"]'); };
await sheet(); for (const [i, name] of ['Slime', 'Bat', 'Slime'].entries()) { await g.click('button:has-text("Add a group")'); await g.locator('.pack').nth(i).locator('[aria-label="Add a monster"]').selectOption({ label: name }); }
assert.ok(!('odds' in await wild()), 'nothing kept until one is set'); assert.deepEqual(await holds(), ['33.3', '33.3', '33.3']);
await box(0).fill('70'); assert.deepEqual((await wild()).odds, [70, null, null]); assert.deepEqual((await holds()).slice(1), ['15', '15']); assert.match(await says(), /share what is left/);
await box(1).fill('25'); await box(2).fill('5'); assert.deepEqual((await wild()).odds, [70, 25, 5]); assert.doesNotMatch(await says(), /share|scales/); await g.locator('.wild').scrollIntoViewIfNeeded(); await g.screenshot({ path: '/tmp/shots/p-odds.png' });
await box(2).fill('45'); assert.match(await says(), /add up to 140%.*50%, 17\.9%, 32\.1%/); await g.screenshot({ path: '/tmp/shots/p-odds-over.png' });
assert.ok(await g.evaluate(() => document.getElementById('dlg').scrollWidth <= document.getElementById('dlg').clientWidth), 'fits the phone');
for (const i of [0, 1, 2]) await box(i).fill('0'); assert.match(await says(), /no monsters turn up/);
// Taking a group out takes its chance along, and emptying every box goes back to even.
await box(0).fill('10'); await box(1).fill('20'); await box(2).fill('70'); await g.locator('[aria-label="Remove this group"]').nth(1).click(); assert.deepEqual((await wild()).odds, [10, 70]); await g.click('button:has-text("Add a group")'); assert.deepEqual((await wild()).odds, [10, 70, null]); await g.locator('[aria-label="Remove this group"]').nth(2).click();
await box(0).fill(''); await box(1).fill(''); assert.ok(!('odds' in await wild())); await box(0).fill('10'); await box(1).fill('90'); await g.click('.sheet .go >> text=Done');
await g.click('#undo'); assert.notDeepEqual((await wild()).odds, [10, 90]); await g.click('#redo'); assert.deepEqual((await wild()).odds, [10, 90]);

// ---- Kept in the file
await g.click('#project'); const [dl] = await Promise.all([g.waitForEvent('download'), g.click('text=Save to file')]); await dl.saveAs('/tmp/odds.json'); await g.evaluate(() => window.debug.use(window.debug.blankProject(5, 5))); await g.setInputFiles('#open', '/tmp/odds.json'); await g.waitForFunction(() => window.debug.m.w === 20); assert.deepEqual((await wild()).odds, [10, 90]);

// ---- In the game
const fights = odds => g.evaluate(odds => { const G = window.game, w = G.map.wild; w.every = 1; w.groups = [[1], [2]]; w.odds = odds; const seen = [0, 0], begin = G.begin; G.begin = a => { seen[(a.ev?.steps ?? a.steps)[0].foes[0] - 1]++; }; for (let i = 0; i < 6000; i++) G.prowl(); G.begin = begin; return seen; }, odds);
if (await g.locator('dialog[open]').count()) await g.keyboard.press('Escape'); await g.click('#play'); await g.waitForFunction(() => window.game?.running);
const [rare, usual] = await fights([10, 90]), n = rare + usual; assert.ok(n > 2000 && Math.abs(rare / n - .1) < .03, `${rare} of ${n}`); const never = await fights([0, 100]); assert.equal(never[0], 0); assert.ok(never[1] > 2000); assert.deepEqual(await fights([0, 0]), [0, 0]); const even = await fights(undefined); assert.ok(Math.abs(even[0] / (even[0] + even[1]) - .5) < .05);
await b.close(); assert.deepEqual(errors, []); console.log('odds ok');
