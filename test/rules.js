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
  c.earned = { granary: true, milltown: true, harbour: true }; // the growth from mosaics is tested below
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
  T.citiesOf(S, 0)[0].earned = { gardens: true };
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
{ // Mosaics
  const S = game(2), c = T.citiesOf(S, 0)[0], b = grown(c);
  for (const [x, y] of [[1, 4], [1, 5], [3, 5]]) T.tile(S, x, y).r = 'crop';
  const plan = T.mosaicPlans(S, c).find(q => q.id === 'granary');
  check('mosaic: the game knows how to finish one', plan && plan.steps.length === 2 && plan.steps.every(q => q.id === 'farm') && plan.cost === 10, plan);
  act(S, { k: 'act', x: 1, y: 4, id: 'farm' }); act(S, { k: 'act', x: 3, y: 5, id: 'farm' });
  check('mosaic: two farms apart make nothing', !c.mosaics.granary);
  const e = act(S, { k: 'act', x: 1, y: 5, id: 'farm' }).events.find(q => q.type === 'mosaic');
  check('mosaic: side by side they make a granary', e && e.id === 'granary' && c.mosaics.granary.length === 2 && grown(c) === b + 6 + 3, grown(c) - b);
  act(S, { k: 'act', x: 1, y: 4, id: 'demolish' });
  check('mosaic: losing a tile breaks it', !c.mosaics.granary);
  T.tile(S, 1, 4).r = 'crop'; const g = grown(c); act(S, { k: 'act', x: 1, y: 4, id: 'farm' });
  check('mosaic: rebuilt, its one-time reward is not paid again', !!c.mosaics.granary && grown(c) === g + 2, grown(c) - g);
}
{
  const S = game(2), c = T.citiesOf(S, 0)[0], b = T.cityIncome(S, c);
  act(S, { k: 'act', x: 1, y: 5, id: 'road' }); act(S, { k: 'act', x: 3, y: 5, id: 'road' });
  check('mosaic: roads on both sides make a market', !!c.mosaics.market && T.cityIncome(S, c) === b + 2);
  act(S, { k: 'act', x: 2, y: 4, id: 'road' }); act(S, { k: 'act', x: 2, y: 6, id: 'road' });
  check('mosaic: each kind once per city', Object.keys(c.mosaics).length === 1);
}
{
  const S = game(2, set => { set(1, 4, { t: 'forest' }); set(3, 6, { t: 'forest' }); }), c = T.citiesOf(S, 0)[0], u = T.unitAt(S, 2, 5);
  act(S, { k: 'act', x: 1, y: 4, id: 'lumber' }); act(S, { k: 'act', x: 3, y: 6, id: 'lumber' });
  check('mosaic: a palisade walls the city', T.walled(S, c) && T.defBonus(S, u) === T.db.rules.wallBonus);
  const v = put(S, 1, 'warrior', 0, 4); S.cur = 1; act(S, { k: 'move', u: v.id, x: 1, y: 4 });
  check('pillage: not on the turn it arrives', !T.canPillage(S, v));
  act(S, { k: 'end' }); act(S, { k: 'end' }); const st = S.players[1].stars; act(S, { k: 'pillage', u: v.id });
  check('pillage: next turn it wrecks the building and the wall is gone', !T.tile(S, 1, 4).b && !T.walled(S, c) && S.players[1].stars === st + T.db.rules.pillageStars && v.attacked);
}
{
  const S = game(2, set => { set(1, 4, { t: 'mountain' }); }), c = T.citiesOf(S, 0)[0]; remove(S, 2, 5);
  T.tile(S, 1, 4).b = 'mine'; act(S, { k: 'act', x: 1, y: 5, id: 'forge' }); act(S, { k: 'act', x: 1, y: 6, id: 'road' });
  act(S, { k: 'train', c: c.id, t: 'warrior' });
  check('mosaic: an armory trains veterans', !!c.mosaics.armory && T.unitAt(S, 2, 5).vet && T.unitAt(S, 2, 5).hp === 15);
}
{
  const S = game(2, set => { set(1, 4, { t: 'mountain' }); set(1, 6, { t: 'mountain' }); }), c = T.citiesOf(S, 0)[0];
  for (const [x, y] of T.neighbors(S, c.x, c.y)) put(S, 0, 'warrior', x, y);
  T.tile(S, 1, 4).b = 'mine'; T.tile(S, 1, 6).b = 'mine'; act(S, { k: 'act', x: 1, y: 5, id: 'forge' });
  check('mosaic: a foundry sends a giant, even to a crowded city', T.unitsOf(S, 0).some(u => u.t === 'giant'));
}
{ // Levels
  const S = game(2), c = T.citiesOf(S, 0)[0];
  c.level = 2; c.pop = 2; T.tile(S, 1, 4).r = 'fruit'; act(S, { k: 'act', x: 1, y: 4, id: 'gather' });
  check('level 3: the border reaches two tiles out, and nothing has to be chosen', c.level === 3 && c.radius === 2 && T.tile(S, 4, 7).o === c.id && !c.pending.length);
}
const season = (S, id) => { let t = 0; for (const q of T.db.seasons) { if (q.id === id) break; t += q.turns; } S.turn = t; };
{ // Seasons
  const coast = set => { for (let y = 0; y < 11; y++) { set(5, y, { t: 'shallow' }); set(6, y, { t: 'shallow' }); } };
  const S = game(2, coast), u = put(S, 0, 'warrior', 4, 2);
  check('seasons: they follow each other all year', [0, 4, 8, 12, 16].map(t => T.season(S, t).id).join() === 'spring,summer,autumn,winter,spring');
  season(S, 'summer'); check('water: no walking on it in summer', !T.reach(S, u)['5,2']);
  season(S, 'winter'); check('winter: the shallows can be crossed', !!T.reach(S, u)['5,2']);
  act(S, { k: 'move', u: u.id, x: 5, y: 2 }); S.turn = 15; act(S, { k: 'end' }); act(S, { k: 'end' });
  check('thaw: whoever is still on the ice takes to a raft', T.season(S).id === 'spring' && u.t === 'raft' && u.cargo === 'warrior');
  check('thaw: and can always get back to land', T.reach(S, u)['4,2'] !== undefined);
  const r = put(S, 0, 'rider', 2, 8);
  check('spring: wet fields by the water stop a rider', !!T.reach(S, r)['4,8'] && T.reach(S, r)['4,8'].left === 0 && T.flooded(S, T.tile(S, 4, 8)) && !T.flooded(S, T.tile(S, 2, 8)));
  const c = T.citiesOf(S, 0)[0]; season(S, 'autumn'); T.tile(S, 1, 4).r = 'fruit'; const b = grown(c); act(S, { k: 'act', x: 1, y: 4, id: 'gather' });
  check('autumn: harvests count double', grown(c) === b + 2);
  T.tile(S, 1, 5).r = 'crop'; const b2 = grown(c); act(S, { k: 'act', x: 1, y: 5, id: 'farm' });
  check('autumn: buildings do not', grown(c) === b2 + 2);
  S.seasons = false; season(S, 'winter'); check('seasons: can be left out of a game', T.season(S) === null && !T.reach(S, put(S, 0, 'warrior', 4, 6))['5,6']);
}
const as = (S, p, tribe) => { S.players[p].tribe = tribe; };
{ // What each tribe can do
  const S = game(2), c = T.citiesOf(S, 0)[0]; T.tile(S, 1, 4).r = 'fruit'; act(S, { k: 'act', x: 1, y: 4, id: 'gather' });
  for (let i = 0; i < 6; i++) { act(S, { k: 'end' }); act(S, { k: 'end' }); }
  const early = T.tile(S, 1, 4).r; act(S, { k: 'end' }); act(S, { k: 'end' });
  check('solmere: gathered fruit grows back after seven turns', !early && T.tile(S, 1, 4).r === 'fruit' && c.level >= 1);
}
{
  const S = game(2, set => { set(1, 4, { t: 'mountain' }); }); as(S, 0, 'karrow'); as(S, 1, 'vorn');
  settle(S, 0, 2, 1); const c = T.unitAt(S, 2, 5);
  check('karrow: tunnels lead to mountains and cities, not elsewhere', !!T.reach(S, c)['1,4'] && !T.reach(S, c)['2,1'] && !T.reach(S, c)['2,2']);
  remove(S, 2, 1); act(S, { k: 'move', u: c.id, x: 2, y: 1 });
  check('karrow: from city to city in one move', c.x === 2 && c.y === 1 && c.moved);
  const v = put(S, 1, 'warrior', 1, 4); check('karrow: only for them', !Object.values(T.reach(S, v)).some(q => q.tunnel));
}
{
  const S = game(2, set => { for (let y = 0; y < 11; y++) for (const x of [5, 6, 7]) if (y > 6) set(x, y, { t: 'shallow' }); }); as(S, 0, 'naiori');
  const r = put(S, 0, 'raft', 6, 9, { hp: 10, max: 10, cargo: 'warrior' }), st = S.players[0].stars; act(S, { k: 'found', u: r.id });
  const c = S.cities[T.tile(S, 6, 9).city];
  check('naiori: a raft becomes a floating city', c && c.o === 0 && !S.units[r.id] && S.players[0].stars === st - 6 && T.tile(S, 6, 9).float);
  const q = put(S, 0, 'raft', 5, 8, { hp: 10, max: 10, cargo: 'warrior' }); check('naiori: not right beside another city', /At least 3/.test(T.foundBlock(S, q)));
}
{
  const S = game(2, set => { set(5, 5, { t: 'forest' }); }); as(S, 0, 'brannoch');
  const u = put(S, 0, 'archer', 5, 5); check('brannoch: hidden in a forest', !T.unitVisible(S, 1, u));
  const v = put(S, 1, 'warrior', 5, 6); check('brannoch: seen from next to it', T.unitVisible(S, 1, u)); remove(S, 5, 6); void v;
  as(S, 0, 'solmere'); check('brannoch: only for them', T.unitVisible(S, 1, u));
}
{
  const S = game(2); as(S, 0, 'zephari'); const c = settle(S, 0, 2, 1); remove(S, 2, 1); c.level = 3; c.pop = 1; const name = c.name;
  check('zephari: the capital stays', !!T.packBlock(S, T.citiesOf(S, 0)[0]));
  act(S, { k: 'pack', c: c.id }); const u = T.unitAt(S, 2, 1);
  check('zephari: a packed city is a caravan, and its land is free', u.t === 'caravan' && !T.tile(S, 2, 2).o && !T.tile(S, 2, 1).city && !T.tile(S, 2, 1).village);
  act(S, { k: 'move', u: u.id, x: 4, y: 1 }); act(S, { k: 'found', u: u.id }); const d = S.cities[T.tile(S, 4, 1).city];
  check('zephari: it unpacks with its level and name', d && d.level === 3 && d.pop === 1 && d.name === name && d.radius === 2 && !S.units[u.id]);
}
{
  const S = game(2); as(S, 0, 'vorn'); const u = put(S, 0, 'swordsman', 5, 5), v = put(S, 1, 'archer', 5, 4, { hp: 1 }), st = S.players[0].stars;
  act(S, { k: 'attack', u: u.id, v: v.id }); check('vorn: paid for a kill', S.players[0].stars === st + 3);
  const c = T.citiesOf(S, 0)[0], one = T.cityIncome(S, c); c.level = 2; check('vorn: bigger cities earn one less', one === 2 && T.cityIncome(S, c) === 2);
}
{
  const S = game(2); as(S, 0, 'ophira'); const [a, b] = S.players; a.techs = { pilgrimage: true }; b.techs = { fishing: true, sailing: true };
  check('ophira: not in the first turns', !!T.copyBlock(S, 0, 'fishing')); S.turn = 3;
  check('ophira: only what comes next', !T.copyBlock(S, 0, 'fishing') && !!T.copyBlock(S, 0, 'sailing'));
  const st = a.stars; act(S, { k: 'copy', id: 'fishing' }); check('ophira: free, then a wait', a.techs.fishing && a.stars === st && /6 turns/.test(T.copyBlock(S, 0, 'sailing')));
  a.explored.fill(0); a.copied = -9; check('ophira: only from tribes it has met', T.copyable(S, 0).length === 0);
}
{
  const S = game(2, set => { for (let y = 0; y < 11; y++) set(5, y, { t: 'ocean' }); }); as(S, 0, 'frostmark'); season(S, 'summer');
  const u = put(S, 0, 'warrior', 3, 5); act(S, { k: 'move', u: u.id, x: 4, y: 5 });
  check('frostmark: the sea beside its units freezes', T.frozen(S, T.tile(S, 5, 5)) && T.frozen(S, T.tile(S, 5, 4)) && !T.frozen(S, T.tile(S, 5, 8)));
  act(S, { k: 'end' }); act(S, { k: 'end' }); act(S, { k: 'move', u: u.id, x: 5, y: 5 }); act(S, { k: 'end' }); act(S, { k: 'end' });
  check('frostmark: and it can walk across', u.t === 'warrior' && !!T.reach(S, u)['6,5']);
  act(S, { k: 'move', u: u.id, x: 6, y: 5 }); for (let i = 0; i < 6; i++) act(S, { k: 'end' });
  check('frostmark: the ice behind it melts', T.tile(S, 5, 9).ice === undefined);
}
{
  const S = game(2, set => { set(3, 4, { t: 'forest' }); set(3, 5, { t: 'forest' }); }); as(S, 0, 'ixara'); S.players[0].techs = { archery: true };
  check('ixara: grows forest from the start', !T.actionBlock(S, 0, 1, 4, 'grow'));
  const mine = put(S, 0, 'rider', 4, 5); check('ixara: runs through the jungle', !!T.reach(S, mine)['2,4']);
  remove(S, 4, 5); const v = put(S, 1, 'rider', 4, 4), e = T.unitAt(S, 2, 5); S.cur = 1; act(S, { k: 'move', u: v.id, x: 3, y: 4 });
  check('ixara: rivals are caught in it', v.attacked && T.targets(S, v).length === 0 && !!e);
}
{ // Saves from before capitals recorded their owner
  const S = game(3); settle(S, 0, 2, 1); for (const c of Object.values(S.cities)) delete c.capOf;
  T.Compat.save({ state: S });
  check('old saves: every capital finds its tribe', S.players.every(p => T.citiesOf(S, p.id).filter(c => T.isCapitalOf(S, c)).length === 1));
}
console.log(bad ? `FAILED ${bad}` : 'ALL PASSED');
process.exit(bad ? 1 : 0);
