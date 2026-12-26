plugin({
  name: 'Quest log',
  about: 'Keeps a list of what the player has been asked to do, with a button to read it.',
  how: 'Events tool, tap whoever gives the quest, and type Quest in the box under What happens. Add the same step with the same name again, set to It is done, where the quest ends. In the game, the Quests button opens the list.',
  settings: { show: { label: 'Show the newest quest on the screen', kind: 'yesno', value: true } },
  buttons: {
    log: {
      label: 'Quests', key: 'q', shown: false,
      *press(game) {
        for (let n = 0; n < 50; n++) {
          const all = game.saved.list ?? [], list = [...all.filter(q => !q.done).reverse(), ...all.filter(q => q.done).reverse()].slice(0, 11);
          const pick = yield* game.ask('Quests', [...list.map(q => q.done ? `${q.name} (done)` : q.name), 'Close']);
          const q = list[pick]; if (!q) return;
          yield* game.say(q.about || (q.done ? 'This is done.' : 'Not done yet.'), q.name);
        }
      },
    },
  },
  steps: {
    quest: {
      label: 'Quest', words: 'quest mission task journal log goal objective',
      fields: [
        { key: 'name', kind: 'text', label: 'Name of the quest', value: 'A favour' },
        { key: 'what', kind: 'pick', label: 'What', from: [['new', 'It begins, or its notes change'], ['done', 'It is done'], ['drop', 'Take it off the list']], value: 'new' },
        { key: 'about', kind: 'long', label: 'What to do, for the list', value: '' },
      ],
      run(step, game) {
        const list = game.saved.list ??= [], name = game.text(step.name).trim() || 'Quest', at = list.findIndex(q => q.name === name);
        if (step.what === 'drop') { if (at >= 0) list.splice(at, 1); }
        else {
          const was = list[at], q = was ?? { name, about: '', done: false }; if (!was) list.push(q);
          if (step.about.trim()) q.about = game.text(step.about);
          const done = step.what === 'done', news = !was || q.done !== done; q.done = done;
          if (news) { game.sound(done ? 'good' : 'open'); game.hint(`${done ? 'Quest done' : 'New quest'}: ${name}`); }
        }
        game.button('log', list.length > 0);
      },
    },
  },
  start(game) { game.button('log', (game.saved.list ?? []).length > 0); },
  hud(game, pen) {
    const q = (game.saved.list ?? []).filter(q => !q.done).at(-1);
    if (q && game.settings.show && !game.busy) pen.text(q.name.length > 26 ? q.name.slice(0, 25) + '…' : q.name, 4, pen.h * 0.3, { size: 9, back: 'rgba(28,20,51,.8)', color: '#ffe9a8' });
  },
});
