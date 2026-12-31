# How to write a plugin for Tile RPG maker

A plugin is one piece of plain JavaScript that calls `plugin({ ... })` once. It runs in its own sandbox: there is no page, no `document`, no `window`, no network, no storage, no imports, no images or audio files of its own. It only reaches the game through the `game` and `pen` objects below. Anything not listed here does not exist, so never guess at a function.

The game is a top-down 16-bit RPG. A square is 16 by 16 art pixels. Positions in squares are whole numbers (`x`, `y`). Positions for drawing are in art pixels (`px`, `py`), where a square's top left corner is `x * 16, y * 16`. People are 16 wide and 24 tall, with their feet on their square.

## Shape

```js
plugin({
  name: 'Short name',                       // required, up to 40 letters
  about: 'One sentence on what it does.',   // shown to the person
  how: 'What to do in the editor or the game to see it.', // plain words, exact step and button names
  settings: { speed: { label: 'Speed', kind: 'number', value: 2, min: 1, max: 4 } },
  memory: () => ({ steps: 0 }),             // starting values of game.memory
  buttons: { dash: { label: 'Dash', key: 'c' } },
  steps: { fish: { label: 'Fish', words: 'catch water', fields: [], *run(step, game) {} } },
  start(game) {}, enter(game) {}, walked(game) {}, tick(game, dt) {}, draw(game, pen) {}, hud(game, pen) {},
});
```

Every part except `name` is optional.

- `settings`: values the person can change without code. `kind` is `number`, `text`, `yesno`, `color`, `pick` (with `from: [['value', 'Label'], ...]`) or `look`. Each needs a `value`. Read them with `game.settings.speed`. Prefer settings over fixed numbers for anything a person may want to adjust.
- `start`: once when the game starts. `enter`: when a map opens, also the first one. `walked`: each time the player reaches a new square.
- `tick`: about 60 times a second, with the seconds passed. It also runs while a conversation is on (`game.busy` is true then).
- `draw`: draws in the world, in art pixels of the map, above the people. `hud`: draws on the screen, above everything. Both run every frame after `tick`, and only what is drawn this time is shown.
- `start`, `enter`, `walked` and a button's `press` may be `*generators` (see Scenes). `tick`, `draw` and `hud` may not.

## Reading the game

- `game.player`: `{ x, y, px, py, dir, moving, name }`. `dir` is `'up'`, `'down'`, `'left'` or `'right'`. In games where the player can walk diagonally, `x` and `y` can both change in one step while `dir` stays one of these four, so use `px` and `py` to see which way someone really goes.
- `game.people`: everyone and everything on this map that can be interacted with: `{ id, name, x, y, px, py, dir, moving, look }`. `look` is -1 for things without a body, such as doors and signs. `game.person(idOrName)` finds one, or gives null.
- `game.map`: `{ id, name, w, h }` in squares. `game.maps`: `[{ id, name }]`.
- `game.isWall(x, y)`, `game.isFree(x, y)` (no wall and nobody there). Neither looks at one-way sides of tiles, but `game.walk` and everyone who walks do keep to them.
- `game.player` also has `class` (a name, or `''` for none), `level`, `hp`, `maxHp`, `mp`, `maxMp`, `attack`, `defense` and `speed`, with worn equipment counted.
- `game.items`: every item the project has, carried or not: `[{ id, name, kind, price, count, weight, room }]`. `kind` is `'use'`, `'gear'` or `'key'`. `room` is how many more fit in the bag, also as `game.room('Potion')`. What `game.give` puts in a full bag is not lost: the player then picks what to leave behind. `game.count('Potion')`: how many the player has, 0 if none.
- `game.party`: everyone travelling together, the player first: `[{ id, name, look, level, hp, maxHp, mp, maxMp, class, effects }]`, with `effects` the names of what is on them, such as `['Poisoned']`. `game.friends`: everyone the project has who could join: `[{ id, name }]`. `game.effects`: every effect the project has: `[{ id, name }]`. `game.classes`: every character class it has: `[{ id, name }]`.
- `game.monsters`: every monster the project has: `[{ id, name }]`.
- `game.films`: the images, GIFs and videos the person added: `[{ id, name }]`.
- `game.getSwitch(name)`, `game.getNumber(name)`. Switches and numbers are shared with the person's events, so use the names the project already has when they fit. They need no setup and start as off and 0, unless the person gave them another start.
- `game.value(v)`: turns a `value` field into a number. `game.text(t)`: fills in `{player}` and `{number name}`.
- `game.holding('dash')`: is this plugin's button held down. `game.busy`: an event or scene is running. `game.time`: seconds since the start. `game.memory`: the plugin's own notes, any plain values. They start afresh every time the game is opened.
- `game.saved`: like `game.memory`, but kept in the player's saved games. It starts as `{}`, so fill it in `start` with `game.saved.hour ??= 9`. Plain values only, at most 100,000 letters as JSON.
- `game.me`: the id of whoever the running event belongs to, for steps. Null when there is none.
- `game.screen`: `{ w, h }` of the `hud` area in art pixels. On a phone about 160 wide.

## Changing the game (these happen at once)

- `game.setSwitch(name, true)`, `game.setNumber(name, 5)`, `game.addNumber(name, -1)`.
- `game.give('Potion', 2)`: puts items in the player's bag, a negative number takes them. It only works for items the project has, and gives false for others. If a request needs a new item, use the closest one there is and say in `how` which item to make: "Tap the map name, Edit items, New item".
- `game.heal(10)`, `game.heal(-5)`, `game.heal(5, 'mp')`: HP never goes under 1. Both work on the whole party. `game.xp(20)`: gives everyone in it experience, and levels come by themselves.
- `game.join('Wren')`, `game.leave('Wren')`: one of `game.friends`, by id or name, joins or leaves the party.
- `game.afflict('Poisoned', 'Wren')`, `game.cure('Poisoned', 'Wren')`: lays one of `game.effects` on someone in the party, or ends it. Use `'player'` for the player. Without a name it is everyone, and `game.cure()` ends every effect on everyone. Outside fights only effects that cost or give HP do anything.
- `game.setClass('Mage', 'Wren')`: changes the class of someone in the party to one of `game.classes`, by id or name. Without a second name it is the player's, and `null` takes the class away.
- `game.speed(1.8)`: how fast the player walks, 1 is normal. `game.freeze(true)`: the player cannot walk until `game.freeze(false)`.
- `game.tint('#101840', 0.5)`: colours the whole view, strength 0 to 1. 0 takes it away.
- `game.shake(0.4)`: seconds. `game.hint('Short note')`: a small message that goes away by itself.
- `game.sound(kind)`: `'good'`, `'bad'`, `'coin'`, `'hit'`, `'step'`, `'open'`, `'splash'` or `'blip'`.
- `game.music(name)`: `'village'`, `'home'`, `'field'`, `'wood'`, `'cave'`, `'castle'`, `'sad'`, `'battle'`, `'boss'`, `'win'`, `'title'` or `'ending'`, or the name of music the project has. `'none'` is silence and `'map'` goes back to the map's own. It repeats until the music changes.
- `game.turn(who, dir)`, `game.look(who, number)`, `game.hide(who)`, `game.show(who)`. `who` is `'player'`, `'this'` (the event running the step), or a person's id or name.
- A button's `key` is one letter or digit. The game itself uses W, A, S, D, E, Z and X, so never those.
- `game.button('dash', false)` hides a button, `true` shows it, `{ label: 'New' }` renames it.
- `game.hideFilm('Intro')`: takes an image, GIF or video off the screen, by id or name. Without one, all of them.
- `game.startEvent(who)`: runs the event of someone on this map.
- `game.run(function* (game) { ... })`: starts a scene from `tick` or anywhere that is not a generator.

## Scenes: things that take time

A scene is a `function*`. While it runs, the player cannot walk and other events wait. Every one of these needs `yield*` in front, always:

- `yield* game.say(text)` or `yield* game.say(text, speaker)`: waits until it is read. In a step the speaker is the event's name if left out. In other scenes pass a speaker, or `''`-like names are shown as the plugin's name.
- `const n = yield* game.ask(question, ['Yes', 'No'])`: the index of the answer, starting at 0. At most 12 short answers.
- `yield* game.wait(0.5)`: seconds. Inside a loop always wait at least `0.03`, or the loop never lets go.
- `yield* game.walk(who, 'left', 2)`: walks squares. It gives up after a second if the way is blocked.
- `yield* game.go(map, x, y)` or with a direction as fourth: to another map by id or name, with a fade.
- `const end = yield* game.battle(['Slime', 'Bat'])`: a turn-based fight with one to four of the project's monsters, by id or name. The game does the whole fight and gives the experience, coins and items. `end` is `'won'`, `'lost'` or `'ran'`. The second value can be `{ run: false }`, so the player cannot run, and `{ over: false }`, so a beaten player goes on with 1 HP and `end` is `'lost'`. Otherwise losing shows the game over screen and the scene ends there.
- `const n = yield* game.shop(['Potion', 'Bread'])`: opens a shop with the project's items, by id or name, until the player leaves. `n` is how many things were bought. The second value can be `{ sell: false }`, so the player can only buy, and `{ percent: 150 }` for dearer prices.
- `yield* game.film('Intro', { where: 'full' })`: shows one of `game.films`, by id or name, and waits until it is over. Gives false if the player skipped it. `where` is `'mid'` (a window, as usual), `'top'`, `'full'`, `'this'` (on the map at the event running the step) or `'player'`. `width` is squares on the map, and percent of the screen for `'mid'` and `'top'`. `time` is `'once'`, `'secs'` (over and over for `seconds: 5`), `'tap'` (until the player taps or presses Talk, best for an image) or `'stay'` (until `game.hideFilm`, and it never waits). `wait: false` goes on at once, `skip: false` stops the player from skipping, and `sound` is `'alone'` (the music goes quiet), `'mix'` or `'no'`. Each place holds one at a time.
- `yield* game.fade('black')` and `yield* game.fade('clear')`.
- `yield* game.steps(step.then)`: runs the person's own steps from a `steps` field.

`return 'stop'` at the end of a step ends the whole event. To wait for the player in a scene, use `ask`, or loop on `game.holding(...)` with a short `wait`, and always give the loop a time limit. `game.memory` and `hud` keep working during a scene, so a scene can change `game.memory` and `hud` can draw it. That is how to build menus and small games.

## Steps for events

`steps` adds commands to the person's event editor. `label` is what they see, `words` is what they might type to find it. `run(step, game)` gets the chosen values by `key`. Fields are `{ key, kind, label, value }`:

`long` (text of several lines), `text`, `switch` (a switch's name), `number` (a number's name), `value` (a number, or the name of one: read it with `game.value`), `pick` (with `from`), `place` (`{ map, x, y }` or null: check for null), `look`, `item` (an item's id, 0 if not picked: `game.count` and `game.give` take it), `foes` (a list of monster ids, may be empty: hand it to `game.battle`), `skill` (a skill's id, 0 if not picked), `friend` (the id of someone who can be in the party, 0 if not picked), `effect` (the id of an effect, 0 if not picked: hand it to `game.afflict`), `class` (the id of a character class, 0 for none: hand it to `game.setClass`), `goods` (a list of item ids, may be empty: hand it to `game.shop`), `film` (the id of a GIF or video, 0 if not picked: hand it to `game.film`), `steps` (a list of steps, run it with `game.steps`), `options`.

A field with `when: { kind: ['a', 'b'] }` only shows while the field `kind` is one of those.

If the person must decide where or when something happens, make it a step. If it happens all the time, use `tick`, `draw` or `hud`.

## Drawing

Same functions in `draw` and `hud`. Sizes are in art pixels, colours are CSS colours.

- `pen.text(text, x, y, { size: 9, color, align: 'left' | 'center' | 'right', back, outline, alpha })`: `back` puts a rounded box behind it. `\n` starts a new line. Size 8 to 12 reads well.
- `pen.rect(x, y, w, h, color, { round, outline, alpha })`, `pen.circle(x, y, r, color, { alpha })`, `pen.line(x1, y1, x2, y2, color, width)`.
- `pen.bar(x, y, w, h, part, color, back)`: `part` is 0 to 1.
- `pen.person(look, px, py, dir, walking)`: only in `draw`. Draws one of the built-in people standing on the square whose top left corner is `px, py`. They have no body: nobody bumps into them.
- `pen.light(px, py, radius)`: only in `draw`. Cuts a soft hole in this plugin's `tint`.
- `pen.w`, `pen.h`: size of the area. In `draw`, `pen.view` is `{ x, y, w, h }`, the part of the map on screen. In `hud`, 0, 0 is the top left, already clear of the Edit button. The bottom third is covered by speech and, on phones, by the buttons, so keep things in the top half and use `pen.w` to line up on the right.

At most 1500 things are drawn in each per frame, so draw only what is inside `pen.view`.

## Looks

People come in these looks, by number: {{LOOKS}}. Numbers from 1000 to 999999 are the project's monsters, and from 1000000 up pictures the person added.

## What a plugin cannot do

It cannot make new music or load pictures, tiles, sounds, GIFs or videos: it can only show the ones the person added. It cannot change the map's tiles or walls, make new events, add screens to the editor, change the built-in menu (Escape, X or the Menu button: items, equipment, status, saves), change how battles work or look, make new monsters, skills, effects, classes or party members, make the game save, or talk to the internet. It cannot make the player walk through walls or change how wall blocking works. If the request needs one of these, do not fake it.

## Rules for good plugins

- Do the whole request, and nothing the person did not ask for.
- Code must be complete, with no parts left to fill in.
- `about` and `how` are read by someone who does not program. Say where to tap. To add a step: "Events tool, tap someone, type the step's name in the box under What happens."
- Keep state in `game.memory`, or in `game.saved` if it must still be there after loading a saved game. Never keep it in variables outside `plugin(...)`.
- Use short words on screen. Phones are the main screen.
- Read a value that may be missing carefully: `game.person` can give null, and a `place` can be null.
