// Title screen, New game setup, saved games and settings.
(function () {
  const T = globalThis.T, R = T.Render, M = T.Mods, N = T.Net, G = T.Game, F = T.Feel;
  const UI = T.UI;
  const { h, btn, iconBtn, sheet, toast, confirmBox, saveFile, pickFile, tribeImg, show, screen } = T.UIkit;

  // ---------- Menu ----------
  function demoWorld() {
    const ids = T.db.tribeIds;
    const players = [];
    const n = Math.min(ids.length, 8);
    for (let i = 0; i < n; i++) players.push({ tribe: ids[i], kind: 'ai' });
    const S = T.newGame({ size: 16, map: 'lakeland', seed: 20261104, players, seasons: false });
    for (const p of S.players) p.explored.fill(1);
    // Grow the display cities so the title map shows what the game becomes
    Object.values(S.cities).forEach((c, i) => { c.level = 1 + (i % 4); if (i % 3 === 0) c.walls = true; c.pop = i % 2; });
    for (const u of Object.values(S.units)) { u.moved = false; u.attacked = false; }
    return S;
  }

  async function showMenu() {
    await M.applyAll();
    if (T.Editor) T.Editor.list().catch(() => {});
    T.Updates.showWaiting();
    R.S = demoWorld(); R.demo = true; R.viewer = 0; R.sel = R.reach = R.targets = null;
    UI.hideHud();
    R.resize(); R.fit();
    R.cam.z *= 1.15;
    R.onTap = null;
    const saves = await G.listSaves();
    const latest = saves.find(s => !s.over);
    const lessons = T.Tutorial.offer(!saves.length), fresh = lessons && !latest;
    const m = h('div.screen', { id: 'menu' },
      h('div.title', {}, h('h1', {}, 'Tess', h('span', {}, 'arch')), h('p', {}, 'Turn-based strategy')),
      h('div.mainbtns', {},
        latest ? btn('Continue: ' + latest.title, () => resume(latest.id), 'gold span') : null,
        // Offered up front until someone has played, skipped it or gone straight to a game. After that it is under How to play.
        lessons ? btn(lessons.label, lessons.click, (latest ? '' : 'gold ') + 'span') : null,
        btn('New game', showNewGame, (latest || fresh ? '' : 'gold ') + 'span'),
        btn('Daily map', () => T.Daily.open()),
        btn('Multiplayer', UI.showMulti),
        btn('Saved games', showSaves),
        btn('Map editor', () => T.Editor.showList()),
        btn('Mods', UI.showMods),
        btn('Texture packs', UI.showPacks),
        btn('How to play', () => UI.showGuide('play')),
        btn('Settings', showSettings)),
      h('div.ver', {},
        'Version ' + T.VERSION + (M.activeMods().length ? ` · ${M.activeMods().length} mod${M.activeMods().length > 1 ? 's' : ''} on` : '') + ' · ',
        h('button.link', { type: 'button', click: showAbout }, 'About and credits')));
    show(m);
  }

  async function resume(id) {
    try {
      const o = await G.readSave(id);
      if (!o) throw new Error('That save can no longer be read on this device.');
      await G.loadSave(o);
      UI.enterGame();
    } catch (e) { toast(e.message); }
  }

  // ---------- New game setup ----------
  const setup = {
    seats: null, map: 'continents', size: 14, mode: 'conquest', difficulty: 'normal', seasons: true,
  };
  const DIFF = { easy: 'Easy', normal: 'Normal', hard: 'Hard', crazy: 'Crazy' };
  const SIZES = { 11: 'Tiny, 11 × 11', 14: 'Small, 14 × 14', 16: 'Normal, 16 × 16', 18: 'Large, 18 × 18', 20: 'Huge, 20 × 20', 30: 'Massive, 30 × 30' };

  function randomTribeExcept(used) {
    const ids = T.db.tribeIds.filter(t => !used.includes(t));
    const list = ids.length ? ids : T.db.tribeIds;
    return list[Math.floor(Math.random() * list.length)];
  }
  function defaultSeats() {
    const used = [];
    const seats = [];
    const first = T.db.tribeIds[0];
    used.push(first);
    seats.push({ kind: 'human', tribe: first, name: '' });
    for (let i = 0; i < 3; i++) { const t = randomTribeExcept(used); used.push(t); seats.push({ kind: 'ai', tribe: t, name: '' }); }
    return seats;
  }
  // What the capital grows from, so every tribe's first steps are clear
  function growthText(tr) {
    const gr = T.growthOf(tr);
    if (!gr) return '';
    const n = (tr.perks || {}).growthCount || 2, res = T.db.resources[gr.resource].name.toLowerCase();
    return gr.free ? `Grows from ${n} ${res}, ready now` : `Grows from ${n} ${res} with ${T.db.techs[gr.tech].name}`;
  }
  // Tapping a tribe shows what it is like; the button at the bottom chooses it
  function tribePicker(current, onPick, title) {
    let id = T.db.tribes[current] ? current : T.db.tribeIds[0];
    const about = h('div.tribe-about', { 'aria-live': 'polite' }), foot = h('div.tribe-foot', {});
    const cards = T.db.tribeIds.map(t => h('button.tribe', { type: 'button', click: () => { id = t; paint(); } },
      tribeImg(t), h('b', {}, T.db.tribes[t].name), T.BASE.content.tribes[t] ? null : h('span.mod', {}, 'Mod')));
    const paint = () => {
      const tr = T.db.tribes[id];
      cards.forEach((c, i) => { const on = T.db.tribeIds[i] === id; c.classList.toggle('sel', on); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      about.replaceChildren(
        h('h3', {}, tr.name),
        tr.desc ? h('p', {}, tr.desc) : '',
        tr.play ? h('p', {}, tr.play) : '',
        h('dl.facts', {}, T.tribeFacts(tr).map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))));
      foot.replaceChildren(btn('Choose ' + tr.name, () => { s.remove(); onPick(id); }, 'gold wide'));
    };
    const s = sheet([
      h('div.top', {}, h('h3', { style: 'flex:1' }, title || 'Choose a tribe'), iconBtn('close', () => s.remove(), 'Close')),
      h('div.tribes', {}, cards), about, foot,
    ]);
    paint();
  }

  function showNewGame() {
    if (!setup.seats || setup.seats.some(s => !T.db.tribes[s.tribe])) setup.seats = defaultSeats();
    const body = h('div.stack', {});
    const render = () => {
      body.replaceChildren(
        h('div.card', {},
          h('h3', {}, 'Tribes and players'),
          h('div.stack', {}, setup.seats.map((seat, i) => {
            const tr = T.db.tribes[seat.tribe];
            return h('div.seat', {},
              h('button.tbtn', { type: 'button', click: () => tribePicker(seat.tribe, id => { seat.tribe = id; render(); }), 'aria-label': 'Change tribe' }, tribeImg(seat.tribe, 84)),
              h('div.who', {}, h('b', {}, tr.name), h('span.small', {}, 'Start: ' + (T.db.techs[tr.startTech] || { name: 'none' }).name), h('span.small', { style: 'display:block' }, growthText(tr))),
              h('select', {
                id: 'seat-kind-' + i, 'aria-label': 'Who plays this tribe',
                on: { change: e => { seat.kind = e.target.value; render(); } },
              }, h('option', { value: 'human', selected: seat.kind === 'human' }, 'Person'), ...Object.entries(DIFF).map(([k, v]) => h('option', { value: 'ai:' + k, selected: seat.kind === 'ai:' + k || (seat.kind === 'ai' && k === setup.difficulty) }, 'CPU ' + v))),
              setup.seats.length > 2 ? iconBtn('close', () => { setup.seats.splice(i, 1); render(); }, 'Remove') : null);
          })),
          setup.seats.length < maxSeats(setup) ? btn('Add a tribe', () => {
            setup.seats.push({ kind: 'ai', tribe: randomTribeExcept(setup.seats.map(s => s.tribe)), name: '' });
            if (setup.seats.length > 8 && setup.size < 18) setup.size = 18;
            render();
          }, 'ghost small') : null,
          setup.seats.filter(s => s.kind === 'human').length > 1 ? h('p.small', {}, 'Pass the phone between people on this device. For separate phones, use Multiplayer.') : null),
        settingsCard(setup, render),
        btn('Start game', startLocal, 'gold wide'));
    };
    render();
    show(screen('New game', showMenu, body));
  }

  function settingsCard(st, render) {
    return h('div.card', {}, h('h3', {}, 'World'),
      h('div.fields', {},
        h('label.field', {}, 'Map', h('select', { id: 'set-map', on: { change: e => { st.map = e.target.value; fitSeats(st); if (render) render(); } } },
          h('optgroup', { label: 'Generated' }, Object.entries(T.db.maps).map(([k, v]) => h('option', { value: k, selected: st.map === k }, v.name))),
          customMaps().length ? h('optgroup', { label: 'Hand-made' }, customMaps().map(q => h('option', { value: q.value, selected: st.map === q.value }, `${q.name} (${q.starts} starts)`))) : null)),
        T.Editor.isCustom(st.map) ? null : h('label.field', {}, 'Size', h('select', { id: 'set-size', on: { change: e => { st.size = +e.target.value; } } }, Object.entries(SIZES).map(([k, v]) => h('option', { value: k, selected: +k === st.size }, v)))),
        h('label.field', {}, 'Goal', h('select', { id: 'set-mode', on: { change: e => { st.mode = e.target.value; } } },
          h('option', { value: 'conquest', selected: st.mode === 'conquest' }, 'Conquest'),
          h('option', { value: 'renown', selected: st.mode === 'renown' }, 'Renown'))),
        (T.db.seasons || []).length ? h('label.field', {}, 'Seasons', h('select', { id: 'set-seasons', on: { change: e => { st.seasons = e.target.value === 'on'; } } },
          h('option', { value: 'on', selected: st.seasons !== false }, 'On'),
          h('option', { value: 'off', selected: st.seasons === false }, 'Off'))) : null),
      T.Editor.isCustom(st.map) ? h('p.small', {}, `This hand-made map holds up to ${maxSeats(st)} tribes. Spare start positions become villages.`) : null,
      h('p.small', {}, `Conquest: be the last tribe standing. Renown: have the top score after ${T.db.rules.renownTurns} turns.`));
  }
  // Hand-made maps limit how many tribes fit
  const customMaps = () => (T.Editor ? T.Editor.choices() : []);
  function maxSeats(st) {
    if (!T.Editor || !T.Editor.isCustom(st.map)) return 16;
    const q = customMaps().find(c => c.value === st.map);
    return q ? q.starts : 16;
  }
  function fitSeats(st) {
    const seats = st.seats;
    if (!seats) return;
    const max = maxSeats(st);
    while (seats.length > max && seats.length > 2) {
      const i = seats.map(q => q.kind).lastIndexOf(seats.some(q => q.kind === 'open') ? 'open' : 'ai');
      seats.splice(i >= 0 ? i : seats.length - 1, 1);
    }
  }
  // Opens New game on a hand-made map from the editor
  function playMap(value, starts) {
    if (!setup.seats || setup.seats.some(s => !T.db.tribes[s.tribe])) setup.seats = defaultSeats();
    setup.map = value;
    while (setup.seats.length > starts) setup.seats.pop();
    while (setup.seats.length < Math.min(starts, 4)) setup.seats.push({ kind: 'ai', tribe: randomTribeExcept(setup.seats.map(s => s.tribe)), name: '' });
    showNewGame();
  }
  async function layoutFor(st, count) {
    if (!T.Editor.isCustom(st.map)) return null;
    const m = await T.Editor.resolve(st.map);
    if (!m) throw new Error('That hand-made map is no longer on this device. Choose another map.');
    const err = T.layoutError(m, count);
    if (err) throw new Error(err);
    return m;
  }

  async function startLocal() {
    const seats = setup.seats;
    if (!seats.some(s => s.kind === 'human')) { toast('Set at least one seat to Person.'); return; }
    F.setPref('seenTutorial', true);
    let layout;
    try { layout = await layoutFor(setup, seats.length); } catch (e) { toast(e.message); return; }
    const S = T.newGame({
      layout,
      size: Math.max(setup.size, seats.length > 10 ? 20 : setup.size), map: setup.map, mode: setup.mode, seasons: setup.seasons, seed: (Math.random() * 2 ** 31) | 0, difficulty: setup.difficulty,
      players: seats.map(s => ({ tribe: s.tribe, kind: s.kind === 'human' ? 'human' : 'ai', difficulty: s.kind.includes(':') ? s.kind.split(':')[1] : setup.difficulty })),
    });
    G.net = null;
    G.start(S, M.activeMods(), { fresh: true });
    UI.enterGame();
    G.autosave();
  }

  // ---------- Settings ----------
  function showSettings() {
    const row = (k, label, sub) => h('div.item', {},
      h('div.grow', {}, h('b', {}, label), h('div.small', {}, sub)),
      h('button.toggle' + (F.prefs[k] ? '.on' : ''), { type: 'button', 'aria-label': label, 'aria-pressed': F.prefs[k] ? 'true' : 'false', click: e => {
        F.setPref(k, !F.prefs[k]);
        e.currentTarget.classList.toggle('on', F.prefs[k]);
        e.currentTarget.setAttribute('aria-pressed', F.prefs[k] ? 'true' : 'false');
        if (k === 'haptics' && F.prefs.haptics) F.buzz(30);
      } }));
    const SPEEDS = [[1, 'Normal'], [2, 'Fast'], [4, 'Very fast']];
    const close = () => { s.remove(); if (G.S) UI.refresh(); };
    const s = sheet([
      h('div.top', {}, h('h3', { style: 'flex:1' }, 'Settings'), iconBtn('close', close, 'Close')),
      row('sound', 'Sound effects', 'Taps, footsteps, battles and fanfares'),
      row('ambience', 'Ambience', 'Quiet surf under the map'),
      row('haptics', 'Vibration', 'Short pulses on hits and level ups, on phones that support it'),
      row('tips', 'Tips', 'Short hints during the first turns of a game'),
      h('div.item', {},
        h('div.grow', {}, h('b', {}, 'Computer turns'), h('div.small', {}, 'How quickly rivals play out their moves')),
        h('select', { id: 'set-speed', 'aria-label': 'Computer turn speed', style: 'width:auto', on: { change: e => F.setPref('speed', +e.target.value) } },
          SPEEDS.map(([v, n]) => h('option', { value: v, selected: F.prefs.speed === v }, n)))),
      // The app can update itself from GitHub releases. A browser always has the newest page, so these stay hidden there.
      T.Updates.available ? row('updates', 'Check for updates', 'Looks for a new version on GitHub when the app opens') : null,
      T.Updates.available ? h('div.item', {},
        h('div.grow', {}, h('b', {}, 'Version ' + T.VERSION), h('div.small', {}, lastChecked())),
        btn('Check now', () => T.Updates.checkNow(), 'small')) : null,
    ], { center: true });
  }
  // "Last checked 3 hours ago", for the update row in Settings.
  function lastChecked() {
    const t = T.Updates.lastCheck();
    if (!t) return 'Not checked yet';
    const hours = Math.floor((Date.now() - t) / 3600000);
    return 'Last checked ' + (hours < 1 ? 'less than an hour ago' : hours < 24 ? `${hours} hour${hours > 1 ? 's' : ''} ago` : `${Math.floor(hours / 24)} day${hours >= 48 ? 's' : ''} ago`);
  }

  // ---------- About ----------
  const REPO = 'https://github.com/lionblaze55/tessarch';
  const SITE = 'https://lionblaze55.github.io/tessarch/';
  // A link styled as a button. It opens outside the game: in the browser from the app, in a new tab on the web.
  const link = (label, href) => h('a.btn.small.ghost', { href, target: '_blank', rel: 'noopener' }, label);
  function showAbout() {
    const s = sheet([
      h('div.top', {}, h('h3', { style: 'flex:1' }, 'About Tessarch'), iconBtn('close', () => s.remove(), 'Close')),
      h('div.prose', {},
        h('p', {}, `Version ${T.VERSION}. Tessarch is free, open-source software under the MIT licence. It has no ads, accounts or tracking, and it works offline.`),
        h('p', {}, 'Tessarch is an independent hobby project. It is not affiliated with, endorsed by or connected to any other game or studio. Its tribes, names, art, sounds, text and code were made for this project: the art is drawn by code and the sounds are synthesised while you play.'),
        h('h3', {}, 'Credits'),
        h('ul', {},
          h('li', {}, 'Lilita One typeface © 2011 Juan Montoreano, SIL Open Font Licence 1.1.'),
          h('li', {}, 'Nunito Sans typeface © 2016 The Nunito Sans Project Authors, SIL Open Font Licence 1.1.'),
          h('li', {}, 'The QR code generator follows the method of the QR Code generator library by Project Nayuki, MIT licence.'),
          h('li', {}, 'QR Code is a registered trademark of DENSO WAVE INCORPORATED.')),
        h('p.small', {}, 'Full licence texts come with the source code. Mods and texture packs belong to their own authors.'),
        h('h3', {}, 'Links'),
        h('div.row', {},
          link('Website', SITE),
          link('Source code', REPO),
          link('Support on Ko-fi', 'https://ko-fi.com/lionblaze55'))),
    ], { center: true });
  }

  // ---------- Saved games ----------
  async function showSaves() {
    const list = await G.listSaves();
    const msg = h('div', {});
    const loadObj = async o => {
      try { await G.loadSave(o); UI.enterGame(); G.autosave(); }
      catch (e) { msg.replaceChildren(h('div.msg.err', {}, e.message)); }
    };
    const paste = h('textarea', { id: 'paste-save', placeholder: 'Paste a transfer code or save text here', 'aria-label': 'Transfer code' });
    const importSave = () => pickFile('.json,application/json', async (buf, name) => {
      try { await loadObj(JSON.parse(new TextDecoder().decode(new Uint8Array(buf)))); }
      catch (e) { msg.replaceChildren(h('div.msg.err', {}, `${name} is not a Tessarch save.`)); }
    });
    const body = h('div.stack', {},
      h('div.card', {}, h('h3', {}, 'Bring in a game'),
        h('p.small', {}, 'Open a save file or paste a transfer code from another device.'),
        btn('Open save file', importSave, 'gold wide'),
        paste,
        btn('Load pasted game', async () => {
          const text = paste.value.trim();
          if (!text) { msg.replaceChildren(h('div.msg.err', {}, 'Paste a code first.')); return; }
          try { await loadObj(text[0] === '{' ? JSON.parse(text) : await N.unpack(text)); }
          catch (e) { msg.replaceChildren(h('div.msg.err', {}, 'That code could not be read. Check that all of it was copied.')); }
        }, 'wide')),
      msg,
      h('h3', {}, 'On this device'),
      list.length ? list.map(m => h('div.item', {},
        T.db.tribes[m.tribe] ? tribeImg(m.tribe, 84) : null,
        h('div.grow', {}, h('b', {}, m.title), h('div.small', {}, `${m.players} tribes · ${m.size} × ${m.size}${m.over ? ' · finished' : ''} · ${new Date(m.savedAt).toLocaleDateString()}`)),
        btn('Play', () => resume(m.id), 'small gold'),
        btn('File', async () => { const o = await G.readSave(m.id); if (o) saveFile(`tessarch-${m.tribe}-turn${m.turn + 1}.json`, JSON.stringify(o)); }, 'small'),
        iconBtn('close', () => confirmBox('Delete this save?', m.title, 'Delete', async () => { await G.deleteSave(m.id); showSaves(); }, true), 'Delete save'))) : h('p.small', {}, 'Games you start are saved here automatically.'));
    show(screen('Saved games', showMenu, body));
  }


  Object.assign(UI, { showAbout, defaultSeats, layoutFor, maxSeats, playMap, randomTribeExcept, settingsCard, setup, showMenu, showNewGame, showSaves, showSettings, tribePicker });
})();
