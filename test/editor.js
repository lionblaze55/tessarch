// Map editor at phone size: create, paint by dragging, undo, symmetry, fill, pinch, check,
// play the map, file round trip, and a map shipped in a mod.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const out = process.argv[2] || require('path').join(__dirname, '../dist/test-shots'); fs.mkdirSync(out, { recursive: true });
const results = [];
const ok = (n, c, x) => results.push([c ? 'PASS' : 'FAIL', n, x === undefined ? '' : JSON.stringify(x)]);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 400, height: 800 }, deviceScaleFactor: 2, hasTouch: true, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errs.push(m.text()); });
  await p.goto('file://' + path.join(__dirname, '../dist/index.html'));
  await p.waitForSelector('#menu');
  const click = n => p.getByRole('button', { name: n, exact: true }).first().click();
  const shot = async n => { await p.waitForTimeout(250); await p.screenshot({ path: `${out}/${n}.png` }); };
  // Screen position of a tile
  const at = (x, y) => p.evaluate(([x2, y2]) => { const r = document.querySelector('#map canvas').getBoundingClientRect(); const c = T.Render.clientOf(x2, y2); return [r.left + c[0], r.top + c[1]]; }, [x, y]);
  const map = () => p.evaluate(() => { const m = T.Render.S; return { tiles: m.tiles.map(t => [t.t, t.r, !!t.village, t.k || '']), starts: Object.values(m.cities).map(c => [c.x, c.y]) }; });

  await click('Map editor');
  await p.waitForSelector('#nm-size');
  await p.fill('#nm-name', 'Twin Isles');
  await p.selectOption('#nm-size', '14');
  await p.selectOption('#nm-from', 'ocean');
  await click('Create and edit');
  await p.waitForSelector('#editor');
  await shot('01-blank');
  ok('editor opens on a blank ocean', await p.evaluate(() => T.Render.S.tiles.every(t => t.t === 'ocean' || t.t === 'shallow')));

  // Paint land with a drag, brush 2
  await p.getByRole('tab', { name: 'Terrain' }).click();
  await p.locator('.ed-palette .chip', { hasText: 'Field' }).click();
  await p.getByRole('button', { name: 'Brush size 2' }).click();
  let [x0, y0] = await at(3, 7), [x1, y1] = await at(10, 7);
  await p.mouse.move(x0, y0); await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(x0 + (x1 - x0) * i / 12, y0 + (y1 - y0) * i / 12);
  await p.mouse.up();
  await p.waitForTimeout(150);
  const afterPaint = await map();
  const landN = afterPaint.tiles.filter(t => t[0] === 'field').length;
  ok('a drag paints a continuous strip of land', landN >= 20, landN);
  ok('automatic coastline adds shallows', afterPaint.tiles.filter(t => t[0] === 'shallow').length > 10);
  await shot('02-painted');

  // Undo and redo
  await p.getByRole('button', { name: 'Undo' }).click();
  ok('undo restores the ocean', (await map()).tiles.every(t => t[0] !== 'field'));
  await p.getByRole('button', { name: 'Redo' }).click();
  ok('redo brings the land back', (await map()).tiles.filter(t => t[0] === 'field').length === landN);

  // Forest and mountains with brush 1
  await p.getByRole('button', { name: 'Brush size 1' }).click();
  await p.locator('.ed-palette .chip', { hasText: 'Forest' }).click();
  [x0, y0] = await at(5, 6); await p.mouse.click(x0, y0);
  await p.locator('.ed-palette .chip', { hasText: 'Mountain' }).click();
  [x0, y0] = await at(8, 8); await p.mouse.click(x0, y0);

  // Four-way symmetric start positions: one tap places four
  for (let i = 0; i < 4; i++) { const t = await p.locator('.ed-sym').getAttribute('aria-label'); if (t.includes('Four')) break; await p.locator('.ed-sym').click(); }
  await p.getByRole('tab', { name: 'Places' }).click();
  await p.locator('.ed-palette .chip', { hasText: 'Start position' }).click();
  [x0, y0] = await at(4, 7); await p.mouse.click(x0, y0);
  await p.waitForTimeout(100);
  const st = (await map()).starts;
  ok('four-way symmetry places mirrored starts', st.length === 4, st);
  await p.locator('.ed-palette .chip', { hasText: 'Village' }).click();
  [x0, y0] = await at(7, 7); await p.mouse.click(x0, y0);
  for (let i = 0; i < 4; i++) { const t = await p.locator('.ed-sym').getAttribute('aria-label'); if (t.includes('No symmetry')) break; await p.locator('.ed-sym').click(); }

  // Climate fill over the island
  await p.getByRole('tab', { name: 'Climate' }).click();
  await p.locator('.ed-palette .chip', { hasText: 'Ixara' }).click();
  await click('Fill');
  [x0, y0] = await at(6, 7); await p.mouse.click(x0, y0);
  const kN = (await map()).tiles.filter(t => t[3] === 'ixara').length;
  ok('climate fill covers the island in one tap', kN >= 20, kN);
  await shot('03-climate');

  // Two-finger pinch zooms and does not paint
  const before = JSON.stringify(await map());
  const z0 = await p.evaluate(() => T.Render.cam.z);
  const cdp = await ctx.newCDPSession(p);
  const tp = (pts) => pts.map(([x, y], id) => ({ x, y, id }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp([[180, 380]]) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp([[180, 380], [220, 420]]) });
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp([[180 - i * 10, 380 - i * 10], [220 + i * 10, 420 + i * 10]]) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(150);
  const z1 = await p.evaluate(() => T.Render.cam.z);
  ok('pinch zooms in', z1 > z0 * 1.3, [z0, z1]);
  ok('a pinch leaves the map unpainted', JSON.stringify(await map()) === before);

  // Move mode: one finger pans
  await p.getByRole('button', { name: 'Move', exact: true }).click();
  const c0 = await p.evaluate(() => ({ ...T.Render.cam }));
  await p.mouse.move(200, 400); await p.mouse.down(); await p.mouse.move(120, 360, { steps: 6 }); await p.mouse.up();
  const c1 = await p.evaluate(() => ({ ...T.Render.cam }));
  ok('move mode pans with one finger', Math.abs(c1.x - c0.x) > 20 && JSON.stringify(await map()) === before);
  await p.evaluate(() => T.Render.fit());

  // Options and check
  await p.getByRole('button', { name: 'Map options' }).first().click();
  await p.waitForSelector('#ed-name');
  await shot('04-options');
  await click('Check map');
  await p.waitForTimeout(200);
  const checkText = await p.locator('.sheet').last().textContent();
  ok('map check passes', /Ready to play/.test(checkText), checkText.slice(0, 160));
  await shot('05-check');
  await click('Play this map');
  await p.waitForSelector('#set-map');
  const sel = await p.evaluate(() => [document.querySelector('#set-map').value, document.querySelectorAll('.seat').length, !document.querySelector('#set-size')]);
  ok('New game opens on the map with seats to fit', sel[0].startsWith('custom:') && sel[1] === 4 && sel[2], sel);
  await shot('06-newgame');
  await click('Start game');
  await p.waitForSelector('#hud');
  await p.waitForTimeout(2200);
  const g = await p.evaluate(() => { const S = T.Game.S; return { caps: T.citiesOf(S, 0).concat(T.citiesOf(S, 1), T.citiesOf(S, 2), T.citiesOf(S, 3)).map(c => [c.x, c.y]), size: S.size, k: S.tiles.filter(t => t.k === 'ixara').length, villages: S.tiles.filter(t => t.village).length }; });
  ok('the game starts on the hand-made map', g.size === 14 && g.caps.every(c => st.some(q => q[0] === c[0] && q[1] === c[1])) && g.k >= 20, g);
  await p.evaluate(() => { const S = T.Game.S; S.players[0].explored.fill(1); T.Render.fit(); T.Render.touch(); });
  await shot('07-ingame');
  // Back to the map list through the game menu
  await p.getByRole('button', { name: 'Game menu' }).click();
  await click('Save and quit to title');
  await p.waitForSelector('#menu');
  await click('Map editor');
  await p.waitForSelector('.ed-item');
  await shot('08-list');

  // File round trip
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('.ed-item').first().getByRole('button', { name: 'File' }).click()]);
  const file = path.join(out, 'map.json'); await dl.saveAs(file);
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), click('Open map file')]);
  await fc.setFiles(file);
  await p.waitForSelector('#editor');
  const imported = await map();
  ok('a saved map file opens as a new map', imported.starts.length === 4 && imported.tiles.filter(t => t[3] === 'ixara').length === kN);
  await p.getByRole('button', { name: 'Back to maps' }).click();
  await p.waitForSelector('.ed-item');
  ok('both maps are listed', await p.locator('.ed-item').count() === 2);

  // A map shipped in a mod shows up in New game
  const modOk = await p.evaluate(async (fileText) => {
    const m = JSON.parse(fileText);
    const bad = T.Mods.validateMod({ format: 'tessarch-mod', id: 'badmap', name: 'Bad', content: { layouts: { broken: { size: 9, tiles: [], starts: [] } } } });
    const r = await T.Mods.installMod({ format: 'tessarch-mod', id: 'isles', name: 'Isles pack', content: { layouts: { twin: Object.assign({}, m, { name: 'Twin Isles (mod)' }) } } });
    await T.Mods.applyAll();
    return { bad: bad.errors, ok: r.ok, choices: T.Editor.choices().map(c => c.value) };
  }, fs.readFileSync(file, 'utf8'));
  ok('a broken mod map is refused', modOk.bad.length === 1, modOk.bad);
  ok('a mod map is offered in New game', modOk.ok && modOk.choices.includes('modmap:twin'), modOk.choices);

  ok('no page errors', errs.length === 0, errs.slice(0, 5));
  for (const r of results) console.log(r.join(' '));
  console.log(results.some(r => r[0] === 'FAIL') ? 'SOME FAILED' : 'ALL PASSED');
  await b.close();
  process.exit(results.some(r => r[0] === 'FAIL') ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
