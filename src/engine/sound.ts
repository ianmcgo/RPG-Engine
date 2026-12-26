/** Small sounds made on the spot, so no audio files are needed. [wave, notes, seconds each, loudness] */
const KINDS: Record<string, [OscillatorType, number[], number, number]> = {
  good: ['square', [523, 659, 784, 1047], 0.08, 0.06], bad: ['square', [220, 185, 147], 0.13, 0.06], coin: ['square', [988, 1319], 0.08, 0.05], hit: ['sawtooth', [160, 70], 0.06, 0.1],
  step: ['triangle', [120], 0.04, 0.1], open: ['triangle', [262, 392, 523], 0.07, 0.12], splash: ['sine', [700, 300, 480, 200], 0.05, 0.12], blip: ['square', [660], 0.05, 0.05],
};
let ctx: AudioContext | null = null;
export function sound(kind: unknown) {
  const k = KINDS[String(kind)]; if (!k) return;
  try {
    ctx ??= new AudioContext(); ctx.resume(); const [wave, notes, each, loud] = k, o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime; o.type = wave;
    notes.forEach((n, i) => o.frequency.setValueAtTime(n, t + i * each)); g.gain.setValueAtTime(loud, t); g.gain.setValueAtTime(loud, t + (notes.length - 1) * each); g.gain.linearRampToValueAtTime(0, t + notes.length * each + 0.04);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + notes.length * each + 0.05);
  } catch { /* no sound here */ }
}
