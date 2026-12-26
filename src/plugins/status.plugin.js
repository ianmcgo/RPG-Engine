plugin({
  name: 'Status on screen',
  about: 'Shows HP, MP, level and money while playing, without opening the menu.',
  how: 'Press Play and look at the top left. To show another number than coins, write its name below.',
  settings: {
    all: { label: 'Show the whole party', kind: 'yesno', value: true },
    mp: { label: 'Show MP', kind: 'yesno', value: true },
    money: { label: 'Show this number, empty for none', kind: 'text', value: 'coins' },
  },
  hud(game, pen) {
    if (game.busy) return;
    const o = game.settings, list = o.all ? game.party.slice(0, 4) : game.party.slice(0, 1), tall = o.mp ? 17 : 13;
    let y = 2;
    pen.rect(0, 0, 66, list.length * tall + (o.money.trim() ? 12 : 1), 'rgba(28,20,51,.8)', { round: 3 });
    for (const q of list) {
      pen.text(q.name.length > 9 ? q.name.slice(0, 8) + '…' : q.name, 4, y, { size: 7 });
      pen.text(`Lv ${q.level}`, 62, y, { size: 7, align: 'right', color: '#cfc4f2' });
      pen.bar(5, y + 9, 56, 2, q.hp / Math.max(1, q.maxHp), q.hp <= q.maxHp / 4 ? '#e8506a' : '#5fce6b', '#4a4270');
      if (o.mp) pen.bar(5, y + 13, 56, 1, q.mp / Math.max(1, q.maxMp), '#5aa9ff', '#4a4270');
      y += tall;
    }
    const name = o.money.trim(); if (name) pen.text(`${game.getNumber(name)} ${name}`, 4, y, { size: 7, color: '#ffdf7a' });
  },
});
