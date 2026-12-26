import type { Tune } from '../engine/synth';

/**
 * The built-in music, all original. One unit is an eighth note, so a 4/4 bar is 8 and a 3/4 bar is 6.
 * `lead` is notes with lengths (`d5:3`), `|` between bars, `r` for a rest. Everything else follows the chords:
 * `bass` uses R root, 5 fifth, 8 octave, - hold; `arp` counts up through the chord; drums are k s h o t c.
 */
export const TUNES: Record<string, Tune> = {
  title: {
    name: 'First light', about: 'Title, hopeful', bpm: 88, beats: 4, form: 'A B C A', echo: .34,
    pad: ['strings', .5], bass: ['bass', 'R-------', .7], arp: ['harp', '02132432', .5],
    parts: {
      A: { chords: 'D A Bm G D G Em A', voice: 'flute', layers: 'pa', lead: 'a4:2 d5:3 e5:1 f#5:2 | e5:3 d5:1 c#5:2 a4:2 | b4:2 d5:3 e5:1 f#5:2 | g5:4 f#5:2 e5:2 | f#5:3 a5:1 f#5:2 d5:2 | b4:2 d5:2 g5:2 f#5:2 | e5:3 f#5:1 g5:2 b4:2 | c#5:4 e5:2 a4:2' },
      B: { chords: 'D A Bm G D G A D', voice: 'horn', layers: 'pabd', drums: 'k...s..h', bass: 'R--5R-8-', lead: 'a4:2 d5:3 e5:1 f#5:2 | e5:3 d5:1 c#5:2 e5:2 | d5:2 f#5:3 g5:1 a5:2 | b5:4 a5:2 g5:2 | a5:3 f#5:1 d5:2 f#5:2 | g5:2 b4:2 d5:2 g5:2 | e5:3 f#5:1 g5:2 e5:2 | d5:6 r:2' },
      C: { chords: 'Bm F#m G D Em D G A', voice: 'strings', layers: 'pabd', drums: 'k..hs..h', bass: 'R--5R-5-', lead: 'b5:3 a5:1 f#5:4 | a5:3 f#5:1 c#5:4 | d5:2 g5:2 b5:2 a5:2 | f#5:6 d5:2 | e5:2 g5:2 b5:3 a5:1 | a5:2 f#5:2 d5:4 | b4:2 d5:2 g5:2 a5:2 | a5:6 e5:2' },
    },
  },
  village: {
    name: 'Market morning', about: 'Village, cheerful', bpm: 138, beats: 3, form: 'A B C B', echo: .22,
    pad: ['strings', .32], bass: ['bass', 'R-----', .7], arp: ['guitar', '.23.32', .55],
    parts: {
      A: { chords: 'G C G D G C D G', voice: 'flute', layers: 'ab', lead: 'd5:2 b4:1 c5:1 d5:2 | e5:2 c5:2 e5:2 | d5:3 c5:1 b4:2 | a4:4 d4:2 | b4:2 d5:2 g5:2 | e5:2 g5:2 e5:2 | f#5:2 e5:1 d5:1 a4:2 | g4:4 r:2' },
      B: { chords: 'G C G D G C D G', voice: 'accordion', layers: 'abpd', drums: 'k.h.h.', bass: 'R---5-', lead: 'd5:2 b4:1 c5:1 d5:2 | e5:2 g5:2 e5:2 | d5:3 c5:1 b4:2 | a4:2 d5:2 f#5:2 | g5:3 f#5:1 g5:2 | c5:2 e5:2 g5:2 | f#5:2 a5:2 f#5:2 | g5:4 r:2' },
      C: { chords: 'Em Bm C G Am G A D', voice: 'flute', layers: 'abpd', drums: 'k.....', bass: 'R---5-', lead: 'g5:3 f#5:1 e5:2 | f#5:2 d5:2 b4:2 | e5:3 d5:1 c5:2 | d5:4 b4:2 | c5:2 e5:2 a5:2 | g5:2 d5:2 b4:2 | c#5:2 e5:2 g5:2 | f#5:4 d5:2' },
    },
  },
  home: {
    name: 'By the hearth', about: 'Indoors, calm', bpm: 76, beats: 4, form: 'A B', echo: .3,
    pad: ['strings', .4], bass: ['bass', 'R---5---', .5], arp: ['harp', '0.2.3.2.', .5],
    parts: {
      A: { chords: 'F Am Bb C F Dm Gm C', voice: 'bell', layers: 'ap', lead: 'a4:2 c5:2 f5:3 e5:1 | e5:2 c5:4 a4:2 | bb4:2 d5:2 f5:2 d5:2 | c5:6 g4:2 | a4:2 c5:2 f5:2 g5:2 | a5:3 f5:1 d5:4 | bb4:2 d5:2 g5:2 f5:2 | e5:4 c5:4' },
      B: { chords: 'Bb C Am Dm Bb F Gm C', voice: 'flute', layers: 'apb', lead: 'd5:3 c5:1 bb4:4 | e5:3 d5:1 c5:4 | c5:2 e5:2 a5:4 | f5:6 r:2 | d5:2 f5:2 bb5:3 a5:1 | a5:2 f5:2 c5:4 | bb4:2 g5:2 f5:2 d5:2 | c5:4 e5:4' },
    },
  },
  field: {
    name: 'The long road', about: 'Travel, adventurous', bpm: 126, beats: 4, form: 'A B C B', echo: .26,
    pad: ['strings', .42], bass: ['bass', 'R.R.5.R.', .75], arp: ['harp', '0212', .34], drums: 'k..hs.k.',
    parts: {
      A: { chords: 'Dm C G Dm Dm C G A', voice: 'flute', layers: 'pabd', drums: 'k.h.s.h.', lead: 'a4:2 d5:4 e5:1 f5:1 | e5:3 d5:1 c5:2 g4:2 | b4:2 d5:4 e5:1 d5:1 | a4:6 r:2 | a4:2 d5:4 e5:1 f5:1 | g5:3 f5:1 e5:2 c5:2 | d5:3 e5:1 b4:2 g4:2 | a4:4 c#5:2 e5:2' },
      B: { chords: 'Dm C G Dm Dm C G Dm', voice: 'horn', layers: 'pabd', lead: 'a4:2 d5:4 e5:1 f5:1 | e5:3 d5:1 c5:2 e5:2 | d5:2 g5:4 a5:1 b5:1 | a5:6 r:2 | a5:2 f5:3 e5:1 d5:2 | e5:3 g5:1 e5:2 c5:2 | b4:3 c5:1 d5:2 g5:2 | f5:3 e5:1 d5:4' },
      C: { chords: 'F C G Dm F C Bb A', voice: 'strings', layers: 'pabd', drums: 'k.hhs.hh', lead: 'f5:3 e5:1 f5:2 a5:2 | g5:4 e5:2 c5:2 | d5:3 e5:1 d5:2 b4:2 | a4:4 d5:2 f5:2 | f5:3 g5:1 a5:2 c6:2 | g5:4 c5:2 e5:2 | d5:3 f5:1 bb5:2 a5:2 | a5:4 e5:2 c#5:2' },
    },
  },
  wood: {
    name: 'Under the leaves', about: 'Forest, wondering', bpm: 98, beats: 4, form: 'A B', echo: .4,
    pad: ['strings', .45], bass: ['bass', 'R-----5-', .6], arp: ['harp', '0.23.423', .42],
    parts: {
      A: { chords: 'Em Cmaj7 Em Cmaj7 Am Em D B', voice: 'flute', layers: 'pab', lead: 'b4:2 e5:2 g5:4 | g5:2 e5:2 b4:4 | b4:2 e5:2 g5:2 b5:2 | g5:6 r:2 | a5:3 g5:1 e5:4 | g5:3 f#5:1 e5:4 | d5:2 f#5:2 a5:4 | f#5:4 d#5:4' },
      B: { chords: 'G D Am Em C G Am B', voice: 'bell', layers: 'pabd', drums: 'k..h.kh.', lead: 'd5:3 b4:1 g5:4 | f#5:3 d5:1 a4:4 | c5:2 e5:2 a5:2 g5:2 | e5:6 r:2 | e5:2 g5:2 c6:3 b5:1 | b5:2 g5:2 d5:4 | c5:2 a4:2 e5:2 c5:2 | b4:4 d#5:4' },
    },
  },
  cave: {
    name: 'Far below', about: 'Cave, uneasy', bpm: 68, beats: 4, form: 'A B', echo: .55,
    pad: ['choir', .5], bass: ['bass', 'R-------', .75], arp: ['bell', '0..3..2.', .16],
    parts: {
      A: { chords: 'Cm Db Cm Bbm Cm Db Cm G', voice: 'bell', layers: 'pb', lead: 'c5:2 eb5:4 r:2 | db5:2 ab4:4 r:2 | g5:3 f5:1 eb5:4 | f5:3 db5:1 bb4:4 | c5:2 eb5:2 g5:4 | f5:2 db5:2 ab4:4 | g4:2 c5:2 eb5:4 | b4:4 d5:4' },
      B: { chords: 'Ab Fm Db G Ab Fm Db G', voice: 'flute', layers: 'pabd', drums: 'k.......t.......', lead: 'c5:4 eb5:4 | ab4:4 c5:4 | f5:4 ab5:4 | g5:4 b4:4 | c5:3 db5:1 eb5:4 | f5:3 eb5:1 c5:4 | db5:4 f5:2 ab5:2 | g5:6 r:2' },
    },
  },
  castle: {
    name: 'Halls of stone', about: 'Castle, stately', bpm: 92, beats: 4, form: 'A B', echo: .38,
    pad: ['organ', .4], bass: ['bass', 'R---5---', .7], arp: ['strings', '0123', .16], drums: 'k..tk.t.',
    parts: {
      A: { chords: 'Cm G Cm Ab Fm Cm Ab G', voice: 'horn', layers: 'pbd', lead: 'c5:3 d5:1 eb5:2 c5:2 | d5:3 c5:1 b4:2 g4:2 | c5:3 d5:1 eb5:2 g5:2 | ab5:4 eb5:4 | f5:3 g5:1 ab5:2 f5:2 | eb5:3 d5:1 c5:4 | c5:2 eb5:2 ab5:2 c6:2 | b5:4 g5:4' },
      B: { chords: 'Eb Bb Cm Gm Ab Eb Fm G', voice: 'strings', layers: 'pbda', lead: 'g5:4 bb5:2 g5:2 | f5:4 d5:2 bb4:2 | eb5:3 d5:1 c5:2 eb5:2 | d5:4 g4:4 | c5:2 eb5:2 ab5:2 g5:2 | g5:4 eb5:2 bb4:2 | ab4:2 c5:2 f5:2 eb5:2 | d5:4 b4:4' },
    },
  },
  sad: {
    name: 'What was lost', about: 'Sad, slow', bpm: 84, beats: 3, form: 'A B', echo: .4,
    pad: ['strings', .5], bass: ['bass', 'R-----', .55], arp: ['harp', '012321', .42],
    parts: {
      A: { chords: 'Am F C G Am F Dm E', voice: 'flute', layers: 'pa', lead: 'e5:4 c5:2 | a5:4 f5:2 | g5:2 e5:2 c5:2 | d5:4 b4:2 | c5:3 b4:1 a4:2 | a4:2 c5:2 f5:2 | d5:2 f5:2 a5:2 | g#5:4 e5:2' },
      B: { chords: 'F G Em Am F G E E', voice: 'strings', layers: 'pab', lead: 'a5:4 c5:2 | b4:2 d5:2 g5:2 | g5:4 e5:2 | c5:4 a4:2 | c5:2 f5:2 a5:2 | b5:4 g5:2 | b5:2 g#5:2 e5:2 | g#4:4 b4:2' },
    },
  },
  battle: {
    name: 'Blades out', about: 'Battle, fast', bpm: 162, beats: 4, intro: 1, form: 'I A B A C', echo: .16,
    pad: ['strings', .34], bass: ['bass', 'RR8RRR8R', .85], arp: ['pulse', '0232', .2], drums: 'k.hks.hh',
    parts: {
      I: { chords: 'Em B', voice: 'horn', layers: 'pbd', drums: 'k.k.s.ss', lead: 'e4:1 g4:1 b4:1 e5:1 g5:2 e5:2 | d#5:1 f#5:1 b5:6' },
      A: { chords: 'Em Em C D Em Em C B', voice: 'pulse', layers: 'pbda', lead: 'e5:3 f#5:1 g5:2 b5:2 | b5:1 a5:1 g5:2 e5:4 | e5:3 g5:1 c6:2 b5:2 | a5:4 f#5:2 d5:2 | e5:3 f#5:1 g5:2 b5:2 | e6:3 d6:1 b5:4 | c6:2 b5:1 a5:1 g5:2 e5:2 | f#5:4 d#5:4' },
      B: { chords: 'Am Em D G Am C B B', voice: 'horn', layers: 'pbda', drums: 'k.k.s.k.', lead: 'c6:3 b5:1 a5:4 | b5:3 a5:1 g5:4 | a5:2 f#5:2 d5:2 a5:2 | b5:6 d5:2 | c6:2 a5:2 e5:2 a5:2 | g5:2 e5:2 c5:2 g5:2 | f#5:3 g5:1 a5:2 f#5:2 | d#5:4 b5:4' },
      C: { chords: 'C D Em Em C D B B', voice: 'strings', layers: 'pbda', drums: 'khhhshhh', lead: 'g5:4 e5:2 g5:2 | a5:4 f#5:2 a5:2 | b5:6 g5:2 | e5:4 b4:4 | c5:2 e5:2 g5:2 c6:2 | d6:3 c6:1 a5:4 | b5:2 a5:1 f#5:1 d#5:2 f#5:2 | b5:4 a5:2 f#5:2' },
    },
  },
  boss: {
    name: 'No way back', about: 'Boss, heavy', bpm: 152, beats: 4, form: 'A B C', echo: .2,
    pad: ['choir', .5], bass: ['bass', 'R.RRR.RR', .95], arp: ['strings', '0101', .3], drums: 'k.kts.kt',
    parts: {
      A: { chords: 'Dm Dm Eb Eb Dm Dm Bb A', voice: 'horn', layers: 'pbda', lead: 'd5:3 a4:1 d5:2 f5:2 | f5:1 e5:1 f5:2 d5:4 | eb5:3 bb4:1 eb5:2 g5:2 | g5:1 f5:1 g5:2 eb5:4 | d5:3 a4:1 d5:2 a5:2 | a5:1 g5:1 f5:2 d5:4 | bb5:3 a5:1 f5:2 d5:2 | c#5:4 e5:4' },
      B: { chords: 'Gm Dm Eb A Gm Dm Bb A', voice: 'strings', layers: 'pbda', drums: 'k.hks.hk', lead: 'bb5:4 g5:2 d5:2 | a5:4 f5:2 d5:2 | g5:3 f5:1 eb5:2 bb4:2 | c#5:4 e5:4 | g5:2 bb5:2 d6:3 c6:1 | a5:4 d5:4 | d5:2 f5:2 bb5:2 d6:2 | c#6:6 a5:2' },
      C: { chords: 'Dm Eb Dm Eb Dm Eb Gm A', voice: 'pulse', layers: 'bda', drums: 'k.k.s.k.', lead: 'd5:1 f5:1 a5:1 f5:1 d5:4 | eb5:1 g5:1 bb5:1 g5:1 eb5:4 | f5:1 a5:1 d6:1 a5:1 f5:4 | g5:1 bb5:1 eb6:1 bb5:1 g5:4 | a5:2 f5:2 d5:2 a4:2 | bb4:2 eb5:2 g5:2 bb5:2 | bb5:2 g5:2 d5:2 g5:2 | a5:4 c#6:2 e6:2' },
    },
  },
  win: {
    name: 'Well fought', about: 'Victory', bpm: 142, beats: 4, intro: 1, form: 'I A', echo: .2,
    pad: ['strings', .4], bass: ['bass', 'R.5.R.5.', .7], arp: ['harp', '0232', .4], drums: 'k.h.s.h.',
    parts: {
      I: { chords: 'C C', voice: 'horn', layers: 'pd', drums: 'k.k.ssss', lead: 'g4:1 c5:1 e5:1 g5:3 e5:1 g5:1 | c6:6 r:2' },
      A: { chords: 'F G C Am F G C G', voice: 'flute', layers: 'pbda', lead: 'a5:2 f5:2 c5:2 f5:2 | g5:2 d5:2 b4:2 d5:2 | e5:3 g5:1 c6:4 | c6:2 b5:1 a5:1 e5:4 | a5:3 g5:1 f5:2 a5:2 | b5:3 a5:1 g5:2 d5:2 | e5:2 g5:2 c6:4 | g5:4 d5:4' },
    },
  },
  lose: {
    name: 'The last candle', about: 'Defeat', bpm: 66, beats: 4, form: 'A', echo: .45,
    pad: ['strings', .5], bass: ['bass', 'R-------', .6], arp: ['harp', '0.1.2.1.', .4],
    parts: { A: { chords: 'Am F Dm E', voice: 'flute', layers: 'pab', lead: 'e5:3 d5:1 c5:4 | c5:3 b4:1 a4:4 | d5:3 c5:1 a4:2 f4:2 | b4:4 g#4:4' } },
  },
  ending: {
    name: 'Homeward', about: 'Ending, warm', bpm: 80, beats: 4, form: 'A B A', echo: .38,
    pad: ['strings', .5], bass: ['bass', 'R---5---', .65], arp: ['harp', '02132432', .45],
    parts: {
      A: { chords: 'G D Em C G C Am D', voice: 'flute', layers: 'pab', lead: 'd5:2 g5:3 a5:1 b5:2 | a5:3 g5:1 f#5:2 d5:2 | e5:2 g5:3 a5:1 b5:2 | c6:4 b5:2 g5:2 | b5:3 a5:1 g5:4 | e5:2 g5:2 c6:2 b5:2 | a5:3 b5:1 c6:2 a5:2 | a5:4 f#5:4' },
      B: { chords: 'C D Bm Em C D G D', voice: 'horn', layers: 'pabd', drums: 'k..hs..h', lead: 'e5:2 g5:2 c6:4 | a5:3 g5:1 f#5:4 | d5:2 f#5:2 b5:4 | g5:3 f#5:1 e5:4 | c5:2 e5:2 g5:2 e5:2 | f#5:2 a5:2 d6:4 | b5:6 g5:2 | a5:4 d5:4' },
    },
  },
};
