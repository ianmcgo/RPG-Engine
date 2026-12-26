import type { Scene } from './foes';

const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
const rgb = (s: string) => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const grain = (x: number, y: number) => { let n = (x * 374761393 + y * 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const hills = (x: number, seed: number) => Math.sin(x * .021 + seed) * 7 + Math.sin(x * .053 + seed * 2.3) * 4 + Math.sin(x * .011 + seed * 5) * 6;
/** What is behind the monsters, in art pixels. The floor is the tile the player stands on, laid out into the distance, so any tileset gets a floor that fits. */
export function backdrop(w: number, h: number, horizon: number, scene: Exclude<Scene, 'auto'>, tile: HTMLCanvasElement | null) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d')!, img = ctx.createImageData(w, h), px = img.data;
  const set = (x: number, y: number, c: number[]) => { const i = (y * w + x) * 4; px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255; };
  const night = scene === 'night', far = rgb({ field: '#5f9f7c', night: '#141a3c', cave: '#1a1428', room: '#4a3240' }[scene]);
  const sky = (night ? ['#0e1230', '#161c46', '#22295c', '#343a74'] : ['#4a9ae4', '#6ab4f0', '#92cef6', '#c2e6fa']).map(rgb);
  for (let y = 0; y < horizon; y++) for (let x = 0; x < w; x++) {
    let c: number[]; const up = horizon - y;
    if (scene === 'cave') {
      const big = grain(Math.floor((x + (Math.floor(y / 9) % 2) * 7) / 14), Math.floor(y / 9)), edge = y % 9 === 0 || (x + (Math.floor(y / 9) % 2) * 7) % 14 === 0;
      c = mix(rgb('#3a3050'), rgb('#564a6c'), big * .8); if (edge) c = rgb('#2a2140'); const drop = 10 + hills(x * 9, 3) * 1.4 + (x % 23 < 7 ? (4 - Math.abs(x % 23 - 3)) * 5 : 0); if (y < drop) c = rgb(y > drop - 2 ? '#2a2140' : '#161022'); if (up < 3) c = rgb('#231c35');
    } else if (scene === 'room') {
      c = up < 5 ? rgb(up === 5 - 1 ? '#c98f56' : '#7a4638') : rgb(up < 26 ? x % 12 === 0 ? '#7a4638' : x % 12 === 1 ? '#b8784a' : '#a0623e' : up < 29 ? '#5a3430' : (x % 16 < 2 || (x + 8) % 16 < 2 && (y >> 2) % 3 === 0) ? '#d8b98a' : '#ecd4a6');
    } else {
      c = sky[Math.min(3, Math.floor(y / horizon * 4 + (((x + y) % 2) ? .12 : -.12) + .001 < 0 ? 0 : y / horizon * 4 + ((x + y) % 2 ? .12 : -.12)))];
      if (night && grain(x, y) > .994) c = rgb('#e8ecff');
      if (!night) { const cy = Math.floor(horizon * .34), k = hills(x * 2.4, 9) - 5; if (k > 0 && y > cy - k && y < cy + 3) c = rgb(y > cy ? '#dceefa' : '#ffffff'); }
      if (up < 20 + hills(x, 1)) c = rgb(night ? '#1c2450' : '#6fb0a0'); if (up < 11 + hills(x * 1.7, 4) * .7 + (x % 5 < 3 ? 2 - Math.abs(x % 5 - 1) : 0) * 1.6) c = rgb(night ? '#121838' : '#2b7a58');
    }
    set(x, y, c);
  }
  const t = tile?.getContext('2d')?.getImageData(0, 0, 16, 16).data, plain = [102, 189, 78];
  for (let y = horizon; y < h; y++) {
    const near = (y - horizon + 4) / (h - horizon + 4), z = 1 / near, dark = Math.min(1, near * 1.5);
    for (let x = 0; x < w; x++) { const u = ((Math.floor((x - w / 2) * z * .9) % 16) + 16) % 16, v = Math.floor(z * 46) % 16, i = (v * 16 + u) * 4, c = t && t[i + 3] > 128 ? [t[i], t[i + 1], t[i + 2]] : plain; set(x, y, mix(far, night ? mix(c, [30, 34, 90], .55) : c, dark)); }
  }
  ctx.putImageData(img, 0, 0); return cv;
}
