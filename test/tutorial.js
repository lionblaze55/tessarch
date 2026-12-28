// Plays the tutorial the way a new player would: only by tapping what the coach points at, with real
// taps on the screen. So it fails if the coach ever points at nothing, or at something out of reach.
const { chromium } = require('playwright');
const path = require('path');
const out = process.argv[2] || path.join(__dirname, '../dist/test-shots');
const URL = 'file://' + path.join(__dirname, '../dist/index.html');
(async () => {
  const b = await chromium.launch();
  const log = [], errs = [];
  const check = (name, ok, extra) => { log.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra === undefined ? '' : ' ' + JSON.stringify(extra))); };
  const open = async (width, height) => {
    const c = await b.newContext({ viewport: { width, height }, hasTouch: true });
    const p = await c.newPage();
    p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(URL);
    await p.waitForSelector('#menu');
    return p;
  };
  const click = (p, n) => p.getByRole('button', { name: n, exact: true }).first().click();
  // Where the coach points: a lit button, or a map tile in screen pixels
  const pointer = p => p.evaluate(() => {
    const text = (document.querySelector('.coach p') || {}).textContent, step = (document.querySelector('.coach-top span') || {}).textContent;
    if (document.querySelector('.tutorial-end')) return { end: true };
    if (!text) return {};
    if (document.querySelector('.coached')) return { text, step, css: '.coached' };
    const q = T.Render.hint; if (!q) return { text, step };
    const cam = T.Render.cam, cv = document.querySelector('#map canvas').getBoundingClientRect();
    const x = cv.left + cv.width / 2 + ((q.x - q.y) * 48 - cam.x) * cam.z, y = cv.top + cv.height / 2 + ((q.x + q.y) * 28 - cam.y) * cam.z;
    const hit = document.elementFromPoint(x, y);
    return { text, step, x, y, tile: [q.x, q.y], free: !!hit && hit.tagName === 'CANVAS' };
  });

  const play = async (p, label, shots) => {
    const seen = []; let taps = 0, stuck = 0, hidden = 0, last = '';
    for (let i = 0; i < 160; i++) {
      await p.waitForTimeout(260);
      const q = await pointer(p);
      if (q.end) { check(label + ': finishes', true, { taps, turns: await p.evaluate(() => T.Game.S.turn + 1) }); break; }
      if (!q.css && q.x === undefined) { if (++stuck > 30) { check(label + ': coach has something to point at', false, q); return; } continue; }
      stuck = 0;
      if (q.text !== last) { last = q.text; seen.push(q.text); if (shots) await p.screenshot({ path: `${out}/tutorial-${label}-${String(seen.length).padStart(2, '0')}.png` }); }
      if (q.css) await p.locator(q.css).first().click({ timeout: 3000 }).catch(() => {});
      else { if (!q.free) { hidden++; if (hidden > 6) { check(label + ': the marked tile can be tapped', false, q); return; } } else await p.touchscreen.tap(q.x, q.y); }
      taps++;
      if (i === 159) check(label + ': finishes', false, q);
    }
    check(label + ': no marked tile was covered', hidden === 0, hidden);
    return seen;
  };

  // ---- A new player, phone upright
  const p = await open(400, 800);
  check('title: no slogan about unlocking', !/unlocked/i.test(await p.textContent('.title')));
  check('title: a new player is offered the tutorial first', await p.locator('#menu .btn').first().textContent() === 'Play the tutorial');
  await click(p, 'Play the tutorial');
  const seen = await play(p, 'phone', true);
  check('every lesson comes up', !!seen && ['Granary', 'train a second', 'Claim village', 'Tap Research', 'attack'].every(w => seen.some(t => t.includes(w))));
  if (seen) console.log(seen.map((t, i) => `   ${i + 1}. ${t}`).join('\n'));
  await p.screenshot({ path: out + '/tutorial-end.png' });
  await click(p, 'Keep playing');
  check('mosaic: the lesson builds one', await p.evaluate(() => !!T.citiesOf(T.Game.S, 0)[0].mosaics.granary), await p.evaluate(() => { const c = T.citiesOf(T.Game.S, 0)[0]; return [c.mosaics, c.earned, T.Game.S.tiles.filter(t => t.b).map(t => [t.x, t.y, t.b])]; }));
  check('after: the game goes on as a normal one', await p.evaluate(() => !T.Game.S.tutorial && T.Game.S.seasons && !T.Game.S.over && T.Game.scripted(T.Game.S) === null) && await p.locator('.coach').count() === 0);
  const foe = await p.evaluate(() => T.citiesOf(T.Game.S, 1).length + T.unitsOf(T.Game.S, 1).length);
  await click(p, 'End turn');
  await p.waitForFunction(() => T.Game.myTurn(), null, { timeout: 20000 });
  check('after: the rival plays its turns', await p.evaluate(() => T.citiesOf(T.Game.S, 1).length + T.unitsOf(T.Game.S, 1).length) > foe);
  await p.reload(); await p.waitForSelector('#menu');
  check('title: not offered again', !(await p.textContent('#menu')).includes('Play the tutorial'));
  await click(p, 'How to play');
  check('guide: can be played again', await p.getByRole('button', { name: 'Play the tutorial' }).count() === 1);
  await p.context().close();

  // ---- Someone who knows the game
  const v = await open(400, 800);
  await click(v, 'New game');
  check('veteran: New game goes straight to setup', await v.getByRole('button', { name: 'Start game', exact: true }).count() === 1);
  await click(v, 'Start game');
  await v.waitForSelector('#hud');
  check('veteran: no coach', await v.locator('.coach').count() === 0);
  await v.reload(); await v.waitForSelector('#menu');
  check('veteran: no longer offered', !(await v.textContent('#menu')).includes('Play the tutorial'));
  await v.context().close();

  // ---- Skipping part way, wandering off, and resuming
  const s = await open(400, 800);
  await click(s, 'Play the tutorial');
  await click(s, 'Next');
  await s.waitForTimeout(400);
  await s.evaluate(() => T.Game.autosave());
  await s.reload(); await s.waitForSelector('#menu');
  await click(s, 'Continue: Tutorial');
  await s.waitForSelector('.coach');
  check('resume: picks up at the same step', (await s.textContent('.coach-top span')).includes('2 of'));
  // Ending turns without doing anything must not leave the coach with nothing to say
  for (let i = 0; i < 3; i++) { await click(s, 'End turn'); await s.waitForFunction(() => T.Game.myTurn(), null, { timeout: 8000 }); await s.waitForTimeout(200); }
  const q = await pointer(s);
  check('wandering off: the coach still points at the next thing', q.css || q.tile, q);
  await click(s, 'Skip tutorial');
  check('skip: asks what to do instead', (await s.textContent('.sheet')).includes('Keep playing this map'));
  check('skip: the coach stays out of the dialog', await s.locator('.coach').count() === 0);
  await click(s, 'Go back to the tutorial');
  check('skip: can change your mind', await s.locator('.coach').count() === 1);
  await click(s, 'Skip tutorial'); await click(s, 'Start a new game');
  await s.getByRole('button', { name: 'Start game', exact: true }).waitFor({ timeout: 5000 });
  check('skip: goes to a new game', true);

  // ---- The tribe picker
  await s.locator('.tbtn').first().click();
  const all = await s.evaluate(() => T.db.tribeIds.map(id => T.db.tribes[id].name));
  let good = 0;
  for (const name of all) {
    await s.locator('.tribe', { hasText: name }).click();
    const t = await s.textContent('.tribe-about');
    if (t.includes('Starts with') && t.includes('First level') && t.length > 260) good++;
  }
  check('tribes: each one is described', good === all.length, good);
  await s.locator('.tribe', { hasText: 'Naiori' }).click();
  await s.waitForTimeout(400);
  await s.screenshot({ path: out + '/tribe-picker.png' });
  await click(s, 'Choose Naiori');
  check('tribes: the chosen one is set', (await s.locator('.seat .who b').first().textContent()) === 'Naiori');
  await s.context().close();

  // ---- Sideways phone and tablet
  for (const [w, hh, n] of [[800, 380, 'landscape'], [1024, 768, 'tablet'], [360, 640, 'small']]) {
    const l = await open(w, hh);
    await click(l, 'Play the tutorial');
    await play(l, n, true);
    await l.context().close();
  }

  console.log('errors', errs);
  await b.close();
  const ok = !errs.length && log.every(Boolean);
  console.log(ok ? 'ALL PASSED' : 'FAILED');
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
