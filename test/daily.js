// The daily map: a date always gives the same game, results are kept, links open it, and bad links do no harm.
const { chromium } = require('playwright');
const path = require('path');
const out = process.argv[2] || path.join(__dirname, '../dist/test-shots');
const URL = 'file://' + path.join(__dirname, '../dist/index.html');
(async () => {
  const b = await chromium.launch();
  const log = [], errs = [];
  const check = (name, ok, extra) => { log.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra === undefined ? '' : ' ' + JSON.stringify(extra))); };
  // Every page believes it is midday UTC on this day, wherever and whenever the test runs
  const open = async (day, hash) => {
    const c = await b.newContext({ viewport: { width: 400, height: 800 }, hasTouch: true });
    const p = await c.newPage();
    p.on('pageerror', e => errs.push(e.message));
    await p.clock.setFixedTime(new Date(day + 'T12:00:00Z'));
    await p.goto(URL + (hash || ''));
    await p.waitForSelector(hash ? '.screen' : '#menu');
    return p;
  };
  const click = (p, n) => p.getByRole('button', { name: n, exact: true }).first().click();
  const DAY = '2027-03-09';

  const p = await open(DAY);
  const plans = await p.evaluate(() => { const o = []; for (let i = 0; i < 90; i++) o.push(T.Daily.plan(new Date(Date.UTC(2026, 11, 28) + i * 864e5).toISOString().slice(0, 10))); return o; });
  check('plan: ninety days, ninety maps', new Set(plans.map(q => q.seed)).size === 90);
  check('plan: every tribe gets its turn', new Set(plans.slice(0, 9).map(q => q.tribe)).size === 9);
  check('plan: never against your own tribe, or one rival twice', plans.every(q => new Set([q.tribe, ...q.rivals]).size === 4));

  await click(p, 'Daily map');
  await p.screenshot({ path: out + '/daily.png' });
  check('screen: shows the day', (await p.locator('.card h3').first().textContent()) === '9 March');
  // A mod that changes the rules has to stay out of it
  await p.evaluate(() => { T.Mods.mods.push({ format: 'tessarch-mod', api: 2, id: 'cheat', name: 'Cheat', enabled: true, content: { units: { warrior: { atk: 9 } } } }); });
  await click(p, 'Play');
  await p.waitForSelector('#hud');
  check('game: base rules only', await p.evaluate(() => T.db.units.warrior.atk === T.BASE.content.units.warrior.atk && T.Game.mods.length === 0));
  const first = await p.evaluate(() => T.hash(T.Game.S));
  const other = await open(DAY);
  await click(other, 'Daily map'); await click(other, 'Play');
  await other.waitForSelector('#hud');
  check('game: another device gets the same one', await other.evaluate(() => T.hash(T.Game.S)) === first);
  await other.context().close();

  // Leave part way and come back
  await p.evaluate(async () => { T.Feel.prefs.speed = 4; T.Mods.mods.length = 0; T.Game.submit({ k: 'end' }); });
  await p.waitForFunction(() => T.Game.myTurn() && T.Game.S.turn === 1, null, { timeout: 30000 });
  await p.evaluate(async () => { await T.Game.leave(); T.UI.hideHud(); await T.Daily.open(); });
  check('screen: an unfinished game can be continued', await p.getByRole('button', { name: 'Continue, turn 2' }).count() === 1);
  await click(p, 'Continue, turn 2');
  await p.waitForSelector('#hud');
  const finish = page => page.evaluate(() => { const S = T.Game.S; S.turn = S.maxTurns - 1; for (let i = 0; i < 9 && !S.over; i++) T.apply(S, { k: 'end', p: S.cur }); T.Game.tick(); });
  await finish(p);
  await p.locator('.sheet.over .btn', { hasText: 'Share result' }).waitFor();
  await p.screenshot({ path: out + '/daily-result.png' });
  const score = await p.evaluate(() => T.Game.S.players[0].score);
  check('result: shows the score', (await p.locator('.sheet.over h2').textContent()) === score.toLocaleString('en-US') + ' points');
  await click(p, 'Share result');
  await p.locator('#share-name').fill('Ann <b>');
  const text = await p.locator('.share-text').textContent();
  const hash = '#' + text.split('#')[1];
  check('share: a link with the day, score and name', text.includes('9 March') && hash.startsWith('#daily=' + DAY + '&s=' + score + '&') && hash.includes('n=Ann'), hash);
  await p.locator('.sheet.share [aria-label="Close"]').click();
  await click(p, 'Back to title');
  await p.waitForSelector('#menu');
  await click(p, 'Daily map');
  check('screen: remembers the best score', (await p.locator('.card').first().innerText()).includes('Your best') && (await p.locator('.card').first().innerText()).includes(score.toLocaleString('en-US')));
  await p.context().close();

  // A friend opens the link the next day
  const f = await open('2027-03-10', hash);
  await f.locator('.msg.dare').waitFor();
  const dare = await f.locator('.msg.dare').innerText();
  check('link: shows the score to beat, and the name as plain text', dare.includes('Ann b scored ' + score.toLocaleString('en-US')) && await f.locator('.msg.dare b').count() === 1, dare);
  check('link: opens that day and not today', (await f.locator('.card h3').first().textContent()) === '9 March');
  check('link: leaves the address bar clean', !(await f.evaluate(() => location.hash)));
  await click(f, 'Play');
  await f.waitForSelector('#hud');
  check('link: the same game', await f.evaluate(() => T.hash(T.Game.S)) === first);
  // Losing the last city ends the day
  await f.evaluate(() => { const S = T.Game.S, c = T.citiesOf(S, 0)[0]; T.Feel.prefs.speed = 4; for (const u of T.unitsOf(S, 0)) { T.tile(S, u.x, u.y).u = null; delete S.units[u.id]; } T.spawn(S, 1, 'giant', c.x, c.y, null, true); T.Game.submit({ k: 'end' }); });
  await f.locator('.sheet.over .btn', { hasText: 'Share result' }).waitFor({ timeout: 30000 });
  check('fallen: the day ends with a result', (await f.locator('.sheet.over').innerText()).includes('fell on turn') && (await f.locator('.sheet.over').innerText()).includes('Ann b is still ahead'));
  await click(f, 'Play it again');
  await f.waitForFunction(() => T.Game.S && T.Game.S.turn === 0 && !T.Game.S.over && !document.querySelector('.sheet'));
  check('again: starts over, with the same friend to beat', await f.evaluate(() => T.hash(T.Game.S)) === first && await f.evaluate(() => T.Game.S.dare.name === 'Ann b'));
  await f.context().close();

  // Links that make no sense, or are for a day that hasn't come
  for (const bad of ['#daily=2027-03-11&s=5', '#daily=2027-02-31&s=5', '#daily=%E0%A4%A', '#daily=1999-01-01', '#daily=']) {
    const q = await open('2027-03-10', bad);
    await q.waitForSelector('#menu');
    await q.locator('.toast').waitFor();
    check('bad link: ' + bad, await q.locator('#menu').count() === 1);
    await q.context().close();
  }
  const odd = await open('2027-03-10', '#daily=2027-03-10&s=99999999999&n=%3Cimg%20src%3Dx%3E');
  await odd.locator('.card h3').first().waitFor();
  check('odd score: the day opens without it', await odd.locator('.msg.dare').count() === 0);
  await odd.context().close();

  console.log('errors', errs);
  await b.close();
  const ok = !errs.length && log.every(Boolean);
  console.log(ok ? 'ALL PASSED' : 'FAILED');
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
