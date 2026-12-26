import { build } from 'esbuild';
import fs from 'node:fs';
import vm from 'node:vm';
const read = f => fs.readFileSync(f, 'utf8');
/** A built-in plugin with what it says about itself, so the editor can list it without running it. */
function builtin(code) {
  let meta; vm.runInNewContext(code, { plugin: d => { meta = { ...d, steps: Object.fromEntries(Object.entries(d.steps ?? {}).map(([k, v]) => [k, { ...v, runs: typeof v.run === 'function' }])) }; } });
  return { code, meta };
}
const base = { bundle: true, format: 'iife', target: 'es2022', charset: 'utf8', loader: { '.worker.js': 'text', '.md': 'text' }, plugins: [{ name: 'builtin', setup(b) { b.onLoad({ filter: /\.plugin\.js$/ }, ({ path }) => ({ loader: 'json', contents: JSON.stringify(builtin(read(path))) })); } }], write: false };
// Code that sits inside a page must not hold anything that looks like the start or end of a script.
const inline = s => s.replaceAll('</script', '<\\/script').replaceAll('<script', '\\x3cscript').replaceAll('<!--', '\\x3c!--');
const page = read('src/index.html'), css = read('src/style.css');

// The player first: a page with a game's place left open, which the editor fills in and hands over as a finished game.
const font = (file, range) => `@font-face{font-family:"Jersey 15";font-display:block;src:url(data:font/woff2;base64,${fs.readFileSync(`src/player/jersey-15-${file}-400-normal.woff2`, 'base64')}) format("woff2");unicode-range:${range}}`;
const fonts = `/* Jersey 15, copyright 2023 The Soft Type Project Authors (https://github.com/scfried/soft-type-jersey), under the SIL Open Font License 1.1: https://openfontlicense.org */\n`
  + font('latin-ext', 'U+100-2BA,U+2BD-2C5,U+2C7-2CC,U+2CE-2D7,U+2DD-2FF,U+1E00-1E9F,U+1EF2-1EFF') + '\n' + font('latin', 'U+0-FF,U+131,U+152-153,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+2000-206F,U+20AC,U+2122,U+2212');
const player = await build({ ...base, entryPoints: ['src/player/main.ts'], minify: true }), look = await build({ stdin: { contents: css, loader: 'css' }, minify: true, write: false });
const game = /<!--game-->([^]*)<!--\/game-->/.exec(page)[1].replace('  <div id="debug"></div>\n', '').replace('<button id="stop" class="soft">Edit</button>', '');
const alone = read('src/player/index.html').replace('/*CSS*/', () => fonts + '\n' + look.outputFiles[0].text).replace('<!--GAME-->', () => game).replace('/*JS*/', () => inline(player.outputFiles[0].text));

const js = await build({ ...base, entryPoints: ['src/editor/main.ts'], define: { PLAYER: JSON.stringify(alone) } });
const html = page.replace('/*CSS*/', () => css).replace('/*JS*/', () => inline(js.outputFiles[0].text));
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/index.html', html);
// Open pages on the website read this to learn that a later version is out.
fs.writeFileSync('dist/version.json', JSON.stringify({ version: JSON.parse(read('src/updates.json'))[0].version }) + '\n');
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KB, of which the player ${(alone.length / 1024).toFixed(0)} KB`);
