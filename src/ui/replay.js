// The replay on the end screen: the whole game as a small map changing hands, turn by turn.
// It draws from S.hist, which the engine keeps as the game goes on (see record() in core/engine.js).
(function () {
  const T = globalThis.T, A = T.Art;
  const { h, iconBtn } = T.UIkit;

  const TEXT = {
    capture: (who, n) => `${who} took ${n}`,
    capital: (who, n) => `${who} took the capital ${n}`,
    keystone: who => `${who} began a Grand Mosaic`,
    grand: who => `${who} finished a Grand Mosaic`,
    grandlost: who => `${who}'s Grand Mosaic was broken`,
    out: who => `${who} fell`,
  };

  // Returns the replay as an element that plays once by itself, or null for games without a history
  function view(S) {
    const H = S.hist, turns = H ? H.d.length : 0;
    if (turns < 3) return null;
    const n = S.size, W = 640, HT = 380, tw = Math.min(W / (n * 2), HT / (n * 1.24)), th = tw * 0.6;
    const cv = h('canvas', { width: W, height: HT, 'aria-label': 'The game played back on a small map' }), g = cv.getContext('2d');
    const cap = h('div.replay-cap', { 'aria-live': 'off' }), bar = h('div.replay-bar', {});
    const slide = h('input', { type: 'range', min: 0, max: turns - 1, step: 1, value: 0, 'aria-label': 'Turn' });
    const color = p => T.db.tribes[S.players[p].tribe].color;
    const base = S.tiles.map(t => { const d = T.db.terrains[t.t] || {}; return d.water && !t.float ? (t.t === 'ocean' ? '#24698b' : '#3f97a8') : t.t === 'mountain' ? '#8d9290' : t.t === 'forest' ? '#7f9a63' : '#b9b38a'; });
    const at = i => { const x = i % n, y = Math.floor(i / n); return [W / 2 + (x - y) * tw, HT / 2 + (x + y - n + 1) * th]; };
    const cities = S.tiles.map((t, i) => (t.city ? i : -1)).filter(i => i >= 0);
    let own = null, when = null, turn = -1;
    // The owners after a turn; `when` remembers the turn a tile last changed, so it can flash
    function seek(to) {
      if (!own || to < turn) { own = new Array(n * n).fill(-1); when = new Array(n * n).fill(-9); turn = -1; }
      for (let k = turn + 1; k <= to; k++) { const d = H.d[k] || []; for (let i = 0; i < d.length; i += 2) { own[d[i]] = d[i + 1]; when[d[i]] = k; } }
      turn = to;
    }
    function tile(i, col, k) { const [x, y] = at(i), a = tw * k, b = th * k; A.poly(g, col, x - a, y, x, y - b, x + a, y, x, y + b); }
    function draw(to, flash) {
      seek(to);
      g.clearRect(0, 0, W, HT);
      for (let i = 0; i < own.length; i++) {
        tile(i, base[i], 0.97);
        if (own[i] < 0) continue;
        g.globalAlpha = 0.86; tile(i, color(own[i]), 0.97);
        if (when[i] === to && flash > 0) { g.globalAlpha = flash; tile(i, '#ffffff', 0.97); }
        g.globalAlpha = 1;
      }
      for (const i of cities) if (own[i] >= 0) { const [x, y] = at(i); A.poly(g, '#ffffff', x - 5, y, x, y - 5, x + 5, y, x, y + 5); }
      for (const [t, kind, , , i] of H.e) if (t === to && kind !== 'out' && kind !== 'grandlost') { const [x, y] = at(i), r = 12 + (1 - flash) * 16; g.globalAlpha = 0.3 + flash * 0.7; g.strokeStyle = '#ffd35c'; g.lineWidth = 4; g.beginPath(); g.ellipse(x, y, r, r * 0.6, 0, 0, 7); g.stroke(); g.globalAlpha = 1; }
      const count = S.players.map(p => own.filter(o => o === p.id).length), all = count.reduce((a, b) => a + b, 0) || 1;
      bar.replaceChildren(...S.players.map(p => h('span', { style: `width:${count[p.id] / all * 100}%;background:${color(p.id)}`, title: p.name })));
      const said = H.e.filter(q => q[0] === to), last = said[said.length - 1];
      cap.textContent = `Turn ${to + 1}` + (last && TEXT[last[1]] ? ': ' + TEXT[last[1]](S.players[last[2]].name, last[3]) : '');
      slide.value = to;
    }
    const step = Math.max(80, Math.min(300, 6500 / turns));
    let raf = 0, t0 = 0, from = 0;
    function frame(now) {
      if (!cv.isConnected && now - t0 > 500) return; // the screen was closed
      const busy = H.e.some(q => q[0] === from) ? 520 : 0, k = (now - t0) / (step + busy);
      if (k >= 1) { if (from >= turns - 1) { draw(turns - 1, 0); raf = 0; return; } from++; t0 = now; }
      draw(from, Math.max(0, 1 - (now - t0) / 380));
      raf = requestAnimationFrame(frame);
    }
    const play = () => { cancelAnimationFrame(raf); from = 0; t0 = performance.now(); raf = requestAnimationFrame(frame); };
    slide.addEventListener('input', () => { cancelAnimationFrame(raf); raf = 0; draw(+slide.value, 0); });
    if (T.Render.reduce) draw(turns - 1, 0); else { draw(0, 0); setTimeout(play, 700); }
    return h('div.replay', {}, cv, bar, h('div.row', {}, cap, iconBtn('replay', play, 'Play it again')), slide);
  }
  T.Replay = { view };
})();
