// Isometric map renderer with touch pan, pinch zoom and animation.
(function () {
  const T = globalThis.T, A = T.Art;
  const R = T.Render = {};
  const HW = A.HW, HH = A.HH;
  let cv, g, dpr = 1, W = 0, H = 0;
  const cam = R.cam = { x: 0, y: 0, z: 1 };
  R.S = null; R.viewer = 0; R.sel = null; R.reach = null; R.targets = null; R.hint = null; R.plan = null;
  R.fx = []; R.unitAnim = {}; R.onTap = null; R.reduce = false; R.demo = false;
  R.ufx = {}; R.tfx = {};
  // Things that change a moment after the rules did, so they can be seen happening. All times in ms.
  R.grow = {};  // city tile -> { from: level, t0 }: the old city is drawn until then
  R.claim = {}; // tile -> when a widening border reaches it
  R.hold = {};  // 'city:mosaic' -> when its separate buildings turn into a landmark
  let dirty = true, running = false, lastFrame = 0, idleOnly = false;
  let shakes = [], cloudFx = {}, prevExpl = null, prevS = null, prevViewer = -1;
  let selT0 = 0, lastSelKey = '', reachT0 = 0, lastReach = null;

  R.init = function (canvas) {
    cv = canvas;
    g = cv.getContext('2d', { alpha: false });
    R.resize();
    addEventListener('resize', R.resize);
    bindInput();
    if (!running) { running = true; requestAnimationFrame(loop); }
    try { R.reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* older browsers */ }
  };
  R.resize = function () {
    if (!cv) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const r = cv.parentElement.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    dirty = true;
  };
  R.touch = () => { dirty = true; };
  R.view = () => ({ W, H });
  // Where a tile sits on screen, in CSS pixels from the canvas corner
  R.clientOf = function (x, y) {
    const [sx, sy] = toScreen(x, y);
    return [(sx - cam.x) * cam.z + W / 2, (sy - cam.y) * cam.z + H / 2];
  };

  const toScreen = (x, y) => [(x - y) * HW, (x + y) * HH];
  R.toScreen = toScreen;
  function fromScreen(px, py) {
    const wx = (px - W / 2) / cam.z + cam.x, wy = (py - H / 2) / cam.z + cam.y;
    const a = wx / HW, b = wy / HH;
    return [Math.round((a + b) / 2), Math.round((b - a) / 2)];
  }
  R.centerOn = function (x, y, z) {
    const [sx, sy] = toScreen(x, y);
    cam.x = sx; cam.y = sy;
    if (z) cam.z = z;
    clampCam(); dirty = true;
  };
  // Where a tile is on screen, in pixels from the top left of the map
  R.screenAt = function (x, y) {
    const [sx, sy] = toScreen(x, y);
    return { x: W / 2 + (sx - cam.x) * cam.z, y: H / 2 + (sy - cam.y) * cam.z };
  };
  // Glides the camera until the tile sits at a point of the screen, given as fractions of it. The middle by default.
  R.panTo = function (x, y, atX, atY) {
    let [sx, sy] = toScreen(x, y);
    if (atX !== undefined) { sx -= (atX - 0.5) * W / cam.z; sy -= (atY - 0.5) * H / cam.z; }
    const sc = R.reduce ? 1 : 0.2;
    R._pan = { x: sx, y: sy, k: sc };
    dirty = true;
  };
  R.fit = function () {
    const S = R.S; if (!S) return;
    const mw = S.size * HW * 2, mh = S.size * HH * 2 + 40;
    cam.z = Math.max(0.3, Math.min(W / mw, (H - 120) / mh) * 0.98);
    cam.x = 0; cam.y = (S.size - 1) * HH;
    dirty = true;
  };
  function clampCam() {
    const S = R.S; if (!S) return;
    const n = S.size;
    const mx = n * HW + 40, cy = (n - 1) * HH;
    cam.x = Math.max(-mx, Math.min(mx, cam.x));
    cam.y = Math.max(cy - n * HH - 60, Math.min(cy + n * HH + 60, cam.y));
    cam.z = Math.max(0.3, Math.min(3, cam.z));
  }

  // ---------- Input ----------
  // One finger taps or pans. In paint mode (the map editor) one finger paints instead, and two
  // fingers always pan and zoom. A second finger landing early cancels the stroke it interrupted.
  R.paintMode = false; R.onPaint = null;
  function bindInput() {
    const pts = new Map();
    let moved = 0, start = null, pinch = null, stroke = null;
    const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const tileAt = p => fromScreen(p[0], p[1]);
    const endStroke = kind => { if (stroke) { const s0 = stroke; stroke = null; R.onPaint(s0.last[0], s0.last[1], kind); } };
    cv.addEventListener('pointerdown', e => {
      cv.setPointerCapture && cv.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, pos(e));
      if (pts.size === 1) {
        moved = 0; start = pos(e); R._pan = null;
        if (R.paintMode && R.onPaint && e.button === 0 && R.S) {
          const [x, y] = tileAt(start);
          stroke = { t0: performance.now(), last: [x, y] };
          if (T.inb(R.S, x, y)) R.onPaint(x, y, 'start');
        }
      }
      if (pts.size === 2) {
        endStroke(performance.now() - (stroke ? stroke.t0 : 0) < 260 ? 'cancel' : 'end');
        const a = [...pts.values()];
        pinch = { d: Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]), z: cam.z, mx: (a[0][0] + a[1][0]) / 2, my: (a[0][1] + a[1][1]) / 2 };
      }
    });
    cv.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId), p = pos(e);
      pts.set(e.pointerId, p);
      if (pts.size === 2 && pinch) {
        const a = [...pts.values()];
        const d = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]);
        const mx = (a[0][0] + a[1][0]) / 2, my = (a[0][1] + a[1][1]) / 2;
        cam.x -= (mx - pinch.mx) / cam.z; cam.y -= (my - pinch.my) / cam.z;
        pinch.mx = mx; pinch.my = my;
        zoomAt(mx, my, pinch.z * d / (pinch.d || 1));
        moved = 99;
      } else if (pts.size === 1 && stroke) {
        // Walk every tile between the last one and this one, so a fast swipe leaves no gaps
        const [x, y] = tileAt(p);
        let [lx, ly] = stroke.last;
        while (lx !== x || ly !== y) {
          lx += Math.sign(x - lx); ly += Math.sign(y - ly);
          if (R.S && T.inb(R.S, lx, ly)) R.onPaint(lx, ly, 'move');
        }
        stroke.last = [x, y];
      } else if (pts.size === 1) {
        const dx = p[0] - prev[0], dy = p[1] - prev[1];
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved > 8) { cam.x -= dx / cam.z; cam.y -= dy / cam.z; clampCam(); dirty = true; }
      }
    });
    const up = e => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (stroke && pts.size === 0) { endStroke(e.type === 'pointerup' ? 'end' : 'cancel'); return; }
      if (pts.size === 0 && moved <= 8 && start && R.onTap && e.type === 'pointerup' && !R.paintMode) {
        const [x, y] = fromScreen(start[0], start[1]);
        if (R.S && T.inb(R.S, x, y)) { R.addFx({ kind: 'tap', x, y, d: 260 }); R.onTap(x, y); }
      }
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('contextmenu', e => { if (R.paintMode) e.preventDefault(); });
    cv.addEventListener('wheel', e => { e.preventDefault(); const p = pos(e); zoomAt(p[0], p[1], cam.z * (e.deltaY > 0 ? 0.88 : 1.14)); }, { passive: false });
  }
  function zoomAt(px, py, z) {
    z = Math.max(0.3, Math.min(3, z));
    const wx = (px - W / 2) / cam.z + cam.x, wy = (py - H / 2) / cam.z + cam.y;
    cam.z = z;
    cam.x = wx - (px - W / 2) / z; cam.y = wy - (py - H / 2) / z;
    clampCam(); dirty = true;
  }
  R.zoomBy = f => zoomAt(W / 2, H / 2, cam.z * f);

  // ---------- Effects ----------
  R.addFx = function (fx) {
    fx.t0 = performance.now(); fx.d = fx.d || 700; fx.delay = fx.delay || 0; fx.seed = Math.random() * 1000;
    if (R.reduce && /^(dust|shards|confetti|sparks|sparkle|smoke|ripple)$/.test(fx.kind)) return;
    R.fx.push(fx); dirty = true;
  };
  R.animateMove = function (id, path, ms, delay) {
    R.unitAnim[id] = { path, t0: performance.now() + (delay || 0), d: ms || Math.max(200, path.length * 150) };
    dirty = true;
  };
  const uf = id => R.ufx[id] || (R.ufx[id] = {});
  // Moves a unit toward a point and back, for strikes and recoil
  R.lunge = function (id, fx, fy, tx, ty, delay, d, amp) {
    if (!id || R.reduce) return;
    const [a, b] = toScreen(fx, fy), [c, e] = toScreen(tx, ty);
    const L = Math.hypot(c - a, e - b) || 1;
    uf(id).lunge = { dx: (c - a) / L, dy: (e - b) / L, t0: performance.now() + (delay || 0), d, amp };
    dirty = true;
  };
  R.hit = (id, delay) => { uf(id).hit = { t0: performance.now() + (delay || 0) }; dirty = true; };
  R.drop = id => { if (!R.reduce) uf(id).drop = { t0: performance.now() }; dirty = true; };
  R.unitPop = (id, delay) => { if (!R.reduce) uf(id).pop = { t0: performance.now() + (delay || 0) }; dirty = true; };
  R.tilePop = (i, kind, delay) => { if (!R.reduce) R.tfx[i] = { kind, t0: performance.now() + (delay || 0) }; dirty = true; };
  R.shake = (amp, d, delay) => { if (!R.reduce) shakes.push({ amp, d, t0: performance.now() + (delay || 0) }); };

  // ---------- Easing ----------
  const clamp01 = k => Math.max(0, Math.min(1, k));
  const easeOut = k => 1 - Math.pow(1 - k, 3);
  const backOut = k => { const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
  const elasticOut = k => k <= 0 ? 0 : k >= 1 ? 1 : Math.pow(2, -9 * k) * Math.sin((k * 10 - 0.75) * 2.094) + 1;
  const bounceOut = k => {
    if (k < 1 / 2.75) return 7.5625 * k * k;
    if (k < 2 / 2.75) return 7.5625 * (k -= 1.5 / 2.75) * k + 0.75;
    if (k < 2.5 / 2.75) return 7.5625 * (k -= 2.25 / 2.75) * k + 0.9375;
    return 7.5625 * (k -= 2.625 / 2.75) * k + 0.984375;
  };
  const rnd = (seed, i) => { const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453; return v - Math.floor(v); };

  // A white silhouette of a sprite, for hit flashes
  const whites = new WeakMap();
  function white(s) {
    let w = whites.get(s.img);
    if (!w) {
      const c = document.createElement('canvas');
      c.width = s.img.width; c.height = s.img.height;
      const q = c.getContext('2d');
      q.drawImage(s.img, 0, 0);
      q.globalCompositeOperation = 'source-in';
      q.fillStyle = '#ffffff'; q.fillRect(0, 0, c.width, c.height);
      w = c; whites.set(s.img, w);
    }
    return { img: w, x: s.x, y: s.y, w: s.w, h: s.h };
  }
  // Draws a sprite scaled about a foot point
  function drawScaled(spr, x, y, sx, sy, alpha) {
    if (alpha !== undefined) g.globalAlpha *= alpha;
    if (sx === 1 && sy === 1) A.draw(g, spr, x, y);
    else { g.save(); g.translate(x, y); g.scale(sx, sy); A.draw(g, spr, 0, 0); g.restore(); }
    if (alpha !== undefined) g.globalAlpha = 1;
  }

  function loop(now) {
    requestAnimationFrame(loop);
    if (!R.S) return;
    const animating = R.fx.length || Object.keys(R.unitAnim).length || R._pan || shakes.length ||
      Object.keys(R.ufx).length || Object.keys(R.tfx).length || Object.keys(cloudFx).length || Object.keys(R.claim).length || Object.keys(R.hold).length || Object.keys(R.grow).length || now - selT0 < 260 || now - reachT0 < 700;
    if (R._pan) {
      cam.x += (R._pan.x - cam.x) * R._pan.k * (R.reduce ? 5 : 1);
      cam.y += (R._pan.y - cam.y) * R._pan.k * (R.reduce ? 5 : 1);
      if (Math.abs(cam.x - R._pan.x) + Math.abs(cam.y - R._pan.y) < 2) R._pan = null;
      dirty = true;
    }
    // Water shimmer runs slowly to save battery. Everything else redraws on demand.
    const idle = R.reduce ? 1e9 : 650;
    // Units that can still act breathe gently; that runs at a lower frame rate
    if (!dirty && !animating && idleOnly && now - lastFrame < 33) return;
    if (!dirty && !animating && !idleOnly && now - lastFrame < idle) return;
    lastFrame = now;
    dirty = false;
    try { draw(now); } catch (e) { console.error(e); }
  }

  // ---------- Frame ----------
  function draw(now) {
    const S = R.S;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = A.palette.bg;
    g.fillRect(0, 0, W, H);
    let shx = 0, shy = 0;
    shakes = shakes.filter(q => now < q.t0 + q.d);
    for (const q of shakes) {
      const k = (now - q.t0) / q.d;
      if (k < 0) continue;
      const a = q.amp * (1 - k) * (1 - k);
      shx += Math.sin(now * 0.09 + q.amp) * a; shy += Math.cos(now * 0.113) * a * 0.6;
    }
    g.setTransform(dpr * cam.z, 0, 0, dpr * cam.z, (W / 2 - cam.x * cam.z + shx) * dpr, (H / 2 - cam.y * cam.z + shy) * dpr);
    R._idle = false;
    const selKey = R.sel ? R.sel.x + ',' + R.sel.y : '';
    if (selKey !== lastSelKey) { lastSelKey = selKey; selT0 = now; }
    if (R.reach !== lastReach) { lastReach = R.reach; reachT0 = now; }

    const season = T.season(S);
    A.season = season ? season.id : null;
    const viewW = W / cam.z / 2 + 90, viewH = H / cam.z / 2 + 110;
    const vis = (sx, sy) => Math.abs(sx - cam.x) < viewW && Math.abs(sy - cam.y) < viewH;
    const expl = R.demo ? null : S.players[R.viewer].explored;
    const frame = R.reduce ? 0 : Math.floor(now / 650) % 4;
    const n = S.size, tiles = S.tiles;
    const isExplored = i => !expl || expl[i];
    // Clouds puff away from newly explored tiles
    if (expl) {
      if (prevS !== S || prevViewer !== R.viewer || !prevExpl || prevExpl.length !== expl.length) {
        prevExpl = Uint8Array.from(expl); prevS = S; prevViewer = R.viewer; cloudFx = {};
      } else {
        let first = -1;
        for (let i = 0; i < expl.length; i++) if (expl[i] && !prevExpl[i]) { prevExpl[i] = 1; if (!R.reduce) cloudFx[i] = now; if (first < 0) first = i; }
        if (first >= 0 && T.Feel) T.Feel.sfx('reveal', T.Feel.at(first % n, Math.floor(first / n)));
      }
    }

    // World shadow under the map for depth
    const [lx] = toScreen(0, n - 1), [rx] = toScreen(n - 1, 0);
    const [, ty] = toScreen(0, 0), [, by] = toScreen(n - 1, n - 1);
    g.fillStyle = 'rgba(0,0,0,.18)';
    g.beginPath();
    g.moveTo(lx - HW - 8, (ty + by) / 2 + 22); g.lineTo(0, ty - HH + 22); g.lineTo(rx + HW + 8, (ty + by) / 2 + 22); g.lineTo(0, by + HH + 34);
    g.closePath(); g.fill();

    // Pass 1: water
    for (let s = 0; s <= 2 * n - 2; s++) {
      for (let y = Math.max(0, s - n + 1); y <= Math.min(s, n - 1); y++) {
        const x = s - y, i = y * n + x, t = tiles[i];
        const [sx, sy] = toScreen(x, y);
        if (!vis(sx, sy) || !isExplored(i) || !T.db.terrains[t.t] || !T.db.terrains[t.t].water) continue;
        A.draw(g, T.frozen(S, t) ? A.ice(t.v || 0) : A.terrain(t, T.climateOf(S, t), frame), sx, sy + 6);
      }
    }
    // Pass 2: flat land, roads, borders, overlays
    for (let s = 0; s <= 2 * n - 2; s++) {
      for (let y = Math.max(0, s - n + 1); y <= Math.min(s, n - 1); y++) {
        const x = s - y, i = y * n + x, t = tiles[i];
        const [sx, sy] = toScreen(x, y);
        if (!vis(sx, sy) || !isExplored(i)) continue;
        const td = T.db.terrains[t.t] || {};
        if (td.water) continue;
        if (t.float) { A.draw(g, T.season(S) && T.season(S).effect.freeze ? A.ice(t.v || 0) : A.terrain({ t: 'shallow', v: t.v }, null, frame), sx, sy + 6); A.draw(g, A.raftwork(), sx, sy); continue; }
        // A flat image-pack terrain replaces the ground; forests and peaks stand in pass 3
        const flat = t.t !== 'forest' && t.t !== 'mountain';
        A.draw(g, flat ? A.terrain(t, T.climateOf(S, t), frame) : A.terrain(t, T.climateOf(S, t), 0, true), sx, sy);
        if (flat && T.flooded(S, t)) A.draw(g, A.flood(t.v || 0), sx, sy);
      }
    }
    findMosaics(now);
    drawFloors(vis, isExplored);
    drawRoads(vis, isExplored);
    drawBorders(vis, isExplored, now);
    drawRims(vis, isExplored);
    drawHighlightsUnder(vis);

    // Pass 3: everything standing, back to front
    for (let s = 0; s <= 2 * n - 2; s++) {
      for (let y = Math.max(0, s - n + 1); y <= Math.min(s, n - 1); y++) {
        const x = s - y, i = y * n + x, t = tiles[i];
        const [sx, sy] = toScreen(x, y);
        if (!vis(sx, sy)) continue;
        if (!isExplored(i)) { A.draw(g, A.cloud(t.v), sx, sy); continue; }
        drawTileObjects(t, x, y, sx, sy, now, i);
        const cf = cloudFx[i];
        if (cf !== undefined) {
          const k = (now - cf) / 750;
          if (k >= 1) delete cloudFx[i];
          else { const e = easeOut(k); drawScaled(A.cloud(t.v), sx, sy - e * 26, 1 + e * 0.35, 1 + e * 0.35, Math.pow(1 - k, 1.6)); }
        }
      }
    }
    drawGrandLight(vis, isExplored, now);
    drawCityLabels(vis, isExplored);
    drawTargets(vis, now);
    drawFx(now);

    // Finished animations
    for (const id of Object.keys(R.unitAnim)) if (now - R.unitAnim[id].t0 > R.unitAnim[id].d) { delete R.unitAnim[id]; dirty = true; }
    for (const id of Object.keys(R.ufx)) {
      const f = R.ufx[id];
      if (f.lunge && now > f.lunge.t0 + f.lunge.d) delete f.lunge;
      if (f.hit && now > f.hit.t0 + 340) delete f.hit;
      if (f.drop && now > f.drop.t0 + 480) delete f.drop;
      if (f.pop && now > f.pop.t0 + 380) delete f.pop;
      if (!f.lunge && !f.hit && !f.drop && !f.pop) delete R.ufx[id];
    }
    for (const i of Object.keys(R.tfx)) if (now > R.tfx[i].t0 + 620) delete R.tfx[i];
    for (const m of [R.claim, R.hold]) for (const k of Object.keys(m)) if (now >= m[k]) { delete m[k]; dirty = true; }
    for (const k of Object.keys(R.grow)) if (now >= R.grow[k].t0) { delete R.grow[k]; dirty = true; }
    idleOnly = R._idle;
  }

  // Buildings and cities grow in with a spring, or bounce when they level up
  function tileScale(i, now) {
    const f = R.tfx[i];
    if (!f) return 1;
    const k = (now - f.t0) / (f.kind === 'bounce' ? 480 : 600);
    if (k < 0) return f.kind === 'grow' ? 0.001 : 1;
    if (k >= 1) return 1;
    if (f.kind === 'raise') return 0.55 + 0.45 * elasticOut(k);
    return f.kind === 'grow' ? Math.max(0.001, elasticOut(k)) : 1 + Math.sin(k * Math.PI) * 0.16 * (1 - k * 0.5);
  }
  function drawTileObjects(t, x, y, sx, sy, now, i) {
    const S = R.S;
    const tribeId = T.climateOf(S, t);
    const ts = tileScale(i, now);
    const part = parts.get(i), owned = t.o && S.cities[t.o] ? S.players[S.cities[t.o].o].tribe : tribeId;
    const lm = part && A.landmark(part.id, t, owned);
    if (t.t === 'mountain' || (t.t === 'forest' && !lm)) {
      if (!t.b || t.b === 'peaktemple' || t.b === 'mine' || t.b === 'lumberhut' || t.b === 'foresttemple') {
        const spr = A.terrain(t, tribeId, 0);
        if (ts === 1) A.draw(g, spr, sx, sy); else { g.save(); g.translate(sx, sy + 12); g.scale(ts, ts); A.draw(g, spr, 0, -12); g.restore(); }
      }
    }
    if (t.r) A.draw(g, A.resource(t.r), sx, sy);
    if (t.ruin) A.draw(g, A.ruin(), sx, sy);
    if (t.village) A.draw(g, A.village(tribeId), sx, sy);
    const yoff = T.db.terrains[t.t] && T.db.terrains[t.t].water ? 6 : 0;
    if (t.b || lm) {
      const spr = lm || A.building(t.b, owned);
      if (ts === 1) A.draw(g, spr, sx, sy + yoff); else { g.save(); g.translate(sx, sy + yoff + 12); g.scale(ts, ts); A.draw(g, spr, 0, -12); g.restore(); }
    }
    for (const m of mids.get(i) || []) {
      const crowd = m.cells.some(q => S.tiles[q].u && q !== i);
      if (crowd) g.globalAlpha = 0.55; // somebody is standing behind it
      const [mx, my] = toScreen(m.x, m.y);
      if (ts === 1) A.draw(g, m.spr, mx, my); else { g.save(); g.translate(mx, my + 12); g.scale(ts, ts); A.draw(g, m.spr, 0, -12); g.restore(); }
      g.globalAlpha = 1;
    }
    if (t.city) {
      const c = S.cities[t.city];
      if (c) {
        const owner = S.players[c.o].tribe;
        const walled = T.walled(S, c), parks = c.parks + T.mosaicEffect(S, c, 'park');
        const wood = !c.walls;
        if (walled) A.draw(g, A.wallsBack(owner, wood), sx, sy);
        const old = R.grow[i];
        const spr = A.city(old && now < old.t0 ? old.from : c.level, owner, T.isCapitalOf(S, c));
        if (ts === 1) A.draw(g, spr, sx, sy); else { g.save(); g.translate(sx, sy + 14); g.scale(ts, ts * (2 - Math.min(1.1, ts) * 0.98)); A.draw(g, spr, 0, -14); g.restore(); }
        if (parks) for (let k = 0; k < Math.min(parks, 2); k++) A.gem(g, sx - 26 + k * 52, sy + 3, 6, '#4f9e45');
        if (walled) A.draw(g, A.wallsFront(owner, wood), sx, sy);
      }
    }
    const u = t.u && S.units[t.u];
    if (u && !R.unitAnim[u.id]) drawUnitAt(u, sx, sy + yoff, now);
    // Units in motion draw at their current position
    for (const [id, an] of Object.entries(R.unitAnim)) {
      const q = S.units[id]; if (!q) continue;
      const pos = animPos(an, now);
      if (Math.round(pos[0]) === x && Math.round(pos[1]) === y) {
        const [ax, ay] = toScreen(pos[0], pos[1]);
        const f = pos[2];
        const naval = T.unitDef(S, q.o, q.t).naval;
        let hop = 0, sq = 1;
        if (f >= 0 && !naval) {
          hop = Math.sin(f * Math.PI) * 13;
          sq = f < 0.14 ? 0.82 + (f / 0.14) * 0.18 : 1 + Math.sin(f * Math.PI) * 0.07;
        } else if (naval) hop = Math.sin(now / 140) * 1.5;
        const wy = T.db.terrains[t.t] && T.db.terrains[t.t].water ? 6 : 0;
        drawUnitAt(q, ax, ay + wy - hop, now, true, sq);
      }
    }
  }

  function animPos(an, now) {
    if (now < an.t0) return [an.path[0][0], an.path[0][1], -1];
    const k = Math.min(1, (now - an.t0) / an.d) * (an.path.length - 1);
    const i = Math.min(an.path.length - 2, Math.floor(k)), f = k - i;
    if (an.path.length < 2) return [an.path[0][0], an.path[0][1], 0];
    return [an.path[i][0] + (an.path[i + 1][0] - an.path[i][0]) * f, an.path[i][1] + (an.path[i + 1][1] - an.path[i][1]) * f, f];
  }

  function unitXform(u, now, moving) {
    const r = { ox: 0, oy: 0, sx: 1, sy: 1, flash: 0, alpha: 1 };
    const f = R.ufx[u.id];
    if (f) {
      if (f.lunge) {
        const k = (now - f.lunge.t0) / f.lunge.d;
        if (k >= 0 && k < 1) {
          const s = (k < 0.45 ? easeOut(k / 0.45) : 1 - easeOut((k - 0.45) / 0.55)) * f.lunge.amp;
          r.ox += f.lunge.dx * s; r.oy += f.lunge.dy * s;
          r.sx *= 1 + 0.08 * Math.sin(k * Math.PI); r.sy *= 1 - 0.05 * Math.sin(k * Math.PI);
        }
      }
      if (f.hit) {
        const k = (now - f.hit.t0) / 320;
        if (k >= 0 && k < 1) { r.ox += Math.sin(k * 40) * 4 * (1 - k); r.flash = Math.max(0, 1 - k * 2.4); r.sy *= 1 - 0.1 * (1 - k); r.sx *= 1 + 0.05 * (1 - k); }
      }
      if (f.drop) {
        const k = clamp01((now - f.drop.t0) / 460);
        r.oy -= (1 - bounceOut(k)) * 48;
        if (k > 0.33 && k < 0.5) { r.sy *= 0.84; r.sx *= 1.1; }
        r.alpha = Math.min(1, k * 5);
      }
      if (f.pop) {
        const k = (now - f.pop.t0) / 360;
        if (k >= 0 && k < 1) { const s = Math.sin(k * Math.PI); r.oy -= s * 10; r.sy *= 1 + s * 0.13; r.sx *= 1 - s * 0.05; }
      }
    }
    // Units that can still act breathe; on the title screen everyone does
    const S = R.S;
    const ready = R.demo || (!moving && u.o === S.cur && !u.moved && T.Game && T.Game.isLocal && T.Game.isLocal(u.o));
    if (ready && !R.reduce) {
      let ph = 0; for (let i = 0; i < u.id.length; i++) ph += u.id.charCodeAt(i) * (i + 1);
      const b = Math.sin(now / 330 + ph);
      r.sy *= 1 + b * 0.028; r.sx *= 1 - b * 0.012;
      R._idle = true;
    }
    return r;
  }

  function drawUnitAt(u, sx, sy, now, moving, squash) {
    const S = R.S;
    if (!R.demo && !T.unitVisible(S, R.viewer, u)) return;
    const tribe = S.players[u.o].tribe;
    const spent = u.o === S.cur && u.moved && u.attacked && !u.canEscape && !u.persist;
    const hides = T.perk(S, u.o, 'hideIn');
    const hidden = !u.revealed && (T.hasSkill(S, u, 'stealth') || (!!hides && hides.includes(T.tile(S, u.x, u.y).t)));
    const xf = unitXform(u, now, moving);
    if (squash) { xf.sy *= squash; xf.sx *= 2 - squash; }
    let alpha = xf.alpha;
    if (hidden) alpha *= u.o === R.viewer ? 0.6 : 0.8;
    else if (spent) alpha *= 0.72;
    const spr = A.unit(u.t, tribe);
    const fx = sx + xf.ox, fy = sy + 6 + xf.oy;
    if (xf.oy < -2 || moving) A.draw(g, { img: shadowSpr(), x: -14, y: -5, w: 28, h: 10 }, sx, sy + 6);
    drawScaled(spr, fx, fy, xf.sx, xf.sy, alpha);
    if (xf.flash > 0) drawScaled(white(spr), fx, fy, xf.sx, xf.sy, xf.flash * 0.9);
    if (moving) return;
    sx += xf.ox; sy += xf.oy;

    // Health badge
    const col = T.db.tribes[tribe].color;
    const hp = String(Math.ceil(u.hp));
    const bx = sx + 17, by = sy + 8, bw = hp.length > 1 ? 15 : 11;
    g.fillStyle = col;
    g.beginPath(); g.moveTo(bx - bw / 2 - 2, by); g.lineTo(bx - bw / 2 + 1, by - 6); g.lineTo(bx + bw / 2 - 1, by - 6); g.lineTo(bx + bw / 2 + 2, by); g.lineTo(bx + bw / 2 - 1, by + 6); g.lineTo(bx - bw / 2 + 1, by + 6); g.closePath(); g.fill();
    g.fillStyle = '#fff';
    g.font = '700 9.5px ' + uiFont;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(hp, bx, by + 0.5);
    if (u.vet) { A.star(g, bx - bw / 2 - 5, by, 4, '#ffd76a'); }
  }
  const uiFont = "'Nunito Sans','Trebuchet MS',system-ui,sans-serif";
  let shadowC = null;
  function shadowSpr() {
    if (shadowC) return shadowC;
    shadowC = document.createElement('canvas'); shadowC.width = 56; shadowC.height = 20;
    const q = shadowC.getContext('2d');
    q.fillStyle = 'rgba(10,30,30,.25)'; q.beginPath(); q.ellipse(28, 10, 26, 8, 0, 0, 7); q.fill();
    return shadowC;
  }

  function drawRoads(vis, isExplored) {
    const S = R.S, n = S.size;
    g.lineCap = 'round';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, t = S.tiles[i];
      if (!(t.road || t.city) || !isExplored(i)) continue;
      const [sx, sy] = toScreen(x, y);
      if (!vis(sx, sy)) continue;
      const links = [[1, 0], [0, 1], [1, 1], [1, -1]].filter(([dx, dy]) => T.inb(S, x + dx, y + dy) && (T.tile(S, x + dx, y + dy).road || T.tile(S, x + dx, y + dy).city) && (t.road || T.tile(S, x + dx, y + dy).road));
      const water = T.db.terrains[t.t] && T.db.terrains[t.t].water;
      for (const [dx, dy] of links) {
        const [ex, ey] = toScreen(x + dx, y + dy);
        g.strokeStyle = 'rgba(60,40,20,.35)'; g.lineWidth = 9;
        g.beginPath(); g.moveTo(sx, sy + 1); g.lineTo(ex, ey + 1); g.stroke();
        g.strokeStyle = A.palette.road; g.lineWidth = 6;
        g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke();
      }
      if (t.road && (!links.length || water)) { g.fillStyle = A.palette.road; g.beginPath(); g.ellipse(sx, sy + (water ? 2 : 0), 11, 6, 0, 0, 7); g.fill(); }
    }
  }

  function drawBorders(vis, isExplored, now) {
    const S = R.S, n = S.size;
    const ownerOf = t => (t.o && S.cities[t.o] && !(R.claim[t.y * n + t.x] > now) ? S.cities[t.o].o : -1);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, t = S.tiles[i], o = ownerOf(t);
      if (o < 0 || !isExplored(i)) continue;
      const [sx, sy] = toScreen(x, y);
      if (!vis(sx, sy)) continue;
      const col = T.db.tribes[S.players[o].tribe].color;
      const yy = T.db.terrains[t.t] && T.db.terrains[t.t].water ? sy + 6 : sy;
      g.fillStyle = col; g.globalAlpha = 0.14;
      g.beginPath(); g.moveTo(sx - HW, yy); g.lineTo(sx, yy - HH); g.lineTo(sx + HW, yy); g.lineTo(sx, yy + HH); g.closePath(); g.fill();
      g.globalAlpha = 1;
      const edges = [
        [0, -1, sx - HW, yy, sx, yy - HH], [1, 0, sx, yy - HH, sx + HW, yy],
        [0, 1, sx + HW, yy, sx, yy + HH], [-1, 0, sx, yy + HH, sx - HW, yy],
      ];
      g.strokeStyle = col; g.lineWidth = 2.6; g.lineCap = 'round';
      for (const [dx, dy, a, b, c, d] of edges) {
        const q = T.inb(S, x + dx, y + dy) ? S.tiles[(y + dy) * n + x + dx] : null;
        if (q && ownerOf(q) === o) continue;
        g.beginPath(); g.moveTo(a * 0.97 + sx * 0.03, b * 0.97 + yy * 0.03); g.lineTo(c * 0.97 + sx * 0.03, d * 0.97 + yy * 0.03); g.stroke();
      }
    }
  }

  // ---------- Finished mosaics ----------
  /* Worked out at the start of each frame: `parts` says which mosaic a tile is part of, `mids` which
     buildings stand between tiles (listed under the tile in front), and `joined` the tiles of each city
     that form one place together. */
  let parts = new Map(), mids = new Map(), joined = [];
  function findMosaics(now) {
    const S = R.S, n = S.size;
    parts = new Map(); mids = new Map(); joined = [];
    for (const c of Object.values(S.cities)) {
      const set = new Set(), links = [];
      for (const [id, cells] of Object.entries(c.mosaics || {})) {
        if (!T.db.mosaics[id] || !cells.length || R.hold[c.id + ':' + id] > now) continue;
        const home = c.y * n + c.x, all = T.db.mosaicShapes[id] && T.db.mosaicShapes[id][0].some(q => q[2] === 'city') ? [...cells, home] : cells;
        for (const i of cells) { parts.set(i, { id, c }); set.add(i); }
        if (all.length > cells.length) set.add(home);
        const floor = A.landmarkFloor(id);
        for (const a of all) for (const b of all) if (a < b && T.dist(a % n, Math.floor(a / n), b % n, Math.floor(b / n)) === 1) links.push([a, b, floor]);
        const spr = A.landmarkMid(id, S.players[c.o].tribe);
        if (spr) {
          const front = cells.reduce((p, q) => (q % n + Math.floor(q / n) >= p % n + Math.floor(p / n) ? q : p));
          const at = { spr, cells, x: cells.reduce((k, q) => k + q % n, 0) / cells.length, y: cells.reduce((k, q) => k + Math.floor(q / n), 0) / cells.length };
          mids.set(front, [...(mids.get(front) || []), at]);
        }
      }
      if (set.size) joined.push({ set, links });
    }
  }
  const level0 = i => { const t = R.S.tiles[i], [sx, sy] = toScreen(t.x, t.y), wet = T.db.terrains[t.t] && T.db.terrains[t.t].water; return [sx, wet ? sy + 6 : sy, wet]; };
  // The shared floor: every tile of a mosaic, and a path wherever two of them only touch at a corner
  function drawFloors(vis, isExplored) {
    for (const { set, links } of joined) {
      for (const i of set) {
        const part = parts.get(i), floor = part && A.landmarkFloor(part.id);
        if (!floor || !isExplored(i)) continue;
        const [sx, sy, wet] = level0(i);
        if (!vis(sx, sy) || wet) continue;
        g.globalAlpha = 0.62; g.fillStyle = floor; diamond(sx, sy, 1); g.fill(); g.globalAlpha = 1;
      }
      g.lineCap = 'round';
      for (const [a, b, floor] of links) {
        if (!floor || !isExplored(a) || !isExplored(b)) continue;
        const [ax, ay] = level0(a), [bx, by] = level0(b);
        if (!vis(ax, ay)) continue;
        g.strokeStyle = A.shade(floor, -0.28); g.lineWidth = 17; g.beginPath(); g.moveTo(ax, ay + 1.5); g.lineTo(bx, by + 1.5); g.stroke();
        g.strokeStyle = floor; g.lineWidth = 14; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
      }
    }
  }
  // One thin gold line around the whole place
  function drawRims(vis, isExplored) {
    const S = R.S, n = S.size;
    g.lineCap = 'round';
    for (const { set } of joined) for (const i of set) {
      if (!isExplored(i)) continue;
      const x = i % n, y = Math.floor(i / n), [sx, sy] = level0(i);
      if (!vis(sx, sy)) continue;
      const w = HW * 0.93, v = HH * 0.93;
      for (const [dx, dy, a, b, c, d] of [[0, -1, sx - w, sy, sx, sy - v], [1, 0, sx, sy - v, sx + w, sy], [0, 1, sx + w, sy, sx, sy + v], [-1, 0, sx, sy + v, sx - w, sy]]) {
        if (T.inb(S, x + dx, y + dy) && set.has((y + dy) * n + x + dx)) continue;
        g.strokeStyle = 'rgba(70,45,5,.35)'; g.lineWidth = 4.5; g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke();
        g.strokeStyle = '#ffd35c'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke();
      }
    }
  }
  // A Grand Mosaic that stands sends light from its four stones to the city
  function drawGrandLight(vis, isExplored, now) {
    const S = R.S;
    if (!S.grand) return;
    for (const p of S.players) {
      const q = p.grand !== undefined && T.grandState(S, p.id);
      if (!q || !q.done) continue;
      const [cx, cy] = toScreen(q.city.x, q.city.y);
      if (!vis(cx, cy) || !isExplored(T.idx(S, q.city.x, q.city.y))) continue;
      const k = R.reduce ? 0.7 : 0.55 + Math.sin(now / 420) * 0.2;
      g.lineCap = 'round';
      for (const [x, y] of q.stones) {
        const [sx, sy] = toScreen(x, y);
        for (const [w, a] of [[7, 0.22], [2.2, 0.9]]) { g.globalAlpha = a * k; g.strokeStyle = '#ffe9a0'; g.lineWidth = w; g.beginPath(); g.moveTo(sx, sy - 60); g.quadraticCurveTo((sx + cx) / 2, (sy + cy) / 2 - 104, cx, cy - 84); g.stroke(); }
      }
      g.globalAlpha = 0.85 * k; g.fillStyle = '#fff6d4'; g.beginPath(); g.moveTo(cx - 7, cy - 88); g.lineTo(cx, cy - 104); g.lineTo(cx + 7, cy - 88); g.lineTo(cx, cy - 72); g.closePath(); g.fill();
      g.globalAlpha = 1;
    }
  }
  // Where a pattern could go: finished cells solid, missing ones pulsing with a ghost of what belongs there
  function drawPlan(now) {
    const S = R.S, pulse = R.reduce ? 0.8 : 0.65 + Math.sin(now / 260) * 0.2;
    for (const [x, y, what, done] of R.plan.cells) {
      const [sx, sy0] = toScreen(x, y), t = T.tile(S, x, y);
      const sy = T.db.terrains[t.t].water ? sy0 + 6 : sy0;
      g.globalAlpha = done ? 1 : pulse;
      g.strokeStyle = done ? '#7fe08a' : '#ffc83d'; g.lineWidth = 4; diamond(sx, sy, 0.9); g.stroke();
      if (!done) {
        g.fillStyle = 'rgba(255,200,61,.25)'; diamond(sx, sy, 0.9); g.fill();
        if (T.db.buildings[what]) A.draw(g, A.building(what, S.players[R.viewer].tribe), sx, sy);
        else if (what === 'road') { g.strokeStyle = A.palette.road; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(sx - 22, sy); g.lineTo(sx + 22, sy); g.stroke(); }
      }
    }
    g.globalAlpha = 1;
    if (!R.reduce) dirty = true;
  }

  function diamond(sx, sy, k) {
    g.beginPath();
    g.moveTo(sx - HW * k, sy); g.lineTo(sx, sy - HH * k); g.lineTo(sx + HW * k, sy); g.lineTo(sx, sy + HH * k);
    g.closePath();
  }

  function drawHighlightsUnder(vis) {
    const now = performance.now();
    if (R.sel && R.S) {
      const [sx, sy] = toScreen(R.sel.x, R.sel.y);
      const k = clamp01((now - selT0) / 240), s = 1.3 - 0.36 * backOut(k);
      g.fillStyle = 'rgba(255,245,190,.28)'; diamond(sx, sy, Math.min(0.97, s)); g.fill();
      g.strokeStyle = '#fff5c2'; g.lineWidth = 3; diamond(sx, sy, s); g.stroke();
    }
    if (R.reach) for (const k of Object.keys(R.reach)) {
      const n = R.reach[k];
      const [sx, sy] = toScreen(n.x, n.y);
      if (!vis(sx, sy)) continue;
      const s = reachScale(n, now);
      if (s <= 0) continue;
      g.fillStyle = 'rgba(255,255,255,.3)'; diamond(sx, sy, 0.92 * s); g.fill();
    }
  }

  // Move markers ripple outward from the selected unit
  function reachScale(n, now) {
    const d = R.sel ? Math.max(Math.abs(n.x - R.sel.x), Math.abs(n.y - R.sel.y)) : 0;
    const k = clamp01((now - reachT0 - (d - 1) * 45) / 220);
    return k <= 0 ? 0 : backOut(k);
  }
  function drawTargets(vis, now) {
    if (R.reach) for (const k of Object.keys(R.reach)) {
      const n = R.reach[k];
      const [sx0, sy0] = toScreen(n.x, n.y);
      if (!vis(sx0, sy0)) continue;
      const s = reachScale(n, now);
      if (s <= 0) continue;
      g.save(); g.translate(sx0, sy0); g.scale(s, s);
      const sx = 0, sy = 0;
      g.fillStyle = '#ffffff';
      g.beginPath(); g.moveTo(sx - 9, sy); g.lineTo(sx, sy - 5); g.lineTo(sx + 9, sy); g.lineTo(sx, sy + 5); g.closePath(); g.fill();
      g.fillStyle = '#2a83ad';
      g.beginPath(); g.moveTo(sx - 4.5, sy); g.lineTo(sx, sy - 2.5); g.lineTo(sx + 4.5, sy); g.lineTo(sx, sy + 2.5); g.closePath(); g.fill();
      g.restore();
    }
    if (R.targets) {
      const pulse = 0.85 + Math.sin(now / 240) * 0.08;
      const appear = backOut(clamp01((now - reachT0) / 260));
      for (const tg of R.targets) {
        const [sx, sy] = toScreen(tg.x, tg.y);
        g.strokeStyle = '#ff4d4d'; g.lineWidth = 3.5;
        diamond(sx, sy, pulse * appear); g.stroke();
        g.fillStyle = 'rgba(255,77,77,.16)'; diamond(sx, sy, pulse * appear); g.fill();
        if (tg.label) {
          g.font = '800 13px ' + uiFont; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.lineWidth = 3.5; g.strokeStyle = '#3c0a0a'; g.strokeText(tg.label, sx, sy - 48);
          g.fillStyle = '#fff'; g.fillText(tg.label, sx, sy - 48);
        }
      }
      if (R.targets.length) dirty = true;
    }
    if (R.plan) drawPlan(now);
    if (R.hint) drawHint(now);
  }
  // The tutorial's pointer: a gold ring on the tile and an arrow bobbing above it
  function drawHint(now) {
    const [sx, sy] = toScreen(R.hint.x, R.hint.y);
    const k = R.reduce ? 0 : now / 260;
    g.strokeStyle = '#ffc83d'; g.lineWidth = 4;
    diamond(sx, sy, 0.94 + Math.sin(k) * 0.05); g.stroke();
    const y = sy - 74 + Math.sin(k) * 6;
    g.beginPath(); g.moveTo(sx, y + 20); g.lineTo(sx - 15, y); g.lineTo(sx - 6, y); g.lineTo(sx - 6, y - 16); g.lineTo(sx + 6, y - 16); g.lineTo(sx + 6, y); g.lineTo(sx + 15, y); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = '#3a2600'; g.stroke();
    g.fillStyle = '#ffc83d'; g.fill();
    if (!R.reduce) dirty = true;
  }

  function drawCityLabels(vis, isExplored) {
    const S = R.S;
    for (const c of Object.values(S.cities)) {
      const i = c.y * S.size + c.x;
      if (!isExplored(i)) continue;
      const [sx, sy] = toScreen(c.x, c.y);
      if (!vis(sx, sy)) continue;
      const tribe = T.db.tribes[S.players[c.o].tribe];
      const yl = sy + 24;
      const pips = c.level + 1;
      const pw = Math.min(70, 8 * pips + 2);
      g.font = '800 10.5px ' + uiFont; g.textAlign = 'center'; g.textBaseline = 'middle';
      const tw = g.measureText(c.name).width;
      const bw = Math.max(tw + 22, pw + 8);
      g.fillStyle = 'rgba(13,32,42,.82)';
      g.beginPath(); g.moveTo(sx - bw / 2 - 3, yl); g.lineTo(sx - bw / 2 + 2, yl - 8); g.lineTo(sx + bw / 2 - 2, yl - 8); g.lineTo(sx + bw / 2 + 3, yl); g.lineTo(sx + bw / 2 - 2, yl + 16); g.lineTo(sx - bw / 2 + 2, yl + 16); g.closePath(); g.fill();
      g.fillStyle = tribe.color;
      g.fillRect(sx - bw / 2 + 4, yl - 4, 9, 7);
      g.fillStyle = '#fff'; g.fillText(c.name, sx + 7, yl - 0.3);
      const step = Math.min(8, (bw - 6) / pips);
      const px0 = sx - step * pips / 2;
      for (let k = 0; k < pips; k++) {
        g.fillStyle = k < c.pop ? '#7fe08a' : (c.pop < 0 && k < -c.pop ? '#ff6a5a' : 'rgba(255,255,255,.28)');
        g.fillRect(px0 + k * step + 0.6, yl + 8, step - 1.4, 4.5);
      }
    }
  }

  function drawFx(now) {
    const keep = [];
    for (const f of R.fx) {
      const life = f.kind === 'ghost' ? (now - f.t0 - (f.hold || 0)) / f.d : (now - f.t0 - f.delay) / f.d;
      if (life >= 1) continue;
      keep.push(f);
      if (life < 0 && f.kind !== 'ghost') continue;
      const k = Math.max(0, life);
      const [sx, sy] = toScreen(f.x, f.y);
      const sd = f.seed;
      switch (f.kind) {
        case 'text': case 'num': {
          const size = f.size || 19;
          const sc = k < 0.12 ? 0.3 + backOut(k / 0.12) * 1.05 : k < 0.26 ? 1.35 - (k - 0.12) / 0.14 * 0.35 : 1;
          const yy = sy - 34 - (f.lift || 0) - easeOut(k) * 26;
          const xx = sx + (rnd(sd, 1) - 0.5) * 10;
          g.save(); g.translate(xx, yy); g.scale(sc, sc);
          g.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
          g.font = '900 ' + size + 'px ' + uiFont; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = 'rgba(20,10,10,.7)';
          g.strokeText(f.text, 0, 0);
          g.fillStyle = f.color || '#fff'; g.fillText(f.text, 0, 0);
          if (f.tess) A.tessera(g, g.measureText(f.text).width / 2 + size * 0.6, 0, size * 0.5);
          g.restore();
          break;
        }
        case 'shot': {
          const [ex, ey] = toScreen(f.tx, f.ty);
          const arc = f.big ? 70 : 44;
          const at = q => [sx + (ex - sx) * q, sy + (ey - sy) * q - Math.sin(q * Math.PI) * arc - 22 * (1 - q) - 8];
          const [px, py] = at(k);
          if (f.arrow) {
            const [qx, qy] = at(Math.max(0, k - 0.06));
            const ang = Math.atan2(py - qy, px - qx);
            g.save(); g.translate(px, py); g.rotate(ang);
            g.strokeStyle = '#5a3d1e'; g.lineWidth = 2; g.beginPath(); g.moveTo(-14, 0); g.lineTo(0, 0); g.stroke();
            g.fillStyle = '#d8dde0'; g.beginPath(); g.moveTo(4, 0); g.lineTo(-2, -2.5); g.lineTo(-2, 2.5); g.closePath(); g.fill();
            g.fillStyle = '#f2ece0'; g.beginPath(); g.moveTo(-14, 0); g.lineTo(-18, -3); g.lineTo(-11, 0); g.lineTo(-18, 3); g.closePath(); g.fill();
            g.restore();
          } else {
            for (let i = 1; i <= 3; i++) {
              const [tx2, ty2] = at(Math.max(0, k - i * 0.05));
              g.globalAlpha = 0.25 / i; A.gem(g, tx2, ty2, 5, '#cfc8bb');
            }
            g.globalAlpha = 1;
            g.save(); g.translate(px, py); g.rotate(k * 9); A.gem(g, 0, 0, f.big ? 6.5 : 3.5, f.color || '#3c3c3c'); g.restore();
          }
          break;
        }
        case 'burst':
          for (let i = 0; i < 10; i++) {
            const a = i / 10 * 6.283 + sd, r = 8 + easeOut(k) * 42;
            g.globalAlpha = 1 - k;
            A.gem(g, sx + Math.cos(a) * r, sy + Math.sin(a) * r * 0.55 - k * 22, 4.5 * (1 - k * 0.6), f.color || '#fff');
          }
          g.globalAlpha = 1;
          break;
        case 'ring':
          g.globalAlpha = 1 - k; g.strokeStyle = f.color || '#fff'; g.lineWidth = 4 * (1 - k) + 1;
          diamond(sx, sy, 0.4 + easeOut(k) * 1.1); g.stroke(); g.globalAlpha = 1;
          break;
        case 'sweep': { // the border washing outward over one tile
          const rise = easeOut(Math.min(1, k * 2.4));
          g.globalAlpha = (k < 0.4 ? rise : 1 - (k - 0.4) / 0.6) * 0.42; g.fillStyle = f.color; diamond(sx, sy, 0.6 + rise * 0.4); g.fill();
          g.strokeStyle = '#fff'; g.lineWidth = 1.6; diamond(sx, sy, 0.6 + rise * 0.4); g.stroke();
          g.globalAlpha = 1;
          break;
        }
        case 'inlay': { // gold running round a tile as its mosaic is finished
          g.globalAlpha = k < 0.7 ? 1 : (1 - k) / 0.3;
          g.fillStyle = f.color; const a0 = g.globalAlpha; g.globalAlpha = a0 * 0.45; diamond(sx, sy, 0.95 * easeOut(Math.min(1, k * 3))); g.fill();
          g.globalAlpha = a0; g.strokeStyle = '#ffe9a8'; g.lineWidth = 5; diamond(sx, sy, 0.95 + easeOut(k) * 0.12); g.stroke();
          g.globalAlpha = 1;
          break;
        }
        case 'tap':
          g.globalAlpha = (1 - k) * 0.8; g.strokeStyle = '#ffffff'; g.lineWidth = 2.5;
          diamond(sx, sy, 0.55 + easeOut(k) * 0.45); g.stroke(); g.globalAlpha = 1;
          break;
        case 'ghost': {
          const spr = A.unit(f.t, f.tribe);
          const dir = rnd(sd, 2) < 0.5 ? -1 : 1;
          g.save(); g.translate(sx, sy + 6 + easeOut(k) * 8); g.rotate(dir * easeOut(k) * 1.15);
          g.globalAlpha = 1 - k * k;
          A.draw(g, spr, 0, 0);
          if (life < 0.15) { g.globalAlpha = 0.9 * (1 - Math.max(0, life) / 0.15); A.draw(g, white(spr), 0, 0); }
          g.restore(); g.globalAlpha = 1;
          break;
        }
        case 'dust': {
          const n = f.big ? 9 : 6, R0 = f.big ? 30 : 20;
          for (let i = 0; i < n; i++) {
            const a = i / n * 6.283 + sd;
            const r = 6 + easeOut(k) * R0;
            g.globalAlpha = (1 - k) * 0.75;
            A.gem(g, sx + Math.cos(a) * r, sy + 6 + Math.sin(a) * r * 0.5 - k * 8, (1 - k) * 4.5 + 2, '#e9dfc6');
          }
          g.globalAlpha = 1;
          break;
        }
        case 'ripple':
          for (let i = 0; i < 2; i++) {
            const q = clamp01(k * 1.2 - i * 0.2);
            g.globalAlpha = (1 - q) * 0.7; g.strokeStyle = '#ffffff'; g.lineWidth = 2;
            g.beginPath(); g.ellipse(sx, sy + 8, 10 + q * (f.big ? 36 : 24), (10 + q * (f.big ? 36 : 24)) * 0.5, 0, 0, 7); g.stroke();
          }
          g.globalAlpha = 1;
          break;
        case 'sparks':
          g.strokeStyle = f.color || '#fff'; g.lineCap = 'round';
          for (let i = 0; i < 8; i++) {
            const a = i / 8 * 6.283 + sd, r0 = 6 + easeOut(k) * 18, r1 = r0 + 10 * (1 - k);
            g.globalAlpha = 1 - k; g.lineWidth = 3 * (1 - k) + 0.5;
            g.beginPath(); g.moveTo(sx + Math.cos(a) * r0, sy - 18 + Math.sin(a) * r0 * 0.7); g.lineTo(sx + Math.cos(a) * r1, sy - 18 + Math.sin(a) * r1 * 0.7); g.stroke();
          }
          g.globalAlpha = 1;
          break;
        case 'shards': case 'confetti': {
          const conf = f.kind === 'confetti';
          const n = conf ? 30 : 12, t = k * f.d / 1000;
          for (let i = 0; i < n; i++) {
            const a = rnd(sd, i) * 6.283, sp = conf ? 60 + rnd(sd, i + 50) * 110 : 40 + rnd(sd, i + 50) * 70;
            const vx = Math.cos(a) * sp * (conf ? 0.8 : 1), vy = -(conf ? 170 : 110) - rnd(sd, i + 90) * 90;
            const gr = conf ? 380 : 420;
            const px = sx + vx * t, py = sy - 16 + vy * t + gr * t * t;
            const c = conf ? f.colors[i % f.colors.length] : (i % 3 ? f.color : A.shade(f.color, -0.35));
            g.globalAlpha = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1;
            g.save(); g.translate(px, py); g.rotate(t * (6 + rnd(sd, i + 7) * 8));
            g.fillStyle = c;
            if (conf) { const w = 3.5 * Math.abs(Math.cos(t * 9 + i)) + 0.6; g.fillRect(-w / 2, -2.5, w, 5); }
            else { g.beginPath(); g.moveTo(0, -4); g.lineTo(4, 3); g.lineTo(-3.5, 2.5); g.closePath(); g.fill(); }
            g.restore();
          }
          g.globalAlpha = 1;
          break;
        }
        case 'smoke':
          for (let i = 0; i < 6; i++) {
            const a = rnd(sd, i) * 6.283;
            const r = 4 + easeOut(k) * 16;
            g.globalAlpha = (1 - k) * 0.55;
            A.gem(g, sx + Math.cos(a) * r, sy - 10 - easeOut(k) * (24 + rnd(sd, i + 3) * 18), 5 + k * 9, '#b9b6ad');
          }
          g.globalAlpha = 1;
          break;
        case 'sparkle':
          for (let i = 0; i < 7; i++) {
            const q = clamp01(k * 1.4 - rnd(sd, i) * 0.4);
            if (q <= 0 || q >= 1) continue;
            const px = sx + (rnd(sd, i + 20) - 0.5) * 60, py = sy - 10 - rnd(sd, i + 40) * 40 - q * 14;
            const s = Math.sin(q * Math.PI) * 6;
            g.fillStyle = f.color || '#fff';
            g.beginPath(); g.moveTo(px, py - s); g.lineTo(px + s * 0.28, py - s * 0.28); g.lineTo(px + s, py); g.lineTo(px + s * 0.28, py + s * 0.28);
            g.lineTo(px, py + s); g.lineTo(px - s * 0.28, py + s * 0.28); g.lineTo(px - s, py); g.lineTo(px - s * 0.28, py - s * 0.28); g.closePath(); g.fill();
          }
          break;
        case 'resfly': {
          const e = easeOut(k);
          drawScaled(A.resource(f.r), sx, sy - e * 34, 1 + Math.sin(k * Math.PI) * 0.25 - k * 0.4, 1 + Math.sin(k * Math.PI) * 0.25 - k * 0.4, 1 - k * k);
          break;
        }
        case 'popfly': {
          const [ex, ey] = toScreen(f.tx, f.ty);
          const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
          const px = sx + (ex - sx) * e, py = sy - 20 + (ey + 26 - (sy - 20)) * e - Math.sin(k * Math.PI) * 46;
          for (let i = 1; i <= 3; i++) {
            const q = Math.max(0, k - i * 0.05), eq = q < 0.5 ? 2 * q * q : 1 - Math.pow(-2 * q + 2, 2) / 2;
            g.globalAlpha = 0.3 / i;
            A.gem(g, sx + (ex - sx) * eq, sy - 20 + (ey + 26 - (sy - 20)) * eq - Math.sin(q * Math.PI) * 46, 4, '#7fe08a');
          }
          g.globalAlpha = 1;
          A.gem(g, px, py, 5.5 + Math.sin(k * Math.PI) * 2, '#7fe08a');
          break;
        }
      }
    }
    R.fx = keep;
  }
})();
