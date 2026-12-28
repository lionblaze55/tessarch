// Feel: synthesised sound, haptics, and the timeline that turns game events into
// timed animation and audio. Nothing here touches game state.
(function () {
  const T = globalThis.T, R = T.Render;
  const F = T.Feel = {};
  const PREF_KEY = 'tessarch.feel';
  F.prefs = { sound: true, haptics: true, ambience: true, tips: true, speed: 1, updates: true, seenTutorial: false };
  try { Object.assign(F.prefs, JSON.parse(localStorage.getItem(PREF_KEY) || '{}')); } catch (e) { /* storage blocked */ }
  try { if (localStorage.getItem('tessarch.sound') === '0') F.prefs.sound = false; } catch (e) { /* storage blocked */ }
  F.setPref = function (k, v) {
    F.prefs[k] = v;
    try { localStorage.setItem(PREF_KEY, JSON.stringify(F.prefs)); } catch (e) { /* storage blocked */ }
    if (k === 'sound' || k === 'ambience') ambience();
  };

  // ---------- Audio graph ----------
  let ctx = null, master, wetBus, noiseBuf, amb = null;
  function setup(c) {
    ctx = c;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.18;
    master = c.createGain(); master.gain.value = 0.85;
    master.connect(comp); comp.connect(c.destination);
    const verb = c.createConvolver();
    const len = Math.floor(c.sampleRate * 1.3), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    verb.buffer = ir;
    wetBus = c.createGain(); wetBus.gain.value = 0.3;
    wetBus.connect(verb); verb.connect(master);
    noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  }
  // Sound may only start inside a gesture, so the context is created on the first tap
  function unlock() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { setup(new AC()); } catch (e) { ctx = null; return; }
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    ambience();
  }
  addEventListener('pointerdown', unlock, { capture: true, passive: true });
  addEventListener('keydown', unlock, { capture: true });
  document.addEventListener('visibilitychange', () => {
    if (!ctx || !ctx.suspend) return;
    if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {});
  });

  function bus(o) {
    const g = ctx.createGain();
    let node = g;
    if (o.pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan));
      g.connect(p); node = p;
    }
    node.connect(master);
    if (o.wet) { const w = ctx.createGain(); w.gain.value = o.wet; node.connect(w); w.connect(wetBus); }
    return g;
  }
  function env(gain, t, a, d, v) {
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + a);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  const vol = o => (o.v || 0.2) * (o.vol === undefined ? 1 : o.vol);
  function tone(o) {
    const t = ctx.currentTime + (o.t || 0) + 0.006, a = o.a || 0.004;
    const out = bus(o), g = ctx.createGain(), osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + (o.slide || o.d));
    if (o.detune) osc.detune.value = o.detune;
    let src = osc;
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; f.Q.value = o.q || 0.7; osc.connect(f); src = f; }
    if (o.fm) {
      const m = ctx.createOscillator(), mg = ctx.createGain();
      m.frequency.value = o.f * o.fm;
      mg.gain.setValueAtTime(o.f * (o.fmDepth || 2), t);
      mg.gain.exponentialRampToValueAtTime(1, t + a + o.d);
      m.connect(mg); mg.connect(osc.frequency);
      m.start(t); m.stop(t + a + o.d + 0.05);
    }
    src.connect(g); g.connect(out);
    env(g, t, a, o.d, vol(o));
    osc.start(t); osc.stop(t + a + o.d + 0.05);
  }
  function noise(o) {
    const t = ctx.currentTime + (o.t || 0) + 0.006, a = o.a || 0.002;
    const out = bus(o), g = ctx.createGain(), s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = noiseBuf; s.loop = true;
    f.type = o.ft || 'bandpass'; f.Q.value = o.q || 1;
    f.frequency.setValueAtTime(o.f || 1000, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + a + o.d);
    s.connect(f); f.connect(g); g.connect(out);
    env(g, t, a, o.d, vol(o));
    s.start(t, Math.random() * 1.5); s.stop(t + a + o.d + 0.05);
  }
  // A short vowel grunt: a buzzy source through two formant filters
  const VOWELS = [[730, 1090], [570, 840], [300, 870], [520, 1190], [660, 1700], [400, 2000]];
  function grunt(p, pitch, len) {
    const t = ctx.currentTime + (p.t || 0) + 0.006;
    const out = bus({ pan: p.pan, wet: 0.12 }), g = ctx.createGain(), osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(pitch * 1.18, t);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.82, t + len);
    const V = VOWELS[Math.floor(Math.random() * VOWELS.length)];
    for (const [fq, amp] of [[V[0], 1], [V[1], 0.55]]) {
      const f = ctx.createBiquadFilter(), fg = ctx.createGain();
      f.type = 'bandpass'; f.frequency.value = fq; f.Q.value = 5; fg.gain.value = amp;
      osc.connect(f); f.connect(fg); fg.connect(g);
    }
    g.connect(out);
    env(g, t, 0.02, len, 1.1 * (p.vol === undefined ? 1 : p.vol));
    osc.start(t); osc.stop(t + len + 0.08);
  }

  // ---------- The sound set ----------
  const X = (o, p) => Object.assign({}, o, { pan: p.pan, vol: (o.vol === undefined ? 1 : o.vol) * (p.vol === undefined ? 1 : p.vol), t: (o.t || 0) + (p.t || 0) });
  const O = (o, p) => tone(X(o, p)), N = (o, p) => noise(X(o, p));
  const mid = n => 440 * Math.pow(2, (n - 69) / 12);
  const later = (p, dt) => Object.assign({}, p, { t: (p.t || 0) + dt });

  const SFX = {
    tap(p) { O({ f: 900, f2: 640, d: 0.045, v: 0.28 }, p); N({ f: 3400, q: 2, d: 0.02, v: 0.12 }, p); },
    tapGold(p) { O({ f: 880, d: 0.05, v: 0.16 }, p); O({ f: 1320, d: 0.08, v: 0.14, t: 0.04 }, p); },
    select(p) { O({ type: 'triangle', f: 540, f2: 480, d: 0.08, v: 0.3 }, p); N({ f: 2600, q: 2, d: 0.025, v: 0.12 }, p); },
    deselect(p) { O({ f: 480, f2: 300, d: 0.07, v: 0.22 }, p); },
    open(p) { N({ f: 500, f2: 2200, d: 0.15, v: 0.5, q: 0.8 }, p); },
    error(p) { O({ type: 'square', f: 150, d: 0.07, v: 0.06, lp: 900 }, p); O({ type: 'square', f: 118, d: 0.12, v: 0.06, lp: 900, t: 0.1 }, p); },
    step(p) { N({ ft: 'lowpass', f: 520, d: 0.05, v: 0.4 }, p); O({ f: 115, f2: 60, d: 0.06, v: 0.3 }, p); },
    hoof(p) { N({ f: 1500, q: 3, d: 0.03, v: 0.5 }, p); N({ f: 1100, q: 3, d: 0.03, v: 0.4, t: 0.07 }, p); O({ f: 260, f2: 170, d: 0.04, v: 0.2 }, p); },
    row(p) { N({ f: 700, f2: 280, d: 0.28, v: 0.5, q: 0.7, wet: 0.2 }, p); O({ type: 'triangle', f: 190, f2: 150, d: 0.06, v: 0.05 }, p); },
    swing(p) { N({ f: 300, f2: 2600, d: 0.13, v: 0.9, q: 0.9 }, p); },
    thwack(p) { N({ ft: 'lowpass', f: 1800, d: 0.07, v: 0.4 }, p); O({ type: 'triangle', f: 190, f2: 55, d: 0.14, v: 0.45 }, p); },
    clang(p) { SFX.thwack(p); O({ f: 1320, d: 0.28, v: 0.07, fm: 1.41, fmDepth: 1.5, wet: 0.3 }, p); },
    bow(p) { O({ type: 'triangle', f: 330, f2: 210, d: 0.1, v: 0.22 }, p); N({ ft: 'highpass', f: 2600, f2: 900, d: 0.22, v: 0.06, t: 0.03 }, p); },
    launch(p) { O({ type: 'sawtooth', f: 110, f2: 70, d: 0.18, v: 0.25, lp: 500 }, p); N({ f: 300, f2: 1400, d: 0.3, v: 0.4, t: 0.05 }, p); },
    boom(p) { N({ ft: 'lowpass', f: 700, f2: 110, d: 0.7, v: 0.7, wet: 0.4 }, p); O({ f: 72, f2: 30, d: 0.55, v: 0.6 }, p); },
    hurt(p) { O({ type: 'square', f: 320, f2: 160, d: 0.09, v: 0.12, lp: 1400 }, p); },
    death(p) { N({ ft: 'lowpass', f: 900, f2: 200, d: 0.35, v: 0.35 }, p); O({ type: 'triangle', f: 240, f2: 60, d: 0.45, v: 0.26 }, p); },
    build(p) {
      for (let i = 0; i < 3; i++) { N({ f: 1900, q: 2, d: 0.035, v: 0.22, t: i * 0.12 }, p); O({ f: 720 - i * 70, d: 0.06, v: 0.1, t: i * 0.12 }, p); }
      O({ f: 130, f2: 70, d: 0.18, v: 0.25, t: 0.38 }, p); N({ ft: 'lowpass', f: 600, d: 0.25, v: 0.15, t: 0.38 }, p);
    },
    temple(p) { SFX.build(p); [0, 4, 7, 12].forEach((s, i) => O({ f: mid(76 + s), d: 0.8, v: 0.06, t: 0.5 + i * 0.07, fm: 3.5, fmDepth: 0.7, wet: 0.6 }, p)); },
    monument(p) { SFX.build(p); SFX.horn(later(p, 0.5), [60, 67, 72], 0.18); },
    pluck(p, k) { [0, 4, 7].forEach((s, i) => O({ type: 'triangle', f: mid(72 + (k || 0) + s), d: 0.18, v: 0.14, t: i * 0.06, wet: 0.25 }, p)); },
    hunt(p) { SFX.bow(p); SFX.thwack(later(p, 0.18)); },
    chop(p) {
      for (const dt of [0, 0.14]) { N({ f: 2600, q: 2, d: 0.05, v: 0.35, t: dt }, p); O({ f: 420, f2: 210, d: 0.05, v: 0.15, t: dt }, p); }
      N({ ft: 'lowpass', f: 500, d: 0.4, v: 0.2, t: 0.3 }, p);
    },
    splash(p) { N({ f: 1400, f2: 250, d: 0.45, v: 0.35, q: 0.6, wet: 0.3 }, p); O({ f: 600, f2: 200, d: 0.12, v: 0.08 }, p); },
    fire(p) { for (let i = 0; i < 10; i++) N({ f: 2000 + Math.random() * 3000, q: 4, d: 0.03, v: 0.2, t: Math.random() * 0.6 }, p); N({ ft: 'lowpass', f: 800, d: 0.7, v: 0.12, a: 0.1 }, p); },
    rustle(p) { N({ ft: 'highpass', f: 3000, d: 0.4, v: 0.08, a: 0.12 }, p); [0, 7, 12].forEach((s, i) => O({ f: mid(79 + s), d: 0.3, v: 0.06, t: 0.1 + i * 0.08, wet: 0.5 }, p)); },
    gravel(p) { for (let i = 0; i < 5; i++) N({ f: 900 + i * 90, q: 1.5, d: 0.05, v: 0.24, t: i * 0.07 }, p); },
    crumble(p) { N({ ft: 'lowpass', f: 700, f2: 150, d: 0.6, v: 0.45 }, p); for (let i = 0; i < 4; i++) O({ f: 200 - i * 25, d: 0.08, v: 0.12, t: 0.05 + i * 0.09 }, p); },
    coin(p) { O({ f: 1568, d: 0.07, v: 0.11 }, p); O({ f: 2093, d: 0.22, v: 0.09, t: 0.05, wet: 0.3 }, p); },
    pop(p, k) { const m = Math.pow(1.12, k || 0); O({ f: 520 * m, f2: 800 * m, d: 0.08, v: 0.26, slide: 0.05 }, p); },
    levelup(p) { [0, 4, 7, 12].forEach((s, i) => O({ f: mid(72 + s), d: 0.5, v: 0.12, t: i * 0.08, fm: 3.5, fmDepth: 1, wet: 0.45 }, p)); N({ ft: 'highpass', f: 6000, d: 0.6, v: 0.04, t: 0.3, a: 0.1 }, p); },
    horn(p, seq, len) { len = len || 0.16; seq.forEach((n, i) => O({ type: 'sawtooth', f: mid(n), d: i === seq.length - 1 ? 0.55 : len, v: 0.07, lp: 1600, a: 0.02, t: i * len, wet: 0.35 }, p)); },
    drum(p) { O({ f: 140, f2: 50, d: 0.22, v: 0.5 }, p); N({ ft: 'lowpass', f: 400, d: 0.08, v: 0.3 }, p); },
    capture(p) { SFX.drum(p); SFX.horn(p, [67, 72, 76, 79]); },
    tech(p) { [0, 7, 12, 16, 19].forEach((s, i) => O({ f: mid(76 + s), d: 0.9, v: 0.07, t: i * 0.05, fm: 2.01, fmDepth: 0.8, wet: 0.6 }, p)); N({ f: 2000, f2: 8000, d: 0.5, v: 0.05, a: 0.2 }, p); },
    yourturn(p) { SFX.drum(p); SFX.horn(later(p, 0.08), [64, 69], 0.2); },
    endturn(p) { N({ f: 400, f2: 1600, d: 0.25, v: 0.1 }, p); O({ f: 160, f2: 90, d: 0.2, v: 0.3, t: 0.05 }, p); },
    spawn(p) { SFX.drum(p); N({ ft: 'lowpass', f: 600, d: 0.2, v: 0.15, t: 0.05 }, p); },
    heal(p) { O({ f: 600, f2: 1200, d: 0.45, v: 0.08, wet: 0.6 }, p); [0, 4, 7].forEach((s, i) => O({ f: mid(84 + s), d: 0.25, v: 0.05, t: 0.1 + i * 0.07, wet: 0.5 }, p)); },
    convert(p) { [0, 3, 7].forEach((s, i) => O({ f: mid(64 + s), f2: mid(76 + s), d: 0.8, v: 0.06, a: 0.15, detune: i * 7, wet: 0.7 }, p)); },
    promote(p) { [0, 4, 7, 12, 16].forEach((s, i) => O({ f: mid(79 + s), d: 0.3, v: 0.07, t: i * 0.045, fm: 3, fmDepth: 0.6, wet: 0.4 }, p)); },
    ruin(p) { [0, 3, 7, 10].forEach((s, i) => O({ f: mid(62 + s), d: 0.9, v: 0.07, t: i * 0.12, a: 0.05, wet: 0.8 }, p)); },
    reveal(p) { N({ f: 900, f2: 2600, d: 0.4, v: 0.1, a: 0.1, q: 0.6, wet: 0.5 }, p); },
    // Stones clicking into place, then a warm chord
    mosaic(p, n) {
      for (let i = 0; i < (n || 3); i++) { N({ f: 2600 + i * 300, q: 3, d: 0.04, v: 0.5, t: i * 0.13 }, p); O({ f: 900 + i * 150, d: 0.07, v: 0.16, t: i * 0.13 }, p); }
      [0, 4, 7, 11, 14].forEach((s, i) => O({ f: mid(67 + s), d: 1.3, v: 0.075, t: (n || 3) * 0.13 + i * 0.06, fm: 2.01, fmDepth: 0.7, wet: 0.6 }, p));
    },
    // A great stone set down, a step higher each time
    keystone(p, n) { O({ f: 90, f2: 42, d: 0.5, v: 0.7 }, p); N({ ft: 'lowpass', f: 500, d: 0.3, v: 0.4 }, p); [0, 7, 12].forEach((s, i) => O({ f: mid(55 + (n || 1) * 2 + s), d: 1.4, v: 0.07, t: 0.12 + i * 0.05, fm: 2.01, fmDepth: 0.7, wet: 0.7 }, p)); },
    // A bell for each turn it has stood
    grand(p, left) { left = left === undefined ? 3 : left; for (let i = 0; i < Math.max(1, 5 - left); i++) [0, 12, 19].forEach(s => O({ f: mid(60 + s), d: 1.8, v: 0.07, t: i * 0.42, fm: 3.5, fmDepth: 1.2, wet: 0.8 }, p)); if (left >= 5) SFX.horn(later(p, 0.2), [60, 67, 72, 76, 79], 0.14); },
    shatter(p) { for (let i = 0; i < 7; i++) N({ f: 1800 + Math.random() * 3000, q: 5, d: 0.05, v: 0.4, t: i * 0.045 }, p); SFX.crumble(later(p, 0.05)); },
    season(p, id) {
      N({ f: 500, f2: id === 'winter' ? 3200 : 1500, d: 1.2, v: 0.14, a: 0.4, q: 0.7, wet: 0.5 }, p);
      ({ spring: [72, 76, 79, 84], summer: [67, 72, 76, 79], autumn: [69, 72, 76, 74], winter: [76, 83, 79, 88] }[id] || [67, 72, 79]).forEach((n, i) => O({ f: mid(n), d: 0.9, v: 0.06, t: i * 0.14, fm: 3.5, fmDepth: 0.6, wet: 0.7 }, p));
    },
    connect(p) { O({ f: mid(79), d: 0.25, v: 0.08, fm: 2, fmDepth: 0.5 }, p); O({ f: mid(84), d: 0.4, v: 0.08, t: 0.1, fm: 2, fmDepth: 0.5, wet: 0.4 }, p); },
    reward(p) { SFX.coin(p); SFX.levelup(Object.assign({}, p, { vol: (p.vol === undefined ? 1 : p.vol) * 0.6 })); },
    task(p) { SFX.horn(p, [60, 64, 67, 72], 0.12); },
    gong(p) { O({ f: 98, d: 2.2, v: 0.25, fm: 1.4, fmDepth: 2, wet: 0.6 }, p); N({ ft: 'lowpass', f: 300, d: 0.5, v: 0.15 }, p); },
    victory(p) {
      SFX.drum(p); SFX.horn(p, [60, 64, 67, 72, 67, 72, 76], 0.15);
      [0, 4, 7, 12].forEach(s => O({ type: 'sawtooth', f: mid(60 + s), d: 1.6, v: 0.035, lp: 1800, a: 0.05, t: 1.05, wet: 0.5 }, p));
    },
    defeat(p) { SFX.horn(p, [67, 63, 60, 55], 0.3); },
    creak(p) { O({ type: 'sawtooth', f: 90, f2: 120, d: 0.25, v: 0.2, lp: 420 }, p); },
    whisper(p) { N({ ft: 'highpass', f: 3500, d: 0.22, v: 0.08, a: 0.05 }, p); },
    hum(p) { [0, 7].forEach(s => O({ f: mid(57 + s), d: 0.35, v: 0.06, a: 0.06, wet: 0.5 }, p)); },
  };

  // ---------- Playing ----------
  const last = {};
  F.sfx = function (name, o) {
    o = o || {};
    if (!F.prefs.sound || !ctx || ctx.state !== 'running' || !SFX[name]) return;
    const now = performance.now(), key = name + '@' + Math.round((o.t || 0) * 20);
    if (!o.force && last[key] && now - last[key] < 45) return;
    last[key] = now;
    try { SFX[name](o, ...(o.args || [])); } catch (e) { /* audio is optional */ }
  };
  F.names = Object.keys(SFX);

  // Pans and softens a sound by where it happens relative to the view
  F.at = function (x, y, extra) {
    const out = Object.assign({}, extra);
    if (!R.S || !R.view) return out;
    const [sx, sy] = R.toScreen(x, y), v = R.view();
    const dx = (sx - R.cam.x) * R.cam.z / (v.W / 2), dy = (sy - R.cam.y) * R.cam.z / (v.H / 2);
    const off = Math.max(Math.abs(dx), Math.abs(dy));
    out.pan = Math.max(-0.8, Math.min(0.8, dx * 0.6));
    out.vol = (out.vol === undefined ? 1 : out.vol) * (off < 1.1 ? 1 : Math.max(0.2, 1.6 - off * 0.6));
    return out;
  };

  // A different voice per unit kind and tribe
  F.unitVoice = function (u, extra) {
    const S = R.S; if (!S) return;
    const d = T.unitDef(S, u.o, u.t), art = d.art || {};
    const p = F.at(u.x, u.y, extra);
    if (!F.prefs.sound || !ctx || ctx.state !== 'running') return;
    if (d.naval) { F.sfx('row', p); F.sfx('creak', later(p, 0.05)); return; }
    if (art.model === 'catapult') { F.sfx('creak', p); return; }
    if (d.skills.includes('stealth')) { F.sfx('whisper', p); return; }
    if (d.skills.includes('mend')) { F.sfx('hum', p); return; }
    const tribe = S.players[u.o].tribe || '';
    let h = 0; for (const c of tribe) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const pitch = (art.scale > 1.2 ? 72 : 120 + d.mv * 12) * (0.82 + (h % 40) / 100);
    try { grunt(p, pitch, art.scale > 1.2 ? 0.3 : 0.16); } catch (e) { /* audio is optional */ }
    if (art.mount) F.sfx('hoof', later(p, 0.12));
  };

  F.buzz = function (pattern, delay) {
    if (!F.prefs.haptics || !navigator.vibrate) return;
    const go = () => { try { navigator.vibrate(pattern); } catch (e) { /* not supported */ } };
    if (delay) setTimeout(go, delay); else go();
  };

  // Gentle surf under the map
  function ambience() {
    if (!ctx) return;
    const want = F.prefs.sound && F.prefs.ambience;
    if (want && !amb) {
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      s.buffer = noiseBuf; s.loop = true;
      f.type = 'lowpass'; f.frequency.value = 380;
      g.gain.setValueAtTime(0, ctx.currentTime);
      g.gain.linearRampToValueAtTime(0.03, ctx.currentTime + 2);
      lfo.frequency.value = 0.08; lg.gain.value = 0.02;
      lfo.connect(lg); lg.connect(g.gain);
      s.connect(f); f.connect(g); g.connect(master);
      s.start(); lfo.start();
      amb = { s, lfo, g };
    } else if (!want && amb) {
      const a = amb; amb = null;
      a.g.gain.cancelScheduledValues(ctx.currentTime);
      a.g.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
      setTimeout(() => { try { a.s.stop(); a.lfo.stop(); } catch (e) { /* stopped */ } }, 1200);
    }
  }

  // Renders one sound offline and reports its level. Used by the tests.
  F._measure = async function (name, args) {
    const keep = { ctx, master, wetBus, noiseBuf };
    const off = new OfflineAudioContext(2, 44100 * 3, 44100);
    setup(off);
    SFX[name]({}, ...(args || []));
    ctx = keep.ctx; master = keep.master; wetBus = keep.wetBus; noiseBuf = keep.noiseBuf;
    const buf = await off.startRendering();
    const d = buf.getChannelData(0);
    let peak = 0, sum = 0, n = 0, lastLoud = 0;
    for (let i = 0; i < d.length; i++) {
      const v = Math.abs(d[i]); if (v > peak) peak = v;
      if (v > 0.003) { sum += v * v; n++; lastLoud = i; }
    }
    return { peak: +peak.toFixed(3), rms: +(n ? Math.sqrt(sum / n) : 0).toFixed(3), len: +(lastLoud / 44100).toFixed(2) };
  };

  // ---------- Events to timeline ----------
  const ACT_SOUND = {
    gather: ['pluck', 0], hunt: ['hunt'], fish: ['splash'], whale: ['splash'], clear: ['chop'], burn: ['fire'], grow: ['rustle'],
    demolish: ['crumble'], road: ['gravel'], bridge: ['gravel'], monument: ['monument'],
    temple: ['temple'], foresttemple: ['temple'], peaktemple: ['temple'], seatemple: ['temple'],
  };
  const METAL = ['sword', 'spear', 'lance', 'dagger'];

  /* Returns how many events were visible and how long their animation runs, in ms. */
  F.play = function (events) {
    const G = T.Game, S = G.S, viewer = R.viewer;
    const seen = (x, y) => !!S.players[viewer].explored[T.idx(S, x, y)];
    const mine = o => o === viewer && G.isLocal(o);
    const col = o => T.db.tribes[S.players[o].tribe].color;
    const ms = v => v / 1000;
    let vis = 0, dur = 0, atk = null, impact = 0, dmgN = 0, lastHit = 0, popArrive = 0, levels = 0;

    for (const e of events) {
      switch (e.type) {
        case 'move': {
          const u = S.units[e.u];
          if (!u || !e.path.some(q => seen(q[0], q[1])) || !T.unitVisible(S, viewer, u)) break;
          vis++;
          const steps = Math.max(1, e.path.length - 1);
          const d = Math.min(900, Math.max(240, steps * 200));
          const delay = atk ? impact + 160 : 0;
          R.animateMove(e.u, e.path, d, delay);
          const before = T.db.units[e.t] || {};
          const naval = !!before.naval;
          const mount = (before.art || {}).mount;
          for (let i = 1; i <= steps; i++) {
            const at = delay + d * i / steps;
            const [x, y] = e.path[Math.min(i, e.path.length - 1)];
            if (!seen(x, y)) continue;
            R.addFx({ kind: naval ? 'ripple' : 'dust', x, y, delay: at - 30, d: naval ? 650 : 450 });
            F.sfx(naval ? 'row' : mount ? 'hoof' : 'step', F.at(x, y, { t: ms(at) - 0.03 }));
          }
          if (e.caught || e.tunnel) {
            const [x, y] = e.path[e.path.length - 1];
            if (e.tunnel) { R.addFx({ kind: 'smoke', x, y, delay: delay + d - 80, d: 700 }); F.sfx('crumble', F.at(x, y, { t: ms(delay + d) - 0.1, vol: 0.6 })); }
            else if (mine(u.o)) R.addFx({ kind: 'num', x, y, text: 'Tangled', size: 13, color: '#bfe9ff', delay: delay + d, d: 1000 });
          }
          if (e.morph) {
            const [x, y] = e.path[e.path.length - 1];
            F.sfx(e.morph === 'embark' ? 'splash' : 'step', F.at(x, y, { t: ms(delay + d) }));
            if (e.morph === 'embark') R.addFx({ kind: 'ripple', x, y, delay: delay + d, d: 800, big: true });
            R.unitPop(e.u, delay + d);
          }
          dur = Math.max(dur, delay + d);
          break;
        }
        case 'attack': {
          if (!seen(e.tx, e.ty) && !seen(e.fx, e.fy)) { atk = null; break; }
          vis++; atk = e; dmgN = 0;
          const def = T.db.units[e.t] || {}, art = def.art || {};
          const ranged = e.rng > 1;
          const heavy = art.model === 'catapult' || art.model === 'warship';
          impact = ranged ? (heavy ? 560 : 340) : 150;
          if (ranged) {
            R.addFx({ kind: 'shot', x: e.fx, y: e.fy, tx: e.tx, ty: e.ty, d: impact, big: heavy, arrow: !heavy, color: heavy ? '#4d4d4d' : '#3a2a18' });
            R.lunge(e.u, e.tx, e.ty, e.fx, e.fy, 0, 220, 5);
            F.sfx(heavy ? 'launch' : 'bow', F.at(e.fx, e.fy));
            if (heavy) { F.sfx('boom', F.at(e.tx, e.ty, { t: ms(impact) })); R.shake(7, 340, impact); R.addFx({ kind: 'smoke', x: e.tx, y: e.ty, delay: impact, d: 800 }); }
          } else {
            R.lunge(e.u, e.fx, e.fy, e.tx, e.ty, 0, 300, 18);
            F.sfx('swing', F.at(e.fx, e.fy));
          }
          if (mine(e.o)) F.buzz(12);
          dur = Math.max(dur, impact + 450);
          break;
        }
        case 'damage': {
          if (!seen(e.x, e.y)) break;
          const isRet = !!atk && dmgN > 0 && e.x === atk.fx && e.y === atk.fy;
          let at = 0;
          if (isRet) { at = impact + 320; R.lunge(atk.v, atk.tx, atk.ty, atk.fx, atk.fy, impact + 170, 280, 13); F.sfx('swing', F.at(atk.tx, atk.ty, { t: ms(impact + 170) })); }
          else if (atk) at = impact + dmgN * 50;
          dmgN++; lastHit = at;
          const here = T.unitAt(S, e.x, e.y);
          if (here) R.hit(here.id, at);
          R.addFx({ kind: 'num', x: e.x, y: e.y, text: '-' + e.n, color: '#ff6b57', delay: at, d: 1050 });
          R.addFx({ kind: 'sparks', x: e.x, y: e.y, delay: at, d: 360, color: '#fff2c8' });
          const w = atk && ((T.db.units[atk.t] || {}).art || {}).weapon;
          F.sfx(!isRet && METAL.includes(w) ? 'clang' : 'thwack', F.at(e.x, e.y, { t: ms(at) }));
          if (here && here.o === viewer) F.sfx('hurt', F.at(e.x, e.y, { t: ms(at + 60) }));
          if (e.n >= 6) R.shake(Math.min(9, e.n * 0.8), 260, at);
          if (here && here.o === viewer) F.buzz(28, at);
          dur = Math.max(dur, at + 520);
          break;
        }
        case 'death': {
          if (!seen(e.x, e.y)) break;
          const at = atk ? lastHit : 0;
          R.addFx({ kind: 'ghost', x: e.x, y: e.y, t: e.t, tribe: S.players[e.o].tribe, hold: at, d: 650 });
          R.addFx({ kind: 'shards', x: e.x, y: e.y, color: col(e.o), delay: at + 70, d: 850 });
          R.addFx({ kind: 'smoke', x: e.x, y: e.y, delay: at + 60, d: 700 });
          F.sfx('death', F.at(e.x, e.y, { t: ms(at + 60) }));
          R.shake(4, 220, at);
          if (e.o === viewer) F.buzz([30, 40, 50], at); else if (atk && mine(atk.o)) F.buzz([18, 30, 18], at);
          dur = Math.max(dur, at + 750);
          break;
        }
        case 'heal':
          if (!seen(e.x, e.y)) break;
          R.addFx({ kind: 'num', x: e.x, y: e.y, text: '+' + e.n, color: '#7fe08a', d: 1000 });
          R.addFx({ kind: 'sparkle', x: e.x, y: e.y, color: '#b9ffc4', d: 800 });
          F.sfx('heal', F.at(e.x, e.y));
          break;
        case 'capture': {
          if (!seen(e.x, e.y)) break;
          vis++;
          R.tilePop(T.idx(S, e.x, e.y), e.fresh ? 'grow' : 'bounce');
          R.addFx({ kind: 'ring', x: e.x, y: e.y, color: col(e.o), d: 750 });
          R.addFx({ kind: 'confetti', x: e.x, y: e.y, colors: [col(e.o), '#ffd76a', '#ffffff'], d: 1300 });
          R.addFx({ kind: 'num', x: e.x, y: e.y, text: e.how === 'settle' ? 'Settled' : e.how === 'float' ? 'Floating city' : e.fresh ? 'New city' : 'Captured', size: 15, color: '#ffe28a', d: 1300, lift: 20 });
          F.sfx('capture', F.at(e.x, e.y));
          R.shake(3, 200, 0);
          if (mine(e.o)) F.buzz([20, 40, 60]);
          dur = Math.max(dur, 900);
          break;
        }
        case 'levelup': {
          if (!seen(e.x, e.y)) break;
          // The new city springs up in place of the old one, and the border washes out over new land
          const at = popArrive + levels++ * 420, i0 = T.idx(S, e.x, e.y), now = performance.now(), city = S.cities[e.city];
          if (!R.reduce && !R.grow[i0]) R.grow[i0] = { from: e.level - 1, t0: now + at };
          R.tilePop(i0, 'raise', at);
          R.addFx({ kind: 'dust', x: e.x, y: e.y, delay: at, d: 620, big: true });
          if (city) {
            const color = T.db.tribes[S.players[city.o].tribe].color, fresh = new Set(e.grew || []);
            for (const t of S.tiles) {
              if (t.o !== city.id) continue;
              const i = T.idx(S, t.x, t.y), d = Math.hypot(t.x - e.x, t.y - e.y), when = at + 160 + d * 230;
              if (fresh.has(i) && !R.reduce) R.claim[i] = now + when;
              if (d && (fresh.size ? true : d < 1.5) && seen(t.x, t.y)) R.addFx({ kind: 'sweep', x: t.x, y: t.y, color, delay: when - 60, d: 520 });
            }
          }
          R.addFx({ kind: 'confetti', x: e.x, y: e.y, colors: ['#ffd76a', '#fff4c8', '#7fe08a'], delay: at, d: 1300 });
          R.addFx({ kind: 'num', x: e.x, y: e.y, text: 'Level ' + e.level, size: 18, color: '#ffe28a', delay: at, d: 1500, lift: 34 });
          if (e.grew && e.grew.length) R.addFx({ kind: 'num', x: e.x, y: e.y, text: 'Wider border', size: 12, color: '#ffffff', delay: at + 500, d: 1300, lift: 16 });
          F.sfx('levelup', F.at(e.x, e.y, { t: ms(at) }));
          const c = S.cities[e.city];
          if (c && mine(c.o)) F.buzz([15, 30, 15, 30, 40], at);
          dur = Math.max(dur, at + (e.grew && e.grew.length ? 1300 : 900));
          break;
        }
        case 'act': {
          if (!seen(e.x, e.y)) break;
          vis++;
          const def = T.db.actions[e.id] || {};
          const t = T.tile(S, e.x, e.y), i = T.idx(S, e.x, e.y);
          const p = F.at(e.x, e.y);
          const res = def.need && def.need.resource;
          if (res && 'resource' in def) R.addFx({ kind: 'resfly', x: e.x, y: e.y, r: res, d: 650 });
          if (def.building) { R.tilePop(i, 'grow'); R.addFx({ kind: 'dust', x: e.x, y: e.y, delay: 140, d: 520, big: true }); }
          else if (def.building === null) R.addFx({ kind: 'smoke', x: e.x, y: e.y, d: 700 });
          if (def.terrain) { R.tilePop(i, 'grow'); R.addFx({ kind: 'sparkle', x: e.x, y: e.y, color: '#d9ffb0', d: 700 }); }
          if (def.road) R.addFx({ kind: 'dust', x: e.x, y: e.y, d: 450 });
          const snd = ACT_SOUND[e.id] || (def.building ? ['build'] : def.road ? ['gravel'] : ['select']);
          F.sfx(snd[0], Object.assign({}, p, { args: snd.slice(1) }));
          if (def.stars) {
            R.addFx({ kind: 'num', x: e.x, y: e.y, text: '+' + def.stars, tess: true, color: '#ffd76a', delay: 200, d: 1100 });
            F.sfx('coin', later(p, 0.25)); F.sfx('coin', later(p, 0.38));
          }
          if (e.pop && t.o && S.cities[t.o]) {
            const c = S.cities[t.o];
            for (let k = 0; k < e.pop; k++) {
              const at = 180 + k * 110;
              R.addFx({ kind: 'popfly', x: e.x, y: e.y, tx: c.x, ty: c.y, delay: at, d: 520 });
              F.sfx('pop', F.at(c.x, c.y, { t: ms(at + 520), args: [k], force: true }));
            }
            popArrive = 180 + (e.pop - 1) * 110 + 560;
          }
          if (mine(e.p)) F.buzz(10);
          dur = Math.max(dur, popArrive || 550);
          break;
        }
        case 'mosaic': {
          if (!seen(e.x, e.y)) break;
          vis++;
          const m = T.db.mosaics[e.id], start = popArrive || 0;
          const end = start + e.cells.length * 150 + 120;
          if (!R.reduce) R.hold[e.city + ':' + e.id] = performance.now() + end;
          e.cells.forEach(([x, y], k) => {
            const i = T.idx(S, x, y), at = start + k * 150;
            if (!seen(x, y)) return;
            R.addFx({ kind: 'inlay', x, y, color: m.color || '#ffc83d', delay: at, d: 1200 });
            R.addFx({ kind: 'sparkle', x, y, color: '#fff3c9', delay: at + 120, d: 900 });
            if (!S.tiles[i].city) { R.tilePop(i, 'raise', end); R.addFx({ kind: 'dust', x, y, delay: end, d: 620, big: true }); }
          });
          R.addFx({ kind: 'num', x: e.x, y: e.y, text: m.name, size: 17, color: '#ffe28a', delay: end, d: 1700, lift: 26 });
          F.sfx('mosaic', F.at(e.x, e.y, { t: ms(start), args: [e.cells.length], force: true }));
          if (mine(e.o)) { F.buzz([12, 60, 12, 60, 40], start); setTimeout(() => G.ui.mosaic(e), end); }
          dur = Math.max(dur, end + 700);
          break;
        }
        case 'keystone':
          if (seen(e.x, e.y)) {
            vis++;
            R.addFx({ kind: 'inlay', x: e.x, y: e.y, color: '#ffd35c', d: 1300 });
            R.shake(4, 260, 120);
          }
          F.sfx('keystone', { force: true, args: [e.n] });
          if (mine(e.p)) F.buzz([20, 40, 60]);
          G.ui.grand(e);
          dur = Math.max(dur, 800);
          break;
        case 'grand':
          if (seen(e.x, e.y)) for (const [x, y] of [[e.x, e.y], ...T.neighbors(S, e.x, e.y)]) R.addFx({ kind: 'inlay', x, y, color: '#ffd35c', delay: 150 + Math.hypot(x - e.x, y - e.y) * 160, d: 1300 });
          F.sfx('grand', { force: true, args: [e.left] });
          G.ui.grand(e);
          dur = Math.max(dur, e.left === T.db.rules.grand.hold ? 1700 : 600);
          break;
        case 'grandlost':
          F.sfx('shatter', { force: true });
          G.ui.grand(e);
          break;
        case 'mosaicbroken':
          if (!seen(e.x, e.y)) break;
          R.addFx({ kind: 'shards', x: e.x, y: e.y, color: T.db.mosaics[e.id].color || '#ffc83d', delay: atk ? lastHit : 0, d: 900 });
          F.sfx('shatter', F.at(e.x, e.y));
          if (mine(e.o)) { F.buzz([30, 40, 30]); G.ui.toast(`${T.db.mosaics[e.id].name} at ${(S.cities[e.city] || {}).name || 'your city'} is broken. Put the missing piece back to get it working again.`); }
          break;
        case 'pillage':
          if (!seen(e.x, e.y)) break;
          vis++;
          R.addFx({ kind: 'shards', x: e.x, y: e.y, color: '#a8744a', d: 800 });
          R.addFx({ kind: 'smoke', x: e.x, y: e.y, d: 900 });
          R.addFx({ kind: 'num', x: e.x, y: e.y, text: '+' + e.n, tess: true, color: '#ffd76a', delay: 200, d: 1100 });
          F.sfx('shatter', F.at(e.x, e.y));
          R.shake(4, 240, 0);
          if (mine(e.from)) { F.buzz([30, 40, 30]); G.ui.toast(`${S.players[e.o].name} pillaged your ${T.db.buildings[e.b].name.toLowerCase()}.`); }
          dur = Math.max(dur, 700);
          break;
        case 'loot':
          if (e.o !== viewer || !seen(e.x, e.y)) break;
          R.addFx({ kind: 'num', x: e.x, y: e.y, text: '+' + e.n, tess: true, color: '#ffd76a', delay: atk ? lastHit + 300 : 500, d: 1200, lift: 14 });
          F.sfx('coin', F.at(e.x, e.y, { t: 0.5 }));
          break;
        case 'pack':
          if (!seen(e.x, e.y)) break;
          vis++;
          R.drop(e.unit);
          R.addFx({ kind: 'dust', x: e.x, y: e.y, d: 700, big: true });
          R.addFx({ kind: 'smoke', x: e.x, y: e.y, d: 700 });
          F.sfx('crumble', F.at(e.x, e.y)); F.sfx('creak', F.at(e.x, e.y, { t: 0.3 }));
          dur = Math.max(dur, 700);
          break;
        case 'afloat':
          if (!seen(e.x, e.y)) break;
          R.unitPop(e.u);
          R.addFx({ kind: 'ripple', x: e.x, y: e.y, d: 900, big: true });
          F.sfx('splash', F.at(e.x, e.y));
          break;
        case 'season':
          F.sfx('season', { args: [e.id], force: true });
          break;
        case 'spawn': {
          if (!seen(e.x, e.y)) break;
          R.drop(e.unit);
          R.addFx({ kind: 'dust', x: e.x, y: e.y, delay: 260, d: 480, big: true });
          F.sfx('spawn', F.at(e.x, e.y, { t: 0.26 }));
          const u = S.units[e.unit];
          if (u) setTimeout(() => F.unitVoice(u), 330);
          break;
        }
        case 'promote': case 'upgrade': {
          if (!seen(e.x, e.y)) break;
          const u = T.unitAt(S, e.x, e.y);
          if (u) R.unitPop(u.id);
          R.addFx({ kind: 'burst', x: e.x, y: e.y, color: '#ffd76a', d: 650 });
          R.addFx({ kind: 'sparkle', x: e.x, y: e.y, color: '#fff4c8', d: 800 });
          if (e.type === 'promote') R.addFx({ kind: 'num', x: e.x, y: e.y, text: 'Veteran', size: 14, color: '#ffe28a', d: 1100, lift: 16 });
          F.sfx(e.type === 'promote' ? 'promote' : 'build', F.at(e.x, e.y));
          break;
        }
        case 'convert': {
          if (!seen(e.x, e.y)) break;
          const u = T.unitAt(S, e.x, e.y);
          if (u) R.unitPop(u.id, 200);
          R.addFx({ kind: 'ring', x: e.x, y: e.y, color: '#7fe0c0', d: 750 });
          R.addFx({ kind: 'sparkle', x: e.x, y: e.y, color: '#a9fff0', d: 900 });
          R.addFx({ kind: 'num', x: e.x, y: e.y, text: 'Won over', size: 14, color: '#7fe0c0', d: 1100, lift: 16 });
          F.sfx('convert', F.at(e.x, e.y));
          dur = Math.max(dur, 800);
          break;
        }
        case 'reward': {
          R.tilePop(T.idx(S, e.x, e.y), 'bounce');
          R.addFx({ kind: 'sparkle', x: e.x, y: e.y, color: '#ffe28a', d: 800 });
          F.sfx('reward', F.at(e.x, e.y));
          break;
        }
        case 'ruin':
          if (!seen(e.x, e.y)) break;
          R.addFx({ kind: 'sparkle', x: e.x, y: e.y, color: '#ffe28a', d: 1000 });
          R.addFx({ kind: 'smoke', x: e.x, y: e.y, d: 700 });
          F.sfx('ruin', F.at(e.x, e.y));
          if (e.o === viewer) G.ui.ruin(e.text);
          break;
        case 'connect': {
          const c = S.cities[e.city];
          if (!c || !seen(c.x, c.y)) break;
          R.addFx({ kind: 'num', x: c.x, y: c.y, text: 'Connected', size: 13, color: '#ffe28a', delay: 300, d: 1100, lift: 18 });
          R.addFx({ kind: 'ring', x: c.x, y: c.y, color: '#ffe28a', delay: 300, d: 600 });
          F.sfx('connect', F.at(c.x, c.y, { t: 0.3 }));
          break;
        }
        case 'tech':
          if (mine(e.p)) { F.sfx('tech'); F.buzz([10, 30, 10]); if (G.ui.techBanner) G.ui.techBanner(e.id, e.from); }
          break;
        case 'task':
          if (e.p === viewer) { F.sfx('task'); G.ui.toast(`Task complete: ${T.db.tasks[e.id].name}. You can raise a monument.`); }
          break;
        case 'eliminated':
          F.sfx('gong');
          R.shake(5, 500, 0);
          if (!G.isLocal(e.p)) G.ui.toast(S.players[e.p].name + ' has fallen.'); // your own fall gets a dialog, from game.js
          break;
      }
    }
    if (vis) R.touch();
    return { vis, dur };
  };
})();
