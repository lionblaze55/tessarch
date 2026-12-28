// Plays games with random legal moves and checks after every action that the game still makes sense.
// The computer players only do sensible things; this finds what happens when somebody doesn't.
//   node test/fuzz.js [games] [first seed]
const path = require('path');
globalThis.T = {};
for (const f of require('../tools/manifest').core) require(path.join(__dirname, '../src', f));
const T = globalThis.T;
const GAMES = +process.argv[2] || 40, FIRST = +process.argv[3] || 1;

function problems(S) {
  const out = [], db = T.db;
  for (const u of Object.values(S.units)) {
    const t = T.tile(S, u.x, u.y), d = db.units[u.t], w = `${u.t} ${u.id} at ${u.x},${u.y}`;
    if (!d) { out.push(`unknown unit ${w}`); continue; }
    if (t.u !== u.id) out.push(`${w}: tile does not know it`);
    if (!(u.hp > 0) || u.hp > u.max) out.push(`${w}: health ${u.hp}/${u.max}`);
    if (!S.players[u.o].alive) out.push(`${w}: owner is out of the game`);
    if (d.naval && db.terrains[t.t].land) out.push(`${w}: ship on land`);
    if (d.naval && !u.cargo) out.push(`${w}: ship without cargo`);
    if (!d.naval && u.cargo) out.push(`${w}: land unit with cargo`);
    if (!d.naval && db.terrains[t.t].water && !t.road && !T.frozen(S, t)) out.push(`${w}: land unit in the water`);
    if (u.home && (!S.cities[u.home])) out.push(`${w}: home city is gone`);
  }
  for (const t of S.tiles) {
    const w = `tile ${t.x},${t.y}`;
    if (t.u && !S.units[t.u]) out.push(`${w}: unit ${t.u} does not exist`);
    if (t.o && !S.cities[t.o]) out.push(`${w}: owned by a missing city`);
    if (t.city && !S.cities[t.city]) out.push(`${w}: missing city`);
    if (t.r && db.resources[t.r].terrain !== t.t) out.push(`${w}: ${t.r} on ${t.t}`);
    if (t.b === 'port' && !db.terrains[t.t].water) out.push(`${w}: port on ${t.t}`);
    if (t.city && (t.b || t.village || t.r)) out.push(`${w}: something under a city`);
  }
  for (const c of Object.values(S.cities)) {
    const w = `city ${c.name}`;
    if (T.tile(S, c.x, c.y).city !== c.id || T.tile(S, c.x, c.y).o !== c.id) out.push(`${w}: tile does not match`);
    if (c.pop >= c.level + 1) out.push(`${w}: growth ${c.pop} at level ${c.level}`);
    if (!S.players[c.o].alive) out.push(`${w}: owner is out of the game`);
    const cells = Object.values(c.mosaics || {}).flat();
    if (new Set(cells).size !== cells.length) out.push(`${w}: a tile is in two mosaics`);
    if (cells.some(i => S.tiles[i].o !== c.id)) out.push(`${w}: a mosaic reaches outside its land`);
    if (c.connected && !T.citiesOf(S, c.o).some(q => T.isCapitalOf(S, q))) out.push(`${w}: linked to a capital that is lost`);
  }
  for (const p of S.players) {
    if (!(p.stars >= 0)) out.push(`${p.name}: ${p.stars} stars`);
    if (p.alive && !T.citiesOf(S, p.id).length && !T.unitsOf(S, p.id).some(u => u.city)) out.push(`${p.name}: alive without a city`);
    if (T.citiesOf(S, p.id).filter(c => T.isCapitalOf(S, c)).length > 1) out.push(`${p.name}: two capitals`);
  }
  if (!S.over && !S.players[S.cur].alive) out.push('the turn belongs to a player who is out');
  return out;
}

// Everything the current player may do, as the interface would offer it
function options(S) {
  const p = S.cur, out = [];
  for (const c of T.citiesOf(S, p)) {
    if (c.pending.length) for (const o of T.rewardFor(c.pending[0]).options) out.push({ k: 'reward', c: c.id, id: o.id });
    if (!T.packBlock(S, c)) out.push({ k: 'pack', c: c.id });
    for (const id of T.trainable(S, p)) if (!T.trainBlock(S, c, id)) out.push({ k: 'train', c: c.id, t: id });
  }
  for (const id of T.db.techIds) if (T.canResearch(S, p, id) && T.techCost(S, p, id) <= S.players[p].stars) out.push({ k: 'tech', id });
  if (!T.copyWait(S, p)) for (const id of T.copyable(S, p)) out.push({ k: 'copy', id });
  for (const u of T.unitsOf(S, p)) {
    for (const n of Object.values(T.reach(S, u))) out.push({ k: 'move', u: u.id, x: n.x, y: n.y });
    for (const v of T.targets(S, u)) for (let i = 0; i < 4; i++) out.push({ k: 'attack', u: u.id, v: v.id });
    if (T.canCapture(S, u)) for (let i = 0; i < 12; i++) out.push({ k: 'capture', u: u.id });
    for (const a of [{ k: 'ruin' }, { k: 'pillage' }, { k: 'found' }, { k: 'recover' }, { k: 'healothers' }, { k: 'promote' }, { k: 'disband' }, ...(T.unitDef(S, p, u.t).upgrades || []).map(q => ({ k: 'upgrade', to: q.to }))]) {
      const b = { ...a, u: u.id, p };
      if (!(a.k === 'disband' && T.rnd({ rng: S.rng + out.length }) > 0.1) && !T.check(S, b)) out.push(b);
    }
  }
  for (const t of S.tiles) {
    if (!S.players[p].explored[T.idx(S, t.x, t.y)]) continue;
    for (const q of T.tileActions(S, p, t.x, t.y)) if (!q.block) out.push({ k: 'act', x: t.x, y: t.y, id: q.id });
  }
  return out;
}

const found = {}, used = {};
let actions = 0, overs = 0;
const note = (m, at) => { const key = m.replace(/\d+/g, '#').replace(/city \S+( \S+)?:/, 'city X:'); if (!found[key]) { found[key] = { n: 0, first: m, at }; } found[key].n++; };
const maps = Object.keys(T.db.maps);
for (let g = 0; g < GAMES; g++) {
  const seed = FIRST + g, dice = { rng: seed * 977 };
  const n = 2 + g % 3, ids = T.db.tribeIds;
  const S = T.newGame({ size: 11, seed, map: maps[g % maps.length], mode: g % 5 ? 'conquest' : 'renown', players: Array.from({ length: n }, (_, i) => ({ tribe: ids[(g + i * 2) % ids.length], kind: 'human' })) });
  // Half the games start rich, so late units and buildings turn up too
  if (g % 2) for (const p of S.players) { p.stars = 200; for (const id of T.db.techIds) if (T.rnd(dice) < 0.7) p.techs[id] = true; }
  problems(S).forEach(m => note('new game: ' + m, seed));
  let inTurn = 0, memo = {};
  for (let k = 0; k < 1500 && !S.over; k++) {
    const opts = options(S);
    // Now and then a sensible move, so that games get somewhere
    let a;
    if (T.rnd(dice) < 0.35) { a = T.aiNext(S, S.cur, memo); if (a.k === 'end' && inTurn < 3 && opts.length) a = opts[Math.floor(T.rnd(dice) * opts.length)]; }
    else a = opts.length && inTurn < 40 && T.rnd(dice) > 0.04 ? opts[Math.floor(T.rnd(dice) * opts.length)] : { k: 'end' };
    a = { ...a, p: S.cur };
    const cur = S.cur, before = S.tiles.length;
    let r;
    try { r = T.apply(S, a); } catch (e) { note(`crash on ${a.k}: ${e.message}`, `seed ${seed} step ${k}`); break; }
    if (!r.ok) { note(`offered but refused: ${a.k} ${a.id || ''}: ${r.err}`, `seed ${seed} step ${k}`); T.apply(S, { k: 'end', p: S.cur }); }
    actions++; used[a.k + (a.id && a.k !== 'tech' && a.k !== 'copy' ? ':' + a.id : '')] = (used[a.k + (a.id && a.k !== 'tech' && a.k !== 'copy' ? ':' + a.id : '')] || 0) + 1;
    if (S.cur !== cur) { inTurn = 0; memo = {}; } else inTurn++;
    const bad = problems(S);
    if (bad.length) { bad.forEach(m => note(`after ${a.k} ${a.id || ''}: ${m}`, `seed ${seed} step ${k}`)); break; }
    if (before !== S.tiles.length) note('map changed size', seed);
  }
  if (S.over) overs++;
  // A save must bring back exactly the same game
  const copy = JSON.parse(JSON.stringify(S));
  if (T.hash(copy) !== T.hash(S)) note('save and load changes the game', seed);
}
console.log(`${GAMES} games, ${actions} actions, ${overs} finished, ${Object.keys(used).length} kinds of action`);
const list = Object.entries(found).sort((a, b) => b[1].n - a[1].n);
for (const [, f] of list) console.log(`PROBLEM x${f.n}: ${f.first}   (${f.at})`);
const all = [...Object.keys(T.db.actions).map(q => 'act:' + q), 'move', 'attack', 'capture', 'ruin', 'recover', 'healothers', 'promote', 'disband', 'upgrade', 'train', 'pillage', 'found', 'pack', 'copy'].filter(q => !used[q]);
if (all.length) console.log('never tried:', all.join(', '));
console.log(list.length ? 'FAILED' : 'OK');
process.exit(list.length ? 1 : 0);
