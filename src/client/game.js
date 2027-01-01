// Game controller: turn flow, computer turns, saves and the multiplayer protocol.
(function () {
  const T = globalThis.T, R = T.Render, M = T.Mods;
  const G = T.Game = {
    S: null, mods: [], net: null, memo: {}, seq: 0, gameId: null, lastCurHuman: 0,
  };

  G.ui = { refresh() {}, toast() {}, handoff() {}, over() {}, fallen() {}, reward() {}, ruin() {}, netStatus() {}, mosaic() {}, grand() {} };

  // ---------- Who plays here ----------
  G.isLocal = function (p) {
    const S = G.S;
    if (!S) return false;
    const pl = S.players[p];
    if (pl.kind !== 'human') return false;
    if (G.net && G.net.role === 'guest') return p === G.net.seat;
    if (G.net && G.net.role === 'host') return !G.net.seats[p];
    return true;
  };
  G.isAuth = () => !G.net || G.net.role === 'host';
  G.myTurn = () => G.S && !G.S.over && G.isLocal(G.S.cur);
  G.localHumans = () => G.S.players.filter(p => p.alive && G.isLocal(p.id));

  G.start = function (S, mods, opts) {
    opts = opts || {};
    G.S = T.tidy(S);
    G.mods = mods || [];
    G.memo = {}; G.seq = opts.seq || 0; held = false;
    G.gameId = opts.gameId || S.gameId || ('g' + Date.now().toString(36));
    S.gameId = G.gameId;
    R.S = S; R.demo = false;
    R.sel = R.reach = R.targets = R.hint = R.plan = null;
    R.grow = {}; R.claim = {}; R.hold = {};
    R.fx = []; R.unitAnim = {};
    const firstLocal = S.players.find(p => G.isLocal(p.id) && p.alive);
    R.viewer = G.isLocal(S.cur) ? S.cur : (firstLocal ? firstLocal.id : 0);
    G.lastCurHuman = R.viewer;
    focusPlayer(R.viewer);
    if (opts.fresh && G.localHumans().length > 1) G.ui.handoff(S.cur);
    G.ui.refresh();
    G.tick();
  };

  function focusPlayer(p) {
    const S = G.S;
    const c = T.citiesOf(S, p)[0];
    const u = T.unitsOf(S, p)[0];
    const f = c || u;
    R.resize();
    if (S.tutorial && T.Tutorial.frame(S)) return;
    if (f) R.centerOn(f.x, f.y, Math.max(0.75, Math.min(1.2, innerWidth / 420)));
  }
  G.focusPlayer = focusPlayer;

  // ---------- Actions ----------
  G.submit = function (a) {
    if (!G.S || G.S.over) return;
    a.p = G.S.cur;
    if (G.net && G.net.role === 'guest') {
      const err = T.check(G.S, a);
      if (err) { G.ui.toast(err); return; }
      G.net.host.send({ type: 'req', a });
      return;
    }
    G.exec(a);
  };

  G.exec = function (a) {
    const S = G.S;
    const prev = S.cur;
    const r = T.apply(S, a);
    if (!r.ok) { G.ui.toast(r.err); return r; }
    G.seq++;
    if (G.net && G.net.role === 'host') {
      const msg = { type: 'apply', n: G.seq, a, h: a.k === 'end' ? T.hash(S) : undefined };
      for (const c of G.net.conns) c.send(msg);
    }
    G.play(r.events);
    if (G.onEvents) G.onEvents(r.events); // the tutorial listens in
    announceFallen(r.events);
    if (a.k === 'end' || S.over) G.autosave();
    else if (G.seq % 8 === 0) G.autosave();
    afterAction(prev);
    return r;
  };

  // Tells people on this device when they are out of the game
  function announceFallen(events) {
    if (G.S.over) return;
    for (const e of events) if (e.type === 'eliminated' && G.isLocal(e.p)) G.ui.fallen(e.p);
  }

  function afterAction(prev) {
    const S = G.S;
    if (S.cur !== prev) {
      G.memo = {};
      R.sel = R.reach = R.targets = null;
      if (G.isLocal(S.cur)) {
        const humans = G.localHumans();
        if (humans.length > 1 && !G.net) { G.ui.handoff(S.cur); }
        else { R.viewer = S.cur; focusPlayer(S.cur); G.ui.refresh(); G.ui.turnStart(S.cur); }
      }
    }
    G.ui.refresh();
    G.tick();
  }

  // Runs computer turns when this device is in charge.
  let tickTimer = null;
  G.tick = function () {
    clearTimeout(tickTimer);
    const S = G.S;
    if (!S) return;
    if (S.over) { if (!S.tutorial) G.ui.over(S.over); return; } // a lesson ends in its own way
    // Rewards waiting for a person on this device, whether it hosts or not
    if (G.isLocal(S.cur)) {
      const c = T.citiesOf(S, S.cur).find(q => q.pending.length);
      if (c) G.ui.reward(c);
    }
    if (!G.isAuth() || held) return;
    if (S.players[S.cur].kind === 'ai') tickTimer = setTimeout(aiStep, 10);
  };
  // Holds the computer's turns while a dialog needs an answer
  let held = false;
  G.hold = on => { held = on; if (on) clearTimeout(tickTimer); else G.tick(); };
  G.stopTick = () => clearTimeout(tickTimer);

  let lastVisible = 0;
  function aiStep() {
    const S = G.S;
    if (!S || S.over || S.players[S.cur].kind !== 'ai') return;
    let a;
    try { a = (G.scripted && G.scripted(S)) || T.aiNext(S, S.cur, G.memo); }
    catch (e) { console.error(e); a = { k: 'end', p: S.cur }; }
    const beforeSeq = lastVisible;
    const r = G.exec(a);
    if (r && !r.ok) {
      // A computer turn must not stall: skip the unit and try again
      G.memo.done = G.memo.done || {};
      if (a.u) G.memo.done[a.u] = true;
      else if (a.k !== 'end') G.exec({ k: 'end', p: S.cur });
    }
    if (beforeSeq !== lastVisible) {
      clearTimeout(tickTimer);
      // Wait for the action's animation, so computer turns read clearly
      tickTimer = setTimeout(G.tick, Math.max(320, lastDur * 0.9) / T.Feel.prefs.speed);
    }
  }

  // Shows events to whoever is looking at this screen, with sound and animation
  let lastDur = 0;
  G.play = function (events) {
    const r = T.Feel.play(events);
    lastVisible += r.vis;
    lastDur = r.dur;
    G.animUntil = Math.max(G.animUntil || 0, performance.now() + r.dur);
    R.touch();
  };

  // ---------- Saving ----------
  G.snapshot = function () {
    return {
      format: T.SAVE_FORMAT, version: T.VERSION, savedAt: new Date().toISOString(),
      title: saveTitle(), seq: G.seq,
      state: G.S,
      mods: G.mods.map(stripEnabled),
    };
  };
  function stripEnabled(m) { const c = { ...m }; delete c.enabled; return c; }
  function saveTitle() {
    const S = G.S, me = S.players[R.viewer];
    return S.tutorial ? 'Your first match' : S.daily ? `Daily map, ${T.dailyLabel(S.daily)}, turn ${S.turn + 1}` : `${me.name}, turn ${S.turn + 1}`;
  }

  G.autosave = async function () {
    if (!G.S || (G.S.tutorial && !G.S.tutorial.match)) return; // lessons are short, and start over
    const snap = G.snapshot();
    const meta = { id: G.gameId, title: snap.title, savedAt: snap.savedAt, size: G.S.size, tribe: G.S.players[R.viewer].tribe, turn: G.S.turn, mode: G.S.mode, over: !!G.S.over || !G.S.players.some(p => p.kind === 'human' && p.alive), players: G.S.players.length };
    await T.Store.set('save:' + G.gameId, snap);
    const list = (await T.Store.get('saves')) || [];
    const i = list.findIndex(q => q.id === G.gameId);
    if (i >= 0) list[i] = meta; else list.unshift(meta);
    list.sort((a, b) => (b.savedAt > a.savedAt ? 1 : -1));
    await T.Store.set('saves', list.slice(0, 30));
  };
  G.listSaves = async () => (await T.Store.get('saves')) || [];
  G.readSave = id => T.Store.get('save:' + id);
  G.deleteSave = async function (id) {
    await T.Store.del('save:' + id);
    const list = (await T.Store.get('saves')) || [];
    await T.Store.set('saves', list.filter(q => q.id !== id));
  };

  // Checks that a save is complete before it replaces anything. Returns an error or null.
  G.validateSave = function (o) {
    if (!o || o.format !== T.SAVE_FORMAT) return 'This is not a Tessarch save.';
    T.Compat.save(o);
    const S = o.state;
    if (!S || !Array.isArray(S.tiles) || !S.size || !Array.isArray(S.players) || !S.units || !S.cities) return 'This save is incomplete.';
    if (S.tiles.length !== S.size * S.size) return 'The map in this save is damaged.';
    const db = T.buildDB(o.mods || []);
    for (const p of S.players) if (!db.tribes[p.tribe]) return `This save needs the tribe "${p.tribe}", which is missing from its mods.`;
    for (const t of S.tiles) if (!db.terrains[t.t]) return `This save uses the terrain "${t.t}", which is missing from its mods.`;
    for (const u of Object.values(S.units)) if (!db.units[u.t]) return `This save uses the unit "${u.t}", which is missing from its mods.`;
    return null;
  };

  G.loadSave = async function (o, opts) {
    const err = G.validateSave(o);
    if (err) throw new Error(err);
    await M.applyAll(o.mods || []);
    // Remote seats from a network game come back as people on this device
    G.net = (opts && opts.net) || null;
    G.start(o.state, o.mods || [], { seq: o.seq || 0, gameId: o.state.gameId || ('g' + Date.now().toString(36)) });
  };

  G.leave = async function () {
    G.stopTick();
    if (G.S && !G.net) await G.autosave();
    if (G.net) { try { G.net.close && G.net.close(); } catch (e) { /* closed */ } G.net = null; }
    G.S = null;
    await M.applyAll();
  };

  // ---------- Hosting ----------
  /* A lobby: seats is [{kind:'host'|'open'|'ai'|'guest', tribe, name, conn}] */
  G.hostLobby = function (settings) {
    const L = {
      role: 'host', conns: [], seats: {}, settings,
      lobby: settings.seats,
      closers: [],
      close() { for (const c of this.conns) { try { c.close(); } catch (e) { /* closed */ } } for (const f of this.closers) { try { f(); } catch (e) { /* closed */ } } },
      broadcastLobby() {
        const view = { type: 'lobby', v: T.VERSION, seats: this.lobby.map(s => ({ kind: s.kind, tribe: s.tribe, name: s.name, conn: undefined })), map: settings.map, size: settings.size, mode: settings.mode, fromSave: !!settings.save };
        for (const c of this.conns) c.send({ ...view, you: this.lobby.findIndex(s => s.conn === c) });
        G.ui.netStatus();
      },
      addConn(c) {
        this.conns.push(c);
        c.onmsg = (m, from) => hostMessage(this, m, from);
        c.onclose = cc => hostLost(this, cc);
      },
    };
    return L;
  };

  function hostMessage(L, m, c) {
    switch (m.type) {
      case 'hello': {
        // Both sides work out the rules themselves, so they have to be on the same version
        if (m.v !== T.VERSION) {
          c.send({ type: 'full', text: `The host has Tessarch ${T.VERSION} and you have ${m.v || 'an older version'}. Everyone needs the same version. Update the app or reload the page, then join again.` });
          G.ui.toast(`${String(m.name || 'Someone').slice(0, 20)} could not join: they have Tessarch ${m.v ? String(m.v).slice(0, 12) : 'an older version'} and you have ${T.VERSION}.`);
          return;
        }
        // A returning player takes back the seat with their name when the game is running
        if (G.S) {
          // Someone who reloaded can be back before their old link is noticed as gone. The newer
          // link with that name wins, so drop the old one first.
          const held = G.S.players.find(p => p.name === m.name && L.seats[p.id] && L.seats[p.id] !== c);
          if (held) { const old = L.seats[held.id]; hostLost(L, old); try { old.onclose = null; old.close(); } catch (e) { /* already gone */ } }
          const back = G.S.players.findIndex(p => p.name === m.name && (p.kind === 'ai' || !L.seats[p.id]) && L.dropped && L.dropped[p.id]);
          if (back >= 0) {
            L.seats[back] = c;
            delete L.dropped[back];
            G.S.players[back].kind = 'human';
            for (const x of L.conns) if (x !== c) x.send({ type: 'kind', p: back, kind: 'human' });
            c.send({ type: 'start', state: G.S, mods: G.mods.map(stripEnabled), seat: back, seq: G.seq });
            G.ui.toast(m.name + ' rejoined.');
            G.ui.refresh();
            return;
          }
          c.send({ type: 'full', text: 'That game has already started.' });
          return;
        }
        const seat = L.lobby.find(s => s.kind === 'open');
        if (!seat) { c.send({ type: 'full', text: 'That game is full.' }); return; }
        seat.kind = 'guest'; seat.conn = c; seat.name = String(m.name || 'Guest').slice(0, 20);
        if (m.tribe && T.db.tribes[m.tribe] && !L.settings.save) seat.tribe = m.tribe;
        L.broadcastLobby();
        break;
      }
      case 'pick': {
        const seat = L.lobby.find(s => s.conn === c);
        if (seat && T.db.tribes[m.tribe] && !L.settings.save) { seat.tribe = m.tribe; L.broadcastLobby(); }
        break;
      }
      case 'req': {
        if (!G.S) return;
        const seat = Object.keys(L.seats).find(k => L.seats[k] === c);
        if (seat === undefined || +seat !== G.S.cur || m.a.p !== +seat) { c.send({ type: 'rej', err: 'It is not your turn.' }); return; }
        const r = G.exec(m.a);
        if (r && !r.ok) c.send({ type: 'rej', err: r.err });
        break;
      }
      case 'resync':
        if (G.S) c.send({ type: 'state', state: G.S, seq: G.seq });
        break;
      case 'ping': {
        // Guests report in now and then, which also repairs anything a lossy link dropped
        if (!G.S) { if (!L.lobby.some(s => s.conn === c)) { if (m.v === T.VERSION) hostMessage(L, { type: 'hello', v: m.v, name: m.name, tribe: m.tribe }, c); } else L.broadcastLobby(); break; }
        const seat = Object.keys(L.seats).find(k => L.seats[k] === c);
        if (!m.have && seat !== undefined) c.send({ type: 'start', state: G.S, mods: G.mods.map(stripEnabled), seat: +seat, seq: G.seq });
        else if (m.have && m.seq < G.seq) { L.behind = L.behind || new Map(); if (L.behind.get(c) === m.seq) c.send({ type: 'state', state: G.S, seq: G.seq }); L.behind.set(c, m.seq); }
        break;
      }
    }
  }

  function hostLost(L, c) {
    L.conns = L.conns.filter(x => x !== c);
    const pre = L.lobby.find(s => s.conn === c);
    if (!G.S && pre) { pre.kind = 'open'; pre.conn = null; pre.name = ''; L.broadcastLobby(); return; }
    const seat = Object.keys(L.seats).find(k => L.seats[k] === c);
    if (seat !== undefined && G.S) {
      delete L.seats[seat];
      L.dropped = L.dropped || {};
      L.dropped[seat] = true;
      G.S.players[seat].kind = 'ai';
      for (const x of L.conns) x.send({ type: 'kind', p: +seat, kind: 'ai' });
      G.ui.toast(G.S.players[seat].name + ' disconnected. The computer takes over until they rejoin.');
      G.ui.refresh();
      G.tick();
    }
  }

  G.hostStart = async function (L) {
    const set = L.settings;
    await M.applyAll();
    let S;
    let mods = M.activeMods();
    if (set.save) {
      S = set.save.state; mods = set.save.mods || [];
      await M.applyAll(mods);
    } else {
      S = T.newGame({
        layout: set.layout || undefined,
        size: set.size, map: set.map, mode: set.mode, seasons: set.seasons, seed: (Math.random() * 2 ** 31) | 0,
        players: L.lobby.filter(s => s.kind !== 'closed').map((s, i) => ({
          name: s.name || T.db.tribes[s.tribe].name, tribe: s.tribe,
          kind: s.kind === 'ai' || s.kind === 'open' ? 'ai' : 'human', difficulty: set.difficulty,
        })),
      });
    }
    L.seats = {};
    const active = set.save ? L.lobby : L.lobby.filter(s => s.kind !== 'closed');
    active.forEach((s, i) => {
      if (s.kind === 'guest') { L.seats[i] = s.conn; S.players[i].kind = 'human'; }
      else if (s.kind === 'host') S.players[i].kind = 'human';
      else if (s.kind === 'open' || s.kind === 'ai') S.players[i].kind = 'ai';
    });
    const clean = mods.map(stripEnabled);
    for (const c of L.conns) {
      const i = Object.keys(L.seats).find(k => L.seats[k] === c);
      c.send({ type: 'start', state: S, mods: clean, seat: +i, seq: set.save ? (set.save.seq || 0) : 0 });
    }
    G.net = L;
    G.start(S, clean, { fresh: !set.save, seq: set.save ? (set.save.seq || 0) : 0 });
  };

  // ---------- Joining ----------
  G.guestConnect = function (conn, name, tribe) {
    const net = { role: 'guest', host: conn, seat: null, lobby: null, close() { try { conn.close(); } catch (e) { /* closed */ } } };
    G.net = net;
    conn.onmsg = (m) => guestMessage(net, m);
    conn.onclose = () => { G.ui.netLost(); };
    conn.send({ type: 'hello', v: T.VERSION, name, tribe });
    net.ping = setInterval(() => {
      if (!conn.open) return;
      conn.send({ type: 'ping', v: T.VERSION, have: !!G.S, seq: G.seq, name, tribe });
    }, 6000);
    const close0 = net.close;
    net.close = () => { clearInterval(net.ping); close0(); };
    return net;
  };

  async function guestMessage(net, m) {
    switch (m.type) {
      case 'lobby':
        if (m.v !== T.VERSION) { G.ui.netFull(`The host has ${m.v ? 'Tessarch ' + m.v : 'an older version of Tessarch'} and you have ${T.VERSION}. Everyone needs the same version.`); break; }
        net.lobby = m; G.ui.netStatus(); break;
      case 'full': G.ui.netFull(m.text); break;
      case 'rej': G.ui.toast(m.err); G.ui.refresh(); G.tick(); break;
      case 'start':
        net.seat = m.seat;
        await M.applyAll(m.mods || []);
        G.start(m.state, m.mods || [], { fresh: false, seq: m.seq || 0 });
        G.ui.netStarted();
        break;
      case 'apply': {
        const S = G.S;
        if (!S) return;
        if (m.n !== G.seq + 1) {
          if (m.n > G.seq + 1) net.host.send({ type: 'resync' });
          return;
        }
        const prev = S.cur;
        const r = T.apply(S, m.a);
        if (!r.ok) { net.host.send({ type: 'resync' }); return; }
        G.seq = m.n;
        G.play(r.events);
        announceFallen(r.events);
        if (m.h && T.hash(S) !== m.h) { net.host.send({ type: 'resync' }); }
        afterAction(prev);
        break;
      }
      case 'kind': if (G.S) { G.S.players[m.p].kind = m.kind; G.ui.refresh(); } break;
      case 'state':
        G.S = m.state; R.S = m.state; G.seq = m.seq;
        R.sel = R.reach = R.targets = null;
        R.touch(); G.ui.refresh(); G.tick();
        G.ui.toast('Back in sync with the host.');
        break;
    }
  }
})();
