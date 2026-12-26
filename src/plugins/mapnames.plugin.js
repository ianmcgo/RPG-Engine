plugin({
  name: 'Place names',
  about: 'Shows the name of a map for a moment when the player arrives.',
  how: 'Press Play, then go through a door. The name shown is the name of the map.',
  settings: {
    time: { label: 'Seconds it stays', kind: 'number', value: 2.5, min: 0.5, max: 20 },
    not: { label: 'Not for maps with this in the name', kind: 'text', value: '' },
    color: { label: 'Color', kind: 'color', value: '#ffe9a8' },
  },
  memory: () => ({ age: 99 }),
  enter(game) {
    const name = game.map.name.toLowerCase(), skip = game.settings.not.toLowerCase().split(',').some(s => s.trim() && name.includes(s.trim()));
    game.memory.age = skip ? 99 : 0;
  },
  tick(game, dt) { game.memory.age += dt; },
  hud(game, pen) {
    const t = game.memory.age, left = game.settings.time + 0.8 - t; if (left <= 0) return;
    const alpha = Math.max(0, Math.min(1, t / 0.4, left / 0.4)), y = pen.h * 0.2 + (1 - Math.min(1, t / 0.4)) * 6;
    const size = Math.min(16, (pen.w - 16) / Math.max(1, game.map.name.length) * 2.2);
    pen.text(game.map.name, pen.w / 2, y, { size, align: 'center', color: game.settings.color, alpha });
    pen.rect(pen.w / 2 - 30, y + size * 1.3 + 2, 60, 1, game.settings.color, { alpha });
  },
});
