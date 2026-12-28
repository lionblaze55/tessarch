// The daily map: the same map, tribe and rivals for everyone on the same day, and a result to share.
//
// Everything about a day follows from its date, so no server is needed. Scores travel inside the link a
// player sends. Nobody checks them, so they are for friends to compare and not for a leaderboard.
(function () {
  const T = globalThis.T, G = T.Game, F = T.Feel, M = T.Mods, N = T.Net;
  const UI = T.UI;
  const { h, btn, iconBtn, sheet, toast, copyText, tribeImg, show, screen, closeSheets } = T.UIkit;

  const FIRST = '2026-12-28', TURNS = 20, SIZE = 11, EARLY = 250;
  const DAY = 864e5;
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const today = () => new Date().toISOString().slice(0, 10); // UTC, so the whole world changes over together
  const time = date => Date.parse(date + 'T00:00:00Z');
  const isDate = d => /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(time(d)) && new Date(time(d)).toISOString().slice(0, 10) === d;
  const playable = d => isDate(d) && d >= FIRST && d <= today();
  T.dailyLabel = d => { const q = new Date(time(d)); return q.getUTCDate() + ' ' + MONTHS[q.getUTCMonth()]; };

  // Small, fixed random numbers from the date
  function dice(date) {
    let a = 2166136261;
    for (const ch of 'tessarch ' + date) a = Math.imul(a ^ ch.charCodeAt(0), 16777619) >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // The day's game. Your tribe goes round all of them in turn; the rest is drawn from the date.
  function plan(date) {
    const roll = dice(date), ids = Object.keys(T.BASE.content.tribes), maps = Object.keys(T.BASE.content.maps);
    const day = Math.round((time(date) - time(FIRST)) / DAY);
    const mine = ids[((day * 2) % ids.length + ids.length) % ids.length];
    const rest = ids.filter(t => t !== mine), rivals = [];
    while (rivals.length < 3) rivals.push(rest.splice(Math.floor(roll() * rest.length), 1)[0]);
    return { date, day: day + 1, tribe: mine, rivals, map: maps[Math.floor(roll() * maps.length)], seed: Math.floor(roll() * 2 ** 31) + 1 };
  }

  // ---------- Results on this device ----------
  const results = async () => (await T.Store.get('daily')) || {};
  async function record(r) {
    const all = await results(), old = all[r.date];
    all[r.date] = { first: old ? old.first : r.score, plays: (old ? old.plays : 0) + 1, best: old && old.best.score >= r.score ? old.best : r };
    for (const d of Object.keys(all).sort().slice(0, -90)) delete all[d];
    await T.Store.set('daily', all);
    return all[r.date];
  }

  // ---------- Links ----------
  const SQUARE = { palisade: '🟫', market: '🟨', granary: '🟨', timberyard: '🟫', foundry: '🟥', harbour: '🟦', pilgrims: '🟪', terraces: '🟩', deepgate: '⬛', seamarket: '🟦', lodge: '🟩', camp: '🟧', warcamp: '🟥', observatory: '🟪', winterhall: '⬜', thorns: '🟥', grand: '⭐' };
  const fmt = n => n.toLocaleString('en-US');
  function link(r, name) {
    const q = { daily: r.date, s: r.score, t: r.tribe, v: T.VERSION };
    if (name) q.n = name;
    return N.playLink('#' + Object.entries(q).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&'));
  }
  function message(r, name) {
    const mos = r.mosaics.map(id => SQUARE[id] || '🔶').join('');
    return `Tessarch daily map, ${T.dailyLabel(r.date)}\n${fmt(r.score)} points as ${T.BASE.content.tribes[r.tribe].name}` + (mos ? '\n' + mos : '') + `\n${link(r, name)}`;
  }
  // Reads a link. Everything in it was typed by a stranger, so it is checked before use.
  function parse(hash) {
    if (!/^#daily=/.test(hash)) return null;
    const q = {};
    for (const part of hash.slice(1).split('&')) { const [k, v] = part.split('='); try { q[k] = decodeURIComponent(v || ''); } catch (e) { q[k] = ''; } }
    if (!playable(q.daily)) return null;
    const score = /^\d{1,7}$/.test(q.s || '') ? +q.s : null;
    return { date: q.daily, score, name: (q.n || '').replace(/[^\p{L}\p{N} '._-]/gu, '').trim().slice(0, 20), other: !!q.v && q.v !== T.VERSION };
  }

  // ---------- Screens ----------
  let dare = null; // the friend's result from the link that opened the game

  function fromLink() {
    if (!/^#daily=/.test(location.hash)) return;
    const q = parse(location.hash);
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ }
    if (!q) { toast('That daily map link does not work on this device. It may be for a day that has not started yet.'); return; }
    dare = q;
    open(q.date);
  }

  function timeLeft() {
    const m = Math.ceil((time(today()) + DAY - Date.now()) / 6e4);
    return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
  }

  async function open(date) {
    date = playable(date) ? date : today();
    if (!playable(date)) { toast('The date on this device looks wrong, so there is no daily map to show.'); return; }
    const p = plan(date), all = await results(), mine = all[date];
    const saves = await G.listSaves(), going = saves.find(s => s.id === 'daily-' + date && !s.over);
    const tribe = T.BASE.content.tribes[p.tribe], c = dare && dare.date === date && dare.score !== null ? dare : null;
    const start = () => play(p, c);
    const days = [];
    for (let k = 0, d = today(); k < 14 && d >= FIRST; k++, d = new Date(time(d) - DAY).toISOString().slice(0, 10)) if (d !== date) days.push(d);
    show(screen('Daily map', UI.showMenu, h('div.stack', {},
      c ? h('div.msg.dare', {}, h('b', {}, `${c.name || 'A friend'} scored ${fmt(c.score)} on this map.`), ' Can you do better?', c.other ? h('div.small', {}, 'They played on a different version of the game, so the map may not match exactly.') : null) : null,
      h('div.card', {},
        h('div.daily-head', {}, tribeImg(p.tribe, 168),
          h('div', {}, h('h3', {}, T.dailyLabel(date)), h('p', {}, `You play ${tribe.name}. ${tribe.power.desc}`))),
        h('dl.facts', {}, [
          ['Against', p.rivals.map(t => T.BASE.content.tribes[t].name).join(', ')],
          ['Map', T.BASE.content.maps[p.map].name],
          ['Goal', `The highest score you can reach in ${TURNS} turns. Finishing off every rival early is worth ${EARLY} for each turn left.`],
          mine ? ['Your best', fmt(mine.best.score) + (mine.plays > 1 ? `, first try ${fmt(mine.first)}` : '')] : null,
        ].filter(Boolean).map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
        going ? btn(`Continue, turn ${going.turn + 1}`, async () => { try { await G.loadSave(await G.readSave(going.id)); UI.enterGame(); } catch (e) { toast(e.message); } }, 'gold wide') : btn(mine ? 'Play again' : 'Play', start, 'gold wide'),
        mine ? btn('Share your best', () => share(mine.best), 'wide') : null,
        h('p.small', {}, 'Everyone gets the same map, tribe and rivals. ' + (date === today() ? `The next one arrives in ${timeLeft()}.` : 'This is an earlier day.') + ' Mods are off for this game.')),
      days.length ? h('h3', {}, 'Other days') : null,
      days.map(d => h('div.item', {}, tribeImg(plan(d).tribe, 84),
        h('div.grow', {}, h('b', {}, T.dailyLabel(d) + (d === today() ? ', today' : '')), h('div.small', {}, all[d] ? 'Your best: ' + fmt(all[d].best.score) : 'Not played')),
        btn('Open', () => open(d), 'small'))))));
  }

  async function play(p, c) {
    await M.applyAll([]); // always the base rules, whatever mods are on
    const S = T.newGame({
      size: SIZE, map: p.map, seed: p.seed, mode: 'renown', maxTurns: TURNS, difficulty: 'normal',
      players: [{ tribe: p.tribe, kind: 'human' }, ...p.rivals.map(t => ({ tribe: t, kind: 'ai', difficulty: 'normal' }))],
    });
    S.daily = p.date;
    S.gameId = 'daily-' + p.date;
    if (c) S.dare = { name: c.name, score: c.score };
    F.setPref('seenTutorial', true);
    G.net = null;
    G.start(S, [], { fresh: true, gameId: S.gameId });
    UI.enterGame();
    G.autosave();
  }

  // Called when the game ends, or when the player loses their last city
  async function finish() {
    const S = G.S, me = S.players[0];
    if (document.querySelector('.sheet.over')) return;
    const early = S.over && S.over.reason === 'conquest' && S.over.winner === 0 ? Math.max(0, S.maxTurns - S.turn) : 0;
    const fell = !me.alive;
    if (!S.over) S.over = { winner: null, reason: 'fallen' };
    const r = {
      date: S.daily, tribe: me.tribe, score: me.score + early * EARLY, cities: T.citiesOf(S, 0).length,
      mosaics: T.citiesOf(S, 0).flatMap(c => Object.keys(c.mosaics || {})),
    };
    closeSheets();
    // Claimed before anything is awaited, so a second call finds it and leaves
    const body = h('div.stack', {});
    const s = sheet([body], { center: true, modal: true });
    s.classList.add('over');
    let mine;
    if (S.dailyDone) mine = (await results())[r.date] || { first: r.score, plays: 1, best: r };
    else { S.dailyDone = true; mine = await record(r); }
    G.autosave();
    const beat = S.dare && r.score > S.dare.score, place = [...S.players].sort((a, b) => b.score - a.score).findIndex(q => q.id === 0) + 1;
    const best = mine.plays > 1 && mine.best.score === r.score;
    F.sfx(fell ? 'defeat' : 'victory', { force: true });
    if (beat || place === 1) s.classList.add('won');
    body.append(...[
      h('div.hero', {}, tribeImg(me.tribe, 200)),
      h('h2', { style: 'text-align:center' }, `${fmt(r.score)} points`),
      T.Replay.view(S),
      h('p', { style: 'text-align:center' }, fell ? `${me.name} fell on turn ${S.turn + 1}.` : early ? `Every rival beaten with ${early} turn${early > 1 ? 's' : ''} to spare, worth ${fmt(early * EARLY)}.` : `${['First', 'Second', 'Third', 'Fourth'][place - 1]} of ${S.players.length}, with ${r.cities} cit${r.cities === 1 ? 'y' : 'ies'} and ${r.mosaics.length} mosaic${r.mosaics.length === 1 ? '' : 's'}.`),
      S.dare ? h('p.msg' + (beat ? '.ok' : ''), {}, beat ? `You beat ${S.dare.name || 'your friend'} by ${fmt(r.score - S.dare.score)}.` : r.score === S.dare.score ? `Level with ${S.dare.name || 'your friend'}.` : `${S.dare.name || 'Your friend'} is still ahead by ${fmt(S.dare.score - r.score)}.`) : null,
      mine.plays > 1 ? h('p.small', { style: 'text-align:center' }, best ? 'Your best on this map so far.' : `Your best is ${fmt(mine.best.score)}.`) : null,
      btn('Share result', () => share(r), 'gold wide'),
      btn('Play it again', async () => { const d = S.dare; await G.leave(); UI.hideHud(); play(plan(r.date), d); s.remove(); }, 'wide'),
      btn('Look at the map', () => s.remove(), 'ghost wide'),
      btn('Back to title', async () => { s.remove(); await G.leave(); UI.hideHud(); UI.showMenu(); }, 'ghost wide'),
    ].filter(Boolean));
  }

  async function share(r) {
    const saved = (await T.Store.get('shareName')) || '';
    const name = h('input', { type: 'text', id: 'share-name', maxLength: 20, value: saved, placeholder: 'Leave empty to stay anonymous', on: { input: () => { text.textContent = message(r, name.value.trim()); T.Store.set('shareName', name.value.trim()); } } });
    const text = h('div.share-text', {}, message(r, saved));
    const s = sheet([
      h('div.top', {}, h('h3', { style: 'flex:1' }, 'Share your result'), iconBtn('close', () => s.remove(), 'Close')),
      h('p.small', {}, 'The link opens the same map in a browser and shows your score to beat.'),
      h('label.field', {}, 'Your name', name),
      text,
      h('div.row', {},
        btn('Copy', () => copyText(text.textContent, text), (navigator.share ? '' : 'gold ') + 'grow'),
        navigator.share ? btn('Send', () => navigator.share({ text: text.textContent }).catch(() => {}), 'gold grow') : null),
    ], { center: true });
    s.classList.add('share');
  }

  T.Daily = { open, fromLink, finish, plan, parse, link, message, play, today };
})();
