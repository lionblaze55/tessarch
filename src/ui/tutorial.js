// The tutorial: a real game on a small hand-made map, with a coach that points at the next thing to tap.
//
// Nothing is locked. Each step looks at the game and decides whether it has been done, so a player who
// does things in another order, or wanders off, is never stuck: the coach just points at what is left.
// Progress is kept in S.tutorial, so a saved tutorial picks up where it stopped. When it ends or is
// skipped, S.tutorial is removed and the same game carries on as a normal one.
(function () {
  const T = globalThis.T, R = T.Render, G = T.Game, F = T.Feel, M = T.Mods;
  const UI = T.UI;
  const { $, app, h, btn, sheet, toast } = T.UIkit;

  // ---------- The map ----------
  // . field  T forest  M mountain  - shallows  ~ ocean  V village  ? ruin  A the player  B the rival
  // u fruit  c crop  g game  o ore  s fish
  const MAP = [
    '~~~~~~~~~~~',
    '~~----.Tg-~',
    '~--.M..gB.-',
    '-sg.g.T.u.-',
    '-..V...o.T-',
    '-T...T...c-',
    '-.uAu..M..-',
    '-sc.T..V.T-',
    '~-.T.?...--',
    '~~-s-...s-~',
    '~~~~~----~~',
  ];
  const TILES = {
    '.': { t: 'field' }, T: { t: 'forest' }, M: { t: 'mountain' }, '-': { t: 'shallow' }, '~': { t: 'ocean' },
    V: { t: 'field', village: true }, '?': { t: 'field', ruin: true }, A: { t: 'field' }, B: { t: 'field' },
    u: { t: 'field', r: 'fruit' }, c: { t: 'field', r: 'crop' }, g: { t: 'forest', r: 'game' }, o: { t: 'mountain', r: 'ore' }, s: { t: 'shallow', r: 'fish' },
  };
  function layout() {
    const find = ch => { const y = MAP.findIndex(row => row.includes(ch)); return [MAP[y].indexOf(ch), y]; };
    return { format: T.MAP_FORMAT, name: 'Tutorial', size: MAP.length, tiles: MAP.join('').split('').map(ch => ({ ...TILES[ch] })), starts: [find('A'), find('B')], help: false }; // the map is laid out by hand
  }

  async function start() {
    await M.applyAll([]); // always the base rules, whatever mods are on
    const S = T.newGame({
      layout: layout(), seed: 7, mode: 'conquest', difficulty: 'easy',
      players: [{ tribe: 'solmere', kind: 'human' }, { tribe: 'karrow', kind: 'ai', difficulty: 'easy' }],
    });
    S.tutorial = { step: 0 };
    // For the lesson on mosaics: a farm beside the crop, and what it takes to build a second one.
    // The seasons wait until the lessons are over.
    const crop = S.tiles.find(t => t.r === 'crop' && t.o === T.citiesOf(S, ME)[0].id);
    T.tile(S, crop.x + 1, crop.y).b = 'farm';
    S.players[ME].techs.farming = true;
    S.players[ME].stars += T.db.actions.farm.cost;
    S.seasons = false;
    F.setPref('seenTutorial', true);
    G.start(S, [], { fresh: true });
    UI.enterGame();
    G.autosave();
  }

  // While the tutorial runs the rival only passes its turn, so the lessons happen in peace.
  G.scripted = S => (S.tutorial ? { k: 'end', p: S.cur } : null);

  // ---------- Reading the game ----------
  const ME = 0;
  const cities = S => T.citiesOf(S, ME);
  const units = S => T.unitsOf(S, ME);
  const canMove = (S, u) => Object.keys(T.reach(S, u)).length > 0;
  const chipNamed = text => [...document.querySelectorAll('#panel .chip')].find(c => c.textContent.includes(text));
  const button = label => $(`#hud [aria-label="${label}"]`);
  const endTurn = text => ({ text, el: $('#hud .endturn') });
  const near = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

  // The free village closest to the capital
  function village(S) {
    const c = cities(S)[0];
    return c && S.tiles.filter(t => t.village).sort((a, b) => near(a, c) - near(b, c))[0];
  }
  // The reachable tile that brings a unit closest to a goal
  function stepTo(S, u, goal) {
    return Object.values(T.reach(S, u)).sort((a, b) => near(a, goal) - near(b, goal) || (Math.abs(a.x - goal.x) + Math.abs(a.y - goal.y)) - (Math.abs(b.x - goal.x) + Math.abs(b.y - goal.y)))[0];
  }
  const selectedUnit = S => { const q = UI.selection(); return q && q.mode === 'unit' ? S.units[q.id] : null; };
  const selectedTile = t => { const q = UI.selection(); return q && q.mode === 'tile' && q.x === t.x && q.y === t.y; };

  // Puts a rival scout next to one of the player's units, for the lesson on fighting
  function sendScout(S) {
    for (const u of units(S)) {
      for (const [dx, dy] of [[1, 0], [0, -1], [1, -1], [0, 1], [-1, 0], [1, 1], [-1, -1], [-1, 1]]) {
        const t = T.inb(S, u.x + dx, u.y + dy) && T.tile(S, u.x + dx, u.y + dy);
        if (!t || t.u || t.city || t.village || t.t !== 'field') continue;
        T.reveal(S, ME, t.x, t.y, 1);
        const scout = T.spawn(S, 1, 'warrior', t.x, t.y, null, true);
        return scout.id;
      }
    }
    return null;
  }

  // ---------- The steps ----------
  // done(S): has this been learned?  show(S): { text, tile?, el?, next? } for the coach.
  //   tile  a map tile to point at    el  a button to light up    next  the step only needs reading
  const STEPS = [
    {
      done: S => S.tutorial.read,
      show: S => ({ text: 'This is Solmere, your first city, with a warrior inside it. Over the next few turns you will grow the city, claim a second one and win a fight.', tile: cities(S)[0], next: true }),
    },
    {
      done: S => S.turn > 0 || units(S).some(u => u.moved),
      show: S => {
        const u = units(S)[0], sel = selectedUnit(S);
        if (sel) return { text: 'White markers show where the warrior can go. There is a small village nearby. Tap the marked tile to head towards it.', tile: stepTo(S, sel, village(S)) };
        return { text: 'Tap your warrior to select it.', tile: u };
      },
    },
    {
      done: S => cities(S)[0].level >= 2,
      show: S => {
        const c = cities(S)[0], gather = T.db.actions[fruitAction()];
        const fruit = S.tiles.find(t => t.r === 'fruit' && t.o === c.id);
        if (!fruit) return endTurn('Tap End turn to collect more tesserae.');
        if (S.players[ME].stars < gather.cost) return endTurn('Gathering costs tesserae, the gold stones at the top left, and you have run out. Tap End turn to collect more.');
        if (selectedTile(fruit)) return { text: `Tap ${gather.name}. It costs ${gather.cost} tesserae, the gold stones at the top, and adds ${gather.pop} to the city's growth.`, el: chipNamed(gather.name) };
        return { text: c.pop ? 'One more and the city gains a level. Tap the other fruit.' : 'Now make the city grow. The gold line is your border. Tap the wild fruit inside it.', tile: fruit };
      },
    },
    {
      done: S => { const c = cities(S)[0]; return !!c.earned.granary || !cropBy(S, c); },
      show: S => {
        const crop = cropBy(S, cities(S)[0]), farm = T.db.actions.farm;
        if (S.players[ME].stars < farm.cost) return endTurn(`Level 2, so the city earns more. Next is a farm for ${farm.cost} tesserae. Tap End turn to collect them.`);
        if (selectedTile(crop)) return { text: 'Tap Build farm. Two farms side by side make a Granary, and the city grows at once.', el: chipNamed(farm.name) };
        return { text: 'Level 2! Now for a mosaic. Buildings that form a pattern around a city give it a bonus. There is one farm already, so tap the crop beside it.', tile: crop };
      },
    },
    {
      done: S => S.turn > 0,
      show: () => endTurn('Your first mosaic, edged in gold. The bonus lasts while the pattern stands, so guard it. That is all for now. Tap End turn, and your cities pay you.'),
    },
    {
      done: S => units(S).length >= 2 || cities(S).length >= 2,
      show: S => {
        const c = cities(S)[0], u = T.unitAt(S, c.x, c.y);
        if (u && canMove(S, u)) return { text: 'A city can only train a unit while nobody is standing in it. Move your warrior out first.', tile: selectedUnit(S) === u ? stepTo(S, u, village(S)) : u };
        if (u) return endTurn('A city can only train a unit while nobody is standing in it. Tap End turn, then move your warrior out.');
        if (S.players[ME].stars < T.unitDef(S, ME, 'warrior').cost) return endTurn('You need 2 tesserae to train a warrior. Tap End turn to collect more.');
        if (selectedTile(c)) return { text: 'Tap Warrior to train one for 2 tesserae. It can move from next turn.', el: chipNamed('Warrior') };
        return { text: 'You have tesserae again. Tap your city to train a second warrior, so home is not left empty.', tile: c };
      },
    },
    {
      done: S => cities(S).length >= 2,
      show: S => {
        const v = village(S);
        if (!v) return endTurn('Tap End turn.');
        const on = units(S).find(u => u.x === v.x && u.y === v.y), sel = selectedUnit(S);
        if (on && T.canCapture(S, on)) return sel === on ? { text: 'Tap Claim village. It becomes your city, with its own border and income.', el: chipNamed('Claim village') } : { text: 'Your warrior has held the village for a turn. Tap it.', tile: on };
        if (on) return endTurn('Your warrior is standing on the village. It can claim it next turn, so tap End turn.');
        const u = units(S).filter(q => canMove(S, q)).sort((a, b) => near(a, v) - near(b, v))[0];
        if (!u) return endTurn('Everyone has moved. Tap End turn and carry on towards the village.');
        if (sel && canMove(S, sel)) return { text: 'Tap the marked tile to move towards the village.', tile: stepTo(S, sel, v) };
        return { text: 'Next, the village. Tap the warrior closest to it.', tile: u };
      },
    },
    {
      done: S => Object.keys(S.players[ME].techs).length >= 3, // it starts with two
      show: S => {
        const short = T.techCost(S, ME, 'hunting') - S.players[ME].stars;
        if (short > 0) return endTurn(`Two cities! Next comes technology. You need ${short} more tessera${short > 1 ? 'e' : ''} for it, so tap End turn.`);
        if ($('.sheet.techinfo')) return { text: 'Each card lists what it unlocks. Tap Research.', sheet: '.techinfo', el: $('.sheet.techinfo .btn.gold') };
        if ($('.sheet.techs')) return { text: 'Gold outlines are the ones you can afford. Your new city has wild game beside it, so Hunting is a good pick. Tap it.', sheet: '.techs', el: $('.sheet.techs [data-tech="hunting"]') };
        return { text: 'Technology unlocks new units, harvests and buildings. Tap the technology button.', el: button('Technology') };
      },
    },
    {
      // The scout arrives at the start of a turn, when every unit is ready to fight
      done: S => { const q = S.tutorial; if (q.turn === undefined) q.turn = S.turn; return S.turn > q.turn; },
      show: () => ($('.sheet.techs')
        ? { text: 'Hunting is known now. Close this screen to go back to the map.', sheet: '.techs', el: $('.sheet.techs [aria-label="Close"]') }
        : endTurn('Good. You can hunt the game beside your new city when you have the tesserae. Tap End turn. You are about to have company.')),
    },
    {
      done: S => {
        const q = S.tutorial;
        if (q.scout === undefined) { q.scout = sendScout(S); F.sfx('drum'); }
        return !q.scout || !S.units[q.scout];
      },
      show: S => {
        const foe = S.units[S.tutorial.scout], sel = selectedUnit(S);
        const ready = units(S).filter(u => T.targets(S, u).some(v => v.id === foe.id));
        const mover = units(S).filter(u => canMove(S, u)).sort((a, b) => near(a, foe) - near(b, foe))[0];
        if (sel && ready.includes(sel)) return { text: T.forecast(S, sel, foe).kills
          ? 'One more hit will finish it. Tap the red outline.'
          : 'Tap the red outline to attack. The number is the damage you will do. If the enemy survives, it hits back.', tile: foe };
        if (ready.length) return { text: foe.hp < foe.max ? 'The scout is hurt, and a hurt unit hits less hard. Tap a warrior beside it.' : 'A scout from Karrow, the rival tribe, has found you. Tap your warrior beside it.', tile: ready[0] };
        if (sel && canMove(S, sel)) return { text: 'Move next to the scout. A warrior can move and attack in the same turn.', tile: stepTo(S, sel, foe) };
        if (mover) return { text: 'The scout is still there. Tap a warrior to go after it.', tile: mover };
        return endTurn('Each unit attacks once a turn. Tap End turn and finish the scout off.');
      },
    },
  ];
  const cropBy = (S, c) => S.tiles.find(t => t.r === 'crop' && t.o === c.id);
  const fruitAction = () => Object.keys(T.db.actions).find(k => T.db.actions[k].need && T.db.actions[k].need.resource === 'fruit');

  // ---------- The coach ----------
  let coach = null, lit = null, pointed = -1;

  function clear() {
    if (coach) { coach.remove(); coach = null; }
    if (lit) { lit.classList.remove('coached'); lit = null; }
    if (R.hint) { R.hint = null; R.touch(); }
  }

  // Is something other than the map on top of this tile, or is it off the screen?
  function covered(t) {
    const p = R.screenAt(t.x, t.y), box = $('#map canvas').getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + p.x, box.top + p.y);
    return !hit || hit.tagName !== 'CANVAS';
  }

  // Called after every change on screen: moves past finished steps and draws the current one
  function update() {
    const S = G.S;
    clear();
    if (!S || !S.tutorial || !$('#hud')) return;
    if (S.over) { delete S.tutorial; return; }
    if (!G.myTurn()) return;
    if (!cities(S).length) { delete S.tutorial; return; }
    const q = S.tutorial;
    while (q.step < STEPS.length && STEPS[q.step].done(S)) q.step++;
    if (q.step >= STEPS.length) { finish(); return; }
    const now = STEPS[q.step].show(S);
    // Over a dialog the coach only speaks if the step is about that dialog
    const top = [...document.querySelectorAll('.sheet')].pop();
    if (top && !(now.sheet && top.matches(now.sheet))) return;
    coach = h('div.coach', { role: 'status' },
      h('div.coach-top', {}, h('span', {}, `Tutorial, ${q.step + 1} of ${STEPS.length}`), h('button.link', { type: 'button', click: skip }, 'Skip tutorial')),
      h('p', {}, now.text),
      now.next ? btn('Next', () => { q.read = true; F.sfx('tap'); update(); }, 'gold small coached') : null);
    if (top) {
      const inner = top.querySelector('.inner'), head = inner.querySelector('.top, h3');
      if (head) head.after(coach); else inner.prepend(coach);
    } else $('#hud .topbar').after(coach);
    if (now.el) { lit = now.el; lit.classList.add('coached'); }
    if (now.tile && !top) {
      R.hint = { x: now.tile.x, y: now.tile.y };
      // Bring it into the part of the map that nothing covers: the lower left on a sideways phone, else the middle
      if (pointed !== q.step || covered(now.tile)) {
        pointed = q.step;
        if (innerWidth > innerHeight && innerHeight <= 520) R.panTo(now.tile.x, now.tile.y, 0.28, 0.68);
        else R.panTo(now.tile.x, now.tile.y, 0.5, 0.45);
      }
      R.touch();
    }
  }

  function end() { delete G.S.tutorial; G.S.seasons = true; clear(); pointed = -1; G.autosave(); UI.refresh(); }
  async function toNewGame() { await G.leave(); UI.hideHud(); await UI.showMenu(); UI.showNewGame(); }

  function skip() {
    const s = sheet([
      h('h3', {}, 'Skip the tutorial?'),
      h('p', {}, 'You can play it again any time from How to play.'),
      h('div.stack', {},
        btn('Start a new game', () => { s.remove(); end(); toNewGame(); }, 'gold wide'),
        btn('Keep playing this map', () => { s.remove(); end(); toast('Tutorial off. Karrow will play for real from now on.'); }, 'wide'),
        btn('Go back to the tutorial', () => { s.remove(); }, 'ghost wide')),
    ], { center: true });
  }

  function finish() {
    end();
    F.sfx('victory');
    const s = sheet([
      h('h3', {}, 'You know the basics'),
      h('p', {}, 'A few things to try next:'),
      h('ul.plain', {},
        h('li', {}, 'Tap your city, then Mosaics, to see every pattern and where it would fit. Start with Terraces, which only your tribe can build.'),
        h('li', {}, 'There are two ways to win: be the last tribe standing, or build a Grand Mosaic around your capital and hold it for five turns.'),
        h('li', {}, 'Watch the season at the top of the screen. In winter the shallows freeze and armies walk across.'),
        h('li', {}, 'Every tribe has a power of its own. As Solmere, the fruit you gather grows back.'),
        h('li', {}, 'Leave a unit in cities near an enemy. An empty city can be captured.'),
        h('li', {}, 'A hurt unit that stays put can Recover, and heals faster inside your border.'),
        h('li', {}, 'To win, capture every rival city. There is also a mode for the highest score in 30 turns.')),
      h('p', {}, 'This game is not over. Karrow is still out there to the east and will play for real from now on.'),
      h('div.stack', {},
        btn('Keep playing', () => s.remove(), 'gold wide'),
        btn('Start a new game', () => { s.remove(); toNewGame(); }, 'wide')),
    ], { center: true, modal: true });
    s.classList.add('tutorial-end');
  }

  // Dialogs open and close without a refresh of the game screen, so watch for them
  function watch() { new MutationObserver(() => { if (G.S && G.S.tutorial) update(); }).observe(app(), { childList: true }); }

  T.Tutorial = { start, update, skip, watch, steps: STEPS.length };
})();
