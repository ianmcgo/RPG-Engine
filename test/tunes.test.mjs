// Works out every built-in tune and measures it: length, loudness, clipping, silence, and whether the end runs into the start without a click.
import { chromium } from 'playwright-core';
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const out = await build({ stdin: { contents: "export { render } from './src/engine/synth'; export { TUNES } from './src/starter/tunes';", resolveDir: new URL('..', import.meta.url).pathname, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'T' });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), g = await b.newPage(); await g.addScriptTag({ content: out.outputFiles[0].text });
const names = await g.evaluate(() => Object.keys(T.TUNES)); let bad = 0;
for (const n of names) {
  const r = await g.evaluate(async ([n, wav]) => {
    const t0 = performance.now(), { sound: s, from, to } = await T.render(T.TUNES[n]), ms = performance.now() - t0, L = s.getChannelData(0), R = s.getChannelData(1), sr = s.sampleRate; let peak = 0, sum = 0; for (let i = 0; i < L.length; i++) { peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); sum += L[i] ** 2; }
    const rms = Math.sqrt(sum / L.length), secs = []; for (let k = 0; k + sr <= to * sr; k += sr) { let q = 0; for (let i = k; i < k + sr; i++) q += L[i] ** 2; secs.push(Math.sqrt(q / sr)); }
    // At the join, the half second before the start point should match the half second before the end point.
    const a = Math.round(from * sr), z = Math.round(to * sr); let diff = 0, all = 0; for (let i = 1; i < sr / 2; i++) { diff += (L[a - i] - L[z - i]) ** 2; all += L[a - i] ** 2; } const jump = Math.abs(L[a] - L[z - 1]);
    let data; if (wav) { const out = new Int16Array(L.length * 2), k = Math.min(.11 / rms, .9 / peak); for (let i = 0; i < L.length; i++) { out[i * 2] = L[i] * k * 32767; out[i * 2 + 1] = R[i] * k * 32767; } let q = ''; const u = new Uint8Array(out.buffer); for (let i = 0; i < u.length; i += 32768) q += String.fromCharCode(...u.subarray(i, i + 32768)); data = btoa(q); }
    return { ms, len: s.duration, from, to, sr, peak, rms, gain: Math.min(.11 / rms, .9 / peak), quiet: Math.min(...secs) / rms, loud: Math.max(...secs) / rms, join: Math.sqrt(diff / all), jump, data };
  }, [n, !!process.env.WAV]);
  if (r.data) fs.writeFileSync(`${process.env.WAV}/${n}.raw`, Buffer.from(r.data, 'base64'));
  const lufsish = 20 * Math.log10(r.rms * r.gain); console.log(n.padEnd(8), `${r.to.toFixed(1)}s from ${r.from.toFixed(1)}, ${Math.round(r.ms)} ms, peak ${r.peak.toFixed(2)}, rms ${r.rms.toFixed(3)}, out ${lufsish.toFixed(1)} dB, quietest ${r.quiet.toFixed(2)}, loudest ${r.loud.toFixed(2)}, join ${r.join.toFixed(3)}, jump ${r.jump.toFixed(3)}`);
  if (!(r.quiet > .12) || r.join > .12 || r.peak * r.gain > .95 || lufsish < -23) { bad++; console.log('  ^ look at this one'); }
}
await b.close(); assert.equal(bad, 0); console.log('tunes ok');
