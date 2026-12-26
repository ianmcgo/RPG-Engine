/** Reads what a GIF is, and makes it go round for ever, so that the game decides when it ends. */
export function readGif(b: Uint8Array): { bytes: Uint8Array; w: number; h: number; secs: number; frames: number } {
  const bad = () => new Error('not a GIF'); if (!/^GIF8[79]a/.test(String.fromCharCode(...b.subarray(0, 6)))) throw bad();
  const w = b[6] | b[7] << 8, h = b[8] | b[9] << 8, table = (flags: number) => flags & 128 ? 3 << (flags & 7) + 1 : 0, first = 13 + table(b[10]);
  let i = first, time = 0, frames = 0, delay = 0, loop = -1;
  const blocks = () => { while (i < b.length && b[i]) i += b[i] + 1; i++; };
  // A file that was cut short still shows what it has.
  while (i < b.length && b[i] !== 0x3b) {
    if (b[i] === 0x21) {
      const kind = b[i + 1]; if (kind === 0xf9) delay = b[i + 4] | b[i + 5] << 8;
      if (kind === 0xff && b[i + 2] === 11 && String.fromCharCode(...b.subarray(i + 3, i + 14)) === 'NETSCAPE2.0' && b[i + 14] === 3 && b[i + 15] === 1) loop = i + 16;
      i += 2; blocks();
    } else if (b[i] === 0x2c) { i += 10 + table(b[i + 9]) + 1; blocks(); frames++; /* Browsers slow the very fastest ones down */ time += delay <= 1 ? 10 : delay; delay = 0; }
    else throw bad();
  }
  if (!w || !h || !frames) throw bad();
  let bytes: Uint8Array; if (loop > 0) { bytes = b.slice(); bytes[loop] = bytes[loop + 1] = 0; } else { const more = [0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map(c => c.charCodeAt(0)), 3, 1, 0, 0, 0]; bytes = new Uint8Array(b.length + more.length); bytes.set(b.subarray(0, first)); bytes.set(more, first); bytes.set(b.subarray(first), first + more.length); bytes[4] = 0x39; }
  return { bytes, w, h, secs: frames > 1 ? time / 100 : 0, frames };
}
