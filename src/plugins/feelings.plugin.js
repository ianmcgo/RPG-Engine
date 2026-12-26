const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
const NOTE = ['..####', '..#..#', '..#..#', '###.##', '###.##'];
const ANGRY = ['.#..#.', '##..##', '......', '......', '##..##', '.#..#.'];
plugin({
  name: 'Feelings',
  about: 'Little bubbles over people’s heads: surprise, a question, a heart, music, sleep and more.',
  how: 'Events tool, tap someone, type Feeling in the box under What happens, and pick who and what.',
  settings: { time: { label: 'Seconds a bubble stays', kind: 'number', value: 1.2, min: 0.3, max: 10 } },
  memory: () => ({ list: [] }),
  steps: {
    feel: {
      label: 'Feeling', words: 'emote emotion balloon bubble icon surprise heart question exclamation',
      fields: [
        { key: 'what', kind: 'pick', label: 'What', from: [['!', 'Surprise !'], ['?', 'Question ?'], ['…', 'Silence …'], ['heart', 'Heart'], ['note', 'Music'], ['angry', 'Anger'], ['Zz', 'Asleep Zz']], value: '!' },
        { key: 'who', kind: 'pick', label: 'Who', from: [['this', 'This one'], ['player', 'The player'], ['other', 'Someone else, by name']], value: 'this' },
        { key: 'name', kind: 'text', label: 'Name, for someone else', value: '' },
        { key: 'wait', kind: 'pick', label: 'Then', from: [['yes', 'Wait until it is gone'], ['no', 'Go on at once']], value: 'yes' },
      ],
      *run(step, game) {
        const id = step.who === 'player' ? 'player' : step.who === 'this' ? game.me : game.person(step.name.trim())?.id;
        if (id === undefined || id === null) return;
        const m = game.memory; m.list = m.list.filter(f => f.id !== id); m.list.push({ id, what: step.what, age: 0 });
        game.sound('blip'); if (step.wait === 'yes') yield* game.wait(game.settings.time);
      },
    },
  },
  enter(game) { game.memory.list = game.memory.list.filter(f => f.id === 'player'); },
  tick(game, dt) { const m = game.memory; for (const f of m.list) f.age += dt; m.list = m.list.filter(f => f.age < game.settings.time); },
  draw(game, pen) {
    for (const f of game.memory.list) {
      const q = f.id === 'player' ? game.player : game.person(f.id); if (!q) continue;
      const x = q.px + 1, y = q.py - 24 + Math.round(Math.max(0, 1 - f.age / 0.12) * 4);
      pen.rect(x + 5, y + 10, 4, 6, '#ffffff', { round: 2 }); pen.rect(x, y, 14, 13, '#ffffff', { round: 3 });
      const art = { heart: [HEART, '#e8506a'], note: [NOTE, '#6a53c8'], angry: [ANGRY, '#d8405f'] }[f.what];
      if (!art) { pen.text(f.what, x + 7, y + 1, { size: 10, align: 'center', color: '#1c1433', outline: '#ffffff' }); continue; }
      const [rows, color] = art, left = x + 7 - rows[0].length / 2, top = y + 6.5 - rows.length / 2;
      rows.forEach((row, b) => [...row].forEach((c, a) => { if (c === '#') pen.rect(left + a, top + b, 1, 1, color); }));
    }
  },
});
