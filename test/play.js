// Art gallery plus the human path through research, harvest, a mosaic, the calendar, training and game over.
const { chromium } = require('playwright');
const path = require('path');
const out = process.argv[2] || require('path').join(__dirname, '../dist/test-shots');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 800, height: 1000 }, deviceScaleFactor: 1.5, hasTouch: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.join(__dirname, '../dist/index.html'));
  await p.waitForSelector('#menu');
  await p.evaluate(() => {
    const ids = T.db.tribeIds;
    const S = T.newGame({ size: 11, map: 'heartland', seed: 3, players: ids.slice(0, 4).map((t, i) => ({ tribe: t, kind: i ? 'ai' : 'human' })) });
    const units = Object.keys(T.db.units);
    const blds = Object.keys(T.db.buildings);
    S.tiles.forEach(t => { t.u = null; t.r = null; t.b = null; t.ruin = false; t.village = false; if (!t.city) { t.t = 'field'; t.o = null; } });
    S.units = {};
    const free = S.tiles.filter(t => !t.city);
    let i = 0;
    units.forEach((u, k) => { const t = free[i++]; const n = T.spawn(S, k % 4, u, t.x, t.y, null, true); if (T.db.units[u].naval) { n.cargo = 'warrior'; n.hp = n.max = 10; t.t = 'shallow'; } if (k % 3 === 0) n.vet = true; });
    blds.forEach((bid, k) => { const t = free[i++]; t.b = bid; if (bid === 'mine' || bid === 'peaktemple') t.t = 'mountain'; if (bid === 'port' || bid === 'seatemple') t.t = 'shallow'; if (bid === 'lumberhut' || bid === 'foresttemple') t.t = 'forest'; });
    Object.keys(T.db.resources).forEach(r => { const t = free[i++]; t.r = r; t.t = T.db.resources[r].terrain; });
    { const t = free[i++]; t.ruin = true; const t2 = free[i++]; t2.village = true; const t3 = free[i++]; t3.t = 'mountain'; const t4 = free[i++]; t4.t = 'forest'; const t5 = free[i++]; t5.road = true; const t6 = free[i++]; t6.road = true; }
    Object.values(S.cities).forEach((c, k) => { c.level = [1, 3, 5, 8][k % 4]; c.walls = k % 2 === 1; c.parks = k === 2 ? 1 : 0; });
    for (const pl of S.players) pl.explored.fill(1);
    T.Game.net = null;
    T.Game.start(S, [], {});
    T.UI.enterGame();
    T.Render.fit();
  });
  await p.waitForTimeout(500);
  await p.screenshot({ path: out + '/gallery.png' });
  await ctx.close();

  // The human path
  const c2 = await b.newContext({ viewport: { width: 400, height: 800 }, deviceScaleFactor: 1, hasTouch: true });
  const q = await c2.newPage();
  q.on('pageerror', e => errs.push(e.message));
  await q.goto('file://' + path.join(__dirname, '../dist/index.html'));
  await q.waitForSelector('#menu');
  await q.getByRole('button', { name: 'New game' }).click();
  await q.getByRole('button', { name: 'Start game' }).click();
  await q.waitForSelector('#hud');
  const log = [];
  // Research through the sheet
  await q.getByRole('button', { name: 'Technology' }).click();
  await q.locator('.tech.have').first().waitFor();
  await q.locator('.tech', { hasText: 'Hunting' }).first().click();
  await q.screenshot({ path: out + '/techdetail.png' });
  await q.getByRole('button', { name: /^Research/ }).click();
  await q.waitForTimeout(150);
  log.push(['researched', await q.evaluate(() => !!T.Game.S.players[0].techs.hunting)]);
  await q.getByRole('button', { name: 'Close' }).click().catch(() => {});
  await q.evaluate(() => document.querySelectorAll('.sheet').forEach(e => e.remove()));
  // Harvest a tile through the panel, with stars handed out so that the city levels up
  await q.evaluate(() => {
    const S = T.Game.S; S.players[0].stars = 60;
    const t = S.tiles.find(t => t.r === 'fruit' && t.o && S.cities[t.o].o === 0);
    T.UI.onTap(t.x, t.y); return [t.x, t.y];
  });
  await q.waitForTimeout(150);
  await q.screenshot({ path: out + '/tilepanel.png' });
  await q.locator('.chip', { hasText: 'Gather fruit' }).click();
  await q.waitForTimeout(150);
  const pop = await q.evaluate(() => T.citiesOf(T.Game.S, 0)[0].pop);
  log.push(['harvest added population', pop === 1]);
  await q.evaluate(() => { const S = T.Game.S; const c = T.citiesOf(S, 0)[0]; const q2 = S.tiles.find(t => t.o === c.id && !t.city && !t.u && !t.b); q2.t = 'forest'; q2.r = 'game'; c.pop = c.level; T.Game.submit({ k: 'act', x: q2.x, y: q2.y, id: 'hunt' }); T.UI.refresh(); });
  await q.waitForTimeout(1600);
  log.push(['level up needs no dialog', await q.locator('.sheet').count() === 0 && await q.evaluate(() => T.citiesOf(T.Game.S, 0)[0].level === 2)]);
  // A mosaic: one farm stands, and the panel points out that the next one finishes a granary
  await q.evaluate(() => {
    const S = T.Game.S, c = T.citiesOf(S, 0)[0]; S.players[0].techs.farming = true;
    const [a, b2] = [T.tile(S, c.x - 1, c.y - 1), T.tile(S, c.x, c.y - 1)];
    for (const t of [a, b2]) { t.t = 'field'; t.r = null; t.b = null; t.o = c.id; if (t.u) { delete S.units[t.u]; t.u = null; } }
    for (const t of [a, b2]) { t.ruin = t.village = false; delete t.back; }
    a.b = 'farm'; b2.r = 'crop';
    // The fruit gathered above may have been on this very tile. Tapping a selected tile lets go of it, so tap again.
    T.UI.onTap(b2.x, b2.y);
    if (!T.UI.selection()) T.UI.onTap(b2.x, b2.y);
  });
  const farm = q.locator('.chip', { hasText: 'Build farm' });
  log.push(['the last piece is pointed out', (await farm.innerText()).includes('Completes Granary')]);
  await farm.click();
  await q.waitForTimeout(900);
  await q.screenshot({ path: out + '/mosaic.png' });
  log.push(['mosaic built', await q.evaluate(() => !!T.citiesOf(T.Game.S, 0)[0].mosaics.granary)]);
  // The list of mosaics, and showing where one would go
  await q.evaluate(() => { const c = T.citiesOf(T.Game.S, 0)[0]; for (const k of ['forestry', 'roads']) T.Game.S.players[0].techs[k] = true; T.UI.onTap(0, 0); T.UI.refresh(); T.UI.onTap(c.x, c.y); if (!document.querySelector('.chip')) T.UI.onTap(c.x, c.y); if (T.unitAt(T.Game.S, c.x, c.y)) T.UI.onTap(c.x, c.y); });
  await q.locator('.chip', { hasText: 'Mosaics' }).click();
  await q.waitForTimeout(400);
  await q.screenshot({ path: out + '/mosaics.png' });
  log.push(['all mosaics are listed, the built one first', await q.locator('.item.mosaic').count() === await q.evaluate(() => T.db.mosaicIds.filter(id => T.mosaicFor(T.Game.S, T.citiesOf(T.Game.S, 0)[0], id)).length) && (await q.locator('.item.mosaic').nth(1).innerText()).includes('Built') && (await q.locator('.item.mosaic').first().innerText()).includes('Grand Mosaic')]);
  await q.locator('.item.mosaic .btn.gold').first().click();
  log.push(['Show marks the place on the map', await q.locator('.sheet').count() === 0 && await q.evaluate(() => T.Render.plan.cells.length > 1)]);
  // The calendar
  await q.locator('.stat.season').click();
  log.push(['calendar lists the seasons', (await q.locator('.sheet').innerText()).includes('Winter') && await q.locator('.item.now').count() === 1]);
  await q.locator('.sheet [aria-label="Close"]').click();
  // Train in the city after moving the first unit off
  await q.evaluate(() => { const S = T.Game.S; const u = T.unitsOf(S, 0)[0]; const r = T.reach(S, u); const k = Object.keys(r)[0]; T.Game.submit({ k: 'move', u: u.id, x: r[k].x, y: r[k].y }); T.UI.refresh(); const c = T.citiesOf(S, 0)[0]; T.UI.onTap(c.x, c.y); });
  await q.waitForTimeout(200);
  await q.screenshot({ path: out + '/citytrain.png' });
  await q.locator('.chip', { hasText: 'Warrior' }).click();
  await q.waitForTimeout(150);
  log.push(['trained a unit', await q.evaluate(() => T.unitsOf(T.Game.S, 0).length === 2)]);
  // The Grand Mosaic, from the first keystone to the win
  await q.evaluate(() => {
    const S = T.Game.S, pl = S.players[0]; pl.stars = 200; pl.laid = undefined;
    T.Feel.prefs.speed = 4;
    T.db.rules.grand.kinds = 1; // the granary will do
    T.UI.onTap(-1, -1); T.UI.refresh();
  });
  const spots = await q.evaluate(() => { const S = T.Game.S, c = T.citiesOf(S, 0)[0]; return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => [c.x + x, c.y + y]); });
  for (const [k, [x, y]] of spots.entries()) {
    await q.evaluate(([x, y]) => { const S = T.Game.S, u = T.unitAt(S, x, y); if (u) { T.tile(S, x, y).u = null; delete S.units[u.id]; } S.players[0].laid = undefined; T.UI.onTap(-1, -1); T.UI.onTap(x, y); }, [x, y]);
    await q.locator('.chip', { hasText: 'Lay a keystone' }).click();
    await q.waitForTimeout(250);
    if (!k) log.push(['the first keystone is announced', (await q.locator('.grandstrip').innerText()).includes('1 of 4 keystones')]);
  }
  await q.waitForTimeout(1200);
  await q.screenshot({ path: out + '/grand.png' });
  log.push(['four of them start the count', (await q.locator('.grandstrip').innerText()).includes('wins in 5 turns')]);
  await q.evaluate(() => { const S = T.Game.S; for (let i = 0; i < 60 && !S.over; i++) T.apply(S, { k: 'end', p: S.cur }); T.Game.tick(); });
  await q.waitForTimeout(500);
  log.push(['it wins the game', (await q.locator('.sheet.over').innerText()).includes('Grand Mosaic stood') && await q.evaluate(() => T.Game.S.over.winner === 0)]);
  await q.waitForTimeout(1500);
  log.push(['the end screen plays the game back', await q.locator('.replay canvas').count() === 1 && /Turn \d/.test(await q.locator('.replay-cap').innerText())]);
  await q.waitForTimeout(500);
  log.push(['victory screen', await q.locator('.sheet.over').count() === 1]);
  await q.screenshot({ path: out + '/victory.png' });
  // The way to a first mosaic: the line at the top, the marks on the map, and the buttons that build it
  await q.evaluate(() => {
    document.querySelectorAll('.sheet').forEach(e => e.remove());
    const S = T.newGame({ size: 14, map: 'continents', seed: 18, players: [{ tribe: 'solmere', kind: 'human' }, { tribe: 'vorn', kind: 'ai' }] });
    T.Feel.setPref('tips', true); T.Game.net = null; T.Game.start(S, [], {}); T.UI.enterGame();
  });
  await q.waitForTimeout(600);
  log.push(['a new game names your first mosaic', /First mosaic: Terraces\s+Next: research Farming/.test(await q.locator('.goal').innerText())]);
  await q.locator('.goal').click();
  log.push(['Show explains it', /Research Farming, then tap the gold tiles/.test(await q.locator('.tip').innerText()) && await q.evaluate(() => T.Render.plan.cells.length === 2)]);
  await q.evaluate(() => { const S = T.Game.S; S.players[0].stars = 60; S.players[0].techs.farming = 1; T.UI.refresh(); });
  log.push(['it moves on with the research', /^Tap the gold tiles/.test(await q.locator('.tip').innerText())]);
  for (const text of ['1 of 2 for Terraces', 'Completes Terraces']) {
    await q.evaluate(() => { const c = T.Render.plan.cells.find(w => !w[3]); T.UI.onTap(c[0], c[1]); });
    await q.locator('.chip', { hasText: text }).click();
    await q.waitForTimeout(300);
  }
  log.push(['following the marks builds it', await q.evaluate(() => !!T.citiesOf(T.Game.S, 0)[0].mosaics.terraces && !T.Render.plan) && await q.locator('.goal').count() === 0]);
  console.log(log.map(l => l.join(': ')).join('\n'));
  console.log('errors', errs);
  await b.close();
  process.exit(errs.length || log.some(l => l[1] !== true) ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
