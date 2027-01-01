// The lessons: small boards that each teach one thing by letting you do it. This file holds what is on each
// board, its goals, what the coach says about what you did, and how a hint works out the next thing to tap.
// tutorial.js runs them.
//
// A lesson: { id, name, about, map, goals, hint(S) } and, if it needs them:
//   home     a unit that starts inside the capital        stars, techs, turn, seasons, grand   how the game starts
//   setup(S) changes to the board before play             fail(S)   why it can't be finished any more, or nothing
//   next(S, L)  changes the board between goals, true if it did   begin(S, L)  runs when your turn starts
//   react(S, e, L)  a remark on an engine event, or nothing       rival(S)  the rival's next action (it passes if there is none)
//   bonus    { label, done(S, L) }  something harder to aim for   learned   one line for the end
// A goal: { label, text, done(S, L), then(S, L), pattern }. `text` explains it while it is the next one, `then` runs
// once when it is reached, `pattern` is a mosaic to picture, with a
// piece at `turned` from the city if that way round fits the board better. L is S.tutorial, which holds the notes a lesson keeps.
(function () {
  const T = globalThis.T, UI = T.UI;
  const { $ } = T.UIkit;
  const ME = 0, RIVAL = 1;

  // ---------- Reading the board ----------
  const cities = S => T.citiesOf(S, ME), units = S => T.unitsOf(S, ME), foes = S => T.unitsOf(S, RIVAL);
  const home = S => cities(S).find(c => T.isCapitalOf(S, c)) || cities(S)[0];
  const dist = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  const stars = S => S.players[ME].stars;
  const count = (S, c, what) => S.tiles.filter(t => t.o === c.id && (what === 'road' ? t.road : t.b === what)).length;
  const has = id => S => cities(S).some(c => c.mosaics[id]);

  // How far every tile is from a goal for this unit, counting woods and mountains as a whole move
  function distances(S, u, goal) {
    const d = { [T.idx(S, goal.x, goal.y)]: 0 }, q = [goal], mv = T.unitDef(S, u.o, u.t).mv;
    while (q.length) {
      const at = q.shift(), here = d[T.idx(S, at.x, at.y)], terr = T.db.terrains[T.tile(S, at.x, at.y).t];
      for (const [x, y] of T.neighbors(S, at.x, at.y)) {
        const i = T.idx(S, x, y), t = T.tile(S, x, y);
        if (!(x === u.x && y === u.y) && !t.u && !T.canEnter(S, u, x, y)) continue;
        const n = here + (terr.stop ? mv : 1);
        if (d[i] === undefined || n < d[i]) { d[i] = n; q.push({ x, y }); }
      }
    }
    return d;
  }
  // The tile within reach that brings a unit closest to a goal, leaving out any that `no` rejects
  function stepTo(S, u, goal, no) {
    const d = distances(S, u, goal), at = q => d[T.idx(S, q.x, q.y)];
    const best = Object.values(T.reach(S, u)).filter(q => at(q) !== undefined && !(no && no(q))).sort((a, b) => at(a) - at(b) || b.left - a.left)[0];
    return best && (at(u) === undefined || at(best) < at(u)) ? best : null;
  }

  // ---------- Pointing at the next tap ----------
  // Each of these returns { text, tile } or { text, el }, or with `sheet` when it is about an open dialog
  const selected = S => { const q = UI.selection(); return q && q.mode === 'unit' ? S.units[q.id] : null; };
  const onTile = t => { const q = UI.selection(); return !!q && q.mode === 'tile' && q.x === t.x && q.y === t.y; };
  const chip = text => [...document.querySelectorAll('#panel .chip')].find(c => c.textContent.includes(text));
  const nameOf = (S, u) => T.unitDef(S, u.o, u.t).name.toLowerCase();
  const end = text => ({ text: text || 'Nothing more to do this turn. Tap End turn.', el: $('#hud .endturn') });
  // A selected unit would walk to the tile instead of letting it be looked at
  const free = (S, t) => { const u = selected(S), r = u && u.o === ME && T.reach(S, u); return r && r[t.x + ',' + t.y] ? { text: `Tap the ${nameOf(S, u)} again to let go of it.`, tile: u } : null; };
  const walk = (S, u, to, text) => (selected(S) === u ? { text: text || 'Now tap the marked tile.', tile: to } : { text: `Tap the ${nameOf(S, u)}.`, tile: u });
  function press(S, t, label, text) {
    if (onTile(t)) return { text: `Tap ${label}.`, el: chip(label) };
    return free(S, t) || { text, tile: t };
  }
  const build = (S, t, id, text) => press(S, t, T.db.actions[id].name, text);
  function claim(S, u) {
    const label = T.tile(S, u.x, u.y).village ? 'Claim village' : 'Capture city';
    return selected(S) === u ? { text: `Tap ${label}.`, el: chip(label) } : { text: `Tap the ${nameOf(S, u)}. It has held its ground for a turn.`, tile: u };
  }
  function research(S, id) {
    const name = T.db.techs[id].name, short = T.techCost(S, ME, id) - stars(S);
    if ($('.sheet.techinfo')) return { text: 'This card says what it unlocks and what it costs. Tap Research.', sheet: '.techinfo', el: $('.sheet.techinfo .btn.gold') };
    if ($('.sheet.techs')) return short > 0 ? { text: 'You need more tesserae first. Close this for now.', sheet: '.techs', el: $('.sheet.techs [aria-label="Close"]') } : { text: `Tap ${name}.`, sheet: '.techs', el: $(`.sheet.techs [data-tech="${id}"]`) };
    if (short > 0) return end(`${name} costs ${short} more than you have. Tap End turn to earn it.`);
    return { text: 'Technology unlocks new things to do. Tap the technology button.', el: $('#hud [aria-label="Technology"]') };
  }
  const closeTech = () => ($('.sheet.techs') ? { text: 'Done here. Close the screen to go back to the map.', sheet: '.techs', el: $('.sheet.techs [aria-label="Close"]') } : null);
  // Somebody to send to a place, and the next thing to do about it: claim it, wait on it, or move closer
  function take(S, goal, who, no) {
    const on = T.unitAt(S, goal.x, goal.y);
    if (on && on.o === ME) return T.canCapture(S, on) ? claim(S, on) : null;
    const list = (who || units(S)).map(u => ({ u, to: stepTo(S, u, goal, no), d: distances(S, u, goal)[T.idx(S, u.x, u.y)] })).filter(q => q.to).sort((a, b) => a.d - b.d);
    return list.length ? walk(S, list[0].u, list[0].to) : null;
  }

  /* The best attack there is right now, from where a unit stands or after a step: a kill first, then a hit that
     lets somebody else finish the job. Null when it is wiser to wait, unless told to be bold. */
  function attack(S, bold) {
    const mine = units(S).filter(u => !u.attacked && T.unitDef(S, u.o, u.t).atk > 0);
    const spots = u => [{ x: u.x, y: u.y }].concat(!u.moved ? Object.values(T.reach(S, u)) : []);
    const near = (u, v) => spots(u).filter(q => dist(q, v) <= T.unitDef(S, u.o, u.t).rng);
    let best = null;
    for (const v of foes(S)) {
      if (!T.unitVisible(S, ME, v) || !S.players[ME].explored[T.idx(S, v.x, v.y)]) continue;
      for (const u of mine) {
        // From as far as it can shoot, and without walking if it needn't
        const at = near(u, v).sort((a, b) => dist(b, v) - dist(a, v) || dist(a, u) - dist(b, u))[0];
        if (!at) continue;
        const f = T.forecast(S, { ...u, x: at.x, y: at.y }, v), left = { ...v, hp: v.hp - f.dmg };
        if (f.ret >= u.hp) continue;
        const after = !f.kills && mine.some(w => w !== u && near(w, v).some(q => T.forecast(S, { ...w, x: q.x, y: q.y }, left).kills));
        if (!f.kills && !after && f.ret > 0 && !bold) continue;
        // A hurt unit is better kept away from whoever is left
        const risk = u.hp <= u.max / 2 && foes(S).some(w => w !== v && dist(w, f.kills && T.unitDef(S, u.o, u.t).rng === 1 ? v : at) <= 2) ? 8 : 0;
        const score = (f.kills ? 50 : after ? 30 : 5) - f.ret * 2 + f.dmg - dist(at, u) * 0.1 - risk;
        if (!best || score > best.score) best = { score, u, v, at, f };
      }
    }
    if (!best) return null;
    const { u, v, at, f } = best;
    if (at.x !== u.x || at.y !== u.y) return walk(S, u, at, 'Move here first. It can still attack afterwards.');
    return selected(S) === u ? { text: f.kills ? 'This hit will finish it. Tap the red outline.' : f.ret ? 'Tap the red outline.' : 'Out of its reach, so nothing comes back. Tap the red outline.', tile: v } : { text: `Tap the ${nameOf(S, u)}.`, tile: u };
  }

  // Takes hurt units out of reach, or lets them rest where nobody can get at them
  function nurse(S) {
    for (const u of units(S).filter(q => !q.moved && !q.attacked && q.hp <= q.max / 2)) {
      const gap = q => Math.min(99, ...foes(S).filter(v => T.unitVisible(S, ME, v) && S.players[ME].explored[T.idx(S, v.x, v.y)]).map(v => dist(v, q)));
      if (gap(u) > 2) return selected(S) === u ? { text: 'Tap Recover. It heals while it rests.', el: chip('Recover') } : { text: `The ${nameOf(S, u)} is hurt. Tap it.`, tile: u };
      const to = Object.values(T.reach(S, u)).sort((a, b) => gap(b) - gap(a))[0];
      if (to && gap(to) > gap(u)) return walk(S, u, to, 'It is hurt, so pull it back.');
    }
    return null;
  }

  // ---------- What the rival does ----------
  const go = (S, u, goal) => { const q = stepTo(S, u, goal); return q && { k: 'move', p: RIVAL, u: u.id, x: q.x, y: q.y }; };
  const strike = (S, u) => { const v = T.targets(S, u).sort((a, b) => a.hp - b.hp)[0]; return v && { k: 'attack', p: RIVAL, u: u.id, v: v.id }; };
  // Comes looking for a fight
  function hunter(S) {
    for (const u of foes(S)) {
      const a = strike(S, u); if (a) return a;
      const v = units(S).sort((p, q) => dist(p, u) - dist(q, u))[0];
      if (!u.moved && v) { const m = go(S, u, v); if (m) return m; }
    }
    return null;
  }
  // Stands its ground, and hits whoever comes close
  const guard = S => { for (const u of foes(S)) { const a = !u.moved && strike(S, u); if (a) return a; } return null; };
  // Goes for your buildings
  const raider = wanted => S => {
    for (const u of foes(S)) {
      if (T.canPillage(S, u) && T.tile(S, u.x, u.y).b === wanted) return { k: 'pillage', p: RIVAL, u: u.id };
      if (T.tile(S, u.x, u.y).b === wanted && S.cities[T.tile(S, u.x, u.y).o].o === ME) continue;
      const spots = S.tiles.filter(t => t.b === wanted && !t.u && t.o && S.cities[t.o].o === ME).sort((a, b) => dist(a, u) - dist(b, u));
      const m = !u.moved && spots.length && go(S, u, spots[0]);
      if (m) return m;
      const a = strike(S, u); if (a) return a;
    }
    return null;
  };

  // ---------- Setting up ----------
  function grow(S, c, level) {
    c.level = level; c.radius = level >= T.db.rules.borderLevel ? 2 : 1;
    for (const [x, y] of T.neighbors(S, c.x, c.y, c.radius)) { const t = T.tile(S, x, y); if (!t.o) t.o = c.id; }
  }
  // A rival warrior at this spot, or as close to it as there is room
  function foe(S, x, y) {
    const t = S.tiles.filter(q => T.db.terrains[q.t].land && !T.db.terrains[q.t].needTech && !q.u && !q.city && !q.village && !q.b && S.players[ME].explored[T.idx(S, q.x, q.y)]).sort((a, b) => dist(a, { x, y }) - dist(b, { x, y }))[0];
    return T.spawn(S, RIVAL, 'warrior', t.x, t.y, null, true);
  }

  const LESSONS = [
    {
      id: 'move', name: 'Moving', about: 'Move your units and claim two villages.',
      home: 'warrior',
      map: [
        '#~~~~~###',
        '~-....-~#',
        '~rTT.V-~#',
        '~.TT..-~#',
        '~..M..-~#',
        '~-A.V.-~#',
        '~-...T-~#',
        '#~~~~~###',
        '########B',
      ],
      goals: [
        { label: 'Move a unit', lead: true, text: 'This is your city, with a warrior in it. A rider waits to the north.', done: S => S.turn > 0 || units(S).some(u => u.moved) },
        { label: 'Claim a village', text: 'Two small villages belong to nobody. End a move on one, and claim it on your next turn.', done: S => cities(S).length >= 2 },
        { label: 'Claim the other one', text: 'One more. Your units can go separate ways in the same turn.', done: S => cities(S).length >= 3 },
      ],
      bonus: { label: 'Both villages by turn 3', done: S => S.turn <= 2 },
      react(S, e, L) {
        if (e.type === 'move' && e.o === ME) {
          const u = S.units[e.u], t = T.tile(S, u.x, u.y);
          if (t.village) return 'It is on the village. It can claim it on your next turn.';
          if (t.t === 'forest' && u.t === 'rider') return 'Woods stop a unit for the turn. A rider gets further over open ground.';
          if (!L.moved) { L.moved = true; return 'Each unit moves once a turn. When everyone has moved, tap End turn.'; }
        }
        if (e.type === 'capture' && e.o === ME) return 'It is your city now, with its own border. It pays you every turn.';
        return null;
      },
      begin(S, L) { if (units(S).some(u => T.canCapture(S, u))) L.note = 'One of yours has stood on a village for a turn. Tap it and claim the place.'; },
      hint(S) {
        const villages = S.tiles.filter(t => t.village), here = units(S).find(u => T.canCapture(S, u));
        if (here) return claim(S, here);
        // Each village goes to whoever can be there first
        const turns = (u, v) => distances(S, u, v)[T.idx(S, u.x, u.y)] / T.unitDef(S, u.o, u.t).mv;
        const pairs = villages.flatMap(v => units(S).map(u => ({ u, v, n: turns(u, v) }))).sort((a, b) => a.n - b.n), busy = new Set();
        for (const { u, v } of pairs) {
          if (busy.has(u) || busy.has(v)) continue;
          busy.add(u); busy.add(v);
          const to = !u.moved && stepTo(S, u, v);
          if (to) return walk(S, u, to, 'White markers show where it can go. Tap the marked one.');
        }
        return end('Everyone has moved. Tap End turn.');
      },
      learned: 'Claim villages early. Every city pays you each turn.',
    },
    {
      id: 'grow', name: 'Growing a city', about: 'Spend 13 tesserae well enough to reach level 3.',
      home: 'warrior', stars: 13, techs: ['farming'],
      map: [
        '#~~~~~##',
        '~-....-#',
        '~.Tuc.-~',
        '~.cA..-~',
        '~.guuT-~',
        '~-...--#',
        '#~~~~~##',
        '#######B',
      ],
      goals: [
        { label: 'Reach level 2', text: 'Tap things inside the gold border to see what they cost and how much the city grows. Fill the bar under its name.', done: S => home(S).level >= 2 },
        { label: 'Reach level 3', text: 'The next level takes more. Watch what you have left at the top of the screen.', done: S => home(S).level >= 3 },
        { label: 'Train a warrior', text: 'Now a second warrior. Tap the city to train one. It has to be empty, so move the first one out.', done: (S, L) => !!L.trained },
      ],
      bonus: { label: 'All of it in one turn', done: S => S.turn === 0 },
      react(S, e, L) {
        if (e.type === 'spawn' && S.units[e.unit].o === ME) L.trained = true;
        if (e.type === 'levelup') return `Level ${home(S).level}! The city earns ${T.cityIncome(S, home(S))} a turn now and can support one more unit.${home(S).level === 3 ? ' Its border grew too.' : ''}`;
        if (e.type === 'act' && e.id === 'gather') return stars(S) < 2 ? null : 'Fruit: 2 tesserae for 1 growth.';
        if (e.type === 'act' && e.id === 'farm') return 'A farm: 5 tesserae for 2 growth. Dearer than fruit, but it stays.';
        return null;
      },
      hint(S) {
        const c = home(S), on = r => S.tiles.find(t => t.r === r && t.o === c.id && !t.u);
        if (c.level < 3) {
          const fruit = on('fruit'), crop = on('crop');
          if (fruit && stars(S) >= 2) return build(S, fruit, 'gather', 'Fruit is the cheapest way to grow. Tap it.');
          if (crop && !fruit && stars(S) >= 5) return build(S, crop, 'farm', 'The fruit is gone. Tap the crops to build a farm.');
          return end('You have run out. Tap End turn and the city pays you.');
        }
        const u = T.unitAt(S, c.x, c.y);
        if (u && !u.moved) return walk(S, u, Object.values(T.reach(S, u)).find(q => !T.tile(S, q.x, q.y).r), 'Move it out of the city.');
        if (u || stars(S) < 2) return end(u ? undefined : 'A warrior costs 2. Tap End turn to earn it.');
        return press(S, c, 'Warrior', 'The city is empty. Tap it.');
      },
      learned: 'Bigger cities earn more and support more units. Spend on growth early.',
    },
    {
      id: 'mosaics', name: 'Mosaics', about: 'Work out where the pieces go, then protect them.',
      stars: 16, techs: ['farming', 'riding', 'roads'],
      map: [
        '#~~~~~###',
        '~-.T..-~#',
        '~...T..-#',
        '~.cMc...~',
        '~..A.w..~',
        '~.uTc...~',
        '~-...w..~',
        '#~~~~~~##',
        '########B',
      ],
      goals: [
        { label: 'Terraces', pattern: 'terraces', turned: [-1, -1], text: 'A mosaic is a bonus for where you build. Two farms that face each other across the city make Terraces. Which two crops fit the picture?', done: has('terraces') },
        { label: 'Market', pattern: 'market', text: 'Now a Market: a road on each side of the city, in one straight line. Tap a tile and build a road.', done: has('market') },
        {
          label: 'Stop the raider', text: 'A raider! If he starts a turn on a farm he wrecks it, and the bonus is gone. Get him first.',
          done: (S, L) => !!L.raider && !S.units[L.raider],
        },
      ],
      bonus: { label: 'Both patterns in your first turn', done: (S, L) => L.quick },
      setup(S) { grow(S, home(S), 2); },
      react(S, e, L) {
        const c = home(S);
        if (e.type === 'mosaic' && e.o === ME) {
          const n = e.id === 'terraces' ? 1 : 2;
          if (c.mosaics.terraces && c.mosaics.market && S.turn === 0) L.quick = true;
          return `${T.db.mosaics[e.id].name}! The city earns ${n} more every turn, now ${T.cityIncome(S, c)}, on top of what the pieces do alone.`;
        }
        if (e.type === 'act' && e.id === 'farm' && !c.mosaics.terraces) return count(S, c, 'farm') === 1 ? 'That is one farm. The second has to face it across the city.' : 'Those two do not face each other. The city has to sit right between them.';
        if (e.type === 'act' && e.id === 'road' && !c.mosaics.market) return count(S, c, 'road') === 1 ? 'That is one road. The other goes straight across, on the far side of the city.' : 'Not in line yet. Road, city, road has to be one straight line.';
        return null;
      },
      next(S, L) {
        if (L.raider || !has('terraces')(S) || !has('market')(S)) return false;
        L.raider = foe(S, 7, 4).id;
        return true;
      },
      rival: raider('farm'),
      fail: (S, L) => (L.raider && !has('terraces')(S) ? 'The raider wrecked a farm, so Terraces fell apart and its bonus stopped. Mosaics near your border need somebody close by.' : null),
      hint(S, L) {
        if (L.raider) return attack(S) || take(S, S.units[L.raider], units(S).filter(u => !u.moved && dist(u, S.units[L.raider]) > 1)) || end('Let him come closer. Tap End turn.');
        const plan = T.mosaicPlans(S, home(S), 1).find(q => q.id === (has('terraces')(S) ? 'market' : 'terraces'));
        if (!plan) return end();
        const q = plan.steps[0], t = T.tile(S, q.x, q.y);
        if (stars(S) < T.actionDef(S, ME, q.id).cost) return end('You are short of tesserae. Tap End turn to earn more.');
        return build(S, t, q.id, `The ${q.id === 'farm' ? 'farm' : 'road'} goes here. Tap it.`);
      },
      learned: 'In any game, tap a city and then Mosaics. Show marks where each piece goes.',
    },
    {
      id: 'fight', name: 'Fighting', about: 'Three rivals, three of you. Who hits first?',
      techs: ['hunting', 'archery'],
      map: [
        '#~~~~~###',
        '~-....-~#',
        '~.T...T-#',
        '~..w....~',
        '~.Aa.x..~',
        '~..w....~',
        '~.T..T..~',
        '#~~~~~~##',
        '########B',
      ],
      goals: [
        { label: 'Defeat the scout', text: 'A scout from Karrow. Tap one of your units: red outlines show who it can hit and for how much. Whoever survives a hit strikes back.', done: S => S.players[ME].kills >= 1, then(S, L) { foe(S, 7, 3); L.more = S.turn + 1; } },
        { label: 'Defeat the other two', text: 'More of them, and these come for you. Wait for them, or strike first? A hurt unit can Recover if it stays put.', done: S => S.players[ME].kills >= 3 },
      ],
      bonus: { label: 'Lose nobody', done: (S, L) => !L.lost },
      react(S, e, L) {
        if (e.type === 'attack') { L.hit = e.o === ME ? { rng: e.rng, far: dist({ x: e.fx, y: e.fy }, { x: e.tx, y: e.ty }) > 1 } : null; if (!L.hit) return null; }
        if (e.type === 'death' && e.o === ME) { L.lost = (L.lost || 0) + 1; return 'You lost one. Hurt units hit less hard, so look after them.'; }
        if (e.type === 'death' && e.o === RIVAL) return L.hit && !L.hit.far ? 'Down, and nothing hit back. Finishing a hurt enemy is free.' : 'Down.';
        if (e.type === 'damage' && L.hit) {
          const u = T.unitAt(S, e.x, e.y);
          if (u && u.o === ME) return `It survived and hit back for ${e.n}. An archer first, then a warrior, would have cost you nothing.`;
          if (L.hit.far) return 'The archer shot from two tiles away, so nothing came back. It hits weaker now too. Finish it.';
        }
        return null;
      },
      begin(S, L) { if (S.turn === L.more) { foe(S, 7, 6); L.note = 'Here comes the last one.'; } },
      rival: hunter,
      fail: S => (units(S).length ? null : 'All of your units fell. Let the archer soften them up first, and keep hurt units back.'),
      hint(S) {
        return attack(S) || nurse(S) || end('Let them come to you. Tap End turn.');
      },
      learned: 'Soften an enemy from range, then finish it up close.',
    },
    {
      id: 'tech', name: 'Technology', about: 'Find out how to get past the mountains.',
      stars: 5,
      map: [
        '#~~~~~~##',
        '~.gTM..~#',
        '~..TM.T.~',
        '~.uAo.V.~',
        '~..wMT..~',
        '~.c.M...~',
        '~...M..~#',
        '#~~~~~~##',
        '########B',
      ],
      goals: [
        { label: 'Find a way over', text: 'Mountains cut the land in two, and nobody here can climb. One technology helps. Open the technology button and read the cards.', done: S => !!S.players[ME].techs.climbing },
        { label: 'Claim the village', text: 'There is a village on the other side. Send your warrior over.', done: S => cities(S).length >= 2 },
        { label: 'Build a mine', text: 'That mountain with ore beside your city is worth 2 growth, once you know how to mine it.', done: S => S.tiles.some(t => t.b === 'mine' && t.o && S.cities[t.o].o === ME) },
      ],
      bonus: { label: 'Learn Mining while you have one city', done: (S, L) => L.cheap },
      setup(S) { grow(S, home(S), 3); },
      react(S, e, L) {
        if (e.type === 'tech') {
          if (e.id === 'climbing') return `Your units can step onto mountains now. Climbing also opened the way to ${T.db.techIds.filter(k => T.db.techs[k].requires === 'climbing').map(k => T.db.techs[k].name).join(' and ')}.`;
          if (e.id === 'mining' && cities(S).length === 1) { L.cheap = true; return 'Well timed. Each new city makes every technology cost more.'; }
          if (!S.players[ME].techs.climbing) return `${T.db.techs[e.id].name} is useful, but it won't get anyone over a mountain. Look for the card that mentions them.`;
        }
        if (e.type === 'move' && e.o === ME && T.tile(S, S.units[e.u].x, S.units[e.u].y).t === 'mountain') return 'Climbing takes the whole turn, but you can see a long way from up here.';
        if (e.type === 'capture') return 'A second city. Technologies cost a little more from now on.';
        return null;
      },
      hint(S) {
        const pl = S.players[ME], v = S.tiles.find(t => t.village), ore = S.tiles.find(t => t.r === 'ore' && t.o === home(S).id);
        if (!pl.techs.climbing) return research(S, 'climbing');
        if (!pl.techs.mining && stars(S) >= T.techCost(S, ME, 'mining')) return research(S, 'mining');
        if (closeTech()) return closeTech();
        if (pl.techs.mining && ore && !ore.u && stars(S) >= 5) return build(S, ore, 'mine', 'Tap the ore.');
        return (v && take(S, v)) || end();
      },
      learned: 'Learn what the land around you calls for, and learn it before you grow.',
    },
    {
      id: 'seasons', name: 'Seasons', about: 'Wait for the ice, then take a city across the water.',
      stars: 4, turn: 11, seasons: true,
      map: [
        '#~~~~~~##',
        '~..--..-#',
        '~.T--.T.~',
        '~u.--...~',
        '~Aw--xC.~',
        '~.u--.T.~',
        '~r.--...~',
        '#~~~~~~##',
        '########B',
      ],
      goals: [
        { label: 'Gather fruit', text: 'It is the last turn of autumn, when every harvest counts double. Gather some fruit while it lasts.', done: (S, L) => !!L.picked },
        { label: 'Step onto the ice', text: 'You have no boats. But look at the season at the top of the screen, and tap it: what comes after autumn?', done: S => units(S).some(u => u.x >= 3) },
        { label: 'Capture the city', text: 'The ice holds for four turns. Beat the guard, stand in the city, and capture it a turn later.', done: S => cities(S).some(c => !T.isCapitalOf(S, c)) },
      ],
      bonus: { label: 'Capture it before the ice melts', done: S => T.season(S).id === 'winter' },
      react(S, e, L) {
        if (e.type === 'act' && e.id === 'gather') { L.picked = true; return T.season(S).id === 'autumn' ? 'Two growth from one fruit. In any other season it is one.' : 'One growth. In autumn it would have been two.'; }
        if (e.type === 'season' && e.id === 'winter') return 'Winter. The shallow water is solid ice, and anyone can walk over it.';
        if (e.type === 'season' && e.id === 'spring') return 'Spring. The ice has melted, and anyone still on it is on a raft.';
        if (e.type === 'move' && e.o === ME && T.frozen(S, T.tile(S, S.units[e.u].x, S.units[e.u].y))) return S.units[e.u].t === 'rider' ? 'The rider crosses quickly, but the guard will hit whoever comes alone.' : null;
        return null;
      },
      rival: guard,
      fail: S => (units(S).length || stars(S) >= 2 ? null : 'Nobody is left to cross. Keep your units together, so two can hit the guard in one turn.'),
      hint(S, L) {
        const target = Object.values(S.cities).find(c => c.o === RIVAL && !c.cap), c = home(S);
        const fruit = S.tiles.find(t => t.r === 'fruit' && t.o === c.id && !t.u);
        if (!L.picked && fruit && stars(S) >= 2) return build(S, fruit, 'gather', 'Tap the fruit.');
        if (!L.picked && stars(S) < 2) return end('Gathering costs 2. Tap End turn to earn it.');
        const danger = q => foes(S).some(v => dist(v, q) <= 1);
        const wait = T.season(S).id === 'autumn' ? 'Winter comes next turn. Tap End turn.' : undefined;
        if (!units(S).length) return press(S, c, 'Warrior', 'Train another warrior. Tap the city.');
        const fresh = units(S).filter(u => !u.moved), hit = attack(S) || take(S, target, fresh, danger);
        if (hit) return hit;
        // Nobody has a safe step left. Get help if there is nobody else, and then just go for it.
        if (units(S).length < 2 && stars(S) >= 2 && !T.unitAt(S, c.x, c.y)) return press(S, c, 'Warrior', 'One is not enough to beat the guard. Train another: tap the city.');
        return (fresh.length === units(S).length && T.season(S).id !== 'autumn' && (attack(S, true) || take(S, target, fresh))) || end(wait);
      },
      learned: 'The seasons always come in the same order. Plan for the next one.',
    },
    {
      id: 'grand', name: 'The Grand Mosaic', about: 'Win a game without conquering anybody.',
      stars: 32, techs: ['farming', 'riding', 'roads', 'hunting', 'archery'], grand: true,
      map: [
        '#~~~~~###',
        '~-....-~#',
        '~.T...T-#',
        '~....w..~',
        '~..A...x~',
        '~....w..~',
        '~.T.a...~',
        '#~~~~~~##',
        '########B',
      ],
      goals: [
        { label: 'Finish it', pattern: 'grand', text: 'Once you have three different mosaics you can lay keystones around your capital. Two stand already. Lay the other two, one a turn.', done: S => !!S.over || !!home(S).mosaics.grand, then(S, L) { S.players[ME].grand = S.turn - (T.db.rules.grand.hold - 3); L.late = true; foe(S, 7, 2); foe(S, 7, 6); } },
        { label: 'Hold it three turns', text: 'Finished! Everybody can see it, and they are coming. Keep all four keystones standing for three turns. In a real game it is five.', done: S => !!S.over && S.over.winner === ME },
      ],
      bonus: { label: 'Lose nobody', done: (S, L) => !L.lost },
      setup(S) {
        const c = home(S), put = (x, y, b) => { const t = T.tile(S, c.x + x, c.y + y); t.t = 'field'; t.r = null; t.b = b; };
        grow(S, c, 4);
        put(-1, -1, 'farm'); put(1, 1, 'farm'); put(0, -1, 'keystone'); put(0, 1, 'keystone');
        T.tile(S, c.x + 1, c.y - 1).road = true;
        S.players[ME].stars += T.db.actions.road.cost;
        T.apply(S, { k: 'act', p: ME, x: c.x - 1, y: c.y + 1, id: 'road' }); // the last piece makes the game look at the patterns
      },
      react(S, e, L) {
        if (e.type === 'keystone') return home(S).mosaics.grand ? null : 'One to go. You can only lay one a turn, so get ready for company.';
        if (e.type === 'death' && e.o === ME) { L.lost = true; return 'You lost one. Keep the others between the raiders and the stones.'; }
        if (e.type === 'grand' && L.late && !S.over) { const n = T.grandState(S, ME).left; return `${n} turn${n === 1 ? '' : 's'} left. Keep them off the keystones.`; }
        return null;
      },
      rival: raider('keystone'),
      fail(S, L) {
        const n = S.tiles.filter(t => t.b === 'keystone').length, was = L.stones || 0;
        L.stones = Math.max(n, was);
        return !S.over && n < was ? 'A raider pulled down a keystone. In a real game you could lay it again, and the count would start over.' : null;
      },
      hint(S) {
        const c = home(S), gap = [[-1, 0], [1, 0]].map(([x, y]) => T.tile(S, c.x + x, c.y + y)).filter(t => t.b !== 'keystone');
        const hit = attack(S);
        if (hit) return hit;
        const t = gap.find(q => !T.actionBlock(S, ME, q.x, q.y, 'keystone') && !(q.u && S.units[q.u].o !== ME));
        if (t) return onTile(t) ? { text: 'Tap Lay a keystone.', el: chip('Lay a keystone') } : free(S, t) || { text: 'The next keystone goes here. Tap it.', tile: t };
        return end(gap.length ? undefined : 'They stand. Tap End turn and hold on.');
      },
      learned: 'There are two ways to win: take every rival city, or finish and hold this.',
    },
    {
      id: 'match', name: 'Your first match', about: 'A small game against Karrow, who plays for real.',
      home: 'warrior', match: true,
      map: [
        '~~~~~~~~~~~',
        '~~----.Tg-~',
        '~--.M..gB.-',
        '-sg.g.T.u.-',
        '-..V...o.T-',
        '-c...T...c-',
        '-.uAu..M..-',
        '-sT.c..V.T-',
        '~-.T.?...--',
        '~~-s-...s-~',
        '~~~~~----~~',
      ],
      goals: [
        { label: 'Claim a village', done: S => cities(S).length >= 2 },
        { label: 'Learn a technology', done: S => Object.keys(S.players[ME].techs).length >= 2 },
        { label: 'Build a mosaic', done: S => T.mosaicKinds(S, ME).length >= 1 },
        { label: 'Grow a city to level 3', done: S => cities(S).some(c => c.level >= 3) },
        { label: 'Defeat an enemy', done: S => S.players[ME].kills >= 1 },
      ],
      text: 'Everything you have practised, in any order you like. Ask for a hint whenever you want one.',
      // The crops face each other across the capital, so Terraces fit
      setup(S) { const c = home(S); for (const d of [-1, 1]) { const t = T.tile(S, c.x + d, c.y + d); t.t = 'field'; t.r = 'crop'; } },
      react(S, e) {
        if (e.type === 'capture' && e.o === RIVAL && e.from === ME) return 'Karrow took a city. Take it back: stand in it for a turn.';
        return null;
      },
      // Somebody to fight, if Karrow has not shown up by then
      begin(S, L) {
        if (L.sent || S.turn < 9 || S.players[ME].kills || L.ticks.slice(0, 4).some(q => !q)) return;
        L.sent = true;
        const c = home(S), t = S.tiles.filter(q => q.t === 'field' && !q.u && !q.city && !q.village && dist(q, c) === 2)[0];
        if (t) foe(S, t.x, t.y);
      },
      hint(S) {
        const pl = S.players[ME], c = home(S), L = S.tutorial;
        const hit = attack(S); if (hit && !$('.sheet.techs')) return hit;
        const here = units(S).find(u => T.canCapture(S, u)); if (here) return claim(S, here);
        // Nobody at home and somebody at the door
        const empty = !T.unitAt(S, c.x, c.y) && stars(S) >= 2 && !T.trainBlock(S, c, 'warrior');
        if (empty && foes(S).some(v => dist(v, c) <= 3 && T.unitVisible(S, ME, v) && pl.explored[T.idx(S, v.x, v.y)])) return press(S, c, 'Warrior', 'Karrow is close, and your city is empty. Tap it and train a warrior.');
        const mine = r => S.tiles.find(t => t.r === r && t.o && S.cities[t.o].o === ME && !t.u);
        if (c.level < 2 && mine('fruit') && stars(S) >= 2) return build(S, mine('fruit'), 'gather', 'Start with the fruit beside your city. Tap it.');
        const v = S.tiles.filter(t => t.village && !(t.u && S.units[t.u].o === ME)).sort((a, b) => dist(a, c) - dist(b, c))[0];
        const walkers = units(S).filter(u => !u.moved && !T.tile(S, u.x, u.y).village);
        if (v && !L.ticks[0]) { const q = take(S, v, walkers); if (q) return q; }
        if (!pl.techs.farming && (!L.ticks[2] || !L.ticks[1])) { if (stars(S) >= T.techCost(S, ME, 'farming')) return research(S, 'farming'); }
        if (closeTech()) return closeTech();
        if (pl.techs.farming && !L.ticks[2]) {
          const plan = T.mosaicPlans(S, c, 1).find(q => q.id === 'terraces') || T.mosaicPlans(S, c, 1).filter(q => !q.techs.length)[0];
          if (plan && stars(S) >= 5) return build(S, T.tile(S, plan.steps[0].x, plan.steps[0].y), plan.steps[0].id, 'Two farms across from each other make Terraces. Tap this tile.');
        }
        if (L.ticks[2] && !L.ticks[3] && mine('fruit') && stars(S) >= 2) return build(S, mine('fruit'), 'gather', 'More fruit, more growth. Tap it.');
        if (empty && units(S).length < 3) return press(S, c, 'Warrior', 'You could use another warrior. Tap your city.');
        const seen = foes(S).filter(u => T.unitVisible(S, ME, u) && pl.explored[T.idx(S, u.x, u.y)]).sort((a, b) => dist(a, c) - dist(b, c))[0];
        if (seen && L.ticks.slice(0, 4).every(Boolean)) { const q = take(S, seen, walkers.filter(u => dist(u, seen) > 1)); if (q) return q; }
        return end();
      },
    },
  ];

  T.Lessons = { list: LESSONS, get: id => LESSONS.find(q => q.id === id), ME, RIVAL, foe };
})();
