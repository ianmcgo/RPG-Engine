// Thousands of fights with the starter monsters, played by a simple but sensible player. Prints a table and checks that the numbers stay fair.
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const out = '/tmp/balance.mjs';
await build({ stdin: { contents: "export * from './src/engine/battle'; export * from './src/engine/items'; export { starterClasses } from './src/engine/classes'; export * from './src/starter/items'; export * from './src/starter/monsters'; export { wren } from './src/starter/sample';", resolveDir: new URL('..', import.meta.url).pathname, loader: 'ts' }, bundle: true, format: 'esm', outfile: out });
const { Battle, Self, starterItems, starterKit, starterMonsters, starterSkills, starterEffects, starterClasses, wren } = await import(pathToFileURL(out).href);
let seed = 1; const roll = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const monsters = starterMonsters(), skills = starterSkills(), effects = starterEffects(), of = n => monsters.find(m => m.name === n);
/** `smart` guards against big blows, uses skills on weak spots and heals. Otherwise it only attacks. */
function fight(names, level, smart, self) {
  const me = self ?? new Self(starterItems(), { ...starterKit(), level }, skills); me.pool.effects = effects; const b = new Battle(me, names.map(of), skills, true, roll), full = me.stats().hp, from = me.hp; let rounds = 0;
  while (!b.result && rounds < 200) {
    rounds++; const up = b.standing, at = up.reduce((a, i) => b.foes[i].hp < b.foes[a].hp ? i : a), f = b.foes[at]; let a = { do: 'attack', at };
    if (smart) {
      const known = me.known.filter(s => s.mp <= me.mp), heal = known.find(s => s.kind === 'heal' && s.power), hot = known.filter(s => s.kind === 'magic' && s.power && (s.element === f.m.weak || f.m.defense > 10 || me.job && me.amount(s) > me.stats().attack)).at(-1), hard = known.find(s => s.name === 'Power slash');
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
// A party (the player and copies of the healer from the sample), everyone playing as sensibly as above. `grows` is the project setting that toughens monsters.
function band(names, level, size, grows) {
  const w = wren(), us = [new Self(starterItems(), { ...starterKit(), level }, skills)]; while (us.length < size) us.push(new Self(starterItems(), { ...w.kit, level }, skills, w, us[0].pool));
  us[0].pool.effects = effects; const b = new Battle(us, names.map(of), skills, true, roll, grows), full = us.reduce((n, q) => n + q.stats().hp, 0); let rounds = 0;
  while (!b.result && rounds++ < 200) b.round(us.map(me => {
    if (me.down) return null; const up = b.standing, at = up.reduce((a, i) => b.foes[i].hp < b.foes[a].hp ? i : a), f = b.foes[at], known = me.known.filter(s => s.mp <= me.mp), heal = known.find(s => s.kind === 'heal' && s.power && !s.raises), hot = known.filter(s => s.kind === 'magic' && s.power && (s.element === f.m.weak || f.m.defense > 10)).at(-1), hard = known.find(s => s.name === 'Power slash'), weak = us.findIndex(q => !q.down && q.hp < q.stats().hp * .4), potion = me.item('Potion');
    if (up.some(i => b.foes[i].ready)) return { do: 'guard' }; if (weak >= 0 && heal) return { do: 'skill', skill: heal, at: weak }; if (weak >= 0 && us[weak].useful(potion)) return { do: 'item', item: potion, at: weak };
    return hot && f.hp > 10 ? { do: 'skill', skill: hot, at } : hard && f.hp > 12 ? { do: 'skill', skill: hard, at } : { do: 'attack', at };
  }));
  return { won: b.result === 'won', rounds, lost: 1 - us.reduce((n, q) => n + q.hp, 0) / full };
}
const group = (names, level) => { const run = (size, grows) => { const r = Array.from({ length: 800 }, () => band(names, level, size, grows)), avg = k => r.reduce((t, x) => t + x[k], 0) / r.length; return { wins: avg('won'), lost: avg('lost') }; }; return { fight: names.join(' + '), level, one: run(1, true), two: run(2, true), four: run(4, true), old: run(2, false) }; };
const small = [group(['Slime'], 1), group(['Slime', 'Slime'], 1), group(['Mushroom', 'Bat'], 3), group(['Boar'], 3), group(['Skeleton'], 6)], hard = { duck2: group(['The Duck'], 2), duck3: group(['The Duck'], 3), duck4: group(['The Duck'], 4), golem: group(['Golem'], 8), dragon10: group(['Dragon'], 10), dragon14: group(['Dragon'], 14), dragon18: group(['Dragon'], 18) };
console.table([...small, ...Object.values(hard)].map(g => ({ fight: g.fight, level: g.level, ...Object.fromEntries(['one', 'two', 'four', 'old'].map(k => [k === 'old' ? 'two, not tougher' : k, `${Math.round(g[k].wins * 100)}%, ${g[k].lost.toFixed(2)} HP`])) })));
for (const g of small) for (const k of ['two', 'four']) assert.ok(g[k].wins > .97, `${g.fight} should be safe for ${k}`);
assert.ok(hard.duck2.old.wins > .7 && hard.duck2.two.wins < .5, 'two people no longer walk over the boss early'); assert.ok(hard.duck3.two.wins > .7 && hard.duck3.two.wins < .97 && hard.duck3.four.wins > .7); assert.ok(hard.duck4.two.wins > .95);
assert.ok(hard.golem.two.wins > .9); assert.ok(hard.dragon10.two.wins < .5 && hard.dragon14.two.wins < .85 && hard.dragon18.two.wins > .85 && hard.dragon18.four.wins > .85, 'the dragon still bites');
// The starter classes, alone: none of them makes the first fights unfair or the boss a walkover.
const classes = starterClasses(skills, starterItems()), trade = classes.map(j => { const at = (names, level) => { let won = 0; for (let i = 0; i < 800; i++) won += fight(names, level, true, new Self(starterItems(), { ...starterKit(), level, job: j.id }, skills, undefined, undefined, classes)).won; return won / 800; }; return { class: j.name, slime: at(['Slime'], 1), bat: at(['Bat'], 1), slimes: at(['Slime', 'Slime'], 1), boar: at(['Boar'], 3), duck2: at(['The Duck'], 2), duck3: at(['The Duck'], 3), duck5: at(['The Duck'], 5), dragon14: at(['Dragon'], 14), dragon18: at(['Dragon'], 18) }; });
console.table(trade); for (const t of trade) { assert.ok(t.slime > .97 && t.bat > .95 && t.boar > .9, `${t.class} gets through the start`); assert.ok(t.duck2 < .6 && t.dragon14 < .97, `the bosses still bite a ${t.class}`); assert.ok(t.duck5 > .6, `${t.class} can beat the boss`); assert.ok(t.dragon18 > .3, `${t.class} is not lost against the dragon`); }
const plainFoe = new Battle([new Self(starterItems(), starterKit(), skills)], [of('Slime')], skills, true, roll, true); assert.equal(plainFoe.foes[0].hp, of('Slime').hp, 'nothing changes for one person');
fs.rmSync(out); console.log('balance ok');
