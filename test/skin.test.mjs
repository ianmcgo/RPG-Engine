// The editor's own colors: picked in Settings, remembered in the browser, readable everywhere, and never in the game.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const open = async (o, before) => { const g = await (await b.newContext(o)).newPage(); g.setDefaultTimeout(5000); g.on('pageerror', e => errors.push(e.stack)); if (before) await g.addInitScript(before); await g.goto(new URL('../dist/index.html', import.meta.url).href); await g.waitForFunction(() => window.debug?.p); return g; };
const css = (g, s, k = 'backgroundColor') => g.locator(s).first().evaluate((e, k) => getComputedStyle(e)[k], k), rgb = h => `rgb(${[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(', ')})`;
const sheet = async g => { await g.click('#settings'); await g.click('text=Editor colors'); }, done = g => g.click('#dlg .go >> text=Done');
/** All writing that can be seen and is under the wanted contrast, against the nearest filled background. */
const poor = (g, s, want) => g.locator(s).first().evaluate((root, want) => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), nums = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; }, lum = c => { const [r, g, b] = nums(c).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; }, out = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) { const e = walk.currentNode.parentElement; if (!walk.currentNode.data.trim() || !e.checkVisibility() || e.closest(':disabled,[aria-hidden=true],.sampler,option')) continue; let q = e; while (q && nums(getComputedStyle(q).backgroundColor)[3] < 128) q = q.parentElement; const [x, y] = [lum(getComputedStyle(e).color), lum(getComputedStyle(q ?? document.body).backgroundColor)].sort((a, b) => b - a), k = (x + .05) / (y + .05); if (k < want) out.push(`${k.toFixed(1)} ${walk.currentNode.data.slice(0, 30)} (${e.className} on ${q?.className || q?.id})`); }
  return out;
}, want);

const g = await open({ viewport: { width: 1280, height: 800 }, colorScheme: 'light' }), before = await g.evaluate(() => JSON.stringify(window.debug.p));
assert.equal(await css(g, '#side'), rgb('#f4f2f8')); assert.equal(await css(g, 'body'), rgb('#e3dfec')); await g.emulateMedia({ colorScheme: 'dark' }); assert.equal(await css(g, '#side'), rgb('#2c253c'), 'the usual colors follow the device'); await g.emulateMedia({ colorScheme: 'light' });
// Every ready-made look, in the places with the most kinds of writing.
await g.click('[data-t=people]'); const hero = await g.evaluate(() => { const d = window.debug, r = document.getElementById('map').getBoundingClientRect(), k = devicePixelRatio, h = d.p.people?.[0] ?? d.p.hero; return [r.left + ((h.x + .5) * d.cell - d.cam.x) / k, r.top + ((h.y + .5) * d.cell - d.cam.y) / k]; }); await g.mouse.click(...hero);
const mixed = { back: '#000000', box: '#ffffff', text: '#222222', button: '#fff200' };
for (let i = 1; i <= 10; i++) {
  await sheet(g); if (i < 10) await g.click(`#skin${i}`); else for (const [k, v] of Object.entries(mixed)) await g.fill('#skin-' + k, v);
  const name = i < 10 ? (await g.textContent(`#skin${i}`)).slice(1) : 'Own'; if (i < 10) assert.equal(await g.getAttribute(`#skin${i}`, 'aria-pressed'), 'true');
  const look = async (s, at) => assert.deepEqual(await poor(g, s, 4.4), [], `${name}: ${at}`);
  await look('#dlg', 'color sheet'); if (i === 7 || i === 10) await g.screenshot({ path: `/tmp/shots/skin-${name}-sheet.png` }); await done(g); await look('#app', 'event open'); if ([5, 8, 10].includes(i)) await g.screenshot({ path: `/tmp/shots/skin-${name}.png` });
  await g.click('[data-t=paint]'); await look('#app', 'tiles'); await g.click('[data-t=people]'); await g.mouse.click(...hero); await g.click('#project'); await look('#dlg', 'project'); await done(g);
}
// Its own colors are kept over a reload; the project knows nothing about them.
assert.equal(await css(g, '#side'), rgb('#ffffff')); await g.reload(); await g.waitForFunction(() => window.debug?.p); assert.equal(await css(g, '#side'), rgb('#ffffff')); assert.equal(await css(g, 'body'), rgb('#000000')); assert.equal(await css(g, 'body', 'color'), rgb('#222222'));
assert.equal(await g.evaluate(() => 'skin' in window.debug.p), false); assert.equal(before.includes('#fff200'), false);
// The game's own boxes stay as they are.
await g.click('#play'); await g.evaluate(() => { window.game.trial({ id: -1, name: 'T', look: -1, x: 0, y: 0, dir: 'down', wander: false, trigger: 'act', when: [], steps: [{ do: 'say', text: 'Hello' }] }); }); await g.waitForSelector('#speech.done'); assert.equal(await css(g, '#speech'), rgb('#33285c')); assert.equal(await css(g, '#speech', 'color'), rgb('#ffffff')); await g.screenshot({ path: '/tmp/shots/skin-game.png' }); await g.evaluate(() => document.getElementById('stop').click());
// Writing nobody can read is told about, in colors that can always be read, and fixed with one tap.
await sheet(g); assert(!await g.isVisible('.unread')); await g.fill('#skin-text', '#ffffff'); assert(await g.isVisible('.unread')); await g.click('#readable'); assert(!await g.isVisible('.unread')); assert.equal(await g.inputValue('#skin-text'), '#000000');
await g.click('#skin0'); await done(g); assert.equal(await css(g, '#side'), rgb('#f4f2f8'), 'usual again'); assert.equal(await g.evaluate(() => document.documentElement.getAttribute('style') || ''), ''); await g.reload(); await g.waitForFunction(() => window.debug?.p); assert.equal(await css(g, '#side'), rgb('#f4f2f8'));

// Phone, nonsense in storage, and storage that is blocked.
const m = await open({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }); await m.tap('#settings'); await m.screenshot({ path: '/tmp/shots/skin-phone-settings.png' }); await m.tap('text=Editor colors'); await m.tap('#skin6'); await m.screenshot({ path: '/tmp/shots/skin-phone-sheet.png' }); assert.equal(await m.evaluate(() => document.documentElement.scrollWidth), 360); await done(m); await m.screenshot({ path: '/tmp/shots/skin-phone.png' });
const odd = await open({ colorScheme: 'light' }, () => localStorage.setItem('tile-rpg-maker-skin', '{"back":"red","box":4}')); assert.equal(await css(odd, '#side'), rgb('#f4f2f8'));
const shut = await open({ colorScheme: 'light' }, () => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } })); await sheet(shut); await shut.click('#skin5'); assert.equal(await css(shut, '#side'), rgb('#182d54'));
await b.close(); assert.deepEqual(errors, []); console.log('skin ok');
