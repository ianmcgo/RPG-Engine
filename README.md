# Tile RPG maker

An RPG making tool that runs in the browser as a single HTML file. Paint maps with 16-bit tiles, import tilesets that work out their own tile size, link maps with doors, write events, keep track of things with variables, make items, equipment, monsters and skills, add turn-based battles, add plugins, and press Play to try the game.

## Use it

Open https://ianmcgo.github.io/RPG-Engine/, or `dist/index.html` in a browser. Projects are saved in that browser, and can also be saved to and opened from a file.

Plugins: tap the map name, then Edit plugins. The built-in ones are there to switch on, and more can be added from a file or by pasting code. `src/plugins/guide.md` says how to write one, and the app can copy it.

## Build

    npm install
    node build.mjs

This writes `dist/index.html` and `dist/version.json`. `npx tsc -p .` checks the types.

## Release an update

Add an entry with a higher version at the top of `src/updates.json`, build, test, and push `main`. The website serves `main`, and `index.html` at the top leads to `dist/`. Open pages read `dist/version.json` every few minutes and offer a refresh when the version there is higher. The same list is the update history in Settings. The links in Settings are `LINKS` in `src/editor/updates.ts`.

## Test

Build first, then run a test from this folder, such as `node test/story.test.mjs`. The browser tests expect Chrome at `/usr/bin/google-chrome`. `node test/balance.test.mjs` plays thousands of fights without a browser and prints how often each level wins.

## Layout

- `src/editor/sheets.ts`: the fixed layouts of RPG Maker's A1 to A4 sheets
- `src/engine/moves.ts`: tiles that move, such as water (`moves` on a tileset). `src/editor/moves.ts` finds the frames in an imported sheet
- `src/engine/rules.ts`: which parts of the in-game menu are shown and where the player can save (`menu` on the project, `saves` on a map). Set in `src/editor/rules.ts`
- `src/engine/colors.ts`: the colors of text boxes and menus (`colors` in the project, left out for the usual ones). Five are picked in `src/editor/colors.ts`, and `shades` works out the rest as the `--w-` colors in `style.css`
- `spots` in the project: where equipment is worn (`Spot` in `src/engine/items.ts`). Items and saved games hold a spot's id, never its name. Set in `src/editor/spots.ts`
- `src/editor/panels.ts`: where the tools and the panel sit around the map, their size and the lock. Kept in the browser, not in the project
- `src/editor/skin.ts`: the editor's own colors, kept in the browser. Four are picked and the rest of the colors at the top of `style.css` worked out from them. New editor parts should use those, not fixed colors
- `odds` on a map's `wild`: how likely each random battle group is, in the order of `groups`, null for an even part of the rest. `shares` in `src/engine/foes.ts` works out the real chances for both the editor and the game
- `src/engine/bag.ts`: how much the party can carry (`bag` in the project, left out for no limits, and `weight` on items). `room` and `crowded` in `items.ts` do the sums. Whatever puts too much in the bag, `update` in `play.ts` notices and opens the menu to leave things behind. Set in `src/editor/bag.ts`
- `coins`, `often` and `loot` on a monster: what it leaves behind, each with a chance out of 100. `prizes` on a map's `wild` (in the order of `groups`) and `prize` on a Battle step hold the same for a whole group. Rolled in `spoils` in `src/engine/battle.ts`, set in `src/editor/drops.ts`
- `events` on a monster: what happens in every fight with it. `due` in `src/engine/battle.ts` says when, `turns` stops between turns so they count for the rest of the round, and `fight` in `src/engine/play.ts` runs their steps over the fight. Steps in `afterFight` (`src/engine/steps.ts`) wait for the map. Set in `src/editor/monsters.ts`
- `src/editor/pixels.ts`: the pixel editor, a window that knows nothing of the project. `src/editor/draw.ts` opens monsters, people, items, tilesets and event images in it and puts them back, and makes new ones
- `drawn` on the starter tileset: its sheet with changed pixels. `starter` in `src/engine/render.ts` puts only what differs over the usual tiles, so edges and moving water go on working
- `src/editor/`: the map, event, item, monster and plugin editors
- `src/engine/`: the game itself
- `src/engine/input.ts`: changed keys and controllers, which reach the game as its usual keys. `src/engine/settings.ts` is the menu page for them
- `src/engine/cross.ts`: the X in the corner of everything that pops up. Sheets in the editor's dialog get it by themselves; anything new that pops up elsewhere should use it. `test/close.test.mjs` checks them all
- `src/player/`: the page that a shared game runs in. `build.mjs` builds it first and puts it inside the editor, which fills in the project
- `src/engine/films.ts`: images, GIFs and videos (`films` in the project) on the play screen. `src/editor/films.ts` adds them. The steps are in `steps.ts`; the built-in plugin `films.plugin.js` only runs the older ones in projects from before 0.30
- `src/engine/pics.ts`: pictures the person added (`pics` in the project). A look or icon number from `OWN` up means one of them. `src/editor/pics.ts` adds and picks them
- `eight` in the project: the player can walk diagonally. `steer` and `slant` in `src/engine/play.ts` do it. `dir` stays one of four, because people have pictures for four
- `src/plugins/`: the built-in plugins, listed in `src/editor/builtin.ts`, and `guide.md` on writing more
- `src/starter/`: the starter tiles, icons and sample game, all drawn in code
