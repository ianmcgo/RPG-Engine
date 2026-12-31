import { newRules } from '../engine/rules';
import { newItem, newSpots } from '../engine/items';
import { starterClasses } from '../engine/classes';
import { newFriend } from '../engine/party';
import { starterItems, starterKit } from './items';
import { starterEffects, starterMonsters, starterSkills } from './monsters';
import { BEAST } from '../engine/foes';
import { ICON_NAMES } from './icons';
import { Project, GameMap, GameEvent, Layer, Tileset, pack, newKey } from '../engine/project';
import { adopt, joinAll, joinSet } from '../engine/join';
import { newTitle } from '../engine/title';
import { newScore } from '../engine/music';
import type { Step } from '../engine/steps';
import { COLS, ROWS, TILE } from './art';

const at = (c: number, r: number) => r * COLS + c;
const span = (c: number, r: number, w: number, h: number) => Array.from({ length: w * h }, (_, i) => at(c + i % w, r + Math.floor(i / w)));

export const starterTileset = (): Tileset => ({
  id: 1, name: 'Starter town', image: 'starter', tw: TILE, th: TILE, margin: 0, gap: 0, cols: COLS, rows: ROWS,
  solid: [at(13, 0), at(14, 0), at(15, 0), ...span(5, 1, 5, 3), ...span(10, 1, 3, 3), ...span(0, 6, 4, 1), ...span(4, 4, 6, 3).filter(n => n !== at(8, 6) && n !== at(9, 6)), ...span(10, 4, 6, 2), ...span(0, 8, 10, 4), ...span(11, 6, 3, 1), ...span(10, 7, 5, 1)],
  over: [...span(0, 4, 4, 2), ...span(0, 7, 10, 1)],
  objects: [[0, 4, 2, 3], [2, 4, 2, 3], [0, 7, 5, 5], [5, 7, 5, 5], [6, 6, 2, 1], [10, 4, 2, 1], [13, 4, 1, 2], [14, 4, 1, 2], [15, 4, 1, 2]],
});
/** The starter edges that join by themselves. Inside corners sit in a 2 by 2 block right of each patch. */
export function starterJoins(first: number, src: Tileset): Tileset[] {
  const inner = (c: number, r: number) => [at(c + 1, r + 1), at(c, r + 1), at(c + 1, r), at(c, r)];
  return [
    joinSet(first, 'Path', src, { from: src.id, kind: '3x3', c: 0, r: 1, inner: inner(3, 1), same: [at(6, 0), at(7, 0)] }),
    joinSet(first + 1, 'Water', src, { from: src.id, kind: '3x3', c: 5, r: 1, inner: inner(8, 1), on: [at(8, 3), at(9, 3)] }),
    joinSet(first + 2, 'Cave wall', src, { from: src.id, kind: '3x3', c: 10, r: 1 }),
    joinSet(first + 3, 'Rug', src, { from: src.id, kind: '3x3', c: 13, r: 1 }),
    joinSet(first + 4, 'Fence', src, { from: src.id, kind: 'row', c: 4, r: 5 }),
    joinSet(first + 5, 'Counter', src, { from: src.id, kind: 'row', c: 11, r: 7 }),
  ];
}
const PATH = 2, WATER = 3, CAVE = 4, RUG = 5, FENCE = 6, COUNTER = 7;

export type Kind = 'grass' | 'room' | 'cave' | 'empty';
const empty = (id: number, name: string, w: number, h: number): GameMap => ({ id, name, w, h, ground: new Uint32Array(w * h), detail: new Uint32Array(w * h), object: new Uint32Array(w * h), above: new Uint32Array(w * h), zone: new Uint32Array(w * h), events: [] });
/** Brings the starter tiles of an older project up to date, and lets its hand-placed paths and water join up. */
export function upgrade(p: Project) {
  const src = p.tilesets.find(t => t.id === 1 && t.image === 'starter');
  if (src) {
    // Room walls and the counter were added after the first version.
    src.solid = [...new Set([...src.solid, ...span(11, 6, 3, 1), ...span(10, 7, 5, 1)])];
    for (const t of starterJoins(Math.max(...p.tilesets.map(t => t.id)) + 1, src)) { const has = p.tilesets.find(q => q.join?.from === 1 && q.join.c === t.join!.c && q.join.r === t.join!.r); if (has) has.join = t.join; else p.tilesets.push(t); }
  }
  adopt(p, src ? pack(1, 0) : 0); delete p.old;
}
/** A new map, ready to paint. `sets` says whether the starter tiles (and which edges) are in the project. */
export function newMap(id: number, name: string, w: number, h: number, kind: Kind, sets: Tileset[]): GameMap {
  const m = empty(id, name, w, h); if (kind === 'empty' || !sets.some(t => t.id === 1 && t.image === 'starter')) return m;
  const put = (l: Layer, x: number, y: number, v: number) => { if (x >= 0 && y >= 0 && x < w && y < h) m[l][y * w + x] = v; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, n = Math.imul(i ^ (i >>> 5), 2654435761) >>> 28;
    if (kind === 'grass') m.ground[i] = pack(1, n < 11 ? 0 : n < 14 ? 1 : 2);
    if (kind === 'cave') m.ground[i] = pack(1, at(11, 0));
    // A border of darkness, two rows of wall along the top, floor boards for the rest.
    if (kind === 'room') m.ground[i] = pack(1, x === 0 || y === 0 || x === w - 1 || y === h - 1 ? at(13, 0) : y === 1 ? at(11, 6) : y === 2 ? at(12, 6) : at(10, 0));
  }
  if (kind === 'room') { const x = w >> 1; put('ground', x, h - 1, pack(1, at(10, 0))); put('detail', x, h - 1, pack(1, at(15, 6))); }
  if (kind === 'cave') {
    const rock = sets.find(t => t.join?.from === 1 && t.join.c === 10 && t.join.r === 1);
    if (rock) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!x || y < 2 || x === w - 1 || y >= h - 1) put('detail', x, y, pack(rock.id, 0)); joinAll(m, 'detail', new Set([rock.id])); }
  }
  return m;
}
export const newEvent = (id: number, name: string, x: number, y: number, more: Partial<GameEvent> = {}): GameEvent => ({ id, name, look: -1, x, y, dir: 'down', wander: false, trigger: 'act', when: [], steps: [], ...more });
export const SAVE_POINT = pack(1, at(5, 6)), CHEST = pack(1, at(4, 6)), CHEST_OPEN = pack(1, at(10, 7));

export function blankProject(w: number, h: number, name = 'My RPG'): Project {
  const t = starterTileset(), tilesets = [t, ...starterJoins(2, t)];
  return { name, tilesets, plugins: [], items: starterItems(), spots: newSpots(), monsters: starterMonsters(), skills: starterSkills(), classes: starterClasses(starterSkills(), starterItems()), effects: starterEffects(), vars: [], friends: [], title: newTitle(), menu: newRules(), music: newScore(), clips: [], films: [], pics: [], key: newKey(), maps: [{ ...newMap(1, 'First map', w, h, 'grass', tilesets), music: 'village' }], hero: { name: 'Hero', look: 0, map: 1, x: w >> 1, y: h >> 1, dir: 'down', kit: starterKit() } };
}

/** A healer who can join in the wood. */
export const wren = () => newFriend(1, 'Wren', { look: 5, kit: { level: 1, stats: { hp: 22, mp: 18, attack: 4, defense: 4, speed: 7 }, has: [[11, 1]], wears: [12] }, learns: [[3, 1], [12, 3], [4, 4], [5, 6], [11, 8], [14, 2], [15, 6]] });

const give = (item: number, more: Record<string, unknown> = {}): Step => ({ do: 'item', op: 'give', item, count: 1, tell: true, ...more });
const say = (text: string): Step => ({ do: 'say', text }), go = (map: number, x: number, y: number, dir = ''): Step => ({ do: 'go', to: { map, x, y }, dir });
const on = (name: string, is = true) => ({ test: 'switch', name, is }) as const;

/** A small village with a short errand, so every kind of step can be seen working. */
export function sampleProject(): Project {
  const p = blankProject(30, 24, 'Mossford'), m = p.maps[0]; m.name = 'Mossford'; p.title = newTitle('One village. One missing book. One suspicious duck.');
  p.vars = [{ kind: 'number', name: 'coins', about: 'The player’s money. Winning a fight adds to it.', start: 0 }, { kind: 'switch', name: 'Road is open', about: 'Gareth has been paid and lets you pass.', start: false }];
  const tools = (m: GameMap) => {
    const put = (l: Layer, c: number, r: number, x: number, y: number, w = 1, h = 1) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (x + i >= 0 && y + j >= 0 && x + i < m.w && y + j < m.h) m[l][(y + j) * m.w + x + i] = pack(1, at(c + i, r + j)); };
    const lay = (set: number, x: number, y: number, w: number, h: number, l: Layer = 'detail') => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) m[l][(y + j) * m.w + x + i] = pack(set, 0); };
    return { put, lay, join: () => { const ids = new Set([PATH, WATER, CAVE, RUG, FENCE, COUNTER]); joinAll(m, 'detail', ids); joinAll(m, 'object', ids); } };
  };
  const { put, lay, join } = tools(m);
  lay(PATH, 4, 9, 20, 3); lay(PATH, 12, 12, 3, 9); lay(WATER, 18, 14, 9, 6); lay(WATER, 20, 13, 4, 1); lay(FENCE, 4, 13, 7, 1, 'object');
  put('object', 8, 3, 21, 16); put('object', 9, 3, 24, 17);
  put('object', 0, 7, 5, 4, 5, 5); put('object', 5, 7, 17, 4, 5, 5);
  for (const [x, y] of [[0, 1], [2, 0], [11, 1], [13, 0], [24, 1], [26, 3], [0, 13], [2, 16], [5, 18], [8, 14], [27, 9], [27, 20], [16, 20]]) put('object', (x + y) % 3 ? 0 : 2, 4, x, y, 2, 3);
  for (const [c, r, x, y] of [[7, 4, 11, 8], [8, 4, 10, 8], [9, 4, 4, 8], [5, 4, 16, 8], [4, 4, 22, 8], [6, 4, 16, 15], [8, 5, 9, 19], [5, 6, 15, 8], [5, 6, 24, 12]]) put('object', c, r, x, y);
  for (const [n, x, y] of [[3, 3, 12], [4, 6, 15], [5, 9, 12], [3, 16, 13], [4, 20, 12], [5, 23, 7], [3, 1, 10], [4, 26, 7], [5, 7, 17], [4, 15, 3]]) put('detail', n, 0, x, y);
  join();
  Object.assign(p.hero, { x: 13, y: 13 }); p.friends.push(wren()); p.items.push(newItem(10, 'Tobin’s book', { icon: ICON_NAMES.indexOf('Book'), kind: 'key', about: '“The Duck Did It.” Chapter nine is missing a corner.' }),
    newItem(16, 'Homeward feather', { icon: ICON_NAMES.indexOf('Feather'), price: 15, about: 'Pulls gently towards Mossford.', steps: [say('The feather tugs at your sleeve, and then at the rest of you.'), go(1, 13, 13, 'down')] }));
  const person = (id: number, name: string, look: number, x: number, y: number, steps: Step[], wander = false) => newEvent(id, name, x, y, { look, steps, wander });
  m.events = [
    person(1, 'Maren', 1, 9, 10, [
      { do: 'if', test: on('Tobin has his book'), then: [say('You found it! He has been quoting it at me all morning. Thank you, I suppose.')], else: [
        { do: 'if', test: on('Looking for the book'), then: [say('Tobin’s book? Try the chest in the red house. It’s mine, but go ahead.')], else: [
          { do: 'ask', text: 'Welcome to Mossford! Old Tobin has lost his favorite book. Will you help him look?', options: [
            { text: 'Of course', steps: [{ do: 'switch', name: 'Looking for the book', on: 'on' }, say('Wonderful. Start with the red house. The door is open.')] },
            { text: 'Not today', steps: [say('The book isn’t going anywhere. That is rather the problem.')] }] }] }] }]),
    person(2, 'Old Tobin', 2, 20, 10, [
      { do: 'if', test: on('Tobin has his book'), then: [
        { do: 'if', test: on('The duck confessed'), then: [say('It confessed? To you? Then the last page can be written, {player}. You have earned the ending.'), { do: 'end', title: 'The End', text: 'Mossford is quiet again.\n\nThe duck is very sorry.\n\nStarring\n{player}\nMaren\nOld Tobin\nGareth\nThe Merchant\n\nAnd introducing\nThe Duck\n\nThank you for playing' }],
          else: [say('Chapter nine! The duck was guilty all along. They say it hides in a cave past Quackwood. If only somebody made it confess.')] }], else: [
        { do: 'if', test: on('Found the book'), then: [give(10, { op: 'take', tell: false }), say('My book! Here, take 20 coins. You have earned them.'), { do: 'number', name: 'coins', op: 'add', value: 20 }, { do: 'switch', name: 'Tobin has his book', on: 'on' }, say('You have {coins} coins now, {player}. Spend them wisely.')],
          else: [say('I put my book somewhere safe. So safe that nobody can find it.')] }] }]),
    person(3, 'Gareth', 4, 13, 19, [
      { do: 'if', test: { test: 'number', name: 'coins', op: '≥', value: 10 }, then: [
        { do: 'ask', text: 'The road is closed. For 10 coins I could look the other way.', options: [
          { text: 'Pay 10 coins', steps: [{ do: 'number', name: 'coins', op: 'take', value: 10 }, say('What road? I see no road.'), { do: 'walk', who: 'this', path: 'll' }, { do: 'turn', who: 'this', dir: 'left' }, { do: 'switch', name: 'Road is open', on: 'on' }] },
          { text: 'Keep them', steps: [say('Suit yourself.')] }] }],
        else: [say('The road is closed. Come back when you have 10 coins.')] }]),
    newEvent(4, 'Red house door', 7, 8, { trigger: 'touch', steps: [go(2, 5, 7, 'up')] }),
    newEvent(5, 'Blue house door', 19, 8, { trigger: 'touch', steps: [go(3, 4, 6, 'up')] }),
    newEvent(6, 'Sign', 11, 8, { steps: [say('MOSSFORD\nPopulation: 5, and one duck under suspicion.')] }),
    newEvent(7, 'Road out', 13, 20, { trigger: 'touch', when: [on('Road is open')], steps: [go(4, 12, 1, 'down')] }),
  ];
  // Gareth is a different event once he has been paid, so he stays out of the way after the player leaves and comes back.
  m.events[2].when = [on('Road is open', false)];
  m.events.push(person(9, 'Dame Hild', 6, 5, 10, [say('Everybody in Mossford is good at something. Mostly at losing books.'), { do: 'ask', text: 'I can train you, if you like. It changes what you are good at, what you learn and what you can wear.', options: [
    { text: 'Train me', steps: [{ do: 'class', who: 0, job: -1, keep: false, tell: true }] }, { text: 'Not now', steps: [say('I will be here. My knees insist on it.')] }] }]));
  m.events.push(person(8, 'Gareth', 4, 11, 19, [say('Lovely weather for not noticing things.')])); m.events[8].when = [on('Road is open')]; m.events[8].dir = 'left';

  const inside = (id: number, name: string, w: number, h: number, back: [number, number]) => { const r = newMap(id, name, w, h, 'room', p.tilesets); r.events.push(newEvent(1, 'Way out', w >> 1, h - 1, { trigger: 'touch', steps: [go(1, back[0], back[1], 'down')] })); p.maps.push(r); return { r, ...tools(r) }; };
  const a = inside(2, 'Red house', 11, 9, [7, 9]);
  a.lay(RUG, 4, 4, 3, 3); a.put('object', 13, 4, 1, 3, 1, 2); a.put('object', 14, 4, 8, 2, 2, 2); a.put('object', 10, 5, 5, 2); a.put('object', 10, 4, 7, 5, 2, 1); a.put('object', 12, 4, 7, 6); a.put('object', 11, 5, 9, 7); a.put('ground', 13, 6, 3, 1); a.join();
  a.r.events.push(newEvent(2, 'Chest', 2, 6, { tile: CHEST, when: [on('Found the book', false)], steps: [
    { do: 'if', test: on('Looking for the book'), then: [say('A book lies under three blankets. “The Duck Did It.” This must be Tobin’s.'), give(10), { do: 'switch', name: 'Found the book', on: 'on' }], else: [say('Three blankets and a book. It seems rude to take it without a reason.')] }] }),
    newEvent(3, 'Open chest', 2, 6, { tile: CHEST_OPEN, when: [on('Found the book')], steps: [say('Just blankets now.')] }));
  const b = inside(3, 'Blue house', 9, 8, [19, 9]);
  b.lay(COUNTER, 1, 4, 5, 1, 'object'); b.put('object', 14, 4, 1, 2, 2, 2); b.put('object', 8, 4, 7, 3); b.put('object', 9, 5, 7, 4); b.put('ground', 13, 6, 5, 1); b.join();
  b.r.events.push(newEvent(2, 'Merchant', 6, 4, { look: 3, dir: 'down', steps: [
    say('Potions, steel and yesterday’s bread. {coins} coins will get you something, I’m sure.'), { do: 'shop', goods: [1, 2, 3, 13, 11, 16, 5, 6, 7, 8, 9], sell: true, percent: 100 }] }));
  a.r.music = b.r.music = 'home'; wood(p, tools); cave(p, tools); return p;
}
type Tools = (m: GameMap) => { put(l: Layer, c: number, r: number, x: number, y: number, w?: number, h?: number): void; lay(set: number, x: number, y: number, w: number, h: number, l?: Layer): void; join(): void };
const battle = (foes: number[], more: Record<string, unknown> = {}): Step => ({ do: 'battle', foes, run: true, lose: 'over', win: [{ do: 'remove' }], lost: [], ...more });
/** A monster that can be seen on the map, and fights when touched. */
const prowler = (id: number, name: string, foe: number, x: number, y: number, foes = [foe]) => newEvent(id, name, x, y, { look: BEAST + foe, trigger: 'touch', wander: true, steps: [battle(foes)] });

/** The first place with monsters: a wood with some to see, and more that turn up while walking. */
function wood(p: Project, tools: Tools) {
  const m = newMap(4, 'Quackwood', 26, 20, 'grass', p.tilesets), { put, lay, join } = tools(m); p.maps.push(m);
  lay(PATH, 11, 0, 3, 11); lay(PATH, 14, 8, 9, 3); lay(CAVE, 17, 3, 7, 5); put('object', 10, 6, 20, 7); lay(WATER, 2, 8, 6, 4);
  for (const [x, y] of [[0, 0], [3, 0], [6, 1], [8, 3], [0, 4], [4, 4], [14, 0], [15, 4], [9, 11], [0, 13], [0, 16], [7, 16], [10, 16], [13, 16], [16, 15], [19, 16], [22, 15], [24, 11], [24, 6], [24, 1], [21, 0], [17, 0], [14, 12], [8, 7]]) put('object', (x * 3 + y) % 5 < 2 ? 0 : 2, 4, x, y, 2, 3);
  for (const [c, r, x, y] of [[4, 4, 9, 9], [6, 4, 15, 11], [5, 4, 18, 13], [7, 4, 10, 2], [4, 4, 23, 9]]) put('object', c, r, x, y); put('object', 6, 6, 19, 12, 2, 1);
  for (const [n, x, y] of [[3, 10, 14], [4, 5, 13], [5, 16, 13], [3, 21, 13], [5, 3, 7]]) put('detail', n, 0, x, y);
  join(); m.music = 'wood'; m.wild = { every: 20, groups: [[1], [1, 1], [2], [2, 1], [3]] };
  const rest = [say('Cold, clear water. You feel much better.'), { do: 'heal', op: 'full', value: 10 }];
  m.events = [
    newEvent(1, 'Road to Mossford', 12, 0, { trigger: 'touch', steps: [go(1, 13, 19, 'up')] }), newEvent(2, 'Cave mouth', 20, 7, { trigger: 'touch', steps: [go(5, 8, 11, 'up')] }),
    newEvent(3, 'Sign', 10, 2, { steps: [say('QUACKWOOD\nMonsters ahead. The spring by the cave is good for sore feet, and everything else.')] }),
    newEvent(4, 'Spring', 19, 12, { steps: rest }), newEvent(5, 'Spring', 20, 12, { steps: structuredClone(rest) }),
    newEvent(9, 'Wren', 14, 6, { look: 5, dir: 'left', steps: [say('I came to look for herbs. The slimes had other ideas.'), { do: 'ask', text: 'I can patch you up, if you keep the big ones off me. Shall we go together?', options: [
      { text: 'Come along', steps: [{ do: 'party', op: 'join', who: 1, tell: true }, { do: 'remove' }] }, { text: 'I work alone', steps: [say('Brave. I’ll be right here when you change your mind.')] }] }] }),
    prowler(6, 'Slime', 1, 12, 7), prowler(7, 'Boar', 4, 5, 15),
    newEvent(8, 'Chest', 3, 14, { tile: CHEST, steps: [{ do: 'if', test: { test: 'first' }, then: [give(1, { count: 3 }), give(2, { count: 2 })], else: [say('It’s empty.')] }] }),
  ];
}
/** A small cave with a boss that cannot be run from. */
function cave(p: Project, tools: Tools) {
  const m = newMap(5, 'Hollow cave', 17, 13, 'cave', p.tilesets), { put, lay, join } = tools(m); p.maps.push(m);
  lay(CAVE, 1, 6, 5, 2); lay(CAVE, 11, 6, 5, 2); m.detail[12 * 17 + 8] = 0; put('detail', 15, 6, 8, 12); for (const [x, y] of [[6, 3], [10, 3], [6, 9], [10, 9]]) put('object', 5, 6, x, y); for (const [x, y] of [[2, 9], [14, 10], [13, 3]]) put('object', 9, 3, x, y); join();
  m.music = 'cave'; m.wild = { every: 22, groups: [[2, 2], [3, 2], [4], [5]] };
  m.events = [
    newEvent(1, 'Way out', 8, 12, { trigger: 'touch', steps: [go(4, 20, 8, 'down')] }),
    newEvent(2, 'The Duck', 8, 3, { look: BEAST + 9, steps: [say('Quack.'), say('So. Tobin sent you. Nobody reads chapter nine and walks away.'), battle([9], { run: false, song: 'boss', win: [say('Fine. It was me. It was always me.'), { do: 'switch', name: 'The duck confessed', on: 'on' }, { do: 'remove' }] })] }),
  ];
}
