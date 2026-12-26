// Usage: node test/detect.test.mjs [folder of real tilesets with Tiled .json beside them]
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
await build({ entryPoints: ['src/editor/detect.ts'], bundle: true, format: 'esm', outfile: '/tmp/detect.mjs' });
const { detect } = await import('/tmp/detect.mjs');
const cases = [];
const blank = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
function recut(src, t, m, g, { tile = t, cols, margin = 0, gap = 0, keep = 1, bg = [0, 0, 0, 0] }) {
  // Cuts a known sheet into tiles and lays them out again another way; `keep` scales by nearest pixel.
  const sc = (src.width - 2 * m + g) / (t + g), sr = (src.height - 2 * m + g) / (t + g);
  cols ??= sc; const rows = Math.ceil(sc * sr / cols);
  const o = blank(cols * (tile + gap) - gap + 2 * margin, rows * (tile + gap) - gap + 2 * margin);
  for (let i = 0; i < o.data.length; i += 4) o.data.set(bg, i);
  for (let n = 0; n < sc * sr; n++) {
    const sx = m + (n % sc) * (t + g), sy = m + Math.floor(n / sc) * (t + g);
    const dx = margin + (n % cols) * (tile + gap), dy = margin + Math.floor(n / cols) * (tile + gap);
    for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) {
      const a = ((sy + Math.floor(y * t / tile)) * src.width + sx + Math.floor(x * t / tile)) * 4;
      o.data.set(src.data.subarray(a, a + 4), ((dy + y) * o.width + dx + x) * 4);
    }
  }
  return o;
}
for (const dir of process.argv.slice(2)) for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
  const ts = JSON.parse(fs.readFileSync(path.join(dir, f))).tilesets?.[0];
  if (!ts?.image) continue;
  const img = PNG.sync.read(fs.readFileSync(path.join(dir, ts.image)));
  const t = ts.tilewidth, m = ts.margin, g = ts.spacing, n = f.replace('.json', '');
  if (img.height < 2 * t) continue;
  cases.push([n + ' as shipped', img, t]);
  cases.push([n + ' no gaps', recut(img, t, m, g, {}), t]);
  cases.push([n + ' 8 wide', recut(img, t, m, g, { cols: 8 }), t]);
  cases.push([n + ' 1px gaps', recut(img, t, m, g, { gap: 1, bg: [255, 0, 255, 255] }), t]);
  for (const k of [16, 48, 64]) cases.push([`${n} at ${k}`, recut(img, t, m, g, { tile: k }), k]);
}
let right = 0, tap = 0, wrong = 0, sureWrong = 0;
for (const [n, img, t] of cases) {
  const r = detect(img), i = r.guesses.findIndex(g => g.tw === t);
  if (i === 0) right++; else if (i > 0) tap++; else wrong++;
  if (i !== 0 && r.sure) sureWrong++;
  if (i !== 0 || process.env.V) console.log(i === 0 ? 'ok  ' : i > 0 ? 'tap ' : 'MISS', r.sure ? 'sure' : 'ask ', n, `${img.width}x${img.height}`, 'want', t, r.guesses.map(g => `${g.tw}/${g.margin}/${g.gap}:${g.score.toFixed(3)}`).join(' '));
}
console.log({ cases: cases.length, right, tap, wrong, sureWrong });
