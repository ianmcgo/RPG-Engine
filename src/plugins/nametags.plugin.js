plugin({
  name: 'Name tags',
  about: 'Shows the names of people when the player comes close.',
  how: 'Press Play and walk up to someone. The name shown is the one you gave them in the Events tool.',
  settings: {
    near: { label: 'How many squares away', kind: 'number', value: 3, min: 1, max: 30 },
    not: { label: 'Not for these names', kind: 'text', value: 'New person' },
    color: { label: 'Color', kind: 'color', value: '#ffffff' },
  },
  draw(game, pen) {
    if (game.busy) return;
    const p = game.player, not = game.settings.not.toLowerCase().split(',').map(s => s.trim());
    for (const q of game.people) {
      if (q.look < 0 || !q.name || not.includes(q.name.toLowerCase())) continue;
      if (Math.hypot(q.px - p.px, q.py - p.py) <= game.settings.near * 16 + 1) pen.text(q.name, q.px + 8, q.py + 17, { size: 7, align: 'center', color: game.settings.color });
    }
  },
});
