# Tile RPG maker

An RPG making tool that runs in the browser as a single HTML file. Paint maps with 16-bit tiles, import tilesets that work out their own tile size, link maps with doors, write events, make items and equipment, add plugins, and press Play to try the game.

## Use it

Open `dist/index.html` in a browser. Projects are saved in that browser, and can also be saved to and opened from a file.

The "Ask Claude" plugin writer only works when the page runs as a Claude artifact. Elsewhere, plugin code can be pasted in.

## Build

    npm install
    node build.mjs

This writes `dist/index.html`. `npx tsc -p .` checks the types.

## Test

Build first, then run a test from this folder, such as `node test/story.test.mjs`. The browser tests expect Chrome at `/usr/bin/google-chrome`.

## Layout

- `src/editor/`: the map, event, item and plugin editors
- `src/engine/`: the game itself
- `src/plugins/`: bundled plugins, and `guide.md` on writing them
- `src/starter/`: the starter tiles, icons and sample game, all drawn in code
