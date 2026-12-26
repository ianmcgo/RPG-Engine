plugin({
  name: 'Follower',
  about: 'Someone walks behind the player. A new step lets them join or leave during the story.',
  how: 'Press Play and walk. To have them join later, switch off "With you from the start", then in the Events tool add the step Follower joins or leaves.',
  settings: {
    who: { label: 'Who follows', kind: 'look', value: 1 },
    start: { label: 'With you from the start', kind: 'yesno', value: true },
  },
  memory: () => ({ trail: [], x: 0, y: 0, dir: 'down', walking: false }),
  start(game) { game.saved.on ??= game.settings.start; },
  enter(game) { const m = game.memory, p = game.player; m.trail = []; m.x = p.px; m.y = p.py; },
  walked(game) {
    const m = game.memory; m.trail.push([game.player.x * 16, game.player.y * 16]);
    if (m.trail.length > 12) m.trail.shift();
  },
  tick(game, dt) {
    const m = game.memory, to = m.trail[0]; m.walking = false;
    // The newest place is where the player stands, so stay one behind it.
    if (!to || m.trail.length < 2) return;
    const dx = to[0] - m.x, dy = to[1] - m.y, d = Math.hypot(dx, dy), go = dt * 16 * (m.trail.length > 3 ? 9 : 5.6);
    if (d <= go) { m.x = to[0]; m.y = to[1]; m.trail.shift(); }
    else { m.x += dx / d * go; m.y += dy / d * go; }
    if (d > 0.1) { m.walking = true; m.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down'; }
  },
  draw(game, pen) { const m = game.memory; if (game.saved.on) pen.person(game.settings.who, m.x, m.y, m.dir, m.walking); },
  steps: {
    follow: {
      label: 'Follower joins or leaves', words: 'party companion friend pet',
      fields: [{ key: 'to', kind: 'pick', label: 'What', from: [['join', 'Joins'], ['leave', 'Leaves']] }],
      run(step, game) { const m = game.memory; game.saved.on = step.to === 'join'; m.trail = []; m.x = game.player.px; m.y = game.player.py; game.sound(game.saved.on ? 'good' : 'blip'); },
    },
  },
});
