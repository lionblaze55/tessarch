// The tutorial: runs the lessons in lessons.js. The coach says what to aim for and answers what you do; it
// only points at things when you ask for a hint.
//
// A lesson is a real game on a small board, with its notes in S.tutorial: { id, ticks, note, hint, ... }.
// Lessons are short, so they are not saved, except the last one: it is a whole game, which carries on as a
// normal one when its goals are done. What you have finished is kept in the `lessons` preference.
(function () {
  const T = globalThis.T, R = T.Render, G = T.Game, F = T.Feel, M = T.Mods, UI = T.UI;
  const { $, app, h, btn, iconBtn, sheet, toast } = T.UIkit;
  const { list: LESSONS, get, ME } = T.Lessons;

  // The land a lesson's map is drawn with. # is water the player never sees: the rival's home hides there.
  const TILES = {
    '.': { t: 'field' }, T: { t: 'forest' }, M: { t: 'mountain' }, '-': { t: 'shallow' }, '~': { t: 'ocean' }, '#': { t: 'ocean' },
    V: { t: 'field', village: true }, C: { t: 'field', village: true }, '?': { t: 'field', ruin: true }, A: { t: 'field' }, B: { t: 'field' },
    u: { t: 'field', r: 'fruit' }, c: { t: 'field', r: 'crop' }, g: { t: 'forest', r: 'game' }, o: { t: 'mountain', r: 'ore' }, s: { t: 'shallow', r: 'fish' },
    w: { t: 'field' }, r: { t: 'field' }, a: { t: 'field' }, x: { t: 'field' },
  };
  const UNITS = { w: [0, 'warrior'], r: [0, 'rider'], a: [0, 'archer'], x: [1, 'warrior'] };

  const finished = () => F.prefs.lessons || {};
  const nextUp = () => LESSONS.find(q => !finished()[q.id]);

  // ---------- Setting up a board ----------
  function board(lesson) {
    const rows = lesson.map, size = rows.length, cells = rows.join('').split('');
    const at = ch => { const i = cells.indexOf(ch); return [i % size, Math.floor(i / size)]; };
    const S = T.newGame({
      layout: { format: T.MAP_FORMAT, name: lesson.name, size, tiles: cells.map(ch => ({ ...TILES[ch] })), starts: [at('A'), at('B')], help: false },
      seed: 7, mode: 'conquest', difficulty: 'easy', grand: !!(lesson.grand || lesson.match),
      players: [{ tribe: 'solmere', kind: 'human' }, { tribe: 'karrow', kind: 'ai', difficulty: 'easy' }],
    });
    const me = S.players[ME], rival = S.players[1];
    S.seasons = !!(lesson.seasons || lesson.match);
    if (!lesson.match) {
      for (const u of Object.values(S.units)) if (!(u.o === ME && lesson.home)) { T.tile(S, u.x, u.y).u = null; delete S.units[u.id]; }
      me.stars = lesson.stars || 0; rival.stars = 0;
      cells.forEach((ch, i) => { me.explored[i] = ch === '#' || ch === 'B' ? 0 : 1; rival.explored[i] = 1; });
      if (lesson.turn) { S.turn = lesson.turn; me.lastAttack = rival.lastAttack = S.turn; }
      // A city the rival already holds
      if (cells.includes('C')) { const u = T.spawn(S, 1, 'warrior', ...at('C'), null, true); S.cur = 1; T.apply(S, { k: 'capture', p: 1, u: u.id }); S.cur = 0; T.tile(S, u.x, u.y).u = null; delete S.units[u.id]; }
      cells.forEach((ch, i) => { const q = UNITS[ch]; if (q) T.spawn(S, q[0], q[1], i % size, Math.floor(i / size), null, true); });
    }
    for (const id of lesson.techs || []) me.techs[id] = true;
    if (lesson.setup) lesson.setup(S);
    S.tutorial = { id: lesson.id, ticks: lesson.goals.map(() => false), note: null, hint: !!lesson.goals[0].lead, match: !!lesson.match };
    return S;
  }

  async function start(id) {
    const lesson = get(id) || nextUp() || LESSONS[0];
    G.stopTick(); clear();
    T.UIkit.closeSheets();
    if (G.net) await G.leave();
    await M.applyAll([]); // always the base rules, whatever mods are on
    const S = board(lesson);
    busy = false;
    UI.clearSel();
    G.start(S, [], { fresh: true });
    UI.enterGame();
    G.autosave();
    arm();
  }

  // Outside the last lesson the rival does what the lesson says, and otherwise passes its turn
  G.scripted = S => { const q = S.tutorial && lessonOf(S); return q && !q.match ? (q.rival && q.rival(S)) || { k: 'end', p: S.cur } : null; };
  const lessonOf = S => get(S.tutorial.id);

  // Shows the whole board of a lesson, between the coach above and the buttons below
  function frame(S) {
    if (!S.tutorial || S.tutorial.match) return false;
    const box = $('#map canvas').getBoundingClientRect(), wide = innerWidth > innerHeight && innerHeight <= 520;
    const pts = S.tiles.filter((t, i) => S.players[ME].explored[i] && t.t !== 'ocean').map(t => R.toScreen(t.x, t.y));
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs) - 52, x1 = Math.max(...xs) + 52, y0 = Math.min(...ys) - 70, y1 = Math.max(...ys) + 34;
    const top = wide ? 62 : 210, bottom = wide ? 10 : 190, width = wide ? box.width * 0.56 : box.width;
    const z = Math.max(0.5, Math.min(1.25, width / (x1 - x0), (box.height - top - bottom) / (y1 - y0)));
    R.centerOn(0, 0, z);
    R.cam.x = (x0 + x1) / 2 + (box.width - width) / 2 / z;
    R.cam.y = (y0 + y1) / 2 - (top - bottom) / 2 / z;
    R._pan = null; R.touch();
    return true;
  }

  // ---------- Listening to the game ----------
  G.onEvents = function (events) {
    const S = G.S, L = S && S.tutorial, lesson = L && lessonOf(S);
    if (!lesson) return;
    let said = null;
    for (const e of events) { const n = lesson.react && lesson.react(S, e, L); if (n) said = n; }
    const own = events.some(e => e.type !== 'turn') && S.cur === ME;
    // A remark on your own move is stale by your next turn; one on what the rival did is not
    const back = events.some(e => e.type === 'turn' && e.p === ME);
    if (said) { L.note = said; L.mine = S.cur === ME && !back; } else if (own || (back && L.mine)) L.note = null;
    if (back && lesson.begin) lesson.begin(S, L);
    // A hint is for one action. In the very first goal the coach keeps pointing.
    const first = lesson.goals[0];
    if (L.hint && !(first.lead && !first.done(S, L))) L.hint = false;
    arm();
  };

  // If nothing happens for a while, the Hint button asks to be noticed
  let idle = 0;
  function arm() {
    clearTimeout(idle);
    const b = $('.coach .hintbtn'); if (b) b.classList.remove('nudge');
    idle = setTimeout(() => { const q = $('.coach .hintbtn'); if (q && G.S && G.S.tutorial && !G.S.tutorial.hint) q.classList.add('nudge'); }, 15000);
  }

  // ---------- The coach ----------
  let coach = null, lit = null, pointed = '', busy = false;

  function clear() {
    if (coach) { coach.remove(); coach = null; }
    if (lit) { lit.classList.remove('coached'); lit = null; }
    if (R.hint) { R.hint = null; R.touch(); }
  }

  // Is something other than the map on top of this tile, or is it off the screen?
  function covered(t) {
    const p = R.screenAt(t.x, t.y), box = $('#map canvas').getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + p.x, box.top + p.y);
    return !hit || hit.tagName !== 'CANVAS';
  }

  // Ticks off what has been done. True when that changed anything.
  function check(S, L, lesson) {
    let fresh = false;
    lesson.goals.forEach((q, i) => {
      if (L.ticks[i] || !q.done(S, L)) return;
      // Goals come one after another, except in the match
      if (!lesson.match && L.ticks.slice(0, i).includes(false)) return;
      L.ticks[i] = fresh = true;
      L.just = i;
      if (q.then) { q.then(S, L); if (!S.over && i < lesson.goals.length - 1) F.sfx('drum'); }
    });
    if (lesson.next && lesson.next(S, L)) { F.sfx('drum'); L.note = null; }
    if (fresh) { F.sfx('task'); F.buzz([20, 40, 20]); R.touch(); }
    return fresh;
  }

  // Called after every change on screen
  function update() {
    const S = G.S;
    clear();
    if (!S || !S.tutorial || !$('#hud')) return;
    const L = S.tutorial, lesson = lessonOf(S);
    if (!lesson) { delete S.tutorial; S.seasons = true; return; } // a tutorial saved by an older version
    if (L.closed) return;
    // Winning the match outright passes it too, and gets the usual victory screen
    if (lesson.match && S.over && S.over.winner === ME) { F.setPref('lessons', { ...finished(), [lesson.id]: 1 }); delete S.tutorial; return; }
    check(S, L, lesson);
    if (L.ticks.every(Boolean)) { draw(S, L, lesson, null); complete(S, lesson); return; }
    const why = lesson.fail && !busy && lesson.fail(S, L);
    if (why || (S.over && !busy)) { draw(S, L, lesson, null); failed(S, lesson, why || 'Karrow took your last city. Keep a warrior at home when they are near.'); return; }
    if (busy || (!G.myTurn() && !S.over)) { draw(S, L, lesson, null); return; }
    draw(S, L, lesson, L.hint ? lesson.hint(S, L) : null);
  }

  // A mosaic, the way round it fits on this board
  const pics = {};
  function picture({ pattern, turned }) {
    if (!turned) return T.patternImg(pattern, 'solmere');
    return pics[pattern] || (pics[pattern] = T.Art.mosaicPicture(T.db.mosaicShapes[pattern].find(s => { const c = s.find(q => q[2] === 'city'); return s.some(q => q[0] - c[0] === turned[0] && q[1] - c[1] === turned[1]); }), 'solmere', 150));
  }

  function draw(S, L, lesson, hint) {
    const top = [...document.querySelectorAll('.sheet')].pop();
    // Over a dialog the coach only speaks if the hint is about that dialog, or to comment on the technologies
    const inside = top && (hint && hint.sheet ? top.matches(hint.sheet) : top.matches('.techs'));
    if (top && !inside) return;
    if (hint && (top ? !(hint.sheet && inside) : hint.sheet)) hint = null;
    const now = lesson.goals[L.ticks.indexOf(false)], pattern = now && now.pattern;
    const text = (hint && (now && now.lead && !inside && !UI.selection() ? now.text + ' ' : '') + hint.text) || L.note || (now && now.text) || lesson.text || 'Done!';
    const just = L.just; L.just = undefined;
    coach = h('div.coach' + (hint ? '.hinting' : ''), { role: 'status' },
      h('div.coach-top', {}, h('span', {}, lesson.name),
        inside && !top.matches('.techs') ? null : btn('Hint', () => { L.hint = true; F.sfx('tap'); update(); }, 'hintbtn', { disabled: !!hint }),
        inside ? null : iconBtn('replay', () => start(lesson.id), 'Start this lesson again'),
        inside ? null : iconBtn('close', leaveBox, 'Leave the lesson')),
      h('div.coach-say', {}, pattern ? h('img', { src: picture(now), alt: 'The pattern', width: 72, height: 72 }) : null, h('p', {}, text)),
      inside ? null : h('ul.goals', {}, lesson.goals.map((q, i) => h('li' + (L.ticks[i] ? '.done' : '') + (i === just ? '.just' : ''), {}, q.label))));
    if (inside) { const inner = top.querySelector('.inner'), head = inner.querySelector('.top, h3'); if (head) head.after(coach); else inner.prepend(coach); } else $('#hud .topbar').after(coach);
    if (!hint) { pointed = ''; return; }
    if (hint.el) { lit = hint.el; lit.classList.add('coached'); if (!top) lit.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    if (hint.tile && !top) {
      R.hint = { x: hint.tile.x, y: hint.tile.y };
      const key = hint.tile.x + ',' + hint.tile.y;
      // Bring it into the part of the map that nothing covers
      if (pointed !== key && covered(hint.tile)) {
        if (innerWidth > innerHeight && innerHeight <= 520) R.panTo(hint.tile.x, hint.tile.y, 0.28, 0.58); else R.panTo(hint.tile.x, hint.tile.y, 0.5, 0.52);
      }
      pointed = key;
      R.touch();
    }
  }

  // ---------- How a lesson ends ----------
  // Lets the last move finish on screen first
  function after(S, f) {
    if (busy) return;
    busy = true;
    setTimeout(() => { busy = false; if (G.S === S && S.tutorial) f(); }, Math.min(2600, Math.max(900, (G.animUntil || 0) - performance.now() + 500)));
  }

  const rows = (lesson, L, won) => h('ul.goals.big', {}, lesson.goals.map((q, i) => h('li' + (L.ticks[i] ? '.done' : ''), {}, q.label)),
    lesson.bonus ? h('li.bonus' + (won ? '.done' : ''), {}, lesson.bonus.label) : null);

  function complete(S, lesson) {
    after(S, () => {
      const L = S.tutorial, won = !!lesson.bonus && lesson.bonus.done(S, L), was = finished()[lesson.id] || 0;
      F.setPref('lessons', { ...finished(), [lesson.id]: Math.max(was, won ? 2 : 1) });
      F.sfx('victory');
      clear();
      if (lesson.match) { carryOn(); return; }
      L.closed = true;
      const next = LESSONS[LESSONS.indexOf(lesson) + 1];
      show([
        h('h3', {}, lesson.name + ': done'),
        rows(lesson, L, won),
        h('p', {}, lesson.learned),
        h('div.stack', {},
          btn('Next: ' + next.name, () => start(next.id), 'gold wide'),
          btn(won ? 'Play it again' : 'Try again for the bonus', () => start(lesson.id), 'wide'),
          btn('All lessons', open, 'ghost wide')),
      ]);
    });
  }
  function failed(S, lesson, why) {
    after(S, () => {
      F.sfx('error');
      clear();
      S.tutorial.closed = true;
      show([h('h3', {}, 'Not this time'), h('p', {}, why), h('div.stack', {}, btn('Try again', () => start(lesson.id), 'gold wide'), btn('All lessons', open, 'ghost wide'))]);
    });
  }
  // The match is over as a lesson, and goes on as a game
  function carryOn() {
    end();
    show([
      h('h3', {}, 'You know the game'),
      h('p', {}, 'Karrow is still out there. Win by taking every city of theirs, or with a Grand Mosaic.'),
      h('div.stack', {}, btn('Keep playing', () => T.UIkit.closeSheets(), 'gold wide'), btn('Start a new game', toNewGame, 'wide')),
    ]);
  }
  function show(content) { const s = sheet(content, { center: true, modal: true }); s.classList.add('tutorial-end'); return s; }

  // ---------- Leaving ----------
  function end() { delete G.S.tutorial; clear(); clearTimeout(idle); G.autosave(); UI.refresh(); }
  async function toTitle() { clear(); clearTimeout(idle); T.UIkit.closeSheets(); if (G.S) await G.leave(); UI.hideHud(); await UI.showMenu(); }
  async function toNewGame() { await toTitle(); UI.showNewGame(); }
  // Someone who leaves for a game is not asked about the tutorial again; it stays under How to play
  const quit = () => F.setPref('lessonsOff', true);

  function leaveBox() {
    const match = G.S.tutorial.match;
    const s = sheet([
      h('h3', {}, match ? 'Stop the lesson?' : 'Leave this lesson?'),
      h('p', {}, 'The lessons stay under How to play, and you can take them in any order.'),
      h('div.stack', {},
        btn('Go back to it', () => s.remove(), 'gold wide'),
        match ? btn('Keep playing without the goals', () => { s.remove(); quit(); end(); toast('The goals are off. This is a normal game now.'); }, 'wide') : null,
        btn('All lessons', open, 'wide'),
        btn('Skip the tutorial and start a new game', () => { quit(); toNewGame(); }, 'wide'),
        btn('Back to title', toTitle, 'ghost wide')),
    ], { center: true });
  }

  // ---------- The list of lessons ----------
  async function open() {
    if (G.S || !$('#menu')) await toTitle();
    const done = finished(), next = nextUp();
    const s = sheet([
      h('div.top', {}, h('h3', { style: 'flex:1' }, 'Tutorial'), iconBtn('close', () => s.remove(), 'Close')),
      h('p.small', {}, 'Each lesson takes a minute or two. Take them in any order. The star is for the bonus goal.'),
      h('div.stack', {}, LESSONS.map((q, i) => h('button.lesson' + (q === next ? '.next' : ''), { type: 'button', click: () => start(q.id) },
        h('span.num', {}, String(i + 1)),
        h('span.grow', {}, h('b', {}, q.name), h('span.small', {}, q.about)),
        h('span.mark', { 'aria-label': done[q.id] === 2 ? 'Done, with the bonus' : done[q.id] ? 'Done' : 'Not done yet' }, done[q.id] === 2 ? '★' : done[q.id] ? '✓' : '')))),
    ]);
    s.classList.add('lessons');
  }

  // What the title screen offers: the tutorial to someone new, the rest of it to someone part way, or nothing
  function offer(fresh) {
    const n = LESSONS.filter(q => finished()[q.id]).length;
    if (F.prefs.lessonsOff || n === LESSONS.length) return null;
    if (n) return { label: `Tutorial: ${n} of ${LESSONS.length} done`, click: open };
    return fresh && !F.prefs.seenTutorial ? { label: 'Play the tutorial', click: () => start(LESSONS[0].id) } : null;
  }

  // Dialogs open and close without a refresh of the game screen, so watch for them
  function watch() { new MutationObserver(() => { if (G.S && G.S.tutorial && !busy) update(); }).observe(app(), { childList: true }); }

  T.Tutorial = { start, open, update, leave: leaveBox, watch, offer, frame, lessons: LESSONS.length };
})();
