// Takes the website's screenshots into site/assets/shots/ as WebP, 600 pixels wide.
//   node tools/build.js && node tools/screenshots.js
// The game shots come from a real game: the computer plays every tribe for a while first.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'site', 'assets', 'shots');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 400, height: 800 }, deviceScaleFactor: 2 });
  const wait = ms => page.waitForTimeout(ms);
  const click = name => page.getByRole('button', { name, exact: true }).first().click();
  // Screenshot, scaled to `width` and saved as WebP. The browser does the conversion.
  const save = async (name, png, width) => {
    const url = await page.evaluate(async ([src, w]) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = w; c.height = Math.round(img.height * w / img.width);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/webp', 0.86);
    }, ['data:image/png;base64,' + png.toString('base64'), width]);
    fs.writeFileSync(path.join(OUT, name + '.webp'), Buffer.from(url.split(',')[1], 'base64'));
  };
  const shots = {};
  const shot = async name => { shots[name] = await page.screenshot(); await save(name, shots[name], 600); };

  await page.goto('file://' + path.join(ROOT, 'dist', 'index.html'));
  await page.waitForSelector('#menu');
  await page.evaluate(() => T.Feel.setPref('tips', false));
  await wait(600);
  await shot('title');

  await click('New game');
  await wait(300);
  await page.locator('.tbtn').first().click();
  await wait(400);
  await shot('tribes');
  await page.locator('.sheet [aria-label="Close"]').first().click();
  await page.locator('[aria-label="Back"]').first().click();
  await click('Daily map');
  await wait(500);
  await shot('daily');

  // A game some turns in. Player 0 is ours; the computer has played everyone so far.
  await page.evaluate(() => {
    const S = T.newGame({ size: 14, map: 'continents', seed: 18, mode: 'conquest', players: ['solmere', 'vorn', 'ixara', 'frostmark']
      .map(t => ({ tribe: t, kind: 'ai' })) });
    let memo = {}, last = -1; // up to the summer of the second year
    for (let k = 0; k < 6000 && S.turn < 21; k++) {
      if (S.cur !== last) { memo = {}; last = S.cur; }
      const r = T.apply(S, T.aiNext(S, S.cur, memo));
      if (!r.ok) T.apply(S, { k: 'end', p: S.cur });
    }
    while (S.cur !== 0) T.apply(S, { k: 'end', p: S.cur });
    S.players[0].kind = 'human';
    S.players[0].stars = 14;
    // Lift the clouds around our cities and units, so the shot shows land
    for (const c of T.citiesOf(S, 0)) T.reveal(S, 0, c.x, c.y, 4);
    for (const u of T.unitsOf(S, 0)) T.reveal(S, 0, u.x, u.y, 3);
    T.Game.net = null; T.Game.start(S, [], {}); T.UI.enterGame();
    const c = T.citiesOf(S, 0).sort((a, b) => Object.keys(b.mosaics).length - Object.keys(a.mosaics).length)[0];
    T.Render.centerOn(c.x, c.y);
  });
  await wait(3800); // the turn banner has gone by then
  await shot('game');

  await page.evaluate(() => { const S = T.Game.S, c = T.citiesOf(S, 0)[0]; const u = T.unitAt(S, c.x, c.y);
    // Step the garrison out, so the city can train and the panel shows it
    if (u) { u.moved = false; const to = Object.values(T.reach(S, u))[0]; if (to) T.Game.submit({ k: 'move', u: u.id, x: to.x, y: to.y }); }
    // Send one of its units home for good, so the city has room to train
    const spare = T.unitsOf(S, 0).find(q => q.home === c.id && !(q.x === c.x && q.y === c.y) && q !== u);
    if (spare) { T.tile(S, spare.x, spare.y).u = null; delete S.units[spare.id]; }
    T.UI.refresh(); T.UI.onTap(c.x, c.y);
  });
  await wait(900);
  await page.evaluate(() => { const S = T.Game.S, c = T.citiesOf(S, 0)[0]; if (!document.querySelector('#panel .chip')) T.UI.onTap(c.x, c.y); });
  await wait(500);
  await shot('city');

  await page.locator('.chip', { hasText: 'Mosaics' }).click();
  await wait(500);
  await shot('mosaics');
  await page.locator('.sheet [aria-label="Close"]').first().click();

  await page.evaluate(() => T.UI.showTech());
  await wait(500);
  await shot('tech');
  await page.locator('.sheet [aria-label="Close"]').first().click();

  // A fight: put an enemy next to one of our units and select ours, so the attack marker shows
  await page.evaluate(() => {
    const S = T.Game.S;
    const mine = T.unitsOf(S, 0).find(u => !T.db.units[u.t].naval) || T.unitsOf(S, 0)[0];
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1]]) {
      const t = T.tile(S, mine.x + dx, mine.y + dy);
      if (t && !t.u && !t.city && (t.t === 'field' || t.t === 'forest')) { T.spawn(S, 1, 'swordsman', t.x, t.y, null, true); break; }
    }
    mine.moved = false; mine.attacked = false;
    for (const p of S.players) T.reveal && T.reveal(S, p.id, mine.x, mine.y, 2);
    T.UI.refresh(); T.Render.centerOn(mine.x, mine.y); T.UI.onTap(mine.x, mine.y);
  });
  await wait(600);
  await shot('battle');

  // The same land in winter, with the shallows frozen
  await page.evaluate(() => { const S = T.Game.S; S.turn = 28; T.UI.onTap(-1, -1); T.UI.refresh(); const water = S.tiles.filter(t => t.t === 'shallow' && S.players[0].explored[T.idx(S, t.x, t.y)]); const near = c => water.filter(t => Math.max(Math.abs(t.x - c.x), Math.abs(t.y - c.y)) < 4).length; const c = T.citiesOf(S, 0).sort((a, b) => near(b) - near(a))[0]; T.Render.centerOn(c.x, c.y); });
  await wait(600);
  await shot('winter');

  // A finished Grand Mosaic around our capital
  await page.evaluate(() => {
    const S = T.Game.S, c = T.citiesOf(S, 0).find(q => T.isCapitalOf(S, q)); S.turn = 21; S.players[0].stars = 100;
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = c.x + dx, y = c.y + dy, u = T.unitAt(S, x, y); if (u) { T.tile(S, x, y).u = null; delete S.units[u.id]; }
      S.players[0].laid = undefined; T.apply(S, { k: 'act', p: 0, x, y, id: 'keystone' });
    }
    T.UI.onTap(-1, -1); T.UI.refresh(); T.Render.centerOn(c.x, c.y);
  });
  await wait(1200);
  await shot('grand');

  // The end of the game, played back
  await page.evaluate(() => { const S = T.Game.S; for (let i = 0; i < 80 && !S.over; i++) T.apply(S, { k: 'end', p: S.cur }); T.Game.tick(); });
  await wait(5200);
  await shot('replay');

  // A lesson
  await page.evaluate(() => T.Tutorial.start('mosaics'));
  await wait(900);
  await shot('lesson');
  await page.evaluate(async () => { T.UI.hideHud(); await T.Game.leave(); await T.UI.showMenu(); });
  await page.evaluate(() => document.querySelectorAll('.sheet').forEach(e => e.remove()));

  await page.evaluate(async () => { await T.Game.leave(); T.UI.hideHud(); await T.UI.showMenu(); });
  await click('Map editor');
  await wait(300);
  await click('Create and edit');
  await wait(3800); // the hint about painting has gone by then
  await shot('editor');

  // The wide picture for the README and link previews: four screens side by side
  const card = await page.evaluate(async list => {
    const c = document.createElement('canvas');
    c.width = 1240; c.height = 640;
    const g = c.getContext('2d');
    g.fillStyle = '#0d2a38'; g.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < list.length; i++) {
      const img = new Image();
      img.src = 'data:image/png;base64,' + list[i];
      await img.decode();
      g.drawImage(img, 20 + i * 305, 20, 285, 600);
    }
    return c.toDataURL('image/webp', 0.86);
  }, ['title', 'game', 'mosaics', 'grand'].map(n => shots[n].toString('base64')));
  fs.writeFileSync(path.join(OUT, 'card.webp'), Buffer.from(card.split(',')[1], 'base64'));

  // Site icons, from the app icon
  const icon = fs.readFileSync(path.join(ROOT, 'src/icons/icon-192.png')).toString('base64');
  for (const [file, px] of [['icon.png', 128], ['favicon.png', 48]]) {
    const url = await page.evaluate(async ([src, w]) => {
      const img = new Image(); img.src = src; await img.decode();
      const c = document.createElement('canvas'); c.width = c.height = w;
      c.getContext('2d').drawImage(img, 0, 0, w, w);
      return c.toDataURL('image/png');
    }, ['data:image/png;base64,' + icon, px]);
    fs.writeFileSync(path.join(ROOT, 'site/assets', file), Buffer.from(url.split(',')[1], 'base64'));
  }
  await browser.close();
  console.log('wrote', fs.readdirSync(OUT).join(', '));
})().catch(e => { console.error(e); process.exit(1); });
