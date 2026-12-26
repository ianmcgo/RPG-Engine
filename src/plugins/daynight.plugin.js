plugin({
  name: 'Day and night',
  about: 'The day slowly turns to night and back. At night the player carries a lantern, and named lamps glow.',
  how: 'Press Play and wait. To light something at night, use the Events tool and give it the name Lamp. Other events can check the switch "night".',
  settings: {
    length: { label: 'Seconds in a full day', kind: 'number', value: 120, min: 10, max: 3600 },
    dark: { label: 'How dark nights are, 0 to 100', kind: 'number', value: 70, min: 0, max: 95 },
    lamp: { label: 'Things with this name glow', kind: 'text', value: 'Lamp' },
    inside: { label: 'Stays day where the map name has', kind: 'text', value: 'house, cave' },
    clock: { label: 'Show the time', kind: 'yesno', value: true },
  },
  start(game) { game.saved.hour ??= 9; },
  tick(game, dt) {
    const m = game.memory, hour = game.saved.hour = (game.saved.hour + dt * 24 / Math.max(10, game.settings.length)) % 24;
    // 0 at noon, 1 at midnight, with quick changes at dawn and dusk.
    const far = Math.abs(hour - 12) / 12;
    m.night = Math.max(0, Math.min(1, (far - 0.45) / 0.2));
    if (game.getSwitch('night') !== m.night > 0.5) game.setSwitch('night', m.night > 0.5);
    const indoors = game.settings.inside.toLowerCase().split(',').some(s => s.trim() && game.map.name.toLowerCase().includes(s.trim()));
    m.dark = indoors ? 0 : m.night * game.settings.dark / 100;
    game.tint('#0b1040', m.dark);
  },
  draw(game, pen) {
    if (game.memory.dark < 0.1) return;
    pen.light(game.player.px + 8, game.player.py + 4, 44);
    for (const p of game.people) if (p.name === game.settings.lamp) pen.light(p.px + 8, p.py + 8, 60);
  },
  hud(game, pen) {
    if (!game.settings.clock) return;
    const h = Math.floor(game.saved.hour), min = Math.floor((game.saved.hour - h) * 6) * 10;
    pen.text(`${h % 12 || 12}:${String(min).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`, pen.w - 4, 4, { align: 'right', back: 'rgba(28,20,51,.8)', color: '#ffe9a8' });
  },
});
