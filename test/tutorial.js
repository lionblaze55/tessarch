// The lessons, three ways: by asking for a hint each time and tapping only what it points at, with real taps on
// the screen; by making the mistakes a lesson is there for; and by leaving, skipping and coming back.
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
  const fast = p => p.evaluate(() => { T.Feel.prefs.speed = 4; });
  const ids = await (async () => { const p = await open(400, 800); const l = await p.evaluate(() => T.Lessons.list.map(q => q.id)); await p.context().close(); return l; })();

  // What the coach shows: a lit button, a marked tile in screen pixels, an end screen, or a Hint button to press
  const look = p => p.evaluate(() => {
    const box = document.querySelector('.tutorial-end'); if (box) return { end: box.innerText };
    const coach = document.querySelector('.coach'); if (!coach) return {};
    const text = coach.querySelector('p').textContent, hb = coach.querySelector('.hintbtn'), tile = T.Render.hint;
    if (document.querySelector('.coached')) return { text, css: true };
    if (!tile) return { text, ask: !!hb && !hb.disabled && T.Game.myTurn() };
    const [x, y] = T.Render.clientOf(tile.x, tile.y), hit = document.elementFromPoint(x, y);
    return { text, x, y, free: !!hit && hit.tagName === 'CANVAS' };
  });
  // Follows hints until the lesson ends. Returns the text of the end screen, or null if it got stuck.
  const follow = async (p, label, shots) => {
    let idle = 0, hidden = 0, last = '', n = 0;
    for (let i = 0; i < 700; i++) {
      await p.waitForTimeout(110);
      const q = await look(p);
      if (q.end) { if (shots) await p.screenshot({ path: `${out}/lesson-${label}-end.png` }); return q.end; }
      if (shots && q.text && q.text !== last && ++n < 30) { last = q.text; await p.screenshot({ path: `${out}/lesson-${label}-${String(n).padStart(2, '0')}.png` }); }
      if (q.css) { idle = 0; await p.locator('.coached').first().click({ timeout: 2000 }).catch(() => {}); }
      else if (q.x !== undefined) { if (q.free) { idle = hidden = 0; await p.touchscreen.tap(q.x, q.y); } else if (++hidden > 25) { console.log('  covered:', label, q); return null; } }
      else if (q.ask) { await p.locator('.hintbtn').click({ timeout: 2000 }).catch(() => {}); if (++idle > 40) { console.log('  no hint:', label, q); return null; } }
      else if (++idle > 80) { console.log('  stuck:', label, q); return null; }
    }
    return null;
  };

  // ---- A new player, phone upright: every lesson in order
  const p = await open(400, 800);
  check('title: no slogan about unlocking', !/unlocked/i.test(await p.textContent('.title')));
  check('title: a new player is offered the tutorial first', await p.locator('#menu .btn').first().textContent() === 'Play the tutorial');
  await fast(p);
  await click(p, 'Play the tutorial');
  await p.waitForSelector('.coach');
  check('the first goal is pointed at without asking', await p.evaluate(() => !!T.Render.hint && /This is your city/.test(document.querySelector('.coach p').textContent)));
  for (const [i, id] of ids.entries()) {
    const end = await follow(p, id, true);
    check(`${id}: hints lead to the end`, !!end, await p.evaluate(() => T.Game.S.turn + 1));
    if (!end) { await p.screenshot({ path: `${out}/lesson-${id}-stuck.png` }); break; }
    if (i < ids.length - 1) {
      check(`${id}: hints earn the bonus`, await p.evaluate(k => T.Feel.prefs.lessons[k] === 2, id));
      await p.locator('.tutorial-end .btn.gold').click();
      await p.waitForFunction(k => T.Game.S && T.Game.S.tutorial && T.Game.S.tutorial.id === k, ids[i + 1]);
    }
  }
  await click(p, 'Keep playing');
  check('match: goes on as a normal game', await p.evaluate(() => !T.Game.S.tutorial && T.Game.S.seasons && !T.Game.S.over && T.Game.scripted(T.Game.S) === null) && await p.locator('.coach').count() === 0);
  await click(p, 'End turn');
  await p.waitForFunction(() => T.Game.myTurn(), null, { timeout: 20000 });
  await p.evaluate(() => T.Game.autosave());
  await p.reload(); await p.waitForSelector('#menu');
  const menu = await p.textContent('#menu');
  check('title: not offered again, and the match is there to continue', !/Tutorial|tutorial/.test(menu) && menu.includes('Continue: Solmere'));
  await click(p, 'How to play'); await click(p, 'Practise in short lessons'); await p.waitForSelector('.lessons'); // it opens once the saved games have loaded
  check('guide: leads to the list, with everything ticked', await p.locator('.lesson').count() === ids.length && (await p.locator('.lesson .mark').allTextContents()).every(Boolean));
  await p.screenshot({ path: out + '/lessons.png' });
  await p.context().close();

  // ---- Mistakes
  const m = await open(400, 800);
  await fast(m);
  const begin = async id => { await m.evaluate(k => T.Tutorial.start(k), id); await m.waitForSelector('.coach'); };
  const act = a => m.evaluate(q => { const S = T.Game.S; if (q.u) q.u = T.unitAt(S, ...q.u).id; T.Game.submit(q); T.UI.refresh(); }, a);
  const says = () => m.textContent('.coach p');
  const endTurn = async () => { await m.evaluate(() => T.Game.submit({ k: 'end' })); await m.waitForFunction(() => T.Game.S.over || T.Game.myTurn(), null, { timeout: 20000 }); await m.waitForTimeout(80); };
  const ended = async () => { await m.waitForSelector('.tutorial-end', { timeout: 8000 }); return m.textContent('.tutorial-end'); };

  await begin('move');
  await act({ k: 'move', u: [1, 2], x: 2, y: 2 });
  check('move: says why the rider stopped in the woods', /Woods stop a unit/.test(await says()));

  await begin('grow');
  for (const [x, y] of [[4, 2], [2, 3]]) await act({ k: 'act', x, y, id: 'farm' });
  await act({ k: 'act', x: 3, y: 2, id: 'gather' });
  check('grow: two farms still reach level 3, with nothing left for a warrior', await m.evaluate(() => T.citiesOf(T.Game.S, 0)[0].level === 3 && T.Game.S.players[0].stars === 1));
  check('grow: a later warrior finishes it without the bonus', /done/.test(await follow(m, 'grow')) && await m.evaluate(() => T.Feel.prefs.lessons.grow === 1));

  await begin('mosaics');
  await act({ k: 'act', x: 2, y: 3, id: 'farm' });
  check('mosaics: one farm', /second has to face it/.test(await says()));
  await act({ k: 'act', x: 4, y: 3, id: 'farm' });
  check('mosaics: a farm in the wrong place is explained', /do not face each other/.test(await says()));
  check('mosaics: it can still be finished', /done/.test(await follow(m, 'mosaics')));
  await begin('mosaics');
  await m.evaluate(() => { T.Game.S.players[0].stars = 40; });
  for (const [x, y, id] of [[2, 3, 'farm'], [4, 5, 'farm'], [2, 4, 'road'], [4, 4, 'road']]) await act({ k: 'act', x, y, id });
  check('mosaics: the raider comes when both stand', /raider/i.test(await says()) && await m.evaluate(() => T.unitsOf(T.Game.S, 1).length === 1));
  // Send the guards away and let him through
  await m.evaluate(() => { const S = T.Game.S; for (const u of T.unitsOf(S, 0)) { T.tile(S, u.x, u.y).u = null; delete S.units[u.id]; } });
  for (let i = 0; i < 7 && !await m.locator('.tutorial-end').count(); i++) { if (await m.evaluate(() => !!T.Game.S.tutorial.closed)) break; await endTurn(); await m.waitForTimeout(150); }
  check('mosaics: an unguarded farm is lost, and it says so', /raider wrecked a farm/.test(await ended()));
  await click(m, 'Try again');
  check('a lost lesson can be tried again', await m.evaluate(() => T.Game.S.turn === 0 && !T.Game.S.tutorial.closed) && await m.locator('.coach').count() === 1);

  await begin('fight');
  await act({ k: 'move', u: [3, 3], x: 4, y: 3 });
  await act({ k: 'attack', u: [4, 3], v: await m.evaluate(() => T.unitsOf(T.Game.S, 1)[0].id) });
  check('fight: going in first costs health, and it says what would not have', /hit back for 5/.test(await says()));

  await begin('tech');
  await m.evaluate(() => T.Game.submit({ k: 'tech', id: 'hunting' }));
  check('tech: the wrong technology gets a nudge', /Hunting is useful/.test(await says()));
  check('tech: it can still be finished', /done/.test(await follow(m, 'tech')));

  await begin('seasons');
  for (let i = 0; i < 6; i++) await endTurn();
  check('seasons: dawdling until spring is not the end', await m.evaluate(() => T.season(T.Game.S).id === 'spring') && await m.locator('.coach').count() === 1);

  await begin('match');
  await m.evaluate(() => { const S = T.Game.S; S.over = { winner: 1, reason: 'conquest' }; T.UI.refresh(); T.Game.tick(); });
  check('match: losing it offers another go', /Karrow took your last city/.test(await ended()) && await m.locator('.sheet.over').count() === 0);

  await begin('grand');
  await m.evaluate(() => { const S = T.Game.S; for (const u of T.unitsOf(S, 0)) { T.tile(S, u.x, u.y).u = null; delete S.units[u.id]; } S.players[0].stars = 90; });
  await act({ k: 'act', x: 2, y: 4, id: 'keystone' });
  for (let i = 0; i < 12 && !await m.evaluate(() => !!T.Game.S.tutorial.closed); i++) { await endTurn(); await m.waitForTimeout(150); }
  check('grand: a fallen keystone ends the lesson, with the reason', /pulled down a keystone/.test(await ended()));
  await click(m, 'All lessons'); await m.waitForSelector('.lessons');
  check('the list shows how far you are', await m.locator('.lesson.next').count() === 1 && await m.locator('.lesson').count() === ids.length);
  await m.context().close();

  // ---- Someone who knows the game
  const v = await open(400, 800);
  await click(v, 'New game');
  check('veteran: New game goes straight to setup', await v.getByRole('button', { name: 'Start game', exact: true }).count() === 1);
  await click(v, 'Start game');
  await v.waitForSelector('#hud');
  check('veteran: no coach', await v.locator('.coach').count() === 0);
  await v.reload(); await v.waitForSelector('#menu');
  check('veteran: no longer offered', !/utorial/.test(await v.textContent('#menu')));
  await v.context().close();

  // ---- Leaving, coming back, and skipping
  const s = await open(400, 800);
  await fast(s);
  await click(s, 'Play the tutorial');
  await s.waitForSelector('.coach');
  await follow(s, 'leave');
  await click(s, 'All lessons');
  await s.locator('.lesson').nth(1).click();
  await s.waitForSelector('.coach');
  await s.locator('.coach [aria-label="Leave the lesson"]').click();
  check('leave: asks first, and the coach stays out of it', (await s.textContent('.sheet')).includes('Leave this lesson?') && await s.locator('.coach').count() === 0);
  await click(s, 'Go back to it');
  check('leave: can change your mind', await s.locator('.coach').count() === 1);
  await s.locator('.coach [aria-label="Leave the lesson"]').click();
  await click(s, 'Back to title'); await s.waitForSelector('#menu');
  check('part way: the title says how far you are, and lessons are not saved games', /Tutorial: 1 of 8 done/.test(await s.textContent('#menu')) && !/Continue/.test(await s.textContent('#menu')));
  await s.locator('#menu .btn').first().click();
  await s.locator('.lesson').nth(7).click();
  await s.waitForSelector('.coach');
  await s.evaluate(() => T.Game.autosave());
  await s.reload(); await s.waitForSelector('#menu');
  await click(s, 'Continue: Your first match');
  await s.waitForSelector('.coach');
  check('match: can be saved and continued', await s.locator('.coach .goals li').count() === 5);
  await s.locator('.coach [aria-label="Leave the lesson"]').click();
  await click(s, 'Skip the tutorial and start a new game');
  await s.getByRole('button', { name: 'Start game', exact: true }).waitFor({ timeout: 5000 });
  check('skip: goes to a new game', true);
  await s.evaluate(() => T.Tutorial.offer(true) === null).then(ok => check('skip: not offered again', ok));
  // A tutorial saved by 2.1.0 or older has steps instead of lessons. It opens as a normal game.
  await s.evaluate(async () => { const S = T.newGame({ size: 11, map: 'continents', seed: 3, players: [{ tribe: 'solmere', kind: 'human' }, { tribe: 'karrow', kind: 'ai' }] }); S.tutorial = { step: 4 }; S.seasons = false; T.Game.start(S, [], {}); T.UI.enterGame(); });
  check('an old saved tutorial opens as a game', await s.evaluate(() => !T.Game.S.tutorial && T.Game.S.seasons === true) && await s.locator('.coach').count() === 0);
  await s.evaluate(async () => { await T.Game.leave(); T.UI.hideHud(); await T.UI.showMenu(); T.UI.showNewGame(); });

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

  // ---- Sideways phone, tablet and a small phone
  await Promise.all([[800, 380, 'landscape'], [1024, 768, 'tablet'], [360, 640, 'small']].map(async ([w, hh, n]) => {
    const l = await open(w, hh);
    await fast(l);
    const bad = [];
    for (const id of ids) { await l.evaluate(k => T.Tutorial.start(k), id); await l.waitForSelector('.coach'); await l.waitForTimeout(150); await l.screenshot({ path: `${out}/lesson-${n}-${id}.png` }); if (!await follow(l, n + '-' + id)) { bad.push(id); await l.screenshot({ path: `${out}/lesson-${n}-${id}-stuck.png` }); } }
    check(n + ': every lesson can be finished', !bad.length, bad);
    await l.context().close();
  }));

  console.log('errors', errs);
  await b.close();
  const ok = !errs.length && log.every(Boolean);
  console.log(ok ? 'ALL PASSED' : 'FAILED');
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
