import type { Dir, GameEvent, Project } from './project';
import type { Art } from './render';
import { Game, Choice } from './play';
import { loadMeta, newStep, Meta, Plugin, DIRS, TESTS, addSteps, dropSteps } from './plugins';

export interface Report { meta: Meta | null; /** It must not be switched on like this */ errors: string[]; /** Odd, but it runs */ notes: string[]; seconds: number }
let count = 0;
const pause = () => new Promise<void>(ok => { const c = new MessageChannel(); c.port1.onmessage = () => ok(); c.port2.postMessage(0); });

/** Runs a plugin in a hidden copy of the project: walks around, talks, presses its buttons and runs each of its steps. */
export async function check(code: string, project: Project, art: Art, values: Record<string, unknown> = {}, stopped: () => boolean = () => false): Promise<Report> {
  const out: Report = { meta: null, errors: [], notes: [], seconds: 0 };
  try { out.meta = await loadMeta(code); } catch (e) { out.errors.push((e as Error).message); return out; }
  const id = TESTS + ++count, plugin: Plugin = { id, code, on: true, asked: '', values, meta: out.meta };
  const p: Project = { ...structuredClone({ ...project, plugins: [] }), plugins: [plugin] };
  addSteps(plugin);
  const cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;left:-9999px;top:0;width:390px;height:700px'; document.body.append(cv);
  let choice: Choice | null = null, broken = '';
  const game = new Game(p, art, cv, { say() { /* nobody reads it */ }, typed: () => true, choose: c => { choice = c; }, fault: (_, m) => { broken ||= m; } }, undefined, { manual: true });
  const r = game.runners[0];
  // The same walk every time, so a fix can be tested against what went wrong.
  let seed = 7; const roll = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n; };
  let held: Dir | null = null; const keys = Object.keys(out.meta.buttons), down: Record<string, boolean> = {};
  async function run(seconds: number, until: () => boolean, walk: boolean) {
    for (let t = 0; t < seconds && !broken && !until() && !stopped(); t += 1 / 30) {
      const n = Math.round(t * 30);
      if (n % 12 === 0) { if (held) game.release(held); held = walk ? DIRS[roll(4)] : null; if (held) game.press(held); }
      if (n % 9 === 4) { if (choice) game.pick(roll(choice.options.length)); else game.act(); }
      if (n % 7 === 3 && keys.length) { const k = keys[roll(keys.length)]; if (r.buttons[k]?.shown || down[k]) { down[k] = !down[k]; game.button(id, k, down[k]); } }
      game.frame(1 / 30); out.seconds += 1 / 30;
      for (const from = performance.now(); !r.idle && !broken;) { await pause(); if (performance.now() - from > 2500) { r.fail('It stopped answering. There is probably a loop that never ends.'); } }
    }
    for (const k of keys) if (down[k]) { down[k] = false; game.button(id, k, false); }
    if (held) { game.release(held); held = null; }
  }
  const quiet = () => !game.current && !game.where.busy;
  try {
    await run(15, () => false, true); await run(60, quiet, false);
    if (!broken && !quiet() && !stopped()) out.notes.push('Something it started was still going after a minute. It may be waiting for the player, or it may never end.');
    for (const [key, def] of Object.entries(out.meta.steps)) {
      if (broken || stopped()) break;
      const step = newStep(id, key, def.fields); for (const f of def.fields) { if ((f.kind === 'switch' || f.kind === 'number') && !step[f.key]) step[f.key] = 'test'; if (f.kind === 'item' && !step[f.key]) step[f.key] = p.items[0]?.id ?? 0; if (f.kind === 'steps') step[f.key] = [{ do: 'wait', time: 0.1 }]; }
      // Once with everything as it starts, then with a place picked and the other choices.
      const second = { ...step }; for (const f of def.fields) { if (f.kind === 'place') second[f.key] = { map: p.hero.map, x: p.hero.x, y: p.hero.y }; if (f.kind === 'pick' && f.from?.length) second[f.key] = f.from[f.from.length - 1][0]; if (f.kind === 'long' || f.kind === 'text') second[f.key] = 'Test'; }
      for (const s of [step, second]) {
        await run(20, quiet, false); if (broken || stopped()) break;
        const h = game.where, ev: GameEvent = { id: TESTS, name: 'Test', look: -1, x: h.x, y: h.y, dir: 'down', wander: false, trigger: 'act', when: [], steps: [s] };
        game.trial(ev); await run(60, quiet, false);
        if (!broken && !quiet()) { out.notes.push(`The step "${def.label}" was still going after a minute. It may be waiting for the player, or it may never end.`); break; }
      }
    }
    await run(3, () => false, true);
    for (const l of game.log) { if (l.match(/^There is no (map|item) called/) && !out.notes.includes(l + '.')) out.notes.push(l + '.'); }
    if (broken) out.errors.push(broken);
    else { if (!r.did && !r.drew) out.notes.push('It ran, but it never did or showed anything during the test.'); if (r.slow > 400) out.notes.push('It answers slowly, so the game may stutter.'); }
  } finally { game.stop(); cv.remove(); dropSteps(k => k.startsWith(id + '.')); }
  return out;
}
