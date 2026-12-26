plugin({
  name: 'Run with stamina',
  about: 'Hold Run to go faster. It uses up stamina, which fills again when you rest.',
  how: 'Press Play, hold the Run button and walk. The bar at the top left shows what is left.',
  settings: {
    speed: { label: 'How fast running is', kind: 'number', value: 1.8, min: 1, max: 4 },
    last: { label: 'Seconds you can run', kind: 'number', value: 4, min: 1, max: 60 },
    rest: { label: 'Seconds to fill up again', kind: 'number', value: 5, min: 1, max: 120 },
  },
  memory: () => ({ left: 1, tired: false }),
  buttons: { run: { label: 'Run', key: 'x' } },
  tick(game, dt) {
    const m = game.memory, on = game.holding('run') && !m.tired && !game.busy, going = on && game.player.moving;
    m.left = Math.max(0, Math.min(1, m.left + (going ? -dt / game.settings.last : dt / game.settings.rest)));
    if (m.left === 0 && !m.tired) { m.tired = true; game.sound('bad'); }
    if (m.tired && m.left > 0.3) m.tired = false;
    game.speed(on ? game.settings.speed : 1);
  },
  hud(game, pen) { const m = game.memory; if (m.left < 1) pen.bar(6, 8, 50, 5, m.left, m.tired ? '#e8506a' : '#5fce6b'); },
});
