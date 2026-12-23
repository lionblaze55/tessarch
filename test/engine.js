// Headless AI-vs-AI games: checks the engine never errors, stays deterministic and games finish.
const fs = require('fs'), vm = require('vm'), path = require('path');
for (const f of require('../tools/manifest').core) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../src', f), 'utf8'), f);
const T = globalThis.T;

function play(opts, maxActions = 60000) {
  const S = T.newGame(opts);
  const seen = JSON.stringify(S).length;
  let n = 0, memo = {}, last = -1, errs = 0;
  const log = [];
  while (!S.over && n < maxActions) {
    if (S.cur !== last) { memo = {}; last = S.cur; }
    const a = T.aiNext(S, S.cur, memo);
    const r = T.apply(S, a);
    n++;
    if (!r.ok) { errs++; console.log('ERR', a, r.err, 'turn', S.turn); memo.done = memo.done || {}; if (a.u) memo.done[a.u] = true; if (errs > 20) break; if (!a.u) T.apply(S, { k: 'end', p: S.cur }); }
    log.push(a);
    if (S.turn > 150) break;
  }
  return { S, n, errs, log, bytes: seen };
}

const tribes = Object.keys(T.db.tribes);
let bad = 0;
const summary = [];
for (const [map, size, np] of [['heartland', 11, 2], ['continents', 14, 3], ['lakeland', 16, 4], ['islands', 14, 3], ['supercontinent', 18, 6], ['opensea', 14, 2], ['continents', 20, 8]]) {
  for (const seed of [11, 29]) {
    const players = [];
    for (let i = 0; i < np; i++) players.push({ tribe: tribes[(i + seed) % tribes.length], kind: 'ai', difficulty: 'hard' });
    const r = play({ size, map, seed, players });
    const land = r.S.tiles.filter(t => T.db.terrains[t.t].land).length;
    summary.push(`${map.padEnd(12)} ${String(size).padStart(2)}x${np} seed ${seed}: turns ${r.S.turn} actions ${r.n} errs ${r.errs} over ${JSON.stringify(r.S.over)} land ${land} cities ${Object.keys(r.S.cities).length} units ${Object.keys(r.S.units).length} techs ${r.S.players.map(p => Object.keys(p.techs).length)} json ${(JSON.stringify(r.S).length / 1024).toFixed(0)}kB`);
    if (r.errs) bad++;
    // Determinism: replay the same actions on a fresh game gives the same hash
    const S2 = T.newGame({ size, map, seed, players });
    let fail = false;
    for (const a of r.log) { const q = T.apply(S2, a); if (!q.ok && !r.errs) { fail = true; break; } }
    if (!r.errs && (fail || T.hash(S2) !== T.hash(r.S))) { console.log('NONDETERMINISTIC', map, seed); bad++; }
  }
}
// Every tribe's capital can grow with at most one tech, across map types
let short = [];
for (const tribe of tribes) for (const map of Object.keys(T.db.maps)) for (const seed of [1, 2, 3, 4]) {
  const S = T.newGame({ size: 14, map, seed, players: [{ tribe, kind: 'ai' }, { tribe: tribes[(tribes.indexOf(tribe) + 1) % tribes.length], kind: 'ai' }] });
  const gr = T.growthOf(T.db.tribes[tribe]);
  const c = T.citiesOf(S, 0)[0];
  const n = T.neighbors(S, c.x, c.y).filter(([x, y]) => T.tile(S, x, y).r === gr.resource && T.tile(S, x, y).o === c.id).length;
  const tier = T.db.techs[gr.tech].tier;
  if (n < 2 || (!gr.free && tier > 1)) short.push(`${tribe}/${map}/${seed}: ${n} ${gr.resource}, tier ${tier}`);
}
console.log('growth', tribes.map(t => { const g = T.growthOf(T.db.tribes[t]); return `${t}:${g.resource}${g.free ? '*' : '(' + g.tech + ')'}`; }).join(' '));
console.log('growth problems', short.length ? short.slice(0, 10) : 'none');
if (short.length) bad++;
// Games on a hand-made map replay identically, as multiplayer needs
{
  const n = 14, tiles = [];
  for (let i = 0; i < n * n; i++) { const x = i % n, y = Math.floor(i / n); const l = x > 1 && y > 1 && x < 12 && y < 12; tiles.push({ t: l ? ((x * y) % 7 === 0 ? 'forest' : 'field') : 'ocean', k: x < 7 ? 'ixara' : 'vorn', village: l && (x + y) % 9 === 0 ? true : undefined }); }
  const layout = { format: 'tessarch-map', size: n, tiles, starts: [[3, 3], [10, 10], [3, 10], [10, 3]], help: true };
  const players = [0, 1, 2].map(i => ({ tribe: tribes[i], kind: 'ai', difficulty: 'hard' }));
  const run = () => { const S = T.newGame({ layout, seed: 5, players }); let memo = {}, last = -1, log = [];
    for (let k = 0; k < 20000 && !S.over && S.turn < 40; k++) { if (S.cur !== last) { memo = {}; last = S.cur; } const a = T.aiNext(S, S.cur, memo); const r = T.apply(S, a); log.push(a); if (!r.ok) { memo.done = memo.done || {}; if (a.u) memo.done[a.u] = true; else T.apply(S, { k: 'end', p: S.cur }); } }
    return S; };
  const A = run(), B = run();
  const S0 = T.newGame({ layout, seed: 5, players });
  const spare = S0.tiles[3 * n + 10].village && T.citiesOf(S0, 0)[0].x === 3;
  const okL = T.hash(A) === T.hash(B) && spare && A.size === n;
  console.log('layout game', okL ? 'deterministic' : 'MISMATCH', 'turn', A.turn, 'spare start became village', !!spare);
  if (!okL) bad++;
}
// Mods and saves written for 1.0 are translated to today's ids
{
  const old = { format: 'tessarch-mod', id: 'old', name: 'Old', content: {
    rules: { perfectionTurns: 12 },
    techs: { pyro: { name: 'Pyro', tier: 3, requires: 'mathematics' } },
    units: { flamer: { name: 'F', tech: 'pyro', hp: 10, atk: 3, def: 1, mv: 1, rng: 2, cost: 6, skills: ['dash', 'splash'] }, knight: { skills: ['dash', 'persist'] } },
    tribes: { olds: { name: 'Olds', color: '#123456', startTech: 'strategy', perks: { freeTechs: ['freespirit'] } } } },
    remove: { techs: ['diplomacy'], units: ['shade'] } };
  const db = T.buildDB([old]);
  const fine = db.rules.renownTurns === 12 && db.techs.pyro.requires === 'engineering' && db.units.flamer.skills.join() === 'charge,blast' &&
    db.units.knight.skills.join() === 'charge,rampage' && db.tribes.olds.startTech === 'shieldwall' && db.tribes.olds.perks.freeTechs[0] === 'devotion' && !db.techs.subterfuge;
  const modern = T.buildDB([{ format: 'tessarch-mod', api: 2, id: 'new', name: 'New', content: { skills: { dash: 'My own skill' }, units: { warrior: { skills: ['dash'] } } } }]);
  const keeps = modern.units.warrior.skills[0] === 'dash';
  const sv = T.Compat.save({ state: { players: [{ techs: { philosophy: true, riding: true }, tasks: { genius: true } }], mode: 'perfection', mapType: 'lakes', over: { reason: 'domination' } } }).state;
  const saveOk = sv.players[0].techs.scholarship && sv.players[0].techs.riding && sv.players[0].tasks.sage && sv.mode === 'renown' && sv.mapType === 'lakeland' && sv.over.reason === 'conquest';
  console.log('compat', fine ? 'old mod translated' : 'OLD MOD FAILED', keeps ? 'api 2 untouched' : 'API2 CHANGED', saveOk ? 'old save migrated' : 'SAVE FAILED');
  if (!fine || !keeps || !saveOk) bad++;
}
console.log(summary.join('\n'));
console.log(bad ? 'FAILED: ' + bad : 'OK');
process.exit(bad ? 1 : 0);
