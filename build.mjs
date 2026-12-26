import { build } from 'esbuild';
import fs from 'node:fs';
const js = await build({ entryPoints: ['src/editor/main.ts'], bundle: true, format: 'iife', target: 'es2022', charset: 'utf8', loader: { '.worker.js': 'text', '.plugin.js': 'text', '.md': 'text' }, write: false });
const html = fs.readFileSync('src/index.html', 'utf8').replace('/*CSS*/', () => fs.readFileSync('src/style.css', 'utf8')).replace('/*JS*/', () => js.outputFiles[0].text.replaceAll('</script', '<\\/script'));
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/index.html', html);
// Open pages on the website read this to learn that a later version is out.
fs.writeFileSync('dist/version.json', JSON.stringify({ version: JSON.parse(fs.readFileSync('src/updates.json', 'utf8'))[0].version }) + '\n');
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KB`);
