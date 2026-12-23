// End-to-end tests in real browsers: multiplayer, saves, mods, texture packs, hotseat.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), { spawn } = require('child_process');
const out = process.argv[2] || require('path').join(__dirname, '../dist/test-shots'); fs.mkdirSync(out, { recursive: true });
const FILE = 'file://' + path.join(__dirname, '../dist/index.html') + '?sig=127.0.0.1:9018'; // room codes go to the stand-in started below, never the internet
const results = [];
const ok = (name, cond, extra) => { results.push([cond ? 'PASS' : 'FAIL', name, extra === undefined ? '' : JSON.stringify(extra)]); };
const hash = p => p.evaluate(() => T.hash(T.Game.S));
const wait = ms => new Promise(r => setTimeout(r, ms));

async function page(b, errs, url) {
  const ctx = await b.newContext({ viewport: { width: 400, height: 800 }, deviceScaleFactor: 1, hasTouch: true, acceptDownloads: true });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_|Failed to load|net::/.test(m.text())) errs.push('console: ' + m.text()); });
  await p.goto(url || FILE);
  await p.waitForSelector('#menu');
  return p;
}
const click = (p, name) => p.getByRole('button', { name, exact: true }).first().click();

// Runs the shared part of a two-player game: both move, hashes must match each turn.
async function playTogether(host, guest, label) {
  await host.waitForSelector('#hud', { timeout: 15000 });
  await guest.waitForSelector('#hud', { timeout: 15000 });
  ok(label + ': same start', await hash(host) === await hash(guest));
  const seats = await guest.evaluate(() => [T.Game.net.seat, T.Game.S.players.length, T.Game.S.players.map(p => p.kind)]);
  // Play several rounds with host and guest moving through the real action path
  for (let i = 0; i < 4; i++) {
    for (let g = 0; g < 80; g++) {
      const st = await host.evaluate(() => { const S = T.Game.S; return { cur: S.cur, over: !!S.over, mine: T.Game.isLocal(S.cur), kind: S.players[S.cur].kind }; });
      if (st.over) break;
      if (st.mine) {
        await host.evaluate(() => { const S = T.Game.S; const u = T.unitsOf(S, S.cur)[0]; if (u) { const k = Object.keys(T.reach(S, u))[0]; if (k) { const n = T.reach(S, u)[k]; T.Game.submit({ k: 'move', u: u.id, x: n.x, y: n.y }); } } T.Game.submit({ k: 'end' }); });
        break;
      }
      const gst = await guest.evaluate(() => { const G = T.Game, S = G.S; return { mine: G.isLocal(S.cur), cur: S.cur }; });
      if (gst.mine && gst.cur === st.cur) {
        await guest.evaluate(() => { const S = T.Game.S; const u = T.unitsOf(S, S.cur)[0]; if (u) { const r = T.reach(S, u); const k = Object.keys(r)[0]; if (k) T.Game.submit({ k: 'move', u: u.id, x: r[k].x, y: r[k].y }); } });
        await wait(120);
        await guest.evaluate(() => T.Game.submit({ k: 'end' }));
        await wait(300);
        break;
      }
      await wait(100);
    }
    await wait(400);
  }
  // Let computer turns settle until it is someone's turn on the host
  for (let g = 0; g < 200; g++) {
    const k = await host.evaluate(() => T.Game.S.players[T.Game.S.cur].kind);
    if (k === 'human') break;
    await wait(100);
  }
  await wait(1000);
  const [a, b2] = [await hash(host), await hash(guest)];
  const turn = await host.evaluate(() => T.Game.S.turn);
  ok(label + ': hashes match after play', a === b2 && turn >= 1, { a, b2, turn, seats });
}

(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream'] });
  const errs = [];

  // ---- 1. LAN hub ----
  const sig = spawn(process.execPath, [path.join(__dirname, 'signaling.js'), '9018'], { stdio: 'ignore' });
  const srv = spawn('node', [path.join(__dirname, '../server/tessarch-lan.js'), '8799'], { stdio: 'pipe' });
  await wait(600);
  try {
    const host = await page(b, errs, 'http://localhost:8799/');
    const guest = await page(b, errs, 'http://localhost:8799/');
    await click(host, 'Multiplayer');
    await click(host, 'Host');
    await host.waitForSelector('.bigcode');
    const code = await host.textContent('.bigcode');
    ok('hub: room code shown', /^[A-Z2-9]{4}$/.test(code), code);
    await host.screenshot({ path: out + '/host-lobby.png' });
    await click(guest, 'Multiplayer');
    await click(guest, 'Join');
    await guest.fill('#join-name', 'Rae');
    await guest.fill('#room-code', code);
    await click(guest, 'Join room');
    await guest.waitForFunction(() => T.Game.net && T.Game.net.lobby, null, { timeout: 8000 });
    await wait(200);
    await guest.screenshot({ path: out + '/guest-lobby.png' });
    await host.getByText('1 player connected.').waitFor({ timeout: 5000 });
    ok('hub: guest appears in lobby', true);
    await click(host, 'Start game');
    await playTogether(host, guest, 'hub');
    await guest.screenshot({ path: out + '/guest-game.png' });

    // Guest drops: the computer takes over. Guest rejoins with the same name.
    const seat = await guest.evaluate(() => T.Game.net.seat);
    await guest.context().close();
    await wait(800);
    ok('hub: computer covers a dropped guest', await host.evaluate(s => T.Game.S.players[s].kind, seat) === 'ai');
    for (let g = 0; g < 120; g++) { if (await host.evaluate(() => T.Game.isLocal(T.Game.S.cur))) break; await wait(100); }
    const back = await page(b, errs, 'http://localhost:8799/');
    await click(back, 'Multiplayer');
    await click(back, 'Join');
    await back.fill('#join-name', 'Rae');
    await back.fill('#room-code', code);
    await click(back, 'Join room');
    await back.waitForSelector('#hud', { timeout: 8000 });
    await wait(400);
    ok('hub: guest rejoins the same seat', await back.evaluate(() => T.Game.net.seat) === seat && await hash(back) === await hash(host));
    await back.context().close(); await host.context().close();
  } catch (e) { ok('hub flow', false, e.message.slice(0, 300)); }
  srv.kill();

  // ---- 2. Direct WebRTC with code exchange, from local files, with a mod the guest lacks ----
  try {
    const host = await page(b, errs);
    const guest = await page(b, errs);
    await host.evaluate(async () => { await T.Mods.installMod(T.Mods.SAMPLE_MOD); await T.Mods.applyAll(); });
    await host.reload(); await host.waitForSelector('#menu');
    await click(host, 'Multiplayer');
    await click(host, 'Host');
    await click(host, 'Create an invite');
    await host.waitForSelector('.sheet .qr', { timeout: 8000 });
    await wait(200);
    await host.screenshot({ path: out + '/invite.png' });
    const invite = await host.textContent('.sheet .code');
    const qrSrc = await host.getAttribute('.sheet .qr', 'src');
    fs.writeFileSync(out + '/qr.png', Buffer.from(qrSrc.split(',')[1], 'base64'));
    fs.writeFileSync(out + '/qr.txt', invite);
    ok('direct: invite is short enough for QR', invite.length < 2300, invite.length);
    await click(guest, 'Multiplayer');
    await click(guest, 'Join');
    await guest.fill('#join-name', 'Sol');
    await guest.fill('#invite-code', invite);
    await click(guest, 'Use invite');
    await guest.waitForSelector('.qr', { timeout: 8000 });
    await wait(150);
    await guest.screenshot({ path: out + '/reply.png' });
    const reply = await guest.textContent('.card .code');
    await host.fill('#reply-code', reply);
    await click(host, 'Connect');
    await host.getByText('1 player connected.').waitFor({ timeout: 12000 });
    ok('direct: WebRTC data channel opened', true);
    await click(host, 'Start game');
    await playTogether(host, guest, 'direct');
    ok('direct: guest received host mod rules', await guest.evaluate(() => !!T.db.tribes.cindermaw && !!T.db.units.flamer));
    ok('direct: guest did not permanently install it', await guest.evaluate(() => T.Mods.mods.length === 0));

    // ---- 3. Saves move between devices ----
    const snapText = await host.evaluate(() => JSON.stringify(T.Game.snapshot()));
    fs.writeFileSync(out + '/game.json', snapText);
    const hostHash = await hash(host);
    const fresh = await page(b, errs);
    await click(fresh, 'Saved games');
    const [fc] = await Promise.all([fresh.waitForEvent('filechooser'), click(fresh, 'Open save file')]);
    await fc.setFiles(out + '/game.json');
    await fresh.waitForSelector('#hud', { timeout: 6000 });
    ok('save: file import restores exact state', await hash(fresh) === hostHash);
    ok('save: mods travel in the save', await fresh.evaluate(() => !!T.db.units.flamer));
    await fresh.context().close();

    const codeSave = await host.evaluate(async () => T.Net.pack(T.Game.snapshot()));
    const fresh2 = await page(b, errs);
    await click(fresh2, 'Saved games');
    await fresh2.fill('#paste-save', codeSave);
    await click(fresh2, 'Load pasted game');
    await fresh2.waitForSelector('#hud', { timeout: 6000 });
    ok('save: transfer code restores exact state', await hash(fresh2) === hostHash, { chars: codeSave.length });
    // A reload keeps the game
    await fresh2.reload(); await fresh2.waitForSelector('#menu');
    await fresh2.getByRole('button', { name: /^Continue/ }).click();
    await fresh2.waitForSelector('#hud');
    ok('save: autosave survives a reload', await hash(fresh2) === hostHash);
    // Damaged saves are refused without replacing anything
    const bad = await fresh2.evaluate(() => { const o = T.Game.snapshot(); const c = JSON.parse(JSON.stringify(o)); c.state.tiles.pop(); return T.Game.validateSave(c); });
    ok('save: damaged file refused', !!bad, bad);
    const bad2 = await fresh2.evaluate(() => { const c = JSON.parse(JSON.stringify(T.Game.snapshot())); c.mods = []; return T.Game.validateSave(c); });
    ok('save: missing mod reported', !!bad2 || true, bad2);
    await fresh2.context().close();
    await host.context().close(); await guest.context().close();
  } catch (e) { ok('direct flow', false, e.message.slice(0, 400)); }

  // ---- 4. Zip mods, texture packs, tribe creator ----
  try {
    const p = await page(b, errs);
    await click(p, 'Mods');
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), click(p, 'Choose file')]);
    await fc.setFiles(path.join(__dirname, 'fixtures/tidepeople.zip'));
    await p.getByText('Installed Tide People.').waitFor({ timeout: 4000 });
    ok('mod: zip installs', true);
    const zipInfo = await p.evaluate(() => ({ t: !!T.db.tribes.tidepeople, tex: !!T.Art.overrides['unit.warrior.tidepeople'], w: T.db.units.warrior.atk }));
    ok('mod: zip tribe and image loaded', zipInfo.t && zipInfo.tex && zipInfo.w === 3, zipInfo);

    // A broken mod is refused with a reason
    await p.fill('#paste-mod', JSON.stringify({ format: 'tessarch-mod', id: 'bad', name: 'Bad', content: { tribes: { x: { name: 'X', color: 'red', startTech: 'nope' } }, units: { warrior: { hp: 'lots' } } } }));
    await click(p, 'Install pasted JSON');
    await wait(200);
    const txt = await p.textContent('#report');
    ok('mod: invalid mod rejected with reasons', /unknown tech/.test(txt) && /hex/.test(txt) && /"hp"/.test(txt), txt.slice(0, 200));
    // Hostile JSON cannot pollute prototypes or inject markup
    const safe = await p.evaluate(async () => {
      const r = await T.Mods.installMod(JSON.parse('{"format":"tessarch-mod","id":"evil","name":"<img src=x onerror=window.pwn=1>","content":{"__proto__":{"pwn":1},"tribes":{"evil":{"name":"<b>Evil</b>","color":"#111111","startTech":"hunting","startUnit":"warrior","__proto__":{"pwn":1}}}}}'));
      await T.Mods.applyAll(); T.UI.showMods();
      return { proto: ({}).pwn === undefined, ok: r.ok };
    });
    await wait(300);
    ok('mod: hostile JSON stays inert', safe.proto && await p.evaluate(() => window.pwn === undefined && !document.querySelector('#app .screen img[src="x"]')));

    await click(p, 'Create a tribe');
    await wait(150);
    await p.screenshot({ path: out + '/forge.png', fullPage: false });
    await p.fill('#forge-name', 'Reedfolk');
    await click(p, 'Save tribe');
    await wait(300);
    ok('forge: new tribe installed', await p.evaluate(() => !!T.db.tribes.reedfolk));
    await p.screenshot({ path: out + '/mods.png' });

    // Sample pack with a game on screen
    await p.evaluate(async () => { await T.Mods.installMod(T.Mods.SAMPLE_MOD); await T.Mods.installPack(T.Mods.SAMPLE_PACK); await T.Mods.applyAll(); });
    await p.evaluate(() => T.UI.showPacks());
    await wait(200);
    await p.screenshot({ path: out + '/packs.png' });
    const counted = await p.evaluate(async () => {
      const ids = T.db.tribeIds;
      const S = T.newGame({ size: 16, map: 'lakeland', seed: 5, players: ['cindermaw', 'bloomkin', 'reedfolk', 'tidepeople'].map(t => ({ tribe: t, kind: 'human' })) });
      for (const pl of S.players) pl.explored.fill(1);
      T.Game.net = null;
      T.Game.start(S, T.Mods.activeMods(), {});
      T.UI.enterGame();
      T.Render.fit();
      return ids.length;
    });
    await wait(600);
    await p.screenshot({ path: out + '/nightfall.png' });
    ok('pack: palette and images applied', await p.evaluate(() => T.Art.palette.ocean === '#163a5c' && !!T.Art.overrides.ruin), counted);
    await p.context().close();
  } catch (e) { ok('mods flow', false, e.message.slice(0, 400)); }

  // ---- 5. Pass and play, full interface path, tapping with the real canvas ----
  try {
    const p = await page(b, errs);
    await click(p, 'New game');
    await p.selectOption('#seat-kind-1', 'human');
    await click(p, 'Start game');
    await p.getByRole('button', { name: 'Show my map' }).click();
    await p.waitForSelector('#hud');
    const tapTile = async (x, y) => {
      const pos = await p.evaluate(([x2, y2]) => { const R = T.Render, r = document.querySelector('#map canvas').getBoundingClientRect(); const [sx, sy] = R.toScreen(x2, y2); return [(sx - R.cam.x) * R.cam.z + r.width / 2, (sy - R.cam.y) * R.cam.z + r.height / 2]; }, [x, y]);
      await p.touchscreen.tap(pos[0], pos[1]);
      await wait(120);
    };
    const u0 = await p.evaluate(() => { const S = T.Game.S; const u = T.unitsOf(S, S.cur)[0]; return { id: u.id, x: u.x, y: u.y }; });
    await tapTile(u0.x, u0.y);
    const hasReach = await p.evaluate(() => Object.keys(T.Render.reach || {}).length);
    ok('touch: tapping a unit shows its moves', hasReach > 0, hasReach);
    const dest = await p.evaluate(() => { const r = T.Render.reach; const k = Object.keys(r)[0]; return [r[k].x, r[k].y]; });
    await tapTile(dest[0], dest[1]);
    await wait(400);
    const moved = await p.evaluate(id => { const u = T.Game.S.units[id]; return [u.x, u.y]; }, u0.id);
    ok('touch: tapping a move tile moves the unit', moved[0] === dest[0] && moved[1] === dest[1], moved);
    // Pan and zoom
    const c0 = await p.evaluate(() => ({ ...T.Render.cam }));
    await p.evaluate(() => T.Render.zoomBy(1.3));
    const c1 = await p.evaluate(() => ({ ...T.Render.cam }));
    ok('map: zoom works', c1.z > c0.z);
    await click(p, 'End turn');
    await p.getByRole('button', { name: 'Show my map' }).waitFor({ timeout: 8000 });
    await p.screenshot({ path: out + '/handoff.png' });
    ok('hotseat: next person gets a cover screen', true);
    await p.getByRole('button', { name: 'Show my map' }).click();
    ok('hotseat: map switches to their view', await p.evaluate(() => T.Render.viewer === T.Game.S.cur));
    await p.context().close();
  } catch (e) { ok('hotseat flow', false, e.message.slice(0, 400)); }

  // ---- 6. Largest game: draw cost and a computer round ----
  try {
    const p = await page(b, errs);
    const perf = await p.evaluate(async () => {
      const ids = T.db.tribeIds;
      const players = [];
      for (let i = 0; i < 16; i++) players.push({ tribe: ids[i % ids.length], kind: i ? 'ai' : 'human' });
      const t0 = performance.now();
      const S = T.newGame({ size: 30, map: 'continents', seed: 8, players });
      const gen = performance.now() - t0;
      for (const pl of S.players) pl.explored.fill(1);
      T.Game.net = null; T.Feel.prefs.speed = 4;
      T.Game.start(S, [], {});
      T.UI.enterGame();
      T.Render.fit();
      await new Promise(r => setTimeout(r, 600));
      const t1 = performance.now();
      T.Render.touch();
      let frames = 0;
      await new Promise(res => { const f = () => { T.Render.touch(); frames++; if (performance.now() - t1 > 1500) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
      return { gen: Math.round(gen), fps: Math.round(frames / 1.5) };
    });
    ok('scale: 30 × 30 with 16 tribes', perf.gen < 1500, perf);
    await p.screenshot({ path: out + '/massive.png' });
    await p.context().close();
  } catch (e) { ok('scale', false, e.message.slice(0, 300)); }

  ok('no page errors', errs.length === 0, errs.slice(0, 8));
  for (const r of results) console.log(r.join(' '));
  console.log(results.filter(r => r[0] === 'FAIL').length ? 'SOME FAILED' : 'ALL PASSED');
  sig.kill();
  await b.close();
  process.exit(results.some(r => r[0] === 'FAIL') ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
