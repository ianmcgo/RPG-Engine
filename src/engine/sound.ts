import { audio } from './audio';

/** Small sounds made on the spot, so no audio files are needed. [wave, notes, seconds each, loudness] */
const KINDS: Record<string, [OscillatorType, number[], number, number]> = {
  good: ['square', [523, 659, 784, 1047], 0.08, 0.06], bad: ['square', [220, 185, 147], 0.13, 0.06], coin: ['square', [988, 1319], 0.08, 0.05], hit: ['sawtooth', [160, 70], 0.06, 0.1],
  slash: ['sawtooth', [900, 420, 180], 0.035, 0.08], boom: ['sawtooth', [240, 120, 60, 45], 0.07, 0.14], magic: ['sine', [392, 587, 880, 1175, 880], 0.06, 0.12], zap: ['square', [1500, 300, 1200, 200], 0.035, 0.05], charge: ['triangle', [110, 131, 156, 185, 220], 0.09, 0.14], fall: ['triangle', [400, 300, 200, 110], 0.06, 0.12],
  win: ['square', [523, 523, 523, 659, 784, 659, 784, 1047], 0.1, 0.06], lose: ['triangle', [330, 294, 262, 220, 165], 0.2, 0.14],
  step: ['triangle', [120], 0.04, 0.1], open: ['triangle', [262, 392, 523], 0.07, 0.12], splash: ['sine', [700, 300, 480, 200], 0.05, 0.12], blip: ['square', [660], 0.05, 0.05],
};
/** What an event can play, and what to call it */
export const SOUNDS: Record<string, string> = { good: 'Good news', bad: 'Not allowed', coin: 'Coin', open: 'Door or chest', step: 'Knock', blip: 'Blip', splash: 'Splash', hit: 'Hit', slash: 'Slash', boom: 'Big hit', magic: 'Magic', zap: 'Lightning', charge: 'Charging up', fall: 'Fall', win: 'Little fanfare', lose: 'Sad tune' };

/** The project's own sounds, by id. The play screen says where to find them. */
export const ownSounds = { find: (_: number): { id: number; data: string } | undefined => undefined, unpack: async (_: { data: string }): Promise<ArrayBuffer> => new ArrayBuffer(0) };
const unpacked = new Map<string, Promise<AudioBuffer>>();
async function own(id: number) {
  const c = ownSounds.find(id); if (!c) return; const { ctx, sound: out } = audio(); let b = unpacked.get(c.data);
  if (!b) { b = ownSounds.unpack(c).then(d => ctx.decodeAudioData(d)); unpacked.set(c.data, b); if (unpacked.size > 24) unpacked.delete(unpacked.keys().next().value!); }
  const s = ctx.createBufferSource(); s.buffer = await b; s.connect(out); s.start();
}
export function sound(kind: unknown) {
  const name = String(kind); if (name.startsWith('own:')) { own(Number(name.slice(4))).catch(() => { /* not a sound that this browser knows */ }); return; }
  const k = KINDS[name]; if (!k) return;
  try {
    const { ctx, sound: out } = audio(); if (ctx.state !== 'running') ctx.resume(); const [wave, notes, each, loud] = k, o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime; o.type = wave;
    notes.forEach((n, i) => o.frequency.setValueAtTime(n, t + i * each)); g.gain.setValueAtTime(loud, t); g.gain.setValueAtTime(loud, t + (notes.length - 1) * each); g.gain.linearRampToValueAtTime(0, t + notes.length * each + 0.04);
    o.connect(g).connect(out); o.start(t); o.stop(t + notes.length * each + 0.05);
  } catch { /* no sound here */ }
}
