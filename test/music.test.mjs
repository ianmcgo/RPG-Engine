// Music on maps, in fights, on the title and from steps; the loudness sliders; picking songs in the editor; and files of one's own.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const open = async o => { const g = await (await b.newContext(o)).newPage(); g.setDefaultTimeout(8000); g.on('pageerror', e => { errors.push(e.stack); console.log(e.stack); }); await g.goto(new URL('../dist/index.html', import.meta.url).href); await g.waitForFunction(() => window.debug?.p); return g; };
let g = await open({ viewport: { width: 1280, height: 800 } });
const shot = n => g.screenshot({ path: `/tmp/shots/m-${n}.png` }), heard = k => g.waitForFunction(k => debug.music.playing === k, k, { timeout: 15000 }), steps = async s => { await g.waitForFunction(() => !window.game.current); await g.evaluate(s => window.game.trial({ id: -1, name: 'T', look: -1, x: 0, y: 0, dir: 'down', wander: false, trigger: 'act', when: [], steps: s }), s); }, back = () => g.click('.sheet .end >> text=Back'), sheet = async () => { await g.click('#project'); await g.click('text=Edit music and sounds'); };

// Maps have their own music, and going through a door changes it
await g.click('#play'); await heard('village'); await steps([{ do: 'go', to: { map: 2, x: 5, y: 6 }, dir: '' }]); await heard('home');
// A step changes it, silence is silence, and the map's own comes back
await steps([{ do: 'music', song: 'sad' }]); await heard('sad'); assert.equal(await g.evaluate(() => window.game.snapshot().song), 'sad'); await steps([{ do: 'music', song: 'none' }]); await heard(''); await steps([{ do: 'music', song: '' }]); await heard('home');
await steps([{ do: 'sound', sound: 'coin' }]);
// A fight has its own, then a tune for winning, and then the map's again
await steps([{ do: 'battle', foes: [1], run: true, lose: 'over', song: 'boss', win: [], lost: [] }]); await heard('boss'); await g.waitForSelector('#battle:not([hidden])');
await g.evaluate(() => { window.game.self.stats && 0; debug.p.monsters[0].hp = 1; }); for (let i = 0; i < 60 && await g.evaluate(() => debug.music.key !== 'win'); i++) { await g.keyboard.press('Enter'); await g.waitForTimeout(150); }
await heard('win'); for (let i = 0; i < 20 && await g.locator('#battle').isVisible(); i++) { await g.keyboard.press('Enter'); await g.waitForTimeout(200); } await heard('home');
// Loudness, by mouse and by keys, and it is remembered. The hero stays put meanwhile.
const at = () => g.evaluate(() => [window.game.hero.x, window.game.hero.y]), was = await at(); await g.click('#volBtn'); await shot('volume'); const r = g.locator('#volume input').first(); await r.focus(); await g.keyboard.press('ArrowLeft'); await g.keyboard.press('ArrowLeft'); assert.equal(await r.inputValue(), '5'); assert.deepEqual(await at(), was);
await g.keyboard.press('Escape'); assert.equal(await g.locator('#volume').isVisible(), false); assert.equal(await g.locator('#menu').isVisible(), false); assert.equal(await g.evaluate(() => JSON.parse(localStorage.getItem('tile-rpg-maker-volume')).music), 5);
await g.click('#stop'); await heard('');

// Trying songs out in the editor
await sheet(); await shot('sheet'); const row = n => g.locator('.when', { has: g.locator(`span:text-is("${n}")`) }); await row('Title screen').locator('.listen').click(); await heard('title'); await row('Battles').locator('.listen').click(); await heard('battle'); await row('Battles').locator('select').selectOption('castle'); await heard('castle'); await row('Battles').locator('.listen').click(); await heard('');
await row('Battles').locator('.listen').click(); await heard('castle'); await g.evaluate(() => document.querySelector('dialog').close()); await heard('');
assert.equal(await g.evaluate(() => debug.p.music.battle), 'castle'); await g.click('#undo'); assert.equal(await g.evaluate(() => debug.p.music.battle), 'battle');
// The music of a map
await g.click('#project'); await g.click('[aria-label="Edit Mossford"]'); await shot('map'); await row('Music').locator('select').selectOption('field'); assert.equal(await g.evaluate(() => debug.m.music), 'field'); await row('Music').locator('select').selectOption('keep'); assert.equal(await g.evaluate(() => 'music' in debug.m), false); await g.click('.sheet >> text=Done'); await g.click('#undo'); await g.click('#undo'); assert.equal(await g.evaluate(() => debug.m.music), 'village');

// Files of one's own: a good one, a broken one, used as music and as a sound, and still there after a reload
const wav = secs => { const n = secs * 8000, d = Buffer.alloc(44 + n * 2); d.write('RIFF', 0); d.writeUInt32LE(36 + n * 2, 4); d.write('WAVEfmt ', 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(8000, 24); d.writeUInt32LE(16000, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write('data', 36); d.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) d.writeInt16LE(Math.sin(i / 5) * 9000, 44 + i * 2); return d; };
await sheet(); await g.locator('.sheet input[type=file]').setInputFiles([{ name: 'My hum.wav', mimeType: 'audio/wav', buffer: wav(2) }, { name: 'not a song.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('hello') }]); await g.waitForSelector('text=not a song.mp3 is not a sound'); await shot('own');
assert.deepEqual(await g.evaluate(() => debug.p.clips.map(c => [c.id, c.name, c.data.slice(0, 15)])), [[1, 'My hum', 'data:audio/wav;']]); await row('Title screen').locator('select').selectOption({ label: 'My hum' }); await row('Title screen').locator('.listen').click(); await heard('own:1'); await back(); await heard(''); await g.click('.sheet >> text=Done');
await g.waitForTimeout(800); await g.reload(); await g.waitForFunction(() => window.debug?.p); assert.equal(await g.evaluate(() => debug.p.clips.length + debug.p.music.title), '1own:1');
await sheet(); await g.click('[aria-label="Remove My hum"]'); await g.waitForSelector('text=My hum is gone'); assert.equal(await row('Title screen').locator('select').evaluate(s => s.selectedOptions[0].textContent), 'Deleted'); await back(); await g.click('.sheet >> text=Done'); await g.click('#undo'); assert.match(await g.evaluate(() => debug.p.clips[0].data), /^data:audio\/wav/);
await g.click('#play'); await g.waitForFunction(() => window.game?.running); await steps([{ do: 'music', song: 'own:1' }, { do: 'sound', sound: 'own:1' }]); await heard('own:1'); await g.click('#stop');
// Steps in the event editor
await g.evaluate(() => { debug.m.events[0].steps = [{ do: 'music', song: 'sad' }, { do: 'sound', sound: 'coin' }, { do: 'battle', foes: [1], run: true, lose: 'over', win: [], lost: [] }]; }); await g.click('[data-t=people]'); const spot = await g.evaluate(() => { const e = debug.m.events[0], r = document.querySelector('#map').getBoundingClientRect(), d = devicePixelRatio; return [r.x + ((e.x + .5) * debug.cell - debug.cam.x) / d, r.y + ((e.y + .5) * debug.cell - debug.cam.y) / d]; }); await g.mouse.click(...spot);
await g.waitForSelector('[data-do=music]'); await g.locator('[data-do=music] .listen').click(); await heard('sad'); await g.locator('[data-do=music] select').selectOption(''); await heard('village'); await g.locator('[data-do=music] .listen').click(); await heard(''); await g.locator('[data-do=sound] select').selectOption('magic'); await g.locator('[data-do=battle] .listen').click(); await heard('battle'); await shot('steps'); assert.deepEqual(await g.evaluate(() => debug.m.events[0].steps.slice(0, 2)), [{ do: 'music', song: '' }, { do: 'sound', sound: 'magic' }]);

// A project from before there was music gets some, by the look of each map
const old = await g.evaluate(async () => { const p = debug.sample(), t = JSON.stringify(p, (k, v) => v instanceof Uint32Array ? undefined : v); return t.length > 0; }); assert.ok(old);
g = await open({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
await g.locator('#open').setInputFiles(new URL('./v2.json', import.meta.url).pathname); await g.waitForSelector('text=Opened'); const maps = await g.evaluate(() => debug.p.maps.map(m => m.music)); console.log('old maps get', maps); assert.ok(maps[0]); assert.equal(await g.evaluate(() => debug.p.music.title), 'title');
// On a phone
await g.tap('#play'); await g.waitForFunction(() => window.game?.running); await g.tap('#volBtn'); await shot('phone-volume'); const box = await g.locator('#volume').boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= 390); await g.tap('#stop'); await g.tap('#project'); await g.tap('text=Edit music and sounds'); await shot('phone-sheet'); assert.ok(await g.evaluate(() => document.querySelector('dialog').scrollWidth <= document.querySelector('dialog').clientWidth));
await b.close(); assert.deepEqual(errors, []); console.log('music ok');
