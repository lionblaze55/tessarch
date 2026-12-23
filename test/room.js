// Exercises the shared-link transport against a stand-in for the room capability, with 4 KiB
// message limit enforcement and 8% random message loss, to confirm the repair ping works.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const MOCK = () => {
  const room = () => {
    const ch = new BroadcastChannel('mockroom');
    const subs = {};
    ch.onmessage = e => { if (Math.random() < 0.08) return; (subs[e.data.topic] || []).forEach(f => f({ topic: e.data.topic, data: e.data.data, peer: 'x', isMe: false })); };
    return {
      async emit(topic, data) {
        const s = JSON.stringify(data);
        if (new TextEncoder().encode(s).length > 4096) { window.__oversize = (window.__oversize || 0) + 1; throw { code: 'invalid_argument' }; }
        ch.postMessage({ topic, data });
      },
      on(topic, f) { (subs[topic] = subs[topic] || []).push(f); return () => {}; },
      leave() { ch.close(); },
    };
  };
  window.claude = { use: async n => (n === 'room' ? { join: async () => room(), emit() {}, on() {} } : null) };
};
(async () => {
  const srv = spawn('python3', ['-m', 'http.server', '8798', '--directory', path.join(__dirname, '../dist')], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 700));
  const b = await chromium.launch();
  // eslint-disable-next-line no-unused-vars
  const open = async () => {
    const c = await b.newContext({ viewport: { width: 400, height: 800 } });
    const p = await c.newPage();
    await p.addInitScript(MOCK);
    p.on('pageerror', e => console.log('pageerror', e.message));
    await p.goto('http://localhost:8798/index.html');
    await p.waitForSelector('#menu');
    return p;
  };
  // Both pages must share one origin and storage partition for BroadcastChannel, so use one context
  const ctx = await b.newContext({ viewport: { width: 400, height: 800 } });
  await ctx.addInitScript(MOCK);
  const host = await ctx.newPage(), guest = await ctx.newPage();
  for (const p of [host, guest]) { p.on('pageerror', e => console.log('pageerror', e.message)); await p.goto('http://localhost:8798/index.html'); await p.waitForSelector('#menu'); }
  const click = (p, n) => p.getByRole('button', { name: n, exact: true }).first().click();
  await click(host, 'Multiplayer'); await click(host, 'Host');
  await host.waitForSelector('.bigcode');
  const code = await host.textContent('.bigcode');
  await click(guest, 'Multiplayer'); await click(guest, 'Join');
  await guest.fill('#join-name', 'Bo'); await guest.fill('#room-code', code);
  // Loss can eat the first hello, so try the join a few times as a person would
  for (let i = 0; i < 6; i++) {
    await click(guest, 'Join room').catch(() => {});
    try { await guest.waitForFunction(() => T.Game.net, null, { timeout: 3000 }); break; } catch (e) { /* retry */ }
  }
  await host.getByText('1 player connected.').waitFor({ timeout: 30000 });
  console.log('joined over room');
  await click(host, 'Start game');
  await guest.waitForSelector('#hud', { timeout: 40000 });
  console.log('guest got the game');
  await host.evaluate(() => T.Game.submit({ k: 'end' }));
  for (let t = 0; t < 40; t++) {
    const [a, c] = await Promise.all([host.evaluate(() => T.hash(T.Game.S)), guest.evaluate(() => T.hash(T.Game.S))]);
    if (a === c) { console.log('hashes match after', t, 'checks'); break; }
    if (t === 39) { console.log('MISMATCH'); process.exitCode = 1; }
    await new Promise(r => setTimeout(r, 1000));
  }
  console.log('oversize', await host.evaluate(() => window.__oversize || 0), await guest.evaluate(() => window.__oversize || 0));
  srv.kill();
  await b.close();
  process.exit(process.exitCode || 0);
})().catch(e => { console.error(e); process.exit(1); });
