plugin({
  name: 'Run',
  about: 'Hold a button to walk faster, for as long as the player has breath.',
  how: 'Press Play, hold Run and walk. The bar over the player shows how much breath is left.',
  settings: {
    speed: { label: 'How fast running is, 1 is walking', kind: 'number', value: 1.8, min: 1, max: 4 },
    tires: { label: 'Running makes tired', kind: 'yesno', value: true },
    last: { label: 'Seconds of running', kind: 'number', value: 5, min: 1, max: 600 },
    rest: { label: 'Seconds to get the breath back', kind: 'number', value: 5, min: 1, max: 600 },
  },
  memory: () => ({ left: 1, tired: false }),
  buttons: { run: { label: 'Run', key: 'r' } },
  tick(game, dt) {
    const m = game.memory, o = game.settings;
    const on = game.holding('run') && !m.tired && !game.busy, going = on && game.player.moving;
    m.left = o.tires ? Math.max(0, Math.min(1, m.left + (going ? -dt / o.last : dt / o.rest))) : 1;
    if (m.left === 0 && !m.tired) { m.tired = true; game.sound('bad'); }
    if (m.tired && m.left > 0.3) m.tired = false;
    game.speed(on ? o.speed : 1);
  },
  draw(game, pen) {
    const m = game.memory, p = game.player;
    if (m.left < 1) pen.bar(p.px, p.py - 13, 16, 2, m.left, m.tired ? '#e8506a' : '#5fce6b');
  },
});
