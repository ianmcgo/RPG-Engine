// The refresh message, coming back after a refresh, Settings with its history and links, and the page at the top of the website.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
fs.mkdirSync('/tmp/shots', { recursive: true });
const root = new URL('..', import.meta.url), list = JSON.parse(fs.readFileSync(new URL('src/updates.json', root), 'utf8')), now = list[0].version;
let live = now, body = s => s, down = false;
const server = http.createServer((q, r) => {
  const path = new URL(q.url, 'http://x').pathname; if (down) { r.writeHead(503); r.end(); return; }
  if (path === '/app/dist/version.json') { r.end(JSON.stringify({ version: live })); return; }
  const file = { '/app/': 'index.html', '/app/dist/': 'dist/index.html' }[path]; if (!file) { r.writeHead(404); r.end(); return; }
  r.setHeader('content-type', 'text/html'); r.setHeader('cache-control', 'max-age=600'); r.end(body(fs.readFileSync(new URL(file, root), 'utf8')));
}).listen(0); await new Promise(ok => server.once('listening', ok));
const home = `http://127.0.0.1:${server.address().port}/app/`;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
const page = async o => { const g = await (await b.newContext(o)).newPage(); g.on('pageerror', e => errors.push(e.stack)); await g.goto(home); await g.waitForURL('**/dist/'); await g.waitForFunction(() => window.debug?.p); return g; };
const wake = g => g.evaluate(() => { const real = Date.now; Date.now = () => real() + 60_000; document.dispatchEvent(new Event('visibilitychange')); Date.now = real; });

for (const [name, o] of [['desk', { viewport: { width: 1280, height: 800 } }], ['phone', { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }]]) {
  live = now; body = s => s; const g = await page(o), up = g.locator('#update');
  await g.waitForTimeout(300); assert.equal(await up.isVisible(), false, 'nothing on a first visit');
  assert.equal(await g.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); assert.ok((await g.locator('#play').boundingBox()).x + (await g.locator('#play').boundingBox()).width <= o.viewport.width);
  await g.click('#settings'); await g.screenshot({ path: `/tmp/shots/u-${name}-settings.png` });
  assert.equal(await g.locator('.history section').count(), list.length); assert.equal(await g.locator('.links a:has-text("Patreon")').getAttribute('href'), 'https://www.patreon.com/cw/ianmcg'); assert.equal(await g.locator('.links a:has-text("Website")').getAttribute('href'), 'https://ianmcgo.github.io/website/');
  await g.click('text=Check for updates'); await g.waitForSelector('text=You have the newest version.'); down = true; await g.click('text=Check for updates'); await g.waitForSelector('text=Could not check.'); down = false; await g.click('.sheet .go');
  // A new version comes out while a game runs: it waits for the editor
  live = '99.0'; await g.click('#play'); await wake(g); await g.waitForTimeout(300); assert.equal(await up.isVisible(), false, 'not during a game');
  await g.click('#stop'); assert.match(await up.textContent(), /Version 99\.0 is out/); await g.screenshot({ path: `/tmp/shots/u-${name}-popup.png` });
  await up.locator('text=Later').click(); await wake(g); await g.waitForTimeout(300); assert.equal(await up.isVisible(), false, 'later means later');
  await g.click('#settings'); await g.click('text=Check for updates'); await up.waitFor(); assert.equal(await g.locator('#dlg').isVisible(), false);
  // Refresh right after a change: the change, the map and the place on it all come back, on the new page
  await g.evaluate(() => { const d = window.debug; d.open(d.p.maps[1].id); }); await g.click('#project'); await g.fill('#prname', 'Kept over a refresh'); await g.click('.sheet > .end .go');
  const before = await g.evaluate(() => ({ map: window.debug.m.id, cam: { ...window.debug.cam }, cell: window.debug.cell }));
  body = s => s.replaceAll(`version: "${now}"`, 'version: "99.0"'); assert.notEqual(body(fs.readFileSync(new URL('dist/index.html', root), 'utf8')), fs.readFileSync(new URL('dist/index.html', root), 'utf8'));
  await up.locator('text=Refresh').last().click(); await g.waitForFunction(() => document.querySelector('#update b')?.textContent === 'Updated to version 99.0');
  assert.deepEqual(await g.evaluate(() => ({ map: window.debug.m.id, cam: { ...window.debug.cam }, cell: window.debug.cell })), before); assert.equal(await g.evaluate(() => window.debug.p.name), 'Kept over a refresh');
  await g.screenshot({ path: `/tmp/shots/u-${name}-after.png` }); await g.click("text=What's new"); await g.waitForSelector('.history'); await g.click('.sheet .go');
  await g.reload(); await g.waitForFunction(() => window.debug?.p); await g.waitForTimeout(300); assert.equal(await up.isVisible(), false, 'said once'); console.log(name, 'works');
}

// Inside Claude: no checking, and a game carries on over the reload that Claude does
const c = await b.newContext(), g = await c.newPage(); g.on('pageerror', e => errors.push(e.stack));
await g.addInitScript(() => { window.claude = { use: async () => null, hot: { ready: f => f(JSON.parse(sessionStorage.hot ?? 'null')), snapshot: f => { window.grab = () => { sessionStorage.hot = JSON.stringify(f()); }; } } }; });
let asked = 0; g.on('request', r => { if (r.url().includes('version.json')) asked++; });
await g.goto(home + 'dist/'); await g.waitForFunction(() => window.grab); await g.click('#play'); await g.evaluate(() => { window.game.give(1, 9); window.game.setSwitch('kept', true); window.grab(); });
const had = await g.evaluate(() => window.game.self.bag.get(1)); await g.reload(); await g.waitForFunction(() => window.game?.self); assert.equal(await g.evaluate(() => window.game.self.bag.get(1)), had); assert.equal(await g.evaluate(() => window.game.getSwitch('kept')), true);
await g.click('#stop'); await g.click('#settings'); assert.equal(await g.locator('text=Check for updates').count(), 0); assert.equal(asked, 0);
await b.close(); server.close(); assert.deepEqual(errors, []); console.log('updates: ok');
