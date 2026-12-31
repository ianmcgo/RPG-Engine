// Runs inside a plugin's own worker, ahead of the plugin's code. The plugin sees `plugin(...)` and nothing of the page.
(() => {
  const send = self.postMessage.bind(self);
  // No storage, no network, no further workers: a plugin only reaches the game through the messages below.
  for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebTransport', 'EventSource', 'importScripts', 'indexedDB', 'caches', 'Worker', 'SharedWorker', 'BroadcastChannel', 'Notification', 'postMessage'])
    for (let o = self; o; o = Object.getPrototypeOf(o)) if (Object.getOwnPropertyDescriptor(o, k)) try { Object.defineProperty(o, k, { value: undefined, writable: false, configurable: false }); } catch { /* fixed by the browser */ }

  let def = null, cmds = [], solid = null, lastSpot = '', memory = {}, saved = {}, kept = '{}', me = null, sceneId = 0, dead = false;
  const s = { player: { x: 0, y: 0, px: 0, py: 0, dir: 'down', moving: false, name: '' }, people: [], map: { id: 0, name: '', w: 1, h: 1 }, maps: [], monsters: [], films: [], screen: { w: 176, h: 144 }, view: { x: 0, y: 0, w: 176, h: 144 }, held: {}, busy: false, time: 0, settings: {} };
  let switches = {}, numbers = {}, items = [], self2 = {}, party = [], friends = [], effects = [], classes = [];
  const itemOf = who => items.find(i => i.id === who || (typeof who === 'string' && i.name.toLowerCase() === who.trim().toLowerCase()));
  const scenes = new Map(), loose = new Set();
  const cmd = (c, ...a) => { cmds.push([c, ...a]); };
  const take = () => { const c = cmds; cmds = []; return c; };
  function fault(where, e) {
    if (dead) return; dead = true;
    send({ t: 'fault', where, message: String(e?.message ?? e), lines: [...String(e?.stack ?? '').matchAll(/blob:[^\s)]*?:(\d+):\d+/g)].map(m => +m[1]) });
  }
  /** A thing that takes time. It is handed to the game with `yield*`, and the answer comes back. */
  const op = (name, ...args) => { const it = (function* () { loose.delete(it); return yield { op: name, args }; })(); it.opName = name; loose.add(it); return it; };
  const settle = where => { if (loose.size) { const n = [...loose][0].opName; loose.clear(); throw new Error(`game.${n}(...) was called without "yield*", so it did nothing. Use "yield* game.${n}(...)" inside a function*. From tick, wrap it in game.run(function* () { ... }).`); } };
  const num = v => { const n = Number(v); if (!Number.isFinite(n)) throw new Error(`Expected a number but got ${String(v)}`); return n; };
  const str = v => String(v ?? '');
  const game = {
    get player() { return s.player; }, get items() { return items; }, get map() { return s.map; }, get maps() { return s.maps; }, get monsters() { return s.monsters; }, get films() { return s.films; }, get party() { return party; }, get friends() { return friends; }, get effects() { return effects; }, get classes() { return classes; }, get people() { return s.people; }, get busy() { return s.busy; }, get time() { return s.time; }, get settings() { return s.settings; }, get screen() { return s.screen; }, get memory() { return memory; }, get saved() { return saved; }, get me() { return me; },
    person: who => s.people.find(p => p.id === who || p.name === who) ?? null,
    getSwitch: n => !!switches[n], getNumber: n => numbers[n] ?? 0,
    setSwitch(n, on) { switches[str(n)] = !!on; cmd('switch', str(n), !!on); },
    setNumber(n, v) { v = num(v); numbers[str(n)] = v; cmd('number', str(n), v); },
    addNumber(n, v) { v = num(v); numbers[str(n)] = game.getNumber(n) + v; cmd('add', str(n), v); },
    count: who => itemOf(who)?.count ?? 0, room: who => itemOf(who)?.room ?? 0,
    give(who, n = 1) { const i = itemOf(who); if (i) i.count = Math.max(0, i.count + num(n)); cmd('give', who, num(n)); return !!i; },
    heal(n, what = 'hp') { cmd('heal', num(n), what === 'mp' ? 'mp' : 'hp'); }, xp(n) { cmd('xp', num(n)); }, join: who => cmd('party', who, true), leave: who => cmd('party', who, false), afflict(effect, who) { cmd('effect', effect, [who, true]); }, cure(effect = null, who) { cmd('effect', effect, [who, false]); }, setClass(job, who = 'player') { cmd('class', job || null, who); },
    value: v => typeof v === 'number' ? v : numbers[v] ?? 0,
    text: t => str(t).replace(/\{([^{}\n]+)\}/g, (_, n) => n === 'player' ? s.player.name : String(numbers[n] ?? 0)),
    holding: id => !!s.held[id],
    isWall: (x, y) => x < 0 || y < 0 || x >= s.map.w || y >= s.map.h || !!(solid && solid[y * s.map.w + x]),
    isFree: (x, y) => !game.isWall(x, y) && !(s.player.x === x && s.player.y === y) && !s.people.some(p => p.x === x && p.y === y && p.look >= 0),
    speed: n => cmd('speed', num(n)), freeze: on => cmd('freeze', !!on), shake: n => cmd('shake', num(n)),
    tint: (color, strength = 0.4) => cmd('tint', str(color), num(strength)), sound: k => cmd('sound', k), music: k => cmd('music', str(k)), hint: t => cmd('hint', game.text(t)),
    turn: (who, dir) => cmd('turn', who, str(dir)), look: (who, n) => cmd('look', who, num(n)), hide: who => cmd('hide', who, true), show: who => cmd('hide', who, false),
    button: (id, v) => cmd('button', str(id), typeof v === 'object' ? { ...v } : { shown: !!v }), startEvent: who => cmd('event', who), hideFilm: (who = null) => cmd('film', who),
    run(fn) { const it = typeof fn === 'function' ? fn(game) : fn; if (!it?.next) throw new Error('game.run needs a function*'); const call = 's' + ++sceneId; scenes.set(call, it); send({ t: 'scene', call, cmds: take() }); },
    say: (text, who) => op('say', str(text), who === undefined ? undefined : str(who)), ask: (text, options) => op('ask', str(text), [...options].map(str)), wait: n => op('wait', num(n)),
    walk: (who, dir, steps = 1) => op('walk', who, str(dir), num(steps)), go: (map, x, y, dir = '') => op('go', map, num(x), num(y), str(dir)), fade: to => op('fade', str(to)), film: (who, o = {}) => op('film', who, { where: str(o.where ?? 'mid'), width: o.width === undefined ? null : num(o.width), time: str(o.time ?? 'once'), seconds: num(o.seconds ?? 5), wait: o.wait !== false, skip: o.skip !== false, sound: str(o.sound ?? 'alone') }), battle: (who, o = {}) => op('battle', (Array.isArray(who) ? who : [who]).map(w => typeof w === 'number' ? w : str(w)), { run: o.run !== false, over: o.over !== false }), shop: (goods, o = {}) => op('shop', (Array.isArray(goods) ? goods : [goods]).map(w => typeof w === 'number' ? w : str(w)), { sell: o.sell !== false, percent: num(o.percent ?? 100) }), steps: list => op('steps', JSON.parse(JSON.stringify(list ?? []))),
  };
  Object.freeze(game);
  const pen = (view, out) => {
    const add = (k, ...a) => { if (out.length < 1500) out.push([k, ...a]); };
    return {
      w: view.w, h: view.h, view,
      text: (t, x, y, o = {}) => add('text', str(t), num(x), num(y), { ...o }), rect: (x, y, w, h, color, o = {}) => add('rect', num(x), num(y), num(w), num(h), str(color), { ...o }),
      bar: (x, y, w, h, part, color = '#e8506a', back = '#1c1433') => add('bar', num(x), num(y), num(w), num(h), Math.max(0, Math.min(1, num(part))), str(color), str(back)),
      circle: (x, y, r, color, o = {}) => add('circle', num(x), num(y), num(r), str(color), { ...o }), line: (x1, y1, x2, y2, color, width = 1) => add('line', num(x1), num(y1), num(x2), num(y2), str(color), num(width)),
      person: (look, x, y, dir = 'down', walking = false) => add('person', num(look), num(x), num(y), str(dir), !!walking), light: (x, y, r) => add('light', num(x), num(y), num(r)),
    };
  };
  /** Moves a scene on until it needs the game again. */
  function advance(call, value) {
    const it = scenes.get(call); if (!it) return;
    const r = it.next(value); settle('scene');
    if (r.done) { scenes.delete(call); send({ t: 'done', call, stop: r.value === 'stop', cmds: take() }); return; }
    if (!r.value?.op) throw new Error('Only yield* game.something(...) can be used inside a function*.');
    send({ t: 'op', call, op: r.value.op, args: r.value.args, cmds: take() });
  }
  function hook(name, ...a) { const r = def[name]?.(game, ...a); if (r?.next) { if (name === 'tick' || name === 'draw' || name === 'hud') throw new Error(`${name} cannot be a function*. Use game.run(function* () { ... }) inside it.`); game.run(() => r); } settle(name); }
  const plain = v => JSON.parse(JSON.stringify(v ?? null));
  Object.defineProperty(self, 'plugin', { value: d => {
    if (def) throw new Error('plugin(...) was called twice'); if (!d || typeof d !== 'object') throw new Error('plugin(...) needs an object'); def = d;
    if (typeof def.memory === 'function') memory = def.memory(); else memory = plain(def.memory) ?? {};
    send({ t: 'meta', meta: plain({ name: d.name, about: d.about, how: d.how, settings: d.settings, steps: Object.fromEntries(Object.entries(d.steps ?? {}).map(([k, v]) => [k, { label: v.label, words: v.words, fields: v.fields, runs: typeof v.run === 'function' }])), buttons: Object.fromEntries(Object.entries(d.buttons ?? {}).map(([k, v]) => [k, { label: v.label, key: v.key, shown: v.shown }])) }) });
  } });
  self.onmessage = ({ data: m }) => {
    if (dead) return;
    if (!def) { fault('loading', new Error('The code never called plugin({ ... }).')); return; }
    let where = 'loading';
    try {
      const out = { t: 'ok' };
      if (m.sw) switches = m.sw; if (m.nu) numbers = m.nu; if (m.it) { items = m.it.items; self2 = m.it.self; party = m.it.party; friends = m.it.friends; effects = m.it.effects; classes = m.it.classes; } if (m.s) Object.assign(s, m.s); Object.assign(s.player, self2);
      if (m.t === 'start') { s.settings = m.settings; if (m.saved) { kept = m.saved; saved = JSON.parse(kept); } }
      if (m.t === 'frame') {
        if (m.solid) solid = m.solid;
        if (m.first) { where = 'start'; hook('start'); }
        if (m.solid) { where = 'enter'; hook('enter'); }
        const spot = s.map.id + ',' + s.player.x + ',' + s.player.y; if (spot !== lastSpot) { if (lastSpot && !m.solid) { where = 'walked'; hook('walked'); } lastSpot = spot; }
        where = 'tick'; hook('tick', m.dt);
        out.world = []; out.hud = [];
        where = 'draw'; hook('draw', pen(s.view, out.world)); where = 'hud'; hook('hud', pen(s.screen, out.hud));
      }
      if (m.t === 'step') { where = `step "${m.key}"`; me = m.me ?? null; const it = def.steps[m.key].run(m.step, game); settle(); if (it?.next) { scenes.set(m.call, it); advance(m.call); } else send({ t: 'done', call: m.call, stop: false, cmds: take() }); }
      if (m.t === 'press') { where = `button "${m.id}"`; const it = def.buttons[m.id].press?.(game); if (it?.next) game.run(() => it); settle(); }
      if (m.t === 'reply') { where = 'a scene'; advance(m.call, m.value); }
      const notes = JSON.stringify(saved); if (notes !== kept) { if (notes.length > 100000) throw new Error('game.saved holds too much. Keep it under 100,000 letters.'); out.saved = kept = notes; }
      out.cmds = take(); send(out);
    } catch (e) { fault(where, e); }
  };
})();
