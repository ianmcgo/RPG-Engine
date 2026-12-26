plugin({
  name: 'Mini-map',
  about: 'A small map in the corner, with walls, people and the player on it.',
  how: 'Press Play. The Map button hides it and brings it back.',
  settings: {
    far: { label: 'How many squares it shows each way', kind: 'number', value: 10, min: 4, max: 16 },
    people: { label: 'Show people', kind: 'yesno', value: true },
    color: { label: 'Color of the player', kind: 'color', value: '#ffdf5a' },
  },
  buttons: { map: { label: 'Map', key: 'm', press(game) { game.saved.off = !game.saved.off; } } },
  hud(game, pen) {
    if (game.saved.off) return;
    const n = Math.round(Math.max(4, Math.min(16, game.settings.far))), k = 2, size = (n * 2 + 1) * k, p = game.player, m = game.map;
    const left = pen.w - size - 4, top = 22;
    // Stay inside the map near its edges, and centre maps that are smaller than the view.
    const from = (at, len) => len <= n * 2 + 1 ? Math.floor((len - n * 2 - 1) / 2) : Math.max(0, Math.min(len - n * 2 - 1, at - n));
    const x0 = from(p.x, m.w), y0 = from(p.y, m.h);
    pen.rect(left - 2, top - 2, size + 4, size + 4, 'rgba(28,20,51,.85)', { round: 2 });
    const fill = (from, to, y, color) => pen.rect(left + from * k, top + y * k, (to - from) * k, k, color);
    for (let y = 0; y <= n * 2; y++) {
      if (y0 + y < 0 || y0 + y >= m.h) continue;
      // Neighbouring squares of one kind are drawn as one bar.
      const kind = x => x0 + x < 0 || x0 + x >= m.w ? '' : game.isWall(x0 + x, y0 + y) ? '#6f639e' : '#c9bfe8';
      for (let x = 0, start = 0; x <= n * 2; x++) if (x === n * 2 || kind(x + 1) !== kind(start)) { if (kind(start)) fill(start, x + 1, y, kind(start)); start = x + 1; }
    }
    const dot = (x, y, color) => { if (x >= x0 && x <= x0 + n * 2 && y >= y0 && y <= y0 + n * 2) fill(x - x0, x - x0 + 1, y - y0, color); };
    if (game.settings.people) for (const q of game.people) if (q.look >= 0) dot(q.x, q.y, '#d8405f');
    pen.circle(left + (p.x - x0 + 0.5) * k, top + (p.y - y0 + 0.5) * k, 2.4, '#1c1433');
    pen.circle(left + (p.x - x0 + 0.5) * k, top + (p.y - y0 + 0.5) * k, 1.7, game.settings.color);
  },
});
