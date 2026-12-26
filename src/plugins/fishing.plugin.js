plugin({
  name: 'Fishing',
  about: 'Adds a Fish step with a small timing game. Press the button while the marker is in the green part.',
  how: 'Events tool, tap an empty square by the water, choose Nothing as its look, then type Fish in the box under What happens. In the game, stand by it and press Talk.',
  settings: { speed: { label: 'How fast the marker moves', kind: 'number', value: 1, min: 0.3, max: 3 } },
  memory: () => ({ on: false, at: 0, from: 0.4, wide: 0.2 }),
  buttons: { reel: { label: 'Reel in', key: 'x', shown: false } },
  steps: {
    fish: {
      label: 'Fish', words: 'fishing catch water rod minigame',
      fields: [
        { key: 'count', kind: 'number', label: 'Count catches in this number', value: 'fish' },
        { key: 'size', kind: 'pick', label: 'How hard', from: [['0.3', 'Easy'], ['0.2', 'Normal'], ['0.1', 'Hard']], value: '0.2' },
        { key: 'then', kind: 'steps', label: 'After a catch' },
      ],
      *run(step, game) {
        const m = game.memory;
        yield* game.wait(0.6 + Math.random() * 1.5);
        game.sound('splash'); game.hint('A bite! Press Reel in on the green.');
        m.wide = Number(step.size); m.from = 0.1 + Math.random() * (0.8 - m.wide); m.on = true; game.button('reel', true);
        let left = 8, hit = false, was = true;
        while (left > 0) {
          yield* game.wait(0.03); left -= 0.03;
          m.at = (1 - Math.cos((8 - left) * 2.4 * game.settings.speed)) / 2;
          const now = game.holding('reel');
          if (now && !was) { hit = m.at >= m.from && m.at <= m.from + m.wide; break; }
          was = now;
        }
        m.on = false; game.button('reel', false);
        if (!hit) { game.sound('bad'); yield* game.say('It got away.'); return; }
        game.sound('good'); if (step.count) game.addNumber(step.count, 1);
        yield* game.say('Caught one!');
        return yield* game.steps(step.then);
      },
    },
  },
  hud(game, pen) {
    const m = game.memory; if (!m.on) return;
    const w = Math.min(120, pen.w - 20), x = (pen.w - w) / 2, y = 40;
    pen.rect(x - 4, y - 4, w + 8, 18, '#1c1433', { round: 3 });
    pen.rect(x, y, w, 10, '#4a4270'); pen.rect(x + m.from * w, y, m.wide * w, 10, '#5fce6b');
    pen.rect(x + m.at * w - 1, y - 2, 3, 14, '#ffffff');
  },
});
