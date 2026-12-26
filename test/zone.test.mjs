// Marking where random battles happen: every tool, undo, saving, resizing, and the game keeping to the marks.
import { chromium } from 'playwright-core';
import assert from 'node:assert';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const open = async o => { const c = await b.newContext({ acceptDownloads: true, ...o }), g = await c.newPage(); g.on('pageerror', e => errors.push(e.message)); await g.goto('file://' + process.cwd() + '/dist/index.html'); await g.waitForFunction(() => window.debug?.p); await g.waitForTimeout(400); return g; };
const at = (g, x, y) => g.evaluate(([x, y]) => { const d = window.debug, r = document.getElementById('map').getBoundingClientRect(), k = devicePixelRatio; return [r.left + ((x + .5) * d.cell - d.cam.x) / k, r.top + ((y + .5) * d.cell - d.cam.y) / k]; }, [x, y]);
const g = await open({ viewport: { width: 1280, height: 800 } }), marks = () => g.evaluate(() => { const m = window.debug.m; return [...m.zone].flatMap((v, i) => v ? [`${i % m.w},${Math.floor(i / m.w)}`] : []); }), tiles = () => g.evaluate(() => ['ground', 'detail', 'object', 'above'].map(l => window.debug.m[l].join()).join('|'));
const drag = async (a, z) => { await g.mouse.move(...await at(g, ...a)); await g.mouse.down(); await g.mouse.move(...await at(g, ...z), { steps: 6 }); await g.mouse.up(); }, tap = async (x, y) => g.mouse.click(...await at(g, x, y));
await g.evaluate(() => window.debug.use(window.debug.blankProject(20, 14))); await g.waitForTimeout(200);

// ---- From the map's settings to marking, with every tool
await g.click('#project'); await g.click('[aria-label="Edit First map"]'); assert.equal(await g.locator('text=Mark where on the map').count(), 0, 'nothing to place without monsters');
await g.click('button:has-text("Add a group")'); await g.selectOption('[aria-label="Add a monster"]', { label: 'Slime' }); await g.waitForSelector('text=Where: anywhere on this map'); await g.click('text=Mark where on the map');
const was = await tiles(); assert.match(await g.textContent('#zonePane'), /Anywhere on this map/);
await drag([2, 2], [4, 2]); assert.deepEqual(await marks(), ['2,2', '3,2', '4,2']); await g.click('#undo'); assert.deepEqual(await marks(), []); await g.click('#redo'); assert.equal((await marks()).length, 3);
await g.click('[data-t=box]'); await drag([6, 6], [9, 8]); assert.equal((await marks()).length, 15); assert.match(await g.textContent('#zonePane'), /Only on the 15 marked squares/);
await g.click('[data-t=erase]'); await drag([6, 6], [9, 6]); assert.equal((await marks()).length, 11); await g.screenshot({ path: '/tmp/shots/zone.png' });
await g.click('text=Mark whole map'); assert.equal((await marks()).length, 280); await g.click('#undo'); assert.equal((await marks()).length, 11); await g.click('#zonePane >> text=Clear'); assert.equal((await marks()).length, 0); await g.click('#undo');
assert.equal(await tiles(), was, 'tiles are left alone');

// ---- Fill marks one patch: a pond of other ground
await g.click('#zonePane >> text=Done'); assert.ok(await g.locator('#pal').isVisible()); await g.evaluate(() => { const m = window.debug.m; for (let y = 10; y < 12; y++) for (let x = 12; x < 15; x++) m.ground[y * m.w + x] = 65537 + 10; });
await g.selectOption('#layer', 'zone'); await g.click('#zonePane >> text=Clear'); await g.click('[data-t=fill]'); await tap(13, 11); assert.deepEqual(await marks(), ['12,10', '13,10', '14,10', '12,11', '13,11', '14,11']);
// The copy tool is about tiles, so it goes back to them.
await g.click('[data-t=copy]'); assert.equal(await g.locator('#zonePane').isVisible(), false); assert.equal(await g.inputValue('#layer'), 'auto'); await g.click('[data-t=paint]');

// ---- Kept in the file, through a resize, and in a copy of the map
const kept = await marks(); await g.click('#project'); const [dl] = await Promise.all([g.waitForEvent('download'), g.click('text=Save to file')]); await dl.saveAs('/tmp/zone.json');
await g.evaluate(() => window.debug.use(window.debug.blankProject(5, 5))); await g.setInputFiles('#open', '/tmp/zone.json'); await g.waitForFunction(() => window.debug.m.w === 20); assert.deepEqual(await marks(), kept);
await g.click('#project'); await g.click('[aria-label="Edit First map"]'); await g.waitForSelector('text=Where: only on 6 marked squares'); await g.fill('#mw', '30'); await g.click('text=Resize'); assert.deepEqual(await marks(), kept); await g.click('#undo'); assert.deepEqual(await marks(), kept);

// ---- In the game: only on the marks, and everywhere when there are none
const walk = (x, y) => g.evaluate(([x, y]) => { const G = window.game; G.hero.x = x; G.hero.y = y; let n = 0; const begin = G.begin; G.begin = () => { n++; }; for (let i = 0; i < 200; i++) G.prowl(); G.begin = begin; return n; }, [x, y]);
await g.click('#play'); assert.equal(await walk(3, 3), 0, 'safe off the marks'); assert.ok(await walk(13, 11) > 3, 'fights on the marks'); await g.click('#stop');
await g.selectOption('#layer', 'zone'); await g.click('#zonePane >> text=Clear'); await g.click('#play'); assert.ok(await walk(3, 3) > 3, 'everywhere when nothing is marked'); await g.click('#stop');
// Files from before this have no marks.
for (const f of ['v1', 'v2']) { await g.setInputFiles('#open', `test/${f}.json`); await g.waitForTimeout(400); assert.equal((await marks()).length, 0); }

// ---- On a phone, in the sample wood
const m = await open({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
await m.evaluate(() => window.debug.open(4)); await m.selectOption('#layer', 'zone'); await m.tap('[data-t=fill]'); await m.touchscreen.tap(...await at(m, 9, 12)); await m.waitForTimeout(200); await m.screenshot({ path: '/tmp/shots/p-zone.png' });
assert.ok(await m.evaluate(() => window.debug.m.zone.some(v => v)));
await m.tap('#zonePane >> text=Monsters here'); await m.waitForSelector('dialog[open] >> text=Mark where on the map'); await m.waitForTimeout(200); await m.screenshot({ path: '/tmp/shots/p-zone-map.png' }); await m.tap('dialog >> text=Mark where on the map'); assert.equal(await m.locator('dialog[open]').count(), 0);
await b.close(); assert.deepEqual(errors, []); console.log('zone ok');
