plugin({
  name: 'Weather',
  about: 'Rain, storms and snow, coming and going by themselves or when your story says so.',
  how: 'Press Play and wait for the first shower. To choose the weather yourself, add the step Weather to an event. While it falls, the switch "raining" or "snowing" is on, so events can check it.',
  settings: {
    kind: { label: 'By itself there is', kind: 'pick', from: [['rain', 'Rain'], ['storm', 'Storms with lightning'], ['snow', 'Snow'], ['none', 'Nothing, only my steps']], value: 'rain' },
    dry: { label: 'Seconds between showers', kind: 'number', value: 60, min: 1, max: 3600 },
    wet: { label: 'Seconds a shower lasts', kind: 'number', value: 40, min: 3, max: 3600 },
    inside: { label: 'None where the map name has', kind: 'text', value: 'house, cave' },
    flash: { label: 'Bright flashes in storms', kind: 'yesno', value: true },
  },
  memory: () => ({ left: 8, on: false, much: 0, flash: 0, shows: 'rain', drops: Array.from({ length: 90 }, () => [Math.random(), Math.random(), 0.7 + Math.random() * 0.6]) }),
  steps: {
    weather: {
      label: 'Weather', words: 'rain snow storm lightning sun clear sky',
      fields: [{ key: 'to', kind: 'pick', label: 'Change to', from: [['rain', 'Rain'], ['storm', 'Storm'], ['snow', 'Snow'], ['clear', 'Clear'], ['auto', 'Comes and goes by itself']], value: 'rain' }],
      run(step, game) { game.saved.set = step.to === 'auto' ? '' : step.to; },
    },
  },
  tick(game, dt) {
    const m = game.memory, o = game.settings, set = game.saved.set;
    m.left -= dt;
    if (m.left <= 0) { m.on = !m.on; m.left = m.on ? o.wet : o.dry; }
    const now = set ? (set === 'clear' ? '' : set) : m.on && o.kind !== 'none' ? o.kind : '';
    // One kind fades out before the next one fades in.
    if (now && now !== m.shows && m.much === 0) m.shows = now;
    const falls = now !== '' && now === m.shows;
    m.much = Math.max(0, Math.min(1, m.much + (falls ? dt : -dt) / 3));
    for (const [name, is] of [['raining', falls && now !== 'snow'], ['snowing', falls && now === 'snow']]) if (game.getSwitch(name) !== is) game.setSwitch(name, is);
    m.inside = o.inside.toLowerCase().split(',').some(s => s.trim() && game.map.name.toLowerCase().includes(s.trim()));
    const fall = m.shows === 'snow' ? 0.22 : 1.8;
    for (const d of m.drops) d[1] = (d[1] + dt * fall * d[2]) % 1;
    m.flash = Math.max(0, m.flash - dt * 3);
    if (m.shows === 'storm' && m.much === 1 && !m.inside && Math.random() < dt / 7) { m.flash = o.flash ? 1 : 0; game.sound('hit'); game.shake(0.2); }
    game.tint(m.shows === 'snow' ? '#8fa4d8' : '#1c2a50', m.inside ? 0 : m.much * { rain: 0.3, storm: 0.45, snow: 0.18 }[m.shows]);
  },
  draw(game, pen) {
    const m = game.memory, v = pen.view; if (m.inside || !m.much) return;
    for (const [a, b, f] of m.drops.slice(0, Math.round(90 * m.much))) {
      const y = v.y + b * v.h;
      if (m.shows === 'snow') pen.circle(v.x + ((a + Math.sin(game.time * f + a * 9) * 0.02 + 1) % 1) * v.w, y, f, '#ffffff', { alpha: 0.85 });
      else pen.line(v.x + a * v.w, y, v.x + a * v.w - 2, y + 8 * f, 'rgba(190,215,255,.7)', 1);
    }
    if (m.flash > 0) pen.rect(v.x, v.y, v.w, v.h, '#ffffff', { alpha: m.flash * 0.5 });
  },
});
