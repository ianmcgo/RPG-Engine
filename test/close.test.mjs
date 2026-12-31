// Everything that pops up has an X in its top right corner that closes it, in the editor and in the game.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), errors = [];
for (const [n, o] of [['phone', { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }], ['wide', { viewport: { width: 1280, height: 800 } }], ['low', { viewport: { width: 780, height: 360 }, hasTouch: true, isMobile: true }]]) {
  const g = await (await b.newContext(o)).newPage(); g.setDefaultTimeout(8000); g.on('pageerror', e => { errors.push(e.stack); console.log(e.stack); });
  await g.goto(new URL('../dist/index.html', import.meta.url).href); await g.waitForFunction(() => window.debug?.p);
  const shot = k => g.screenshot({ path: `/tmp/shots/x-${n}-${k}.png` }), run = (...steps) => g.evaluate(steps => { window.game.trial({ id: -1, name: 'T', look: -1, x: 0, y: 0, dir: 'down', wander: false, trigger: 'act', when: [], steps }); }, steps);
  /** Checks that the X can be seen and hit, and sits in the corner of its box, then presses it. */
  const x = async (box, sel, gone = box) => {
    const [q, r] = [await g.locator(box).first().boundingBox(), await g.locator(sel).boundingBox()], v = o.viewport; await shot(box.replace(/\W+/g, '') + (await g.locator('.sheet h2').first().textContent().catch(() => '')).replace(/\W+/g, '').slice(0, 12));
    assert.ok(r.width >= 40 && r.height >= 40, `${n} ${sel}: big enough to tap`); assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= v.width && r.y + r.height <= v.height, `${n} ${sel}: on the screen`);
    assert.ok(Math.abs(q.x + q.width - r.x - r.width) <= 18 && Math.abs(Math.max(0, q.y) - r.y) <= 18, `${n} ${sel}: in the corner ${JSON.stringify([q, r])}`);
    assert.ok(await g.evaluate(([s, x, y]) => !!document.elementFromPoint(x, y)?.closest(s), [sel, r.x + r.width / 2, r.y + r.height / 2]), `${n} ${sel}: nothing on top`);
    await g.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await g.locator(gone).first().waitFor({ state: 'hidden' });
  };
  const sheets = await (async () => { await g.click('#project'); const all = await g.locator('.sheet button').allTextContents(); await x('#dlg', '#dlg>.shut'); return all.filter(t => /^Edit |^New map|^Make a game/.test(t)); })(); assert.ok(sheets.length > 10, sheets.join());
  for (const t of sheets) { await g.click('#project'); await g.locator(`.sheet button:text-is("${t}")`).first().click(); await g.waitForFunction(() => document.querySelector('#dlg').lastElementChild.className === 'shut'); await g.evaluate(() => { const d = document.querySelector('#dlg'); d.scrollTop = 1e6; }); await x('#dlg', '#dlg>.shut'); }
  await g.click('#settings'); await x('#dlg', '#dlg>.shut'); await g.click('#project'); await g.keyboard.press('Escape'); await g.locator('#dlg').waitFor({ state: 'hidden' });
  await g.click('#play'); await g.waitForFunction(() => window.game);
  await g.click('#menuBtn'); const corner = n === 'phone' ? '.cmds .out' : '.box>.shut', part = n === 'phone' ? '.cmds' : '.body'; for (const t of ['items', 'equip', 'status', 'settings', 'save']) { await g.click(`#menu [data-k=tab-${t}]`); await shot('menu-' + t); } await x('#menu ' + part, '#menu ' + corner);
  await g.click('#volBtn'); await x('#volume', '#volume .shut'); await g.click('#debug>button'); await x('#debug .panel', '#debug .shut');
  await run({ do: 'save' }, { do: 'switch', name: 'after', on: 'on' }); await g.waitForSelector('#menu [data-k=s0]'); await x('#menu ' + part, '#menu ' + corner); await g.waitForFunction(() => window.game.getSwitch('after'));
  await run({ do: 'shop', goods: [1, 4, 5], sell: true, percent: 100 }); await g.waitForSelector('#shop .row'); await x('#shop ' + part, '#shop ' + corner); await g.waitForFunction(() => !window.game.current);
  await g.evaluate(() => window.game.self.give(1, 2)); await run({ do: 'battle', foes: [1, 1], run: true, lose: 'over', win: [], lost: [] }); await g.waitForSelector('#battle .cmds', { timeout: 20000 }); assert.equal(await g.locator('#battle .shut').isVisible(), false, 'a fight itself cannot be closed');
  await g.click('#battle .cmds button:has-text("Items")'); await shot('fight-items'); await x('#battle .body', '#battle .shut', '#battle .list'); await g.click('#battle .cmds button:has-text("Attack")'); await x('#battle .body', '#battle .shut', '#battle .ask'); await g.waitForSelector('#battle .cmds');
  await g.evaluate(k => localStorage.setItem(k, '0.1'), 'tile-rpg-maker-version'); await g.reload(); await g.waitForSelector('#update b'); await x('#update', '#update>.shut');
  console.log(n);
}
assert.deepEqual(errors, []); await b.close(); console.log('ok');
