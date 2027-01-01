// The in-game interface: top and bottom bars, unit, tile and city panels, tech tree, scores, dialogs.
(function () {
  const T = globalThis.T, R = T.Render, A = T.Art, N = T.Net, G = T.Game, F = T.Feel;
  const UI = T.UI;
  const { $, app, h, btn, iconBtn, sheet, toast, confirmBox, saveFile, copyText, tribeImg, show, closeSheets, tess, price, seasonIcon } = T.UIkit;

  // ---------- In-game HUD ----------
  let hud = null;
  function hideHud() { R.hint = null; if (hud) { hud.remove(); hud = null; } }
  function enterGame() {
    show(null);
    hideHud();
    hud = h('div', { id: 'hud' });
    app().append(hud);
    R.onTap = onTap;
    if (!$('#toasts')) app().append(h('div', { id: 'toasts' }));
    refresh();
    if (G.myTurn() && !document.querySelector('.handoff')) banner(G.S.cur);
    G.tick();
  }

  let selection = null; // { x, y, mode: 'unit'|'tile' }

  function clearSel() { selection = null; pics.size > 60 && pics.clear(); R.sel = R.reach = R.targets = null; R.touch(); }

  function setUnitOverlay(u) {
    const S = G.S;
    R.sel = { x: u.x, y: u.y };
    if (!G.myTurn() || u.o !== S.cur) { R.reach = null; R.targets = null; R.touch(); return; }
    R.reach = T.reach(S, u);
    R.targets = T.targets(S, u).map(v => {
      const d = T.unitDef(S, u.o, u.t);
      if (d.skills.includes('sway')) return { x: v.x, y: v.y, id: v.id, label: 'Sway' };
      const f = T.forecast(S, u, v);
      return { x: v.x, y: v.y, id: v.id, label: f.kills ? 'Kill' : '-' + f.dmg };
    });
    R.touch();
  }

  function onTap(x, y) {
    const S = G.S; if (!S) return;
    // The gold tiles stay up while you work on them, and go when you tap anywhere else
    if (R.plan && !R.plan.cells.some(q => q[0] === x && q[1] === y)) R.plan = null;
    const t = T.tile(S, x, y);
    if (!S.players[R.viewer].explored[T.idx(S, x, y)]) { clearSel(); refresh(); return; }
    const mine = G.myTurn();
    if (selection && selection.mode === 'unit' && mine) {
      const u = S.units[selection.id];
      if (u) {
        const tg = R.targets && R.targets.find(q => q.x === x && q.y === y);
        if (tg) { act({ k: 'attack', u: u.id, v: tg.id }, () => followUnit(u.id)); return; }
        if (R.reach && R.reach[x + ',' + y]) { act({ k: 'move', u: u.id, x, y }, () => followUnit(u.id)); return; }
      }
    }
    const here = t.u && S.units[t.u];
    const visible = here && T.unitVisible(S, R.viewer, here);
    if (selection && selection.x === x && selection.y === y) {
      // A second tap on the same tile switches from the unit to the ground under it, then clears
      if (selection.mode === 'unit') { selection = { mode: 'tile', x, y }; R.sel = { x, y }; R.reach = R.targets = null; R.touch(); F.sfx('select', F.at(x, y)); refresh(); return; }
      F.sfx('deselect', F.at(x, y));
      clearSel(); refresh(); return;
    }
    if (visible) {
      selection = { mode: 'unit', id: here.id, x, y }; setUnitOverlay(here);
      R.unitPop(here.id); F.unitVoice(here); F.buzz(8);
    } else {
      selection = { mode: 'tile', x, y }; R.sel = { x, y }; R.reach = R.targets = null; R.touch();
      F.sfx('select', F.at(x, y));
      if (t.city) R.tilePop(T.idx(S, x, y), 'bounce');
    }
    refresh();
  }

  function followUnit(id) {
    const S = G.S;
    const u = S.units[id];
    if (!u) { clearSel(); refresh(); return; }
    selection = { mode: 'unit', id, x: u.x, y: u.y };
    setUnitOverlay(u);
    refresh();
  }

  function act(a, then) {
    const isGuest = G.net && G.net.role === 'guest';
    G.submit(a);
    // A guest waits for the host to confirm; "pendingFollow" completes the selection then.
    if (isGuest && then) { pendingFollow = then; return; }
    if (then) then();
    refresh();
  }
  let pendingFollow = null;

  function refresh() {
    if (!hud || !G.S) return;
    if (pendingFollow) { const f = pendingFollow; pendingFollow = null; f(); return; }
    const S = G.S;
    freshPlan(S);
    const vp = S.players[R.viewer];
    const mine = G.myTurn();
    const techReady = T.db.techIds.some(id => T.canResearch(S, R.viewer, id) && T.techCost(S, R.viewer, id) <= vp.stars);
    const cur = S.players[S.cur];
    const topbar = h('div.bar.topbar', {},
      iconBtn('menu', showGameMenu, 'Game menu'),
      h('div.stat.stars', {}, h('b.num', {}, tess(), ' ', h('span', { id: 'stars-val' }, String(starsShown(vp.stars))), h('em', {}, '+' + T.income(S, R.viewer))), h('span', {}, 'Tesserae')),
      h('div.stat', {}, h('b.num', {}, S.mode === 'renown' ? `${S.turn + 1}/${S.maxTurns}` : S.turn + 1), h('span', {}, 'Turn')),
      seasonStat(S),
      h('div.stat', {}, h('b.num', { id: 'score-val', class: scoreBump(vp.score) ? 'bump' : '' }, vp.score.toLocaleString('en-US')), h('span', {}, 'Score')),
      iconBtn('score', showScores, 'Scores and tasks'));

    const ready = mine ? T.unitsOf(S, S.cur).filter(u => !u.moved || (!u.attacked && T.targets(S, u).length)).length : 0;
    const tip = tipFor(S, mine, ready);
    const bottom = h('div.bottom', {},
      tip ? h('div.tip', { role: 'status' }, h('span', {}, tip), R.plan && tip === R.plan.text ? h('button.link', { type: 'button', click: () => { R.plan = null; R.touch(); refresh(); } }, 'Close') : h('button.link', { type: 'button', click: () => { F.setPref('tips', false); refresh(); } }, 'Hide tips')) : null,
      buildPanel(),
      h('div.bar.bottombar', {},
        h('span', { style: 'position:relative;display:flex' }, iconBtn('tech', showTech, 'Technology'), techReady && mine ? h('span.badge', {}, '!') : null),
        h('span', { style: 'position:relative;display:flex' }, iconBtn('next', nextUnit, 'Next ready unit'), ready ? h('span.badge.count', {}, ready) : null),
        mine ? btn('End turn', endTurn, 'gold endturn' + (ready ? '' : ' pulse')) : (S.over ? h('div.wait', {}, 'Game over') : h('div.wait', {}, h('span.dot'), `${cur.name} is playing`)),
        iconBtn('fit', () => R.fit(), 'Show whole map')));
    hud.replaceChildren(topbar, ...[grandStrip(S) || goalStrip(S)].filter(Boolean), bottom);
    const panel = hud.querySelector('#panel');
    const key = selection ? selection.mode + (selection.id || '') + ':' + selection.x + ',' + selection.y : '';
    if (panel && key && key !== lastPanelKey) panel.classList.add('enter');
    lastPanelKey = key;
    if (panel) panel.querySelectorAll('.chip').forEach((c, i) => c.style.setProperty('--i', i));
    if (SV.delta) { const d = SV.delta; SV.delta = 0; tweenStars(d); }
    T.Tutorial.update();
  }
  let lastPanelKey = '';

  // ---------- Tips: one short hint for the next useful step, during the first turns ----------
  function tipFor(S, mine, ready) {
    if (S.over || S.tutorial) return null;
    if (R.plan && R.plan.text && !selection) return R.plan.text;
    if (!F.prefs.tips || !mine || S.turn > 3) return null;
    const p = S.cur, pl = S.players[p];
    if (selection && selection.mode === 'unit' && R.reach && Object.keys(R.reach).length) return 'Tap a white marker to move there. Red outlines are enemies you can attack.';
    // A harvest the player can pay for right now
    for (const t of S.tiles) {
      if (!t.r || !t.o || !S.cities[t.o] || S.cities[t.o].o !== p) continue;
      const a = T.tileActions(S, p, t.x, t.y).find(q => !q.block && q.def.pop);
      if (a) return `Tap the ${T.db.resources[t.r].name.toLowerCase()} inside your border and choose ${a.def.name}. Harvests grow your city.`;
    }
    if (ready && !selection) return 'Tap one of your units to see where it can go.';
    if (T.db.techIds.some(id => T.canResearch(S, p, id) && T.techCost(S, p, id) <= pl.stars)) return 'You can afford a technology. Tap the button at the bottom left to choose one.';
    const c = T.citiesOf(S, p).find(q => !T.unitAt(S, q.x, q.y) && T.trainable(S, p).some(id => !T.trainBlock(S, q, id)));
    if (c) return 'Tap your city to train another unit.';
    if (!ready) return 'Nothing left to do this turn. Tap End turn to collect tesserae and carry on.';
    return null;
  }

  // ---------- Tesserae counter: counts up and down instead of jumping ----------
  const SV = { key: null, shown: 0, target: 0, hold: false, delta: 0, raf: 0 };
  function starsShown(actual) {
    const key = G.gameId + ':' + R.viewer;
    if (SV.key !== key) { SV.key = key; SV.shown = SV.target = actual; SV.hold = false; return actual; }
    if (!SV.hold && actual !== SV.target) { SV.delta += actual - SV.target; SV.target = actual; }
    return Math.round(SV.shown);
  }
  function setStarsText() { const el = document.getElementById('stars-val'); if (el) el.textContent = Math.round(SV.shown); return el; }
  function bump(el) { if (!el) return; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
  function tweenStars(delta) {
    const from = SV.shown, to = SV.target, t0 = performance.now();
    cancelAnimationFrame(SV.raf);
    floatDelta(delta);
    bump(document.getElementById('stars-val'));
    const step = now => {
      const k = Math.min(1, (now - t0) / 420);
      SV.shown = from + (to - from) * (1 - Math.pow(1 - k, 3));
      setStarsText();
      if (k < 1) SV.raf = requestAnimationFrame(step);
    };
    SV.raf = requestAnimationFrame(step);
  }
  function floatDelta(delta) {
    const el = document.getElementById('stars-val');
    if (!el || !delta) return;
    const r = el.getBoundingClientRect(), a = app().getBoundingClientRect();
    const d = h('div.delta' + (delta < 0 ? '.neg' : ''), { style: `left:${r.left - a.left + r.width / 2}px;top:${r.bottom - a.top}px` }, (delta > 0 ? '+' : '') + delta);
    app().append(d);
    setTimeout(() => d.remove(), 1000);
  }
  let lastScore = { key: null, v: 0 };
  function scoreBump(v) {
    const key = G.gameId + ':' + R.viewer;
    const b = lastScore.key === key && v !== lastScore.v;
    lastScore = { key, v };
    return b;
  }

  // ---------- Turn start: a banner, and the turn's tesserae fly from each city to the counter ----------
  function banner(p, title, sub, cls) {
    if (G.S.tutorial) return; // the coach is talking
    const S = G.S, pl = S.players[p];
    document.querySelectorAll('.banner' + (cls ? '.' + cls : ':not(.tech)')).forEach(e => e.remove());
    const b = h('div.banner' + (cls ? '.' + cls : ''), { 'aria-live': 'polite' },
      cls === 'season' ? seasonIcon(T.season(S).id) : cls ? null : tribeImg(pl.tribe, 128),
      h('div', {}, h('b', {}, title || 'Turn ' + (S.turn + 1)), h('span', {}, sub || (S.mode === 'renown' ? `${pl.name} · ${Math.max(0, S.maxTurns - S.turn)} turns left` : pl.name))));
    app().append(b);
    setTimeout(() => b.remove(), cls === 'season' ? 3400 : cls ? 2200 : 1900);
  }
  G.ui.techBanner = (id, from) => { const d = T.db.techs[id]; if (d && G.S) banner(R.viewer, d.name, from !== undefined && from !== null ? 'Copied from ' + G.S.players[from].name : 'New technology', 'tech'); };
  G.ui.mosaic = e => { const m = T.db.mosaics[e.id], c = G.S && G.S.cities[e.city]; if (m && c && !G.S.tutorial) if (!m.grand) banner(R.viewer, m.name, `${c.name}: ${m.desc}`, 'tech'); };

  function turnStart(p) {
    const S = G.S; if (!S || !hud) return;
    // A unit picked while others were playing shows its moves now that it is your turn
    const held = selection && selection.mode === 'unit' && S.units[selection.id];
    if (held && held.o === p) { selection.x = held.x; selection.y = held.y; setUnitOverlay(held); } else clearSel();
    refresh();
    // The first turn of a season says so, with what it changes
    const q = T.season(S), begins = q && S.turn > 0 && T.season(S, S.turn - 1).id !== q.id;
    if (begins) { const pay = seasonPay(q.id, [...new Set(T.citiesOf(S, p).flatMap(c => Object.keys(c.mosaics || {})))]); banner(p, q.name, q.desc + (pay ? ` ${pay}.` : ''), 'season'); } else banner(p);
    F.sfx('yourturn'); F.buzz([15, 40, 15]);
    const pl = S.players[p], inc = T.income(S, p);
    if (!inc || S.turn === 0) return;
    SV.key = G.gameId + ':' + p; SV.target = pl.stars;
    const target = document.getElementById('stars-val');
    cancelAnimationFrame(SV.raf); SV.delta = 0;
    document.querySelectorAll('.delta').forEach(e => e.remove());
    if (R.reduce || !target || !Element.prototype.animate) { SV.shown = pl.stars; setStarsText(); floatDelta(inc); return; }
    SV.hold = true; SV.shown = pl.stars - inc; setStarsText();
    const a = app().getBoundingClientRect(), tr = target.getBoundingClientRect();
    const tx = tr.left - a.left + tr.width / 2, ty = tr.top - a.top + tr.height / 2;
    let flights = T.citiesOf(S, p).map(c => ({ c, v: T.cityIncome(S, c) })).filter(q => q.v > 0);
    flights.sort((q, w) => w.v - q.v);
    if (flights.length > 10) { const rest = flights.slice(9).reduce((n, q) => n + q.v, 0); flights = flights.slice(0, 9); flights[8].v += rest; }
    const extra = inc - flights.reduce((n, q) => n + q.v, 0);
    if (!flights.length) { SV.hold = false; SV.shown = pl.stars; setStarsText(); floatDelta(inc); return; }
    flights[flights.length - 1].v += extra;
    let left = flights.length;
    flights.forEach((q, i) => {
      let [cx, cy] = R.clientOf(q.c.x, q.c.y);
      cx = Math.max(-20, Math.min(a.width + 20, cx)); cy = Math.max(-20, Math.min(a.height + 20, cy - 30));
      const el = h('div.flystar', {}, tess());
      app().append(el);
      const midX = (cx + tx) / 2 + (cx < tx ? -40 : 40), midY = Math.min(cy, ty) - 30;
      const anim = el.animate([
        { transform: `translate(${cx}px,${cy}px) scale(.2)`, opacity: 0 },
        { transform: `translate(${cx}px,${cy - 26}px) scale(1.4)`, opacity: 1, offset: 0.22 },
        { transform: `translate(${midX}px,${midY}px) scale(1.1)`, opacity: 1, offset: 0.6 },
        { transform: `translate(${tx}px,${ty}px) scale(.55)`, opacity: 0.9 },
      ], { duration: 760, delay: 420 + i * 120, easing: 'cubic-bezier(.45,0,.55,1)', fill: 'both' });
      F.sfx('coin', F.at(q.c.x, q.c.y, { t: (420 + i * 120) / 1000, vol: 0.5, force: true }));
      anim.onfinish = () => {
        el.remove();
        SV.shown += q.v; const t = setStarsText(); bump(t);
        F.sfx('coin', { force: true });
        if (--left === 0) { SV.hold = false; SV.shown = SV.target = G.S ? G.S.players[p].stars : SV.shown; setStarsText(); floatDelta(inc); }
      };
    });
  }

  function endTurn() {
    // A level-up reward still waiting for its animation is asked for now, not decided for you
    const due = T.citiesOf(G.S, G.S.cur).find(c => c.pending.length && T.rewardFor(c.pending[0]));
    if (due) { clearTimeout(rewardTimer); G.animUntil = 0; pickReward(due); return; }
    clearSel();
    F.sfx('endturn'); F.buzz(12);
    G.submit({ k: 'end' });
  }

  // A refused tap shakes the control and buzzes
  function denied(el, why) {
    if (el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
    F.sfx('error'); F.buzz([25, 40, 25]);
    toast(why || 'Not available.');
  }

  function nextUnit() {
    const S = G.S; if (!S) return;
    const us = T.unitsOf(S, R.viewer).filter(u => !u.moved || (!u.attacked && T.targets(S, u).length));
    if (!us.length) { F.sfx('error'); toast('Every unit has acted.'); return; }
    const cur = selection && selection.id;
    const i = us.findIndex(u => u.id === cur);
    const u = us[(i + 1) % us.length];
    selection = { mode: 'unit', id: u.id, x: u.x, y: u.y };
    setUnitOverlay(u);
    R.panTo(u.x, u.y);
    refresh();
  }

  const chip = (label, sub, click, opts) => {
    opts = opts || {};
    return h('button.chip' + (opts.off ? '.off' : '') + (opts.gold ? '.gold' : ''), { type: 'button', click: opts.off ? (e => denied(e.currentTarget, opts.why)) : click },
      opts.img ? h('img', { src: opts.img, alt: '' }) : null,
      h('span', {}, label),
      sub !== undefined && sub !== null ? h('span.cost.num', {}, sub) : null,
      opts.why ? h('span.why', {}, opts.why) : null);
  };

  function buildPanel() {
    const panel = h('div', { id: 'panel' });
    const S = G.S;
    if (!selection) return panel;
    const mine = G.myTurn();
    if (selection.mode === 'unit') {
      const u = S.units[selection.id];
      if (!u) { selection = null; R.sel = R.reach = R.targets = null; return panel; }
      unitPanel(panel, u, mine);
    } else {
      tilePanel(panel, selection.x, selection.y, mine);
    }
    return panel;
  }

  function unitPanel(panel, u, mine) {
    const S = G.S;
    const d = T.unitDef(S, u.o, u.t);
    const tribeId = S.players[u.o].tribe;
    panel.append(h('div.phead', {},
      h('img', { src: A.unitIcon(u.t, tribeId, 92), alt: '' }),
      h('div.t', {},
        h('h3', {}, (u.vet ? 'Veteran ' : '') + d.name + (u.city ? ' from ' + u.city.name : '') + (u.cargo ? ' with ' + T.unitDef(S, u.o, u.cargo).name : '')),
        h('div.statline', {},
          h('span', {}, 'Health ', h('b', {}, Math.ceil(u.hp) + '/' + u.max)),
          h('span', {}, 'Attack ', h('b', {}, d.atk)),
          h('span', {}, 'Defence ', h('b', {}, d.def)),
          h('span', {}, 'Move ', h('b', {}, d.mv)),
          h('span', {}, 'Range ', h('b', {}, d.rng)),
          u.kills ? h('span', {}, 'Kills ', h('b', {}, u.kills)) : null))));
    if (d.skills.length) panel.append(h('p.small', {}, d.skills.map(s => T.db.skills[s] ? s[0].toUpperCase() + s.slice(1) : s).join(' · ')));
    if (!mine || u.o !== S.cur) return;

    const chips = h('div.chips', {});
    const t = T.tile(S, u.x, u.y);
    if (T.canCapture(S, u)) chips.append(chip(t.village ? 'Claim village' : 'Capture city', null, () => act({ k: 'capture', u: u.id }, () => followUnit(u.id)), { gold: true }));
    else if (t.village || (t.city && S.cities[t.city].o !== u.o)) chips.append(chip(t.village ? 'Claim village' : 'Capture city', null, null, { off: true, why: 'Next turn' }));
    if (T.canPillage(S, u)) chips.append(chip('Pillage', ['+' + T.db.rules.pillageStars + ' ', tess()], () => act({ k: 'pillage', u: u.id }, () => followUnit(u.id)), { gold: true, why: 'Destroys the ' + T.db.buildings[t.b].name.toLowerCase() }));
    const sea = T.perk(S, u.o, 'floatCities');
    if (u.city || (sea && d.naval)) {
      const block = T.foundBlock(S, u);
      chips.append(chip(u.city ? 'Settle here' : 'Floating city', u.city ? 'Free' : price(sea.cost), () => act({ k: 'found', u: u.id }, () => { selection = { mode: 'tile', x: u.x, y: u.y }; R.sel = { x: u.x, y: u.y }; R.reach = R.targets = null; refresh(); }), { gold: !block, off: !!block, why: block }));
    }
    if (t.ruin && !u.attacked) chips.append(chip('Search ruin', null, () => act({ k: 'ruin', u: u.id }, () => followUnit(u.id)), { gold: true }));
    if (!u.vet && u.kills >= T.db.rules.vetKills) chips.append(chip('Promote', '+' + T.db.rules.vetHp + ' health', () => act({ k: 'promote', u: u.id }, () => followUnit(u.id)), { gold: true }));
    if (d.skills.includes('mend') && !u.attacked) chips.append(chip('Heal others', '+' + T.db.rules.healOther, () => act({ k: 'healothers', u: u.id }, () => followUnit(u.id))));
    if (!u.moved && !u.attacked && u.hp < u.max) chips.append(chip('Recover', 'Heal', () => act({ k: 'recover', u: u.id }, () => followUnit(u.id))));
    for (const up of d.upgrades || []) {
      const def = T.db.units[up.to];
      const err = T.check(S, { k: 'upgrade', p: u.o, u: u.id, to: up.to });
      chips.append(chip('Upgrade to ' + def.name, price(up.cost), () => act({ k: 'upgrade', u: u.id, to: up.to }, () => followUnit(u.id)), { off: !!err, why: err }));
    }
    // Harvesting from a ship, such as whales
    for (const { id, def, block } of T.tileActions(S, u.o, u.x, u.y)) {
      if (def.unit) chips.append(chip(def.name, def.stars ? ['+' + def.stars + ' ', tess()] : null, () => act({ k: 'act', x: u.x, y: u.y, id }, () => followUnit(u.id)), { off: !!block, why: block }));
    }
    if (S.players[u.o].techs.devotion) chips.append(chip('Disband', ['+' + Math.floor(d.cost / 2) + ' ', tess()], () => confirmBox('Disband this unit?', 'It leaves your army for half its cost.', 'Disband', () => { act({ k: 'disband', u: u.id }); clearSel(); refresh(); }, true)));
    if (d.skills.some(q => T.db.skills[q])) chips.append(chip('Skills', d.skills.length, () => {
      const q = sheet([h('h3', {}, d.name), h('ul', { style: 'margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px' }, d.skills.filter(k => T.db.skills[k]).map(k => h('li', {}, h('b', {}, k[0].toUpperCase() + k.slice(1)), ': ' + T.db.skills[k]))), btn('Close', () => q.remove(), 'wide')], { center: true });
    }));
    chips.append(chip(t.city ? 'Open city' : 'Look at tile', null, () => { selection = { mode: 'tile', x: u.x, y: u.y }; R.sel = { x: u.x, y: u.y }; R.reach = R.targets = null; R.touch(); refresh(); }));
    if (chips.children.length) panel.append(chips);
  }

  function tilePanel(panel, x, y, mine) {
    const S = G.S, t = T.tile(S, x, y), terr = T.db.terrains[t.t];
    const city = t.city && S.cities[t.city];
    if (city) { cityPanel(panel, city, mine); return; }
    const res = t.r && T.db.resources[t.r];
    const build = t.b && T.db.buildings[t.b];
    const parts = [terr.name];
    if (res) parts.push(res.name);
    if (build) parts.push(build.name);
    if (T.frozen(S, t)) parts[0] = 'Ice';
    else if (T.flooded(S, t)) parts[0] = 'Flooded ' + terr.name.toLowerCase();
    if (t.back && !t.r && !t.b) parts.push(`${T.db.resources[t.back[0]].name} back in ${t.back[1] - S.turn} turn${t.back[1] - S.turn > 1 ? 's' : ''}`);
    if (t.road) parts.push(T.db.terrains[t.t].water ? 'Bridge' : 'Road');
    if (t.village) parts.push('Free village');
    if (t.ruin) parts.push('Ancient ruin');
    const owner = t.o && S.cities[t.o];
    panel.append(h('div.phead', {}, h('div.t', {},
      h('h3', {}, parts.join(', ')),
      h('p.small', {}, owner ? `${owner.name}, ${S.players[owner.o].name} territory` : (t.village ? 'Move a unit here and claim it next turn.' : t.ruin ? 'Move a unit here to search it.' : terr.needTech && !T.hasTech(S, R.viewer, terr.needTech) ? `Your units need ${T.db.techs[terr.needTech].name} to go here.` : 'Unclaimed land')))));
    const inlaid = owner && Object.keys(owner.mosaics || {}).filter(id => owner.mosaics[id].includes(T.idx(S, x, y)));
    if (inlaid && inlaid.length) panel.append(h('p.small.inlaid', {}, inlaid.map(id => `Part of ${owner.name}'s ${T.db.mosaics[id].name}: ${T.mosaicText(id, S)}`).join('. ')));
    if (!mine) return;
    const acts = T.tileActions(S, S.cur, x, y).filter(q => !q.def.unit);
    if (acts.length) {
      const plans = owner && owner.o === S.cur ? T.mosaicPlans(S, owner, 3) : [];
      // Show what can be done now first, with locked ideas after
      acts.sort((a, b) => (a.block ? 1 : 0) - (b.block ? 1 : 0));
      panel.append(h('div.chips', {}, acts.map(({ id, def, block }) => {
        const sub = [def.cost ? price(def.cost) : 'Free'], pop = def.pop ? T.popGain(S, S.cur, id) : 0;
        if (pop) sub.push(' · +' + pop + ' pop');
        if (def.stars) sub.push(' · +' + def.stars + ' ', tess());
        // The piece that finishes a mosaic is worth pointing out
        const last = !block && plans.find(q => q.steps.length === 1 && q.steps[0].x === x && q.steps[0].y === y && q.steps[0].id === id);
        return chip(def.name, sub, () => act({ k: 'act', x, y, id }, () => { selection = { mode: 'tile', x, y }; refresh(); }), { off: !!block, gold: !!last, why: last ? 'Completes ' + T.db.mosaics[last.id].name : !block && partOf(S, owner, plans, x, y, id) ? partOf(S, owner, plans, x, y, id) : def.need.grand && !block ? (t.b ? `Replaces the ${T.db.buildings[t.b].name.toLowerCase()}` : 'Towards the Grand Mosaic') : block });
      })));
    }
  }

  function cityPanel(panel, c, mine) {
    const S = G.S;
    const own = c.o === S.cur && mine;
    const tribe = T.db.tribes[S.players[c.o].tribe];
    const under = T.unitAt(S, c.x, c.y);
    const besieged = under && under.o !== c.o;
    panel.append(h('div.phead', {}, h('div.t', {},
      h('h3', {}, c.name + (T.isCapitalOf(S, c) ? ', capital' : '')),
      h('div.statline', {},
        h('span', {}, 'Level ', h('b', {}, c.level)),
        h('span', {}, 'Growth ', h('b', {}, c.pop + '/' + (c.level + 1))),
        h('span', {}, 'Income ', h('b', {}, '+' + T.cityIncome(S, c))),
        h('span', {}, 'Units ', h('b', {}, T.supported(S, c) + '/' + T.unitCap(S, c))),
        h('span', {}, h('span.swatch', { style: `background:${tribe.color}` }), ' ', S.players[c.o].name)),
      besieged ? h('p.small', {}, 'An enemy stands in this city. It earns nothing until they leave.') : null)));
    const built = Object.keys(c.mosaics || {}), nomad = own && T.perk(S, c.o, 'nomad');
    const extra = T.db.mosaicIds.length && (own || built.length) ? [chip('Mosaics', built.length ? built.length + ' built' : 'Patterns', () => showMosaics(c, own), { img: patternImg(built[0] || T.db.mosaicIds[0], S.players[c.o].tribe) })] : [];
    if (!own) { if (extra.length) panel.append(h('div.chips', {}, extra)); return; }
    if (nomad && !T.isCapitalOf(S, c)) {
      const block = T.packBlock(S, c);
      extra.push(chip('Pack up', price(T.packCost(S, c.o)), () => confirmBox(`Pack up ${c.name}?`, 'The city becomes a caravan with all its people. Its buildings stay behind and belong to nobody. Move the caravan to open land and settle again.', 'Pack up', () => { act({ k: 'pack', c: c.id }); const w = T.unitAt(S, c.x, c.y); if (w) followUnit(w.id); else { clearSel(); refresh(); } }), { off: !!block, why: block }));
    }
    const list = Object.keys(T.db.units).filter(id => !T.db.units[id].noTrain && !(T.db.units[id].naval));
    list.sort((a, b) => T.unitDef(S, c.o, a).cost - T.unitDef(S, c.o, b).cost);
    panel.append(h('div.chips', {}, list.map(id => {
      const d = T.unitDef(S, c.o, id);
      const block = T.trainBlock(S, c, id);
      if (d.tech && !T.hasTech(S, c.o, d.tech)) return null;
      return chip(d.name, price(d.cost), () => { act({ k: 'train', c: c.id, t: id }); }, { img: A.unitIcon(id, S.players[c.o].tribe, 72), off: !!block, why: block });
    }), extra));
  }

  // ---------- The Grand Mosaic ----------
  // A line under the top bar for as long as anyone is building one or has one standing
  function grandStrip(S) {
    if (!S.grand || S.over || S.tutorial) return null;
    const rows = S.players.map(p => [p, T.grandState(S, p.id)]).filter(([, q]) => q && q.stones.length).map(([p, q]) => {
      const mine = p.id === R.viewer, who = mine ? 'Your' : p.name + "'s";
      const text = q.done && S.mode !== 'renown' ? `${who} Grand Mosaic wins in ${q.left} turn${q.left === 1 ? '' : 's'}` : q.done ? `${who} Grand Mosaic stands` : `${who} Grand Mosaic: ${q.stones.length} of 4 keystones`;
      return h('button.grandrow' + (mine ? '.mine' : '') + (q.done ? '.done' : ''), { type: 'button', click: () => { clearSel(); refresh(); R.panTo(q.city.x, q.city.y); } },
        h('i', { style: `background:${T.db.tribes[p.tribe].color}` }), h('span', {}, text), h('b', {}, 'Show'));
    });
    return rows.length ? h('div.grandstrip', { role: 'status' }, rows) : null;
  }
  G.ui.grand = e => {
    const S = G.S; if (!S || S.tutorial) return;
    const p = S.players[e.p], mine = e.p === R.viewer, hold = T.db.rules.grand.hold;
    if (e.type === 'keystone') { if (e.n === 1) banner(R.viewer, mine ? 'Grand Mosaic begun' : p.name, mine ? 'Three more keystones. Every tribe now knows where your capital is.' : 'They have started a Grand Mosaic. Pillage a keystone to stop them.', 'tech'); return; }
    if (e.type === 'grandlost') { G.ui.toast(mine ? 'Your Grand Mosaic is broken. Replace the missing keystone and the count starts again.' : `${p.name}'s Grand Mosaic is broken.`); return; }
    if (S.mode === 'renown') { if (e.left === hold) banner(R.viewer, 'Grand Mosaic', mine ? 'Worth 1,000 points while it stands.' : `${p.name} finished one.`, 'tech'); return; }
    if (e.left === hold) banner(R.viewer, 'Grand Mosaic', mine ? `Finished! Hold it for ${NUM[hold] || hold} turns and you win.` : `${p.name} wins in ${NUM[hold] || hold} turns unless somebody breaks it.`, 'tech');
  };

  // ---------- Seasons ----------
  function seasonStat(S) {
    const q = T.season(S);
    if (!q) return null;
    return h('button.stat.season', { type: 'button', click: showSeasons, 'aria-label': `${q.name}, ${q.left} turn${q.left > 1 ? 's' : ''} left. Open the calendar` },
      h('b.num', {}, seasonIcon(q.id), ' ' + q.left), h('span', {}, q.name));
  }
  // What a season does to mosaics, for the ones given: "Markets pay double."
  function seasonPay(id, ids) {
    const by = {};
    for (const m of ids) { const k = T.mosaicSeason(null, m, id); if (k !== 1) (by[k] = by[k] || []).push(T.db.mosaics[m].name); }
    return Object.entries(by).map(([k, names]) => `${names.join(' and ')}: ${k === '0' ? 'pays nothing' : k === '2' ? 'pays double' : k === '3' ? 'pays triple' : 'pays ' + k + ' times as much'}`).join('. ');
  }
  function showSeasons() {
    const S = G.S, now = T.season(S), list = T.db.seasons, k = list.findIndex(q => q.id === now.id);
    let from = S.turn + now.left + 1;
    const rows = list.map((_, i) => {
      const q = list[(k + i) % list.length];
      const when = i ? `From turn ${from}` : now.left > 1 ? `Now, for ${now.left} more turns` : 'Now, until the end of this turn';
      if (i) from += q.turns;
      return h('div.item' + (i ? '' : '.now'), {}, seasonIcon(q.id), h('div.grow', {}, h('b', {}, q.name), h('div.small', {}, when), h('div', {}, q.desc), (pay => (pay ? h('div.inlaid', {}, pay + '.') : null))(seasonPay(q.id, T.db.mosaicIds))));
    });
    const s = sheet([h('div.top', {}, h('h3', { style: 'flex:1' }, 'Calendar'), iconBtn('close', () => s.remove(), 'Close')), h('div.stack', {}, rows)]);
  }

  // ---------- Mosaics ----------
  // What is left of a plan in words: "farm" or "farm ×2 and road"
  function leftToDo(S, p, plan) {
    const n = {};
    for (const q of plan.steps) { const k = T.actionDef(S, p, q.id).name.toLowerCase(); n[k] = (n[k] || 0) + 1; }
    const w = Object.entries(n).map(([k, v]) => (v > 1 ? `${k} ×${v}` : k));
    return w.length > 1 ? w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1] : w[0];
  }
  const pieces = plan => plan.cells.filter(q => q[2] !== 'city');
  const techNames = plan => plan.techs.map(q => T.db.techs[q].name).join(' and ');
  // "1 of 2 for Terraces", for a building that belongs to the plan on screen or to the tribe's own pattern
  function partOf(S, c, plans, x, y, id) {
    const q = plans.find(w => w.steps.some(s => s.x === x && s.y === y && s.id === id) && (R.plan && R.plan.id ? R.plan.id === w.id : T.db.mosaics[w.id].tribe && w === plans.find(v => v.id === w.id)));
    if (!q) return null;
    const all = pieces(q).length;
    return `${all - q.steps.length + 1} of ${all} for ${T.db.mosaics[q.id].name}`;
  }
  // Marks a plan's tiles on the map, with a line at the bottom saying what they are for
  function showPlan(S, c, plan) {
    const m = T.db.mosaics[plan.id];
    clearSel();
    // Something still to build: leave the city itself unmarked, and follow the work
    R.plan = plan.steps && !m.grand ? { id: plan.id, city: c.id, cells: pieces(plan), techs: plan.techs, text: ' ' } : { cells: plan.cells };
    const [x, y] = plan.cells[0];
    refresh(); R.panTo(x, y, 0.5, 0.42);
  }
  const lower = s => s.charAt(0).toLowerCase() + s.slice(1);
  // Pieces turn green as they are built, and the marks go once the pattern is whole
  function freshPlan(S) {
    const q = R.plan, c = q && q.city && S.cities[q.city];
    if (!q || !q.text) return;
    if (!c || c.o !== R.viewer || c.mosaics[q.id]) { R.plan = null; return; }
    q.cells = q.cells.map(([x, y, w]) => [x, y, w, T.patternHas(S, c, x, y, w)]);
    q.techs = q.techs.filter(id => !T.hasTech(S, c.o, id));
    q.text = `${q.techs.length ? `Research ${techNames(q)}, then tap` : 'Tap'} the gold tiles and build what they show. When they all stand, ${c.name} gets ${T.db.mosaics[q.id].name}: ${lower(T.mosaicText(q.id, S))}.`;
  }
  // A line under the top bar until the player has a first mosaic: which one, and what to do next
  function goalStrip(S) {
    if (!F.prefs.tips || S.over || S.tutorial || !T.db.mosaicIds.length || !G.myTurn()) return null;
    const cities = T.citiesOf(S, R.viewer), cap = cities.find(c => T.isCapitalOf(S, c));
    if (!cap || T.mosaicKinds(S, R.viewer).length) return null;
    const plans = T.mosaicPlans(S, cap, 1).filter(q => !T.db.mosaics[q.id].grand), plan = plans.find(q => T.db.mosaics[q.id].tribe) || plans[0];
    if (!plan) return null;
    const next = plan.techs.length ? 'research ' + techNames(plan) : leftToDo(S, R.viewer, plan);
    return h('div.grandstrip', { role: 'status' }, h('button.grandrow.goal', { type: 'button', click: () => showPlan(S, cap, plan) },
      h('img', { src: patternImg(plan.id, S.players[R.viewer].tribe), alt: '', width: 34, height: 34 }), h('span', {}, `First mosaic: ${T.db.mosaics[plan.id].name}`, h('small', {}, 'Next: ' + next)), h('b', {}, 'Show')));
  }
  const pics = new Map();
  function patternImg(id, tribe) {
    const k = id + tribe;
    if (!pics.has(k)) pics.set(k, A.mosaicPicture(T.db.mosaicShapes[id][0], tribe, 150));
    return pics.get(k);
  }
  T.patternImg = patternImg;
  // Every pattern for one city: what is built, what is close, and what each needs
  function showMosaics(c, own) {
    const S = G.S, tribe = S.players[c.o].tribe, plans = own ? T.mosaicPlans(S, c, 1) : [];
    const rank = id => (c.mosaics[id] ? 0 : T.db.mosaics[id].tribe ? 0.5 : plans.some(q => q.id === id) ? 1 + plans.findIndex(q => q.id === id) / 100 : 2);
    const grand = T.grandId(), ids = T.db.mosaicIds.filter(id => id !== grand && T.mosaicFor(S, c, id) && (own || c.mosaics[id])).sort((a, b) => rank(a) - rank(b));
    const look = q => { s.remove(); showPlan(S, c, q); };
    const s = sheet([
      h('div.top', {}, h('h3', { style: 'flex:1' }, `Mosaics in ${c.name}`), iconBtn('close', () => s.remove(), 'Close')),
      own ? h('p.small', {}, 'Put these buildings in the right places and the city earns a bonus on top of what they already give. Tap Show to see where. A pattern can face any way, and a tile counts for one pattern at a time.') : null,
      own && T.grandState(S, c.o) && T.isCapitalOf(S, c) ? grandCard(S, c, look) : null,
      h('div.stack', {}, ids.map(id => {
        const m = T.db.mosaics[id], plan = plans.find(q => q.id === id), have = c.mosaics[id];
        const need = plan && plan.techs.map(q => T.db.techs[q].name);
        const state = have ? 'Built' : plan ? `${need.length ? `Research ${techNames(plan)}, then ` : 'Still to do: '}${leftToDo(S, c.o, plan)}, ` : own ? 'No room for this here yet' : '';
        return h('div.item.mosaic' + (have ? '.have' : plan && !need.length && plan.steps.length === 1 ? '.close' : ''), {},
          h('img', { src: patternImg(id, tribe), alt: 'Pattern: ' + wordsOf(id), width: 76, height: 76 }),
          h('div.grow', {}, h('b', {}, m.name), m.tribe ? h('span.tag', {}, S.players[c.o].name + ' only') : null, h('div', {}, T.mosaicText(id, S)),
            h('div.small', {}, state, plan ? price(plan.cost) : null, have || plan ? null : ` (${wordsOf(id)})`)),
          have || plan ? btn('Show', () => look(have ? { id, cells: have.map(i => [i % S.size, Math.floor(i / S.size), '', true]) } : plan), 'small' + (plan && !need.length ? ' gold' : '')) : null);
      })),
    ]);
  }
  // The Grand Mosaic has a card of its own at the top of the capital's list
  function grandCard(S, c, look) {
    const q = T.grandState(S, c.o), R0 = T.db.rules.grand, cost = T.db.actions.keystone.cost, ready = q.kinds >= R0.kinds || q.stones.length > 0;
    const shape = T.db.mosaicShapes[q.id].map(s => { const o = s.find(w => w[2] === 'city'); return s.filter(w => w[2] !== 'city').map(([x, y, w]) => [c.x + x - o[0], c.y + y - o[1], w]).filter(([x, y]) => T.inb(S, x, y)).map(([x, y, w]) => [x, y, w, T.tile(S, x, y).b === w]); })
      .filter(s => s.length === 4).sort((a, b) => b.filter(w => w[3]).length - a.filter(w => w[3]).length)[0];
    const state = q.done ? (S.mode === 'renown' ? 'Standing' : `Standing. You win in ${q.left} turn${q.left === 1 ? '' : 's'}`) : ready ? [`${q.stones.length} of 4 keystones. The next costs `, price(cost), ', one a turn'] : `First have ${NUM[R0.kinds] || R0.kinds} different mosaics standing. You have ${q.kinds}`;
    return h('div.item.mosaic.grandcard' + (q.done ? '.have' : ''), {},
      h('img', { src: patternImg(q.id, S.players[c.o].tribe), alt: 'Pattern: four keystones around the capital', width: 76, height: 76 }),
      h('div.grow', {}, h('b', {}, T.db.mosaics[q.id].name), h('div', {}, S.mode === 'renown' ? 'Four keystones around your capital. Worth 1,000 points while it stands' : T.db.mosaics[q.id].desc), h('div.small', {}, state)),
      shape && ready && !q.done ? btn('Show', () => look({ id: q.id, cells: shape }), 'small gold') : null);
  }
  const wordOf = w => ({ road: 'road', city: 'the city', anytemple: 'any temple' }[w] || (T.db.buildings[w] || T.db.terrains[w] || { name: w }).name.toLowerCase());
  const wordsOf = id => T.db.mosaicShapes[id][0].map(q => wordOf(q[2])).join(', ');

  // ---------- Tech tree ----------
  function showTech() {
    const S = G.S, p = R.viewer, pl = S.players[p];
    const db = T.db;
    const kids = id => db.techIds.filter(q => db.techs[q].requires === id);
    const roots = db.techIds.filter(q => !db.techs[q].requires || !db.techs[db.techs[q].requires]);
    const s = sheet([]);
    s.classList.add('techs');
    const inner = s.querySelector('.inner');
    inner.classList.add('full');
    const card = id => {
      const def = db.techs[id], have = pl.techs[id], can = T.canResearch(S, p, id);
      const cost = T.techCost(S, p, id), afford = cost <= pl.stars;
      const cls = (have ? '.have' : !can ? '.lock' : afford ? '.can' : '.poor') + (id === justResearched ? '.just' : '');
      return h('button.tech' + cls, { type: 'button', 'data-tech': id, click: () => techDetail(id, () => { s.remove(); showTech(); }) },
        h('b', {}, def.name),
        h('span.cost.num', {}, have ? 'Known' : price(cost)),
        h('span', {}, def.desc || ''));
    };
    const col = id => h('div.tcol', {}, card(id), kids(id).map(k => col(k)));
    inner.append(
      h('div.top', {}, h('h3', { style: 'flex:1' }, 'Technology'), h('b.num', { style: 'color:var(--gold)' }, price(pl.stars)), iconBtn('close', () => s.remove(), 'Close')),
      h('div.techtree', {}, roots.map(r => h('div.branch', {}, h('div.troot', {}, card(r)), h('div.tkids', {}, kids(r).map(k => col(k)))))));
    justResearched = null;
  }
  let justResearched = null;

  function unlocksOf(id) {
    const db = T.db, out = [];
    for (const u of Object.values(db.units)) if (u.tech === id) out.push(u.name);
    for (const a of Object.values(db.actions)) if (a.tech === id) out.push(a.name);
    for (const te of Object.values(db.terrains)) { if (te.needTech === id) out.push('Move onto ' + te.name.toLowerCase()); if (te.defTech === id) out.push('Defence bonus on ' + te.name.toLowerCase()); }
    for (const u of Object.values(db.units)) for (const up of u.upgrades || []) if (up.tech === id && !out.includes('Upgrade to ' + db.units[up.to].name)) out.push('Upgrade to ' + db.units[up.to].name);
    return out;
  }

  function techDetail(id, after) {
    const S = G.S, p = R.viewer, def = T.db.techs[id], pl = S.players[p];
    const cost = T.techCost(S, p, id), can = T.canResearch(S, p, id), mine = G.myTurn() && S.cur === p;
    const err = !mine ? 'Wait for your turn.' : pl.techs[id] ? 'You already know this.' : !can ? `Research ${(T.db.techs[def.requires] || {}).name} first.` : cost > pl.stars ? 'You need more tesserae.' : null;
    const copies = !!T.perk(S, p, 'copyTech') && can, copyErr = copies ? (mine ? T.copyBlock(S, p, id) : 'Wait for your turn.') : null;
    const s = sheet([
      h('h3', {}, def.name),
      h('p', {}, def.desc || ''),
      h('ul', { style: 'margin:0;padding-left:18px' }, unlocksOf(id).map(x => h('li', {}, x))),
      err ? h('p.small', {}, err) : null,
      copies ? btn(copyErr ? 'Copy for free: ' + copyErr.toLowerCase() : 'Copy for free from a neighbour', () => { s.remove(); justResearched = id; act({ k: 'copy', id }); if (after) after(); }, 'wide', { disabled: !!copyErr }) : null,
      h('div.row', {},
        btn('Close', () => s.remove(), 'ghost grow'),
        !pl.techs[id] ? btn(['Research ', price(cost)], () => { s.remove(); justResearched = id; act({ k: 'tech', id }); if (after) after(); }, 'gold grow', { disabled: !!err }) : null),
    ], { center: true });
    s.style.zIndex = 36;
    s.classList.add('techinfo');
  }

  // ---------- Scores and tasks ----------
  function showScores() {
    const S = G.S;
    const rows = [...S.players].sort((a, b) => b.score - a.score);
    const s = sheet([
      h('div.top', {}, h('h3', { style: 'flex:1' }, 'Scoreboard'), iconBtn('close', () => s.remove(), 'Close')),
      h('table.score', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Tribe'), h('th.r', {}, 'Cities'), h('th.r', {}, 'Score'))),
        h('tbody', {}, rows.map(p => {
          const met = p.id === R.viewer || S.players[R.viewer].explored[T.idx(S, (T.citiesOf(S, p.id)[0] || { x: 0 }).x, (T.citiesOf(S, p.id)[0] || { y: 0 }).y)];
          return h('tr' + (p.id === R.viewer ? '.me' : ''), {},
            h('td', {}, met ? tribeImg(p.tribe, 60) : null, ' ', met ? p.name : 'Unknown tribe', p.alive ? '' : ' (fallen)'),
            h('td.r.num', {}, met ? T.citiesOf(S, p.id).length : '?'),
            h('td.r.num', {}, met ? p.score.toLocaleString('en-US') : '?'));
        }))),
      h('h3', {}, 'Tasks'),
      h('p.small', {}, 'Each one lets you raise a monument, worth 400 score and 3 population.'),
      h('div.stack', {}, Object.entries(T.db.tasks).map(([id, task]) => h('div.item', {},
        h('div.grow', {}, h('b', {}, task.name), h('div.small', {}, task.desc)),
        h('b', { style: `color:${S.players[R.viewer].tasks[id] ? 'var(--mint)' : 'var(--mist)'}` }, S.players[R.viewer].tasks[id] ? 'Done' : 'Open')))),
    ]);
  }

  // ---------- Game menu ----------
  function showGameMenu() {
    const net = G.net, lesson = G.S.tutorial && !G.S.tutorial.match;
    const s = sheet([
      h('div.top', {}, h('h3', { style: 'flex:1' }, 'Game menu'), iconBtn('close', () => s.remove(), 'Close')),
      net ? h('p.msg', {}, net.role === 'host' ? `You are hosting. ${net.conns.length} other ${net.conns.length === 1 ? 'player is' : 'players are'} connected.` : 'You are playing on the host’s game.') : null,
      lesson ? null : btn('Export this game to another device', () => { s.remove(); showExport(); }),
      net && net.role === 'host' && net.code ? btn('Room code and link', () => { s.remove(); UI.showRoom(net); }) : null,
      net && net.role === 'host' && (net.mode === 'direct' || net.mode === 'online') && T.Net.rtcAvailable() ? btn('Invite a returning player', () => { s.remove(); UI.inviteDirect(net, () => {}); }) : null,
      G.S.tutorial ? btn('Leave the lesson', () => { s.remove(); T.Tutorial.leave(); }) : null,
      btn('How to play', () => { s.remove(); UI.showGuide('play', true); }),
      btn('Settings', () => { s.remove(); UI.showSettings(); }),
      lesson ? null : btn('Save and quit to title', async () => { s.remove(); await G.leave(); hideHud(); UI.showMenu(); }),
      !lesson && (!net || net.role === 'host') && G.myTurn() ? btn('Resign this tribe', () => confirmBox('Resign?', 'This tribe leaves the game and its cities become free villages.', 'Resign', () => { clearSel(); s.remove(); G.submit({ k: 'resign' }); refresh(); }, true), 'danger') : null,
    ]);
  }

  function showExport() {
    const snap = G.snapshot();
    const text = JSON.stringify(snap);
    const name = `tessarch-${snap.state.players[R.viewer].tribe}-turn${snap.state.turn + 1}.json`;
    const body = h('div.stack', {},
      h('p', {}, 'Save this game as a file, then open it from Saved games on any device. Mods used by this game travel inside the save.'),
      btn(`Save file (${(text.length / 1024).toFixed(0)} KB)`, () => saveFile(name, text), 'gold wide'));
    const codeBox = h('div.stack', {});
    body.append(btn('Show as a transfer code', async () => {
      const code = await N.pack(snap);
      const codeEl = h('div.code', {}, code);
      const qr = code.length < 2300 ? N.qrDataUrl(code, 340) : null;
      codeBox.replaceChildren(
        qr ? h('img.qr', { src: qr, alt: 'QR code of the save' }) : null,
        h('p.small', {}, `${code.length.toLocaleString('en-US')} characters. Copy it, send it any way you like, then paste it into Saved games on the other device.`),
        codeEl,
        btn('Copy code', () => copyText(code, codeEl), 'wide'));
    }, 'ghost wide'), codeBox);
    const s = sheet([h('div.top', {}, h('h3', { style: 'flex:1' }, 'Move this game'), iconBtn('close', () => s.remove(), 'Close')), body]);
  }

  // ---------- Dialogs from the game ----------
  let rewardTimer = 0;
  function pickReward(c) {
    if (document.querySelector('.sheet.reward')) return;
    // Let the level-up celebration play before the choice covers it
    const wait = (G.animUntil || 0) - performance.now();
    if (wait > 0) { clearTimeout(rewardTimer); rewardTimer = setTimeout(() => { if (G.S && c.pending.length && G.myTurn()) pickReward(c); }, wait + 150); return; }
    const r = T.rewardFor(c.pending[0]);
    if (!r) return;
    const s = sheet([
      h('h3', {}, `${c.name} reached level ${c.pending[0]}`),
      h('p.small', {}, 'Choose a reward.'),
      h('div.stack', {}, r.options.map(o => h('button.btn.wide', { type: 'button', style: 'flex-direction:column;align-items:flex-start;text-align:left', click: () => { s.remove(); act({ k: 'reward', c: c.id, id: o.id }); if (G.isAuth()) G.tick(); } }, h('span', {}, o.name), h('span.small', {}, o.desc)))),
    ], { center: true, modal: true });
    s.classList.add('reward');
  }

  function handoff(p) {
    const S = G.S, pl = S.players[p];
    closeSheets();
    if (hud) hud.style.visibility = 'hidden';
    const el = h('div.screen.handoff', { style: 'overflow:hidden' },
      tribeImg(pl.tribe, 256),
      h('h2', {}, `${pl.name}, your turn`),
      h('p', {}, `Turn ${S.turn + 1}. Pass the phone, then tap when you are ready.`),
      btn('Show my map', () => {
        el.remove();
        if (hud) hud.style.visibility = '';
        R.viewer = p; G.focusPlayer(p); clearSel(); refresh(); turnStart(p); G.tick();
      }, 'gold'));
    app().append(el);
    F.sfx('open');
  }

  // A person on this device has lost their last city, or resigned, while others play on
  function fallen(p) {
    const S = G.S, pl = S.players[p], others = G.localHumans().length;
    if (S.over || document.querySelector('.sheet.fallen')) return;
    if (S.daily) { T.Daily.finish(p); return; }
    clearSel();
    // Alone against the computer, the game waits for an answer
    if (!G.net && !others) G.hold(true);
    const s = sheet([
      h('div', { style: 'text-align:center' }, tribeImg(pl.tribe, 160)),
      h('h2', { style: 'text-align:center' }, `${pl.name} has fallen`),
      h('p', { style: 'text-align:center' }, `Out on turn ${S.turn + 1} with ${pl.score.toLocaleString('en-US')} points.` + (others ? ' The others play on.' : ' The remaining tribes will fight it out without you.')),
      h('div.stack', {},
        others ? btn('Carry on', () => s.remove(), 'gold wide') : btn('Back to title', async () => { s.remove(); await G.leave(); hideHud(); UI.showMenu(); }, 'gold wide'),
        others ? null : btn('Watch the rest', () => { s.remove(); G.hold(false); }, 'ghost wide')),
    ], { center: true, modal: true });
    s.classList.add('fallen');
  }

  const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  function gameOver(ov) {
    const S = G.S;
    if (document.querySelector('.sheet.over')) return;
    if (S.daily) { T.Daily.finish(R.viewer); return; }
    document.querySelectorAll('.sheet.fallen').forEach(e => e.remove());
    const win = ov.winner != null ? S.players[ov.winner] : null;
    const iWon = win && G.isLocal(win.id);
    const rows = [...S.players].sort((a, b) => b.score - a.score);
    G.autosave();
    F.sfx(iWon || (win && !G.localHumans().length) ? 'victory' : 'defeat', { force: true });
    if (iWon) {
      F.buzz([40, 60, 40, 60, 120]);
      for (const c of T.citiesOf(S, win.id).slice(0, 4)) for (let i = 0; i < 2; i++) R.addFx({ kind: 'confetti', x: c.x, y: c.y, colors: [T.db.tribes[win.tribe].color, '#ffd76a', '#ffffff', '#7fe08a'], delay: i * 400, d: 1600 });
    }
    const s = sheet([
      win ? h('div.hero', {}, tribeImg(win.tribe, 200)) : null,
      h('h2', { style: 'text-align:center' }, iWon ? 'Victory' : win ? `${win.name} won` : 'Game over'),
      h('p', { style: 'text-align:center' }, ov.reason === 'score' ? `Highest score after ${S.maxTurns} turns.` : ov.reason === 'grand' ? 'The Grand Mosaic stood for five turns.'.replace('five', NUM[T.db.rules.grand.hold] || T.db.rules.grand.hold) : 'The last tribe standing.'),
      T.Replay.view(S),
      h('table.score', {}, h('tbody', {}, rows.map(p => h('tr' + (p.id === R.viewer ? '.me' : ''), {}, h('td', {}, p.name), h('td.r.num', {}, Object.keys(p.techs).length + (Object.keys(p.techs).length === 1 ? ' tech' : ' techs')), h('td.r.num', {}, p.score.toLocaleString('en-US')))))),
      btn('Look at the map', () => s.remove(), 'ghost wide'),
      btn('Back to title', async () => { s.remove(); await G.leave(); hideHud(); UI.showMenu(); }, 'gold wide'),
    ], { center: true, modal: true });
    s.classList.add('over');
    if (iWon) s.classList.add('won');
  }


  Object.assign(UI, { clearSel, fallen, selection: () => selection, showGameMenu, enterGame, gameOver, handoff, hideHud, onTap, pickReward, refresh, showTech, turnStart });
})();
