// Thousands of fights with the starter monsters, played by a simple but sensible player. Prints a table and checks that the numbers stay fair.
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const out = '/tmp/balance.mjs';
await build({ stdin: { contents: "export * from './src/engine/battle'; export * from './src/engine/items'; export * from './src/starter/items'; export * from './src/starter/monsters'; export { wren } from './src/starter/sample';", resolveDir: new URL('..', import.meta.url).pathname, loader: 'ts' }, bundle: true, format: 'esm', outfile: out });
const { Battle, Self, starterItems, starterKit, starterMonsters, starterSkills, starterEffects, wren } = await import(pathToFileURL(out).href);
let seed = 1; const roll = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const monsters = starterMonsters(), skills = starterSkills(), effects = starterEffects(), of = n => monsters.find(m => m.name === n);
/** `smart` guards against big blows, uses skills on weak spots and heals. Otherwise it only attacks. */
function fight(names, level, smart, self) {
  const me = self ?? new Self(starterItems(), { ...starterKit(), level }, skills); me.pool.effects = effects; const b = new Battle(me, names.map(of), skills, true, roll), full = me.stats().hp, from = me.hp; let rounds = 0;
  while (!b.result && rounds < 200) {
    rounds++; const up = b.standing, at = up.reduce((a, i) => b.foes[i].hp < b.foes[a].hp ? i : a), f = b.foes[at]; let a = { do: 'attack', at };
    if (smart) {
      const known = me.known.filter(s => s.mp <= me.mp), heal = known.find(s => s.kind === 'heal' && s.power), hot = known.filter(s => s.kind === 'magic' && s.power && (s.element === f.m.weak || f.m.defense > 10)).at(-1), hard = known.find(s => s.name === 'Power slash');
      if (up.some(i => b.foes[i].ready)) a = { do: 'guard' }; else if (me.hp < full * .4 && heal) a = { do: 'skill', skill: heal, at }; else if (me.hp < full * .4 && me.useful(me.item('Potion'))) a = { do: 'item', item: me.item('Potion') };
      else if (hot && f.hp > 10) a = { do: 'skill', skill: hot, at }; else if (hard && f.hp > 12) a = { do: 'skill', skill: hard, at };
    }
    b.round(a);
  }
  return { won: b.result === 'won', rounds, lost: (from - me.hp) / full };
}
const table = (names, level, smart = true, n = 2000) => { const r = Array.from({ length: n }, () => fight(names, level, smart)), avg = k => r.reduce((t, x) => t + x[k], 0) / n; const s = { fight: names.join(' + '), level, plays: smart ? 'well' : 'attack only', wins: avg('won'), rounds: +avg('rounds').toFixed(1), 'HP lost': +avg('lost').toFixed(2) }; rows.push(s); return s; }, rows = [];
const easy = [table(['Slime'], 1), table(['Slime'], 1, false), table(['Bat'], 1), table(['Slime', 'Slime'], 1), table(['Mushroom'], 2), table(['Bat', 'Slime'], 2), table(['Boar'], 3), table(['Mushroom', 'Bat'], 3), table(['Ghost'], 4), table(['Skeleton'], 6)];
const duck = [2, 3, 4, 5].map(l => table(['The Duck'], l)), plain = table(['The Duck'], 4, false), golem = table(['Golem'], 8), dragon = [table(['Dragon'], 10), table(['Dragon'], 14), table(['Dragon'], 18)];
console.table(rows);
for (const e of easy) assert.ok(e.wins > .97, `${e.fight} should be safe at level ${e.level}`);
assert.ok(easy[1].rounds >= 2 && easy[1].rounds <= 4 && easy[1]['HP lost'] < .35);
assert.ok(duck[0].wins < .6 && duck[2].wins > .7, 'the boss asks for a few levels'); assert.ok(duck[2].wins - plain.wins > .15, 'guarding and skills matter'); assert.ok(dragon[0].wins < .5 && dragon[2].wins > .7);
// A party of two (the player and the healer from the sample) against bigger groups, everyone choosing for themselves
function band(names, level, size = 2) {
  const w = wren(), us = [new Self(starterItems(), { ...starterKit(), level }, skills)]; while (us.length < size) us.push(new Self(starterItems(), { ...w.kit, level }, skills, w, us[0].pool));
  us[0].pool.effects = effects; const b = new Battle(us, names.map(of), skills, true, roll); let rounds = 0;
  while (!b.result && rounds++ < 200) b.round(us.map(me => { if (me.down) return null; const at = b.standing.reduce((a, i) => b.foes[i].hp < b.foes[a].hp ? i : a), heal = me.known.find(s => s.kind === 'heal' && s.power && s.mp <= me.mp), weak = us.findIndex(q => !q.down && q.hp < q.stats().hp * .45); return b.standing.some(i => b.foes[i].ready) ? { do: 'guard' } : heal && weak >= 0 ? { do: 'skill', skill: heal, at: weak } : { do: 'attack', at }; }));
  return { won: b.result === 'won', rounds, down: us.filter(q => q.down).length };
}
const pair = (names, level, size) => { const r = Array.from({ length: 1000 }, () => band(names, level, size)), avg = k => r.reduce((t, x) => t + x[k], 0) / r.length; return { fight: names.join(' + '), level, size: size ?? 2, wins: avg('won'), rounds: +avg('rounds').toFixed(1), fallen: +avg('down').toFixed(2) }; };
const two = [pair(['Slime', 'Slime', 'Slime'], 2), pair(['Mushroom', 'Bat', 'Slime'], 3), pair(['The Duck'], 2), pair(['The Duck'], 3), pair(['Golem'], 7), pair(['Dragon'], 10), pair(['Dragon'], 14), pair(['Dragon'], 10, 4)];
console.table(two); assert.ok(two[0].wins > .97 && two[1].wins > .95 && two[3].wins > .7, 'two fight better than one'); assert.ok(two[5].wins < .8, 'the dragon still bites');
fs.rmSync(out); console.log('balance ok');
