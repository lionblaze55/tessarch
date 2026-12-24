// Rules that were once broken, each on a small flat map. When you fix a gameplay bug, add it here.
const path = require('path');
globalThis.T = {};
for (const f of require('../tools/manifest').core) require(path.join(__dirname, '../src', f));
const T = globalThis.T;
let bad = 0;
const check = (name, ok, extra) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra === undefined || ok ? '' : ' ' + JSON.stringify(extra))); };

// Two or three tribes on fields, everything explored, every technology known, plenty of stars
function game(players, change) {
  const size = 11, tiles = Array.from({ length: size * size }, () => ({ t: 'field' }));
  if (change) change((x, y, t) => { tiles[y * size + x] = t; });
  const S = T.newGame({ seed: 3, layout: { size, tiles, starts: [[2, 5], [8, 5], [5, 9]].slice(0, players), help: false }, players: ['solmere', 'karrow', 'naiori'].slice(0, players).map(t => ({ tribe: t, kind: 'human' })) });
  for (const p of S.players) { p.explored.fill(1); p.stars = 500; for (const id of T.db.techIds) p.techs[id] = true; }
  return S;
}
const act = (S, a) => { const r = T.apply(S, { p: S.cur, ...a }); if (!r.ok) throw new Error(`${a.k} ${a.id || ''}: ${r.err}`); return r; };
const put = (S, p, t, x, y, more) => Object.assign(T.spawn(S, p, t, x, y, null, true), more);
const remove = (S, x, y) => { const t = T.tile(S, x, y); delete S.units[t.u]; t.u = null; };
const settle = (S, p, x, y) => { T.tile(S, x, y).village = true; const u = put(S, p, 'warrior', x, y), cur = S.cur; S.cur = p; act(S, { k: 'capture', u: u.id }); S.cur = cur; return S.cities[T.tile(S, x, y).city]; };
const grown = c => { let s = c.pop; for (let l = 1; l < c.level; l++) s += l + 1; return s; };
const tiles = (S, u) => Object.keys(T.reach(S, u)).length;

{ // Building and demolishing gives back exactly what was gained
  const S = game(2), c = T.citiesOf(S, 0)[0];
  for (const y of [4, 5, 6]) T.tile(S, 1, y).b = 'farm';
  T.tile(S, 3, 4).b = 'port';
  const a = grown(c);
  for (let i = 0; i < 3; i++) { act(S, { k: 'act', x: 2, y: 6, id: 'windmill' }); act(S, { k: 'act', x: 2, y: 6, id: 'demolish' }); }
  // Levels gained on the way are kept, so compare the sum of growth
  check('demolish: a windmill cannot be rebuilt for endless growth', grown(c) === a, grown(c) - a);
  act(S, { k: 'act', x: 2, y: 4, id: 'customs' }); act(S, { k: 'act', x: 2, y: 4, id: 'demolish' });
  check('demolish: a customs house gave no growth, so none is lost', grown(c) === a, grown(c) - a);
}
{
  const S = game(2, set => { set(1, 4, { t: 'forest' }); }), c = T.citiesOf(S, 0)[0], a = grown(c);
  act(S, { k: 'act', x: 1, y: 4, id: 'lumber' }); act(S, { k: 'act', x: 1, y: 5, id: 'sawmill' });
  const full = grown(c) - a;
  act(S, { k: 'act', x: 1, y: 4, id: 'demolish' });
  check('demolish: the sawmill next door loses the hut too', full === 2 && grown(c) === a, [full, grown(c) - a]);
}
{ // Capitals and road links
  const S = game(3), mine = settle(S, 1, 8, 8);
  settle(S, 0, 2, 1); // so tribe 0 survives losing its capital
  S.cur = 1; for (const y of [6, 7]) act(S, { k: 'act', x: 8, y, id: 'road' });
  const theirs = T.citiesOf(S, 0)[0], own = T.citiesOf(S, 1).find(c => c.name === 'Karrow'), before = grown(own);
  check('links: a road joins a city to the capital', mine.connected);
  remove(S, 2, 5); const u = put(S, 1, 'warrior', 2, 5); act(S, { k: 'capture', u: u.id });
  check('links: taking a rival capital does not cut your own roads', mine.connected && grown(own) === before);
  check('capital: a captured one is an ordinary city', !T.isCapitalOf(S, theirs) && T.isCapitalOf(S, own) && T.cityIncome(S, theirs) === theirs.level + theirs.income);
  const level = mine.level, growth = grown(mine);
  remove(S, 8, 5); S.cur = 0; const v = put(S, 0, 'warrior', 8, 5); act(S, { k: 'capture', u: v.id });
  check('links: losing your capital cuts them', !mine.connected && grown(mine) === growth - 1, [mine.level, level]);
  remove(S, 8, 5); S.cur = 1; const w = put(S, 1, 'warrior', 8, 5); act(S, { k: 'capture', u: w.id });
  check('links: winning it back restores them, once', mine.connected && grown(mine) === growth && T.isCapitalOf(S, own), grown(mine) - growth);
}
{ // Winning a unit over
  const S = game(2), r = put(S, 0, 'rider', 5, 5), v = put(S, 1, 'archer', 5, 4), m = put(S, 1, 'mender', 6, 6);
  act(S, { k: 'attack', u: r.id, v: v.id });
  S.cur = 1; act(S, { k: 'attack', u: m.id, v: r.id });
  check('sway: the unit cannot use a step left from its last turn', r.o === 1 && tiles(S, r) === 0, tiles(S, r));
}
{
  const S = game(2), k = put(S, 0, 'knight', 5, 5), v = put(S, 1, 'archer', 5, 4, { hp: 1 }), m = put(S, 1, 'mender', 4, 3); put(S, 0, 'warrior', 6, 3);
  act(S, { k: 'attack', u: k.id, v: v.id }); check('rampage: attacks again after a kill', T.targets(S, k).length > 0);
  S.cur = 1; act(S, { k: 'attack', u: m.id, v: k.id });
  check('sway: a rampaging knight does not carry on for its new side', T.targets(S, k).length === 0);
}
{ // Withdraw and stealth
  const S = game(2), r = put(S, 0, 'rider', 5, 5), v = put(S, 1, 'archer', 5, 4, { hp: 1 });
  act(S, { k: 'attack', u: r.id, v: v.id });
  check('withdraw: a rider can step away after a kill as well', r.y === 4 && tiles(S, r) > 0);
  const to = Object.values(T.reach(S, r))[0]; act(S, { k: 'move', u: r.id, x: to.x, y: to.y });
  check('withdraw: only once', tiles(S, r) === 0 && T.targets(S, r).length === 0);
}
{
  const S = game(2), s = put(S, 0, 'shade', 5, 5), v = put(S, 1, 'mender', 5, 4);
  check('stealth: hidden from afar', !T.unitVisible(S, 1, put(S, 0, 'shade', 8, 1)));
  act(S, { k: 'attack', u: s.id, v: v.id });
  const to = Object.values(T.reach(S, s)).find(q => q.y === 6); act(S, { k: 'move', u: s.id, x: to.x, y: to.y });
  check('stealth: attacking gives it away for a round, even if it steps back', T.unitVisible(S, 1, s));
  act(S, { k: 'end' }); act(S, { k: 'end' });
  check('stealth: hidden again next turn', !T.unitVisible(S, 1, s));
}
{ // Odds and ends
  const S = game(2, set => { for (let x = 0; x < 11; x++) set(x, 0, { t: 'ocean' }); set(5, 0, { t: 'ocean', r: 'whale' }); });
  const l = put(S, 0, 'longship', 5, 0, { hp: 10, max: 10, cargo: 'knight', attacked: true });
  check('whale: a ship that has acted cannot hunt', !!T.actionBlock(S, 0, 5, 0, 'whale'));
  l.attacked = false; const b = S.players[0].stars; act(S, { k: 'act', x: 5, y: 0, id: 'whale' });
  check('whale: a ready one can', S.players[0].stars === b + 10 && l.attacked);
  const c = S.players[0].stars; act(S, { k: 'disband', u: l.id });
  check('disband: a ship refunds the unit aboard too', S.players[0].stars === c + 6, S.players[0].stars - c);
}
{
  const S = game(2), c = T.citiesOf(S, 0)[0];
  for (const [x, y] of T.neighbors(S, c.x, c.y)) put(S, 0, 'warrior', x, y);
  c.pending = [5]; act(S, { k: 'reward', c: c.id, id: 'colossus' });
  check('giant: still arrives when the city is crowded', T.unitsOf(S, 0).some(u => u.t === 'giant'));
}
{ // Saves from before capitals recorded their owner
  const S = game(3); settle(S, 0, 2, 1); for (const c of Object.values(S.cities)) delete c.capOf;
  T.Compat.save({ state: S });
  check('old saves: every capital finds its tribe', S.players.every(p => T.citiesOf(S, p.id).filter(c => T.isCapitalOf(S, c)).length === 1));
}
console.log(bad ? `FAILED ${bad}` : 'ALL PASSED');
process.exit(bad ? 1 : 0);
