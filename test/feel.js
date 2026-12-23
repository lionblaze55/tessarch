/* global A1, E1, A2, E2 -- units the page-side setup puts on window */
// Renders every sound offline to check it is audible and not clipping, then captures
// animation frames and plays a real turn sequence with the interface, watching for errors.
const { chromium } = require('playwright');
const path = require('path');
const out = process.argv[2] || require('path').join(__dirname, '../dist/test-shots');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const c = await b.newContext({ viewport: { width: 400, height: 800 }, deviceScaleFactor: 2, hasTouch: true });
  const p = await c.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errs.push(m.text()); });
  await p.goto('file://' + path.join(__dirname, '../dist/index.html'));
  await p.waitForSelector('#menu');
  const levels = await p.evaluate(async () => {
    const o = {};
    for (const n of T.Feel.names) { if (n === 'horn') continue; o[n] = await T.Feel._measure(n, n === 'pluck' || n === 'pop' ? [2] : []); }
    return o;
  });
  const bad = [];
  for (const [n, v] of Object.entries(levels)) { if (v.peak < 0.02 || v.peak > 0.99) bad.push(n); }
  console.log('SOUNDS', Object.entries(levels).map(([n, v]) => `${n}:${v.peak}/${v.rms}/${v.len}s`).join('  '));
  console.log('sound problems', bad);

  // A crafted battle so every effect shows on screen
  await p.mouse.click(200, 400); // gesture unlocks audio
  await p.evaluate(() => {
    const S = T.newGame({ size: 11, map: 'heartland', seed: 9, players: [{ tribe: 'solmere', kind: 'human' }, { tribe: 'vorn', kind: 'ai' }] });
    for (const pl of S.players) pl.explored.fill(1);
    S.players[0].stars = 99;
    Object.assign(S.players[0].techs, { archery: true, engineering: true, forestry: true, hunting: true, riding: true, cultivation: true });
    T.Game.net = null; T.Game.start(S, [], {}); T.UI.enterGame();
    const c = T.citiesOf(S, 0)[0];
    for (const u of Object.values(S.units)) { T.tile(S, u.x, u.y).u = null; delete S.units[u.id]; }
    const free = (x, y) => { const t = T.tile(S, x, y); t.t = 'field'; t.r = null; t.village = false; t.ruin = false; return t; };
    free(c.x + 1, c.y); free(c.x + 2, c.y); free(c.x + 1, c.y + 1); free(c.x + 3, c.y);
    window.A1 = T.spawn(S, 0, 'warrior', c.x + 1, c.y, c.id, true);
    window.A2 = T.spawn(S, 0, 'catapult', c.x + 1, c.y + 1, c.id, true);
    window.E1 = T.spawn(S, 1, 'warrior', c.x + 2, c.y, null, true);
    window.E1.hp = 3;
    window.E2 = T.spawn(S, 1, 'defender', c.x + 3, c.y, null, true);
    T.Render.centerOn(c.x + 1.5, c.y + 0.5, 1.5);
    T.UI.refresh();
  });
  await p.waitForTimeout(2100);
  const shot = async (name, ms) => { await p.waitForTimeout(ms); await p.screenshot({ path: `${out}/${name}.png` }); };
  // Melee kill: lunge, flash, ghost, shards, then the follow-up hop
  await p.evaluate(() => T.Game.submit({ k: 'attack', u: A1.id, v: E1.id }));
  await shot('a-lunge', 150);
  await shot('a-death', 230);
  await shot('a-hop', 330);
  await p.waitForTimeout(800);
  // Catapult at long range: boulder in flight, then the boom and shake
  await p.evaluate(() => T.Game.submit({ k: 'attack', u: A2.id, v: E2.id }));
  await shot('b-flight', 260);
  await shot('b-impact', 380);
  await p.waitForTimeout(1200);
  // Harvest: resource lifts, population flies to the city, the city levels up with confetti
  const lvl = await p.evaluate(() => {
    const S = T.Game.S, c = T.citiesOf(S, 0)[0];
    const t = S.tiles.find(q => q.o === c.id && !q.city && !q.u && T.db.terrains[q.t].land);
    t.t = 'field'; t.r = 'fruit'; c.pop = 1;
    T.Game.submit({ k: 'act', x: t.x, y: t.y, id: 'gather' });
    return c.level;
  });
  await shot('c-harvest', 350);
  await shot('c-levelup', 650);
  await p.evaluate(() => document.querySelectorAll('.sheet').forEach(e => e.remove()));
  // Building springs in
  await p.evaluate(() => {
    const S = T.Game.S, c = T.citiesOf(S, 0)[0];
    const t = S.tiles.find(q => q.o === c.id && !q.city && !q.u && !q.b && !q.r && q.t === 'field');
    t.t = 'forest';
    T.Game.submit({ k: 'act', x: t.x, y: t.y, id: 'lumber' });
  });
  await shot('d-build', 140);
  await p.waitForTimeout(700);
  // Tech banner and the disabled chip shake
  await p.evaluate(() => T.Game.submit({ k: 'tech', id: 'climbing' }));
  await shot('e-tech', 350);
  // End turn: the computer plays, then the turn banner and stars fly in
  await p.waitForTimeout(1600);
  await p.evaluate(() => { const S = T.Game.S; for (const c of T.citiesOf(S, 0)) while (c.pending.length) T.Game.submit({ k: 'reward', c: c.id, id: T.rewardFor(c.pending[0]).options[0].id }); document.querySelectorAll('.sheet').forEach(e => e.remove()); });
  await p.waitForTimeout(300);
  await p.getByRole('button', { name: 'End turn' }).click();
  for (let i = 0; i < 60; i++) { if (await p.evaluate(() => T.Game.myTurn())) break; await p.waitForTimeout(100); }
  await shot('f-turn', 700);
  const starsAfter = await p.evaluate(() => [T.Game.S.players[0].stars, document.getElementById('stars-val').textContent]);
  await p.waitForTimeout(2000);
  const starsSettled = await p.evaluate(() => [T.Game.S.players[0].stars, document.getElementById('stars-val').textContent]);
  // Fog clouds puff away when a unit walks out
  await p.evaluate(() => { const S = T.Game.S; for (const pl of S.players) pl.explored.fill(0); T.reveal(S, 0, A2.x, A2.y, 1); });
  await p.waitForTimeout(200);
  await p.evaluate(() => { const S = T.Game.S; const u = A2; const r = T.reach(S, u); const k = Object.keys(r)[0]; if (k) T.Game.submit({ k: 'move', u: u.id, x: r[k].x, y: r[k].y }); else T.reveal(S, 0, u.x, u.y, 3); T.Render.touch(); });
  await shot('g-clouds', 260);
  // Selection pop and staggered move markers, then a refused tap
  await p.evaluate(() => { const u = T.unitsOf(T.Game.S, 0)[0]; T.UI.onTap(u.x, u.y); });
  await shot('h-select', 120);
  const offChip = p.locator('.chip.off').first();
  if (await offChip.count()) { await offChip.click(); await shot('h-denied', 120); }
  console.log('level', lvl, 'stars mid', starsAfter, 'settled', starsSettled);
  console.log('audio state', await p.evaluate(() => T.Feel.prefs));
  console.log('errors', errs);
  await b.close();
  process.exit(errs.length || bad.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
