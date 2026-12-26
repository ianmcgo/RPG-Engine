plugin({
  name: 'Shop',
  about: 'Adds a Shop step. The player buys things with coins, and each thing is counted.',
  how: 'Events tool, tap the shopkeeper, type Shop in the box under What happens. Write one thing per line with its price, like: Apple 5.',
  steps: {
    shop: {
      label: 'Shop', words: 'buy sell store merchant items price',
      fields: [{ key: 'goods', kind: 'long', label: 'One thing per line with its price', value: 'Apple 5\nLantern 20' }, { key: 'money', kind: 'number', label: 'Paid with this number', value: 'coins' }],
      *run(step, game) {
        const goods = step.goods.split('\n').map(l => /^(.*\S)\s+(\d+)\s*$/.exec(l.trim())).filter(Boolean).slice(0, 11).map(m => ({ name: m[1], price: Number(m[2]) }));
        if (!goods.length) { yield* game.say('I have nothing to sell today.'); return; }
        for (let n = 0; n < 50; n++) {
          const pick = yield* game.ask(`What would you like? You have ${game.getNumber(step.money)} ${step.money}.`, [...goods.map(g => `${g.name}, ${g.price}`), 'Nothing, thanks']);
          const g = goods[pick]; if (!g) return;
          if (game.getNumber(step.money) < g.price) { game.sound('bad'); yield* game.say('You cannot pay for that.'); continue; }
          game.addNumber(step.money, -g.price); game.addNumber(g.name, 1); game.sound('coin');
          yield* game.say(`Here is your ${g.name}. You have ${game.getNumber(g.name)} now.`);
        }
      },
    },
  },
});
