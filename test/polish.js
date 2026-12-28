// Tips, settings, About, the app's updater, the error guard, and layouts for sideways phones and tablets.
const { chromium } = require('playwright');
const path = require('path');
const out = process.argv[2] || path.join(__dirname, '../dist/test-shots');
const URL = 'file://' + path.join(__dirname, '../dist/index.html');
(async () => {
  const b = await chromium.launch();
  const log = [], errs = [];
  const check = (name, ok, extra) => { log.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra === undefined ? '' : ' ' + JSON.stringify(extra))); };
  const open = async (width, height) => {
    const c = await b.newContext({ viewport: { width, height }, hasTouch: true });
    const p = await c.newPage();
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(URL);
    await p.waitForSelector('#menu');
    return p;
  };
  const start = p => p.evaluate(() => {
    const S = T.newGame({ size: 11, map: 'heartland', seed: 5, players: T.db.tribeIds.slice(0, 3).map((t, i) => ({ tribe: t, kind: i ? 'ai' : 'human' })) });
    T.Game.net = null; T.Game.start(S, [], {}); T.UI.enterGame(); T.Render.fit();
  });
  const inside = (p, sel) => p.evaluate(s => [...document.querySelectorAll(s)].every(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5; }), sel);

  // ---- Phone, upright
  const p = await open(400, 800);
  check('menu: every button is on screen', await inside(p, '#menu .btn, #menu .link'));
  await p.locator('.link', { hasText: 'About' }).click();
  const about = await p.locator('.sheet').innerText();
  check('about: version, licence and credits', /Version \d+\.\d+\.\d+/.test(about) && about.includes('MIT') && about.includes('Lilita One') && about.includes('not affiliated'));
  await p.locator('.sheet [aria-label="Close"]').click();

  await start(p);
  await p.waitForTimeout(300);
  const tip1 = await p.locator('.tip span').first().innerText().catch(() => '');
  check('tips: a hint shows on turn 1', tip1.length > 20, tip1);
  check('next unit: shows how many can act', await p.locator('.badge.count').innerText().catch(() => '') === '1');
  await p.evaluate(() => { const u = T.unitsOf(T.Game.S, 0)[0]; T.UI.onTap(u.x, u.y); });
  await p.waitForTimeout(150);
  const tip2 = await p.locator('.tip span').first().innerText().catch(() => '');
  check('tips: hint follows what is selected', tip2.includes('marker'), tip2);
  await p.screenshot({ path: out + '/polish-tip.png' });
  await p.locator('.tip .link').click();
  await p.waitForTimeout(100);
  check('tips: Hide tips removes them', await p.locator('.tip').count() === 0);
  check('tips: choice is remembered', await p.evaluate(() => JSON.parse(localStorage.getItem('tessarch.feel')).tips === false));

  await p.evaluate(() => T.UI.showSettings());
  await p.selectOption('#set-speed', '4');
  check('settings: speed is saved', await p.evaluate(() => T.Feel.prefs.speed === 4 && JSON.parse(localStorage.getItem('tessarch.feel')).speed === 4));
  await p.locator('.sheet .toggle[aria-label="Tips"]').click();
  await p.locator('.sheet [aria-label="Close"]').click();
  await p.waitForTimeout(100);
  check('settings: turning tips on brings them back', await p.locator('.tip').count() === 1);
  await p.evaluate(() => { T.Feel.setPref('tips', false); T.Game.S.turn = 9; T.UI.refresh(); T.Feel.setPref('tips', true); T.UI.refresh(); });
  check('tips: none after the opening turns', await p.locator('.tip').count() === 0);

  await p.evaluate(() => { setTimeout(() => { throw new Error('test crash'); }, 0); });
  await p.waitForTimeout(200);
  check('error guard: tells the player the game is saved', (await p.locator('.toast').allInnerTexts()).some(t => t.includes('Your game is saved')));
  const crashOnly = errs.length === 1 && errs[0].includes('test crash');
  errs.length = 0;
  check('error guard: no other errors', crashOnly);
  await p.context().close();

  // ---- The app's updater, with a stand-in for the Android side (window.AndroidUpdate)
  const u = await b.newContext({ viewport: { width: 400, height: 800 }, hasTouch: true });
  const app = await u.newPage();
  app.on('pageerror', e => errs.push(e.message));
  await app.addInitScript(() => {
    window.calls = [];
    window.AndroidUpdate = {
      check(manual) { window.calls.push('check:' + manual); setTimeout(() => T.Updates.onChecked(window.nextRelease || null, manual), 30); },
      install() { window.calls.push('install'); setTimeout(() => T.Updates.onProgress(40), 20); },
    };
    window.nextRelease = { version: '9.9.9', notes: 'News\n\n• A new tribe', size: 2202009 };
  });
  await app.goto(URL);
  await app.waitForSelector('#menu');
  await app.locator('.sheet.update').waitFor({ timeout: 3000 });
  const popup = await app.locator('.sheet.update').innerText();
  check('updater: checks when the app opens and shows what is new', popup.includes('9.9.9') && popup.includes('A new tribe') && popup.includes('2.1 MB') && await app.evaluate(() => window.calls[0] === 'check:false'), popup.slice(0, 80));
  await app.screenshot({ path: out + '/polish-update.png' });
  await app.getByRole('button', { name: 'Update', exact: true }).click();
  await app.waitForTimeout(120);
  check('updater: Update starts the download and shows progress', await app.evaluate(() => window.calls.includes('install')) && (await app.locator('.sheet.update').innerText()).includes('Downloading… 40%'));
  await app.evaluate(() => T.Updates.onInstallFailed());
  check('updater: a failed download can be retried', await app.getByRole('button', { name: 'Update', exact: true }).isEnabled());
  await app.evaluate(() => T.Updates.onInstalling());
  check('updater: the popup closes when the installer opens', await app.locator('.sheet.update').count() === 0);
  await app.reload(); await app.waitForSelector('#menu'); await app.waitForTimeout(200);
  check('updater: no second check within six hours', await app.evaluate(() => window.calls.length === 0));
  await app.getByRole('button', { name: 'Settings', exact: true }).click();
  check('updater: settings show the version and the last check', (await app.locator('.sheet').innerText()).includes('Last checked less than an hour ago'));
  await app.evaluate(() => { window.nextRelease = null; });
  await app.getByRole('button', { name: 'Check now', exact: true }).click();
  await app.waitForTimeout(200);
  check('updater: Check now says when there is nothing new', (await app.locator('.toast').allInnerTexts()).some(t => t.includes('latest version')));
  await app.evaluate(() => { window.nextRelease = { version: '9.9.9', notes: '', size: 0 }; });
  await app.getByRole('button', { name: 'Check now', exact: true }).click();
  await app.locator('.sheet.update').waitFor({ timeout: 3000 });
  await app.getByRole('button', { name: "Don't show again", exact: true }).click();
  check("updater: Don't show again turns the check off", await app.evaluate(() => T.Feel.prefs.updates === false) && await app.locator('.sheet.update').count() === 0);
  check('back button: closes a dialog, then has nothing left to do', await app.evaluate(() => { T.UI.showAbout(); const a = window.__back(); return a === true && !document.querySelector('.sheet') && window.__back() === false; }));
  await u.close();
  const web = await open(400, 800);
  await web.getByRole('button', { name: 'Settings', exact: true }).click();
  check('updater: hidden in a browser', !(await web.locator('.sheet').innerText()).includes('Check for updates'));
  await web.locator('.sheet [aria-label="Close"]').click();
  await web.locator('.link', { hasText: 'About' }).click();
  check('about: links to the website, the source and Ko-fi', await web.locator('.sheet a[href="https://ko-fi.com/lionblaze55"]').count() === 1 && await web.locator('.sheet a[href="https://github.com/lionblaze55/tessarch"]').count() === 1);
  await web.context().close();

  // ---- Rewards, which only mods have now, and being wiped out
  const w1 = await open(400, 800);
  await start(w1);
  await w1.evaluate(() => { T.db.rewards = [{ level: 2, repeat: true, options: [{ id: 'hall', name: 'Hall', desc: '+1', effect: { income: 1 } }, { id: 'look', name: 'Look', desc: 'Map', effect: { survey: true } }] }]; const S = T.Game.S, c = T.citiesOf(S, 0)[0]; T.Feel.prefs.speed = 4; c.pop = 1; const t = S.tiles.find(q => q.o === c.id && !q.city && !q.u); t.t = 'field'; t.r = 'fruit'; S.players[0].techs.cultivation = true; T.Game.submit({ k: 'act', x: t.x, y: t.y, id: 'gather' }); });
  await w1.getByRole('button', { name: 'End turn', exact: true }).click();
  check('reward: End turn asks for a waiting reward instead of choosing it', await w1.locator('.sheet.reward').count() === 1 && await w1.evaluate(() => T.Game.S.cur === 0 && T.Game.S.turn === 0));
  await w1.locator('.sheet.reward .btn').nth(1).click();
  check('reward: the choice counts', await w1.evaluate(() => { const c = T.citiesOf(T.Game.S, 0)[0]; return !c.pending.length && !c.income; }));
  await w1.evaluate(() => { const S = T.Game.S, c = T.citiesOf(S, 0)[0]; for (const u of T.unitsOf(S, 0)) { T.tile(S, u.x, u.y).u = null; delete S.units[u.id]; } T.spawn(S, 1, 'giant', c.x, c.y, null, true); });
  await w1.getByRole('button', { name: 'End turn', exact: true }).click();
  await w1.locator('.sheet.fallen').waitFor({ timeout: 8000 });
  const at = await w1.evaluate(() => T.Game.seq); await w1.waitForTimeout(900);
  check('wiped out: says so, and the game waits for an answer', (await w1.textContent('.sheet.fallen')).includes('has fallen') && await w1.evaluate(() => T.Game.seq) === at);
  await w1.screenshot({ path: out + '/polish-fallen.png' });
  await w1.getByRole('button', { name: 'Watch the rest', exact: true }).click();
  await w1.waitForFunction(n => T.Game.seq > n, at, { timeout: 8000 });
  check('wiped out: the rest can be watched', true);
  await w1.evaluate(async () => { await T.Game.leave(); T.UI.hideHud(); await T.UI.showMenu(); });
  check('wiped out: a lost game is not offered under Continue', !(await w1.textContent('#menu')).includes('Continue'));
  await w1.context().close();

  // ---- Phone held sideways
  const l = await open(800, 380);
  check('landscape menu: every button is on screen', await inside(l, '#menu .btn, #menu .link'));
  check('landscape menu: buttons clear of the title', await l.evaluate(() => {
    const t = document.querySelector('.title h1').getBoundingClientRect();
    return [...document.querySelectorAll('#menu .btn')].every(e => { const r = e.getBoundingClientRect(); return r.left >= t.right || r.top >= t.bottom; });
  }));
  await start(l);
  await l.evaluate(() => { const c = T.citiesOf(T.Game.S, 0)[0]; T.UI.onTap(c.x, c.y); T.UI.onTap(c.x, c.y); });
  await l.waitForTimeout(200);
  const cover = await l.evaluate(() => { const r = document.querySelector('#hud .bottom').getBoundingClientRect(); return r.width / innerWidth; });
  check('landscape game: panel leaves most of the map free', cover < 0.5, cover);
  check('landscape game: controls on screen', await inside(l, '#hud .bottombar .btn, #hud .bottombar button, #panel .chip'));
  await l.screenshot({ path: out + '/polish-landscape.png' });
  await l.context().close();

  // ---- Tablet
  const t = await open(1024, 768);
  await start(t);
  await t.evaluate(() => { const u = T.unitsOf(T.Game.S, 0)[0]; T.UI.onTap(u.x, u.y); });
  await t.waitForTimeout(200);
  const w = await t.evaluate(() => document.querySelector('#hud .bottom').getBoundingClientRect().width);
  check('tablet: panel keeps a readable width', w <= 720, w);
  await t.screenshot({ path: out + '/polish-tablet.png' });
  await t.context().close();

  console.log('errors', errs);
  await b.close();
  const ok = !errs.length && log.every(Boolean);
  console.log(ok ? 'ALL PASSED' : 'FAILED');
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
