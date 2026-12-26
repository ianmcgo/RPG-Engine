plugin({
  name: 'Countdown',
  about: 'A clock that runs down on the screen, with steps of your choice when the time is up.',
  how: 'Events tool, tap someone, type Countdown in the box under What happens. Set the seconds and what happens at the end. Add it again, set to Stop, where the player makes it in time.',
  settings: { rest: { label: 'Wait while people talk', kind: 'yesno', value: true }, late: { label: 'Red for the last seconds', kind: 'number', value: 10, min: 0, max: 600 } },
  steps: {
    count: {
      label: 'Countdown', words: 'timer clock time limit seconds hurry',
      fields: [
        { key: 'what', kind: 'pick', label: 'What', from: [['go', 'Start'], ['stop', 'Stop']], value: 'go' },
        { key: 'secs', kind: 'value', label: 'Seconds', value: 60 },
        { key: 'then', kind: 'steps', label: 'When the time is up' },
      ],
      run(step, game) { game.saved.clock = step.what === 'stop' ? null : { left: Math.max(1, game.value(step.secs)), then: step.then ?? [] }; },
    },
  },
  tick(game, dt) {
    const c = game.saved.clock; if (!c || (game.busy && game.settings.rest)) return;
    const was = Math.ceil(c.left); c.left -= dt;
    if (c.left > 0) { if (Math.ceil(c.left) !== was && c.left <= Math.min(5, game.settings.late)) game.sound('blip'); return; }
    game.saved.clock = null; game.sound('bad');
    game.run(function* (game) { yield* game.steps(c.then); });
  },
  hud(game, pen) {
    const c = game.saved.clock; if (!c) return;
    const n = Math.ceil(c.left);
    pen.text(`${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`, pen.w / 2, 4, { size: 14, align: 'center', back: 'rgba(28,20,51,.85)', color: n <= game.settings.late ? '#ff8b98' : '#ffffff' });
  },
});
