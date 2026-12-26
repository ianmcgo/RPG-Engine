plugin({
  name: 'Rain and lightning',
  about: 'Rain comes and goes. In heavy rain there is lightning.',
  how: 'Press Play and wait for the rain. The switch "raining" is on while it rains, so events can check it.',
  settings: {
    dry: { label: 'Seconds between showers', kind: 'number', value: 30, min: 1, max: 600 },
    wet: { label: 'Seconds a shower lasts', kind: 'number', value: 25, min: 3, max: 600 },
    flash: { label: 'Lightning', kind: 'yesno', value: true },
    inside: { label: 'No rain where the map name has', kind: 'text', value: 'house, cave' },
  },
  memory: () => ({ left: 5, on: false, much: 0, flash: 0, drops: Array.from({ length: 90 }, () => [Math.random(), Math.random(), 0.7 + Math.random() * 0.6]) }),
  tick(game, dt) {
    const m = game.memory; m.left -= dt;
    if (m.left <= 0) { m.on = !m.on; m.left = m.on ? game.settings.wet : game.settings.dry; game.setSwitch('raining', m.on); }
    m.much = Math.max(0, Math.min(1, m.much + (m.on ? dt : -dt) / 3));
    m.inside = game.settings.inside.split(',').some(s => s.trim() && game.map.name.toLowerCase().includes(s.trim().toLowerCase()));
    for (const d of m.drops) d[1] = (d[1] + dt * 1.8 * d[2]) % 1;
    m.flash = Math.max(0, m.flash - dt * 3);
    if (game.settings.flash && m.much === 1 && !m.inside && Math.random() < dt / 6) { m.flash = 1; game.sound('hit'); game.shake(0.2); }
    game.tint('#1c2a50', m.inside ? 0 : m.much * 0.35);
  },
  draw(game, pen) {
    const m = game.memory, v = pen.view; if (m.inside || !m.much) return;
    for (const [a, b, f] of m.drops.slice(0, Math.round(90 * m.much))) { const x = v.x + a * v.w, y = v.y + b * v.h; pen.line(x, y, x - 2, y + 8 * f, 'rgba(190,215,255,.7)', 1); }
    if (m.flash > 0) pen.rect(v.x, v.y, v.w, v.h, '#ffffff', { alpha: m.flash * 0.6 });
  },
});
