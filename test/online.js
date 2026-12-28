// Online room codes: a host opens a room, a guest follows the shared link, they play, and the
// guest comes back after a reload. test/signaling.js stands in for the public PeerJS server.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const PORT = 9017;
const GAME = 'file://' + path.join(__dirname, '../dist/index.html') + '?sig=127.0.0.1:' + PORT;
const out = process.argv[2] || path.join(__dirname, '../dist/test-shots');
(async () => {
  const sig = spawn(process.execPath, [path.join(__dirname, 'signaling.js'), PORT], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 600));
  const b = await chromium.launch();
  const log = [], errs = [];
  const check = (name, ok, extra) => { log.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra === undefined ? '' : ' ' + JSON.stringify(extra))); };
  const open = async hash => {
    const c = await b.newContext({ viewport: { width: 400, height: 800 } });
    const p = await c.newPage();
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(GAME + (hash || ''));
    await p.waitForSelector('#app .screen, #menu');
    return p;
  };
  const click = (p, n) => p.getByRole('button', { name: n, exact: true }).first().click();
  const hash = p => p.evaluate(() => T.hash(T.Game.S));
  const same = async (a, c) => { for (let t = 0; t < 30; t++) { if (await hash(a) === await hash(c)) return true; await a.waitForTimeout(300); } return false; };
  try {
    const host = await open();
    await click(host, 'Multiplayer'); await click(host, 'Host');
    await host.waitForSelector('.bigcode + p + .stack .code', { timeout: 8000 });
    const code = await host.textContent('.bigcode');
    const link = await host.textContent('.bigcode + p + .stack .code');
    check('host: a five-character room code', /^[A-Z2-9]{5}$/.test(code), code);
    check('host: the link opens the web game in this room', link === 'https://lionblaze55.github.io/tessarch/play/#room=' + code, link);
    check('host: the link has a QR code', await host.locator('img[alt="QR code for the room link"]').count() === 1);
    await host.screenshot({ path: out + '/online-host.png' });

    // The same code can't be opened twice
    const taken = await host.evaluate(c => T.Net.onlineJoin(c, 'host', () => {}).then(() => 'opened', e => e.message), code);
    check('a room code in use is refused', taken === 'ID-TAKEN', taken);

    // The guest follows the link (here: the same game file with the link's #room= part)
    const guest = await open('#room=' + code.toLowerCase());
    check('link: lands on the Join screen with the code filled in', await guest.inputValue('#room-code') === code);
    check('link: the address is cleaned up', await guest.evaluate(() => location.hash === ''));
    await guest.fill('#join-name', 'Bo');
    await guest.screenshot({ path: out + '/online-join.png' });
    await click(guest, 'Join room');
    await host.getByText('1 player connected.').waitFor({ timeout: 20000 });
    check('guest joined with the code', true);
    // Someone on another version is told so, and doesn't take a seat
    {
      const old = await open('#room=' + code);
      await old.evaluate(() => { T.VERSION = '1.3.1'; });
      await click(old, 'Join room');
      await old.locator('.msg.err').waitFor({ timeout: 15000 });
      check('another version: refused with a reason', (await old.locator('.msg.err').textContent()).includes('same version'), await old.locator('.msg.err').textContent());
      await old.context().close();
    }
    await click(host, 'Start game');
    await guest.waitForSelector('#hud', { timeout: 20000 });
    check('guest got the game', await same(host, guest));
    await host.evaluate(() => T.Game.submit({ k: 'end' }));
    await host.waitForTimeout(800);
    check('in step after a turn', await same(host, guest));

    // A mod can add city rewards, and a guest chooses their own. The same city is set up in both copies of the game.
    const gs = await guest.evaluate(() => T.Game.net.seat);
    await guest.waitForFunction(() => T.Game.myTurn(), null, { timeout: 20000 });
    for (const p of [host, guest]) await p.evaluate(s => { T.db.rewards = [{ level: 2, repeat: true, options: [{ id: 'hall', name: 'Hall', desc: '+1', effect: { income: 1 } }, { id: 'look', name: 'Look', desc: 'Map', effect: { survey: true } }] }]; const S = T.Game.S, c = T.citiesOf(S, s)[0]; c.pop = c.level; const t = S.tiles.find(q => q.o === c.id && !q.city && !q.u && !q.b); t.t = 'field'; t.r = 'fruit'; S.players[s].techs.cultivation = true; S.players[s].stars = 20; window.fruit = { x: t.x, y: t.y }; }, gs);
    await guest.evaluate(() => T.Game.submit({ k: 'act', ...window.fruit, id: 'gather' }));
    await guest.locator('.sheet.reward').waitFor({ timeout: 8000 });
    await guest.locator('.sheet.reward .btn').nth(1).click();
    await guest.waitForTimeout(700);
    check('guest is asked to choose a city reward, once', await guest.locator('.sheet.reward').count() === 0 && await host.evaluate(s => { const c = T.citiesOf(T.Game.S, s)[0]; return !c.pending.length && !c.income; }, gs) && await same(host, guest));

    // The room stays open during the game: the menu shows the code, and a guest who reloads gets back in
    await host.locator('[aria-label="Game menu"]').click();
    await click(host, 'Room code and link');
    check('game menu shows the room link', (await host.textContent('.sheet .code')).endsWith('#room=' + code));
    await host.locator('.sheet [aria-label="Close"]').click();
    const seat = await guest.evaluate(() => T.Game.net.seat);
    await guest.context().close();
    const back = await open('#room=' + code);
    await back.fill('#join-name', 'Bo');
    await click(back, 'Join room');
    await back.waitForSelector('#hud', { timeout: 20000 });
    check('guest rejoins the same seat', await back.evaluate(() => T.Game.net.seat) === seat && await same(host, back));

    // A wrong code gives a plain answer
    const lost = await open('#room=ZZZZZ');
    await click(lost, 'Join room');
    await lost.locator('.msg.err').waitFor({ timeout: 20000 });
    const text = await lost.textContent('.msg.err');
    check('unknown room: says so', /Room ZZZZZ/.test(text), text);
  } catch (e) { check('online flow', false, e.message.slice(0, 300)); }
  console.log('errors', errs);
  sig.kill();
  await b.close();
  const ok = !errs.length && log.every(Boolean);
  console.log(ok ? 'ALL PASSED' : 'FAILED');
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
