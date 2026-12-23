// Map editor. Paints terrain, resources, villages, ruins, start positions and climates on a
// hand-made map that new games, multiplayer hosts and mods can use.
(function () {
  const T = globalThis.T, R = T.Render, A = T.Art, F = T.Feel, G = T.Game;
  const E = T.Editor = {};
  const K = () => T.UIkit;
  const MAX_STARTS = 16;
  const SIZES = [11, 14, 16, 18, 20, 24, 30];
  E.cache = [];

  // ---------- Map documents ----------
  const newId = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const land = id => !!(T.db.terrains[id] || {}).land;

  E.blank = function (size, fill) {
    const tiles = [];
    for (let i = 0; i < size * size; i++) tiles.push({ t: fill });
    return { format: T.MAP_FORMAT, version: 1, id: newId(), name: 'Untitled map', desc: '', size, tiles, starts: [], help: true, climate: T.db.tribeIds[0] };
  };

  // A start from the normal generator, keeping its land, resources and start positions
  E.generate = function (preset, size, starts, seed) {
    const ids = T.db.tribeIds, players = [];
    for (let i = 0; i < starts; i++) players.push({ tribe: ids[i % ids.length], kind: 'ai' });
    const S = T.newGame({ size, map: preset, seed, players });
    const tiles = S.tiles.map(t => {
      const o = { t: t.t, k: T.climateOf(S, t) };
      if (t.r) o.r = t.r;
      if (t.village) o.village = true;
      if (t.ruin) o.ruin = true;
      return o;
    });
    const caps = Object.values(S.cities).filter(c => c.cap).map(c => [c.x, c.y]);
    for (const [x, y] of caps) { const o = tiles[y * size + x]; delete o.r; o.t = 'field'; }
    const m = E.blank(size, 'ocean');
    m.tiles = tiles; m.starts = caps;
    m.name = (T.db.maps[preset] || { name: 'Generated' }).name + ' ' + size + ' × ' + size;
    return m;
  };

  // Checks a map file from outside and returns a clean copy, or throws with the reason
  E.normalize = function (o) {
    if (!o || o.format !== T.MAP_FORMAT) throw new Error('This is not a Tessarch map file.');
    if (!Number.isInteger(o.size) || o.size < 6 || o.size > 40 || !Array.isArray(o.tiles) || o.tiles.length !== o.size * o.size) throw new Error('This map file is damaged: its tiles do not match its size.');
    const m = E.blank(o.size, 'ocean');
    m.name = String(o.name || 'Imported map').slice(0, 40);
    m.desc = String(o.desc || '').slice(0, 300);
    m.author = o.author ? String(o.author).slice(0, 40) : undefined;
    m.help = o.help !== false;
    m.climate = o.climate && T.db.tribes[o.climate] ? o.climate : T.db.tribeIds[0];
    m.tiles = o.tiles.map(src => {
      const t = { t: src && T.db.terrains[src.t] ? src.t : 'field' };
      if (src && src.r && T.db.resources[src.r]) t.r = src.r;
      if (src && src.village) t.village = true;
      if (src && src.ruin) t.ruin = true;
      if (src && typeof src.k === 'string' && /^[a-z0-9_-]{1,48}$/.test(src.k)) t.k = src.k;
      return t;
    });
    m.starts = (o.starts || []).filter(q => Array.isArray(q) && Number.isInteger(q[0]) && Number.isInteger(q[1]) && q[0] >= 0 && q[1] >= 0 && q[0] < o.size && q[1] < o.size).slice(0, MAX_STARTS);
    return m;
  };

  // Problems that stop the map being played, and things worth a second look
  E.check = function (m) {
    const errors = [], warnings = [], spots = [];
    const at = (x, y) => m.tiles[y * m.size + x];
    if (m.starts.length < 2) errors.push('Place at least two start positions.');
    m.starts.forEach(([x, y], i) => {
      if (!land(at(x, y).t)) { errors.push(`Start ${i + 1} is on water.`); spots.push([x, y]); }
      m.starts.forEach(([a, b], j) => {
        if (j <= i) return;
        const d = Math.max(Math.abs(a - x), Math.abs(b - y));
        if (d < 2) { errors.push(`Starts ${i + 1} and ${j + 1} touch. Keep at least one tile between them.`); spots.push([x, y], [a, b]); }
        else if (d < 4) { warnings.push(`Starts ${i + 1} and ${j + 1} are only ${d} tiles apart, so their borders overlap.`); spots.push([x, y], [a, b]); }
      });
      let landNb = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((dx || dy) && x + dx >= 0 && y + dy >= 0 && x + dx < m.size && y + dy < m.size && land(at(x + dx, y + dy).t)) landNb++;
      }
      if (landNb === 0) { warnings.push(`Start ${i + 1} has no land around it, so its tribe cannot leave without Fishing.`); spots.push([x, y]); }
    });
    if (!m.tiles.some(t => t.village)) warnings.push('There are no villages, so tribes can only grow by capturing each other.');
    const landShare = m.tiles.filter(t => land(t.t)).length / m.tiles.length;
    if (landShare < 0.08) warnings.push('Almost the whole map is water.');
    if (!m.help) warnings.push('Start help is off, so starts get only the resources you painted.');
    return { errors, warnings, spots };
  };

  // ---------- Storage ----------
  E.list = async () => { E.cache = (await T.Store.get('maps')) || []; return E.cache; };
  E.load = id => T.Store.get('map:' + id);
  E.save = async function (m) {
    m.updated = Date.now();
    await T.Store.set('map:' + m.id, m);
    const list = (await T.Store.get('maps')) || [];
    const meta = { id: m.id, name: m.name, size: m.size, starts: m.starts.length, updated: m.updated };
    const i = list.findIndex(q => q.id === m.id);
    if (i >= 0) list[i] = meta; else list.unshift(meta);
    list.sort((a, b) => b.updated - a.updated);
    await T.Store.set('maps', list);
    E.cache = list;
  };
  E.remove = async function (id) {
    await T.Store.del('map:' + id);
    const list = ((await T.Store.get('maps')) || []).filter(q => q.id !== id);
    await T.Store.set('maps', list);
    E.cache = list;
  };
  // Map choices in the New game list: saved maps and maps that come with mods
  E.choices = function () {
    const out = E.cache.map(q => ({ value: 'custom:' + q.id, name: q.name, starts: q.starts }));
    for (const [id, m] of Object.entries(T.db.layouts || {})) if (m && Array.isArray(m.starts)) out.push({ value: 'modmap:' + id, name: (m.name || id) + ' (mod)', starts: m.starts.length });
    return out;
  };
  E.isCustom = v => typeof v === 'string' && (v.startsWith('custom:') || v.startsWith('modmap:'));
  E.resolve = async function (v) {
    if (v.startsWith('custom:')) { const m = await E.load(v.slice(7)); return m || null; }
    if (v.startsWith('modmap:')) { const m = (T.db.layouts || {})[v.slice(7)]; return m ? E.normalize(Object.assign({ format: T.MAP_FORMAT }, m)) : null; }
    return null;
  };

  // ---------- The editing session ----------
  let ed = null, root = null, saveTimer = 0;

  function rtile(src, i, n) {
    return {
      x: i % n, y: Math.floor(i / n), t: T.db.terrains[src.t] ? src.t : 'field', r: src.r || null, b: null, o: null, c: 0,
      road: false, age: 0, v: T.tileVariant(i), k: src.k && T.db.tribes[src.k] ? src.k : undefined,
      village: !!src.village, ruin: !!src.ruin, u: null, city: null,
    };
  }
  function buildS(m) {
    const S = { size: m.size, tiles: [], cities: {}, units: {}, players: [{ id: 0, tribe: m.climate }], cur: 0, turn: 0, gameId: 'editor-' + m.id };
    m.tiles.forEach((src, i) => S.tiles.push(rtile(src, i, m.size)));
    syncStarts(S, m);
    return S;
  }
  function syncStarts(S, m) {
    for (const t of S.tiles) t.city = null;
    S.cities = {}; S.players.length = 1; S.players[0].tribe = m.climate;
    m.starts.forEach(([x, y], i) => {
      const t = S.tiles[y * S.size + x], id = 's' + i;
      S.players.push({ id: i + 1, tribe: T.climateOf(S, t) });
      S.cities[id] = { id, x, y, o: i + 1, name: 'Start ' + (i + 1), level: 1, pop: 0, cap: true, walls: false, parks: 0, pending: [], radius: 1 };
      t.city = id;
    });
  }
  const syncTile = i => { ed.S.tiles[i] = rtile(ed.map.tiles[i], i, ed.map.size); };

  const startAt = (x, y) => ed.map.starts.findIndex(q => q[0] === x && q[1] === y);
  function removeStart(x, y) { const i = startAt(x, y); if (i >= 0) { ed.map.starts.splice(i, 1); ed.stroke.startsChanged = true; return true; } return false; }

  function touchTile(i) { if (!ed.stroke.before.has(i)) ed.stroke.before.set(i, JSON.stringify(ed.map.tiles[i])); }

  // Changes one tile with the current tool. Returns whether anything changed.
  function apply(x, y, phase) {
    const m = ed.map, i = y * m.size + x, t = m.tiles[i], item = ed.item;
    switch (ed.tool) {
      case 'terrain': {
        if (t.t === item) return false;
        touchTile(i); t.t = item;
        if (t.r && (T.db.resources[t.r] || {}).terrain !== item) delete t.r;
        if (!land(item)) { delete t.village; delete t.ruin; removeStart(x, y); }
        return true;
      }
      case 'resource': {
        if (item === 'none') { if (!t.r) return false; touchTile(i); delete t.r; return true; }
        const rt = (T.db.resources[item] || {}).terrain;
        if (t.r === item && t.t === rt) return false;
        if (startAt(x, y) >= 0) return false;
        touchTile(i); t.t = rt; t.r = item; delete t.village; delete t.ruin;
        return true;
      }
      case 'place': {
        if (item === 'start') {
          if (phase !== 'start' && phase !== 'sym') return false;
          if (startAt(x, y) >= 0) return false;
          if (m.starts.length >= MAX_STARTS) { K().toast(`A map holds up to ${MAX_STARTS} start positions.`); return false; }
          touchTile(i); if (!land(t.t)) t.t = 'field';
          delete t.r; delete t.village; delete t.ruin;
          m.starts.push([x, y]); ed.stroke.startsChanged = true;
          return true;
        }
        if (t[item]) return false;
        if (startAt(x, y) >= 0) return false;
        touchTile(i); if (!land(t.t)) t.t = 'field';
        delete t.r; delete t.village; delete t.ruin; t[item] = true;
        return true;
      }
      case 'climate': {
        const k = item === 'auto' ? undefined : item;
        if (t.k === k) return false;
        touchTile(i); if (k) t.k = k; else delete t.k;
        return true;
      }
      case 'erase': {
        const had = t.r || t.village || t.ruin || startAt(x, y) >= 0;
        if (!had) return false;
        touchTile(i); delete t.r; delete t.village; delete t.ruin; removeStart(x, y);
        return true;
      }
    }
    return false;
  }

  // Where a symmetric copy of a tile lands. On screen, "mirror" is left to right and "flip" top to bottom.
  function mirrors(x, y) {
    const n = ed.map.size - 1, out = [[x, y]];
    if (ed.sym === 'mirror' || ed.sym === 'quad') out.push([y, x]);
    if (ed.sym === 'flip' || ed.sym === 'quad') out.push([n - y, n - x]);
    if (ed.sym === 'rotate' || ed.sym === 'quad') out.push([n - x, n - y]);
    const seen = new Set();
    return out.filter(([a, b]) => { const k = a + ',' + b; if (seen.has(k)) return false; seen.add(k); return true; });
  }
  function brushAt(x, y) {
    const r = ed.tool === 'place' && ed.item === 'start' ? 0 : ed.brush - 1, n = ed.map.size, out = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > r + (r > 1 ? 1 : 0)) continue;
      if (x + dx >= 0 && y + dy >= 0 && x + dx < n && y + dy < n) out.push([x + dx, y + dy]);
    }
    return out;
  }
  // Flood fill: terrain fills same-terrain land, climate fills a whole island or sea
  function fillFrom(x, y) {
    const m = ed.map, n = m.size, seed = m.tiles[y * n + x];
    const same = ed.tool === 'climate'
      ? q => land(q.t) === land(seed.t) && (q.k || '') === (seed.k || '')
      : q => q.t === seed.t;
    const seen = new Set([y * n + x]), stack = [[x, y]], out = [];
    while (stack.length) {
      const [a, b] = stack.pop();
      out.push([a, b]);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const c = a + dx, d = b + dy, j = d * n + c;
        if (c < 0 || d < 0 || c >= n || d >= n || seen.has(j) || !same(m.tiles[j])) continue;
        seen.add(j); stack.push([c, d]);
      }
    }
    return out;
  }

  function paintAt(x, y, phase) {
    let changed = [];
    const fill = ed.fill && (ed.tool === 'terrain' || ed.tool === 'climate');
    for (const [sx, sy] of mirrors(x, y)) {
      const area = fill ? fillFrom(sx, sy) : brushAt(sx, sy);
      for (const [a, b] of area) if (apply(a, b, sx === x && sy === y ? phase : 'sym')) changed.push([a, b]);
    }
    if (!changed.length) return;
    ed.stroke.changed = true;
    for (const [a, b] of changed) syncTile(b * ed.map.size + a);
    if (ed.stroke.startsChanged) syncStarts(ed.S, ed.map);
    if (ed.tool === 'place' || ed.tool === 'resource') for (const [a, b] of changed) R.tilePop(b * ed.map.size + a, 'grow');
    R.sel = { x, y };
    R.touch();
    const snd = { terrain: 'step', resource: 'pop', place: 'pop', climate: 'select', erase: 'deselect' }[ed.tool];
    F.sfx(snd, F.at(x, y, { vol: 0.6 }));
  }

  // Water touching land is shallow; open sea is ocean
  function autoCoast() {
    const m = ed.map, n = m.size;
    for (let i = 0; i < m.tiles.length; i++) {
      const t = m.tiles[i];
      if (t.t !== 'shallow' && t.t !== 'ocean') continue;
      const x = i % n, y = Math.floor(i / n);
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) {
        const a = x + dx, b = y + dy;
        if ((dx || dy) && a >= 0 && b >= 0 && a < n && b < n && land(m.tiles[b * n + a].t)) { near = true; break; }
      }
      const want = near ? 'shallow' : 'ocean';
      if (t.t !== want) {
        touchTile(i); t.t = want;
        if (t.r && (T.db.resources[t.r] || {}).terrain !== want) delete t.r;
        syncTile(i);
      }
    }
  }

  function onPaint(x, y, phase) {
    if (phase === 'start') {
      ed.stroke = { before: new Map(), starts: JSON.stringify(ed.map.starts), startsChanged: false, changed: false };
      F.buzz(6);
      paintAt(x, y, 'start');
      if (ed.fill) commit();
      return;
    }
    if (!ed.stroke) return;
    if (phase === 'move') { paintAt(x, y, 'move'); return; }
    if (phase === 'cancel') { revert(ed.stroke); ed.stroke = null; return; }
    commit();
  }
  function commit() {
    const st = ed.stroke; ed.stroke = null;
    if (!st || !st.changed) { R.sel = null; R.touch(); return; }
    ed.stroke = st;
    if (ed.auto && ed.tool === 'terrain') autoCoast();
    ed.stroke = null;
    const after = new Map();
    for (const i of st.before.keys()) after.set(i, JSON.stringify(ed.map.tiles[i]));
    ed.undo.push({ before: st.before, after, starts0: st.starts, starts1: JSON.stringify(ed.map.starts) });
    if (ed.undo.length > 120) ed.undo.shift();
    ed.redo = [];
    R.sel = null;
    changed();
  }
  function revert(st) {
    for (const [i, js] of st.before) { ed.map.tiles[i] = JSON.parse(js); syncTile(i); }
    ed.map.starts = JSON.parse(st.starts);
    syncStarts(ed.S, ed.map);
    R.sel = null; R.touch();
  }
  function step(dir) {
    const from = dir < 0 ? ed.undo : ed.redo, to = dir < 0 ? ed.redo : ed.undo;
    const e = from.pop();
    if (!e) { F.sfx('error'); return; }
    const tiles = dir < 0 ? e.before : e.after;
    for (const [i, js] of tiles) { ed.map.tiles[i] = JSON.parse(js); syncTile(i); R.tilePop(i, 'bounce'); }
    ed.map.starts = JSON.parse(dir < 0 ? e.starts0 : e.starts1);
    syncStarts(ed.S, ed.map);
    to.push(e);
    F.sfx(dir < 0 ? 'deselect' : 'select');
    R.touch();
    changed();
  }
  function changed() {
    clearTimeout(saveTimer);
    setStatus('Saving…');
    saveTimer = setTimeout(async () => { await E.save(ed.map); setStatus('Saved'); }, 500);
    paintBars();
  }

  // ---------- Palette icons, drawn from the game's own art ----------
  const iconCache = new Map();
  function icon(key, layers) {
    if (iconCache.has(key)) return iconCache.get(key);
    const c = document.createElement('canvas'), px = 112;
    c.width = c.height = px;
    const g = c.getContext('2d');
    g.translate(px / 2, px * 0.6); g.scale(px / 118, px / 118);
    for (const spr of layers) if (spr) A.draw(g, spr, 0, 0);
    const url = c.toDataURL();
    iconCache.set(key, url);
    return url;
  }
  const climateOfMap = () => ed.map.climate;
  const ground = (t, tribe) => A.terrain({ t, v: 1 }, tribe, 0, !(T.db.terrains[t] || {}).water);
  const objectOf = (t, tribe) => (t === 'forest' || t === 'mountain') ? A.terrain({ t, v: 1 }, tribe, 0) : null;
  function terrainIcon(t, tribe) { return icon('t:' + t + ':' + tribe, [ground(t, tribe), objectOf(t, tribe)]); }
  function itemsFor(tool) {
    const tribe = climateOfMap();
    switch (tool) {
      case 'terrain': return Object.entries(T.db.terrains).map(([id, d]) => ({ id, name: d.name, img: terrainIcon(id, tribe) }));
      case 'resource': return [{ id: 'none', name: 'No resource', glyph: '∅' }].concat(Object.entries(T.db.resources).filter(([, r]) => T.db.terrains[r.terrain]).map(([id, r]) => ({
        id, name: r.name, img: icon('r:' + id + ':' + tribe, [ground(r.terrain, tribe), objectOf(r.terrain, tribe), A.resource(id)]),
      })));
      case 'place': return [
        { id: 'start', name: 'Start position', img: icon('p:start:' + tribe, [ground('field', tribe), A.city(1, tribe, true)]) },
        { id: 'village', name: 'Village', img: icon('p:village:' + tribe, [ground('field', tribe), A.village(tribe)]) },
        { id: 'ruin', name: 'Ruin', img: icon('p:ruin:' + tribe, [ground('field', tribe), A.ruin()]) },
      ];
      case 'climate': return [{ id: 'auto', name: 'Nearest start', glyph: '◎' }].concat(T.db.tribeIds.map(id => ({
        id, name: T.db.tribes[id].name, img: icon('c:' + id, [ground('field', id), objectOf('forest', id)]),
      })));
      case 'erase': return [{ id: 'objects', name: 'Clear objects', glyph: '✕' }];
    }
    return [];
  }

  // ---------- Screens ----------
  const TOOLS = [['terrain', 'Terrain'], ['resource', 'Resources'], ['place', 'Places'], ['climate', 'Climate'], ['erase', 'Erase']];
  const SYMS = [['off', 'No symmetry', 'Sym off'], ['mirror', 'Mirror left and right', '↔ Mirror'], ['flip', 'Mirror top and bottom', '↕ Mirror'], ['rotate', 'Rotate 180 degrees', '180°'], ['quad', 'Four-way symmetry', '4-way']];
  const ICONS = {
    undo: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 4L2 10l7 6v-4h6a4 4 0 010 8h-3v3h3a7 7 0 000-14H9z"/></svg>',
    redo: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M15 4l7 6-7 6v-4H9a4 4 0 000 8h3v3H9a7 7 0 010-14h6z"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3l3 3-3 3-3-3zM12 9l3 3-3 3-3-3zM12 15l3 3-3 3-3-3z"/></svg>',
    paint: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 2l3 3-11 11-4 1 1-4zM5 18c2 0 3 1 3 2.5S6.5 23 4 23H1c2-1 1-5 4-5z"/></svg>',
    move: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 1l4 4h-3v6h6V8l4 4-4 4v-3h-6v6h3l-4 4-4-4h3v-6H5v3l-4-4 4-4v3h6V5H8z"/></svg>',
  };
  function setStatus(s) { const el = root && root.querySelector('.ed-status'); if (el) el.textContent = s; }

  E.open = async function (m) {
    const k = K();
    if (G.S) await G.leave();
    k.show(null); T.UI.hideHud(); k.closeSheets();
    ed = { map: m, S: buildS(m), tool: 'terrain', item: 'field', brush: 1, fill: false, sym: 'off', paint: true, auto: true, undo: [], redo: [], stroke: null };
    R.S = ed.S; R.demo = true; R.viewer = 0; R.sel = R.reach = R.targets = null; R.fx = []; R.ufx = {}; R.tfx = {};
    R.paintMode = true; R.onPaint = onPaint;
    R.onTap = (x, y) => { const t = ed.map.tiles[y * ed.map.size + x]; k.toast(describe(t, x, y)); };
    R.resize(); R.fit();
    if (root) root.remove();
    root = k.h('div', { id: 'editor' });
    document.querySelector('#app').append(root);
    paintBars();
    let hinted = false; try { hinted = localStorage.getItem('tessarch.edhint') === '1'; localStorage.setItem('tessarch.edhint', '1'); } catch (e) { /* storage blocked */ }
    if (!hinted) k.toast('Paint with one finger. Move and zoom with two.');
  };

  function describe(t, x, y) {
    const parts = [(T.db.terrains[t.t] || {}).name || t.t];
    if (t.r) parts.push((T.db.resources[t.r] || {}).name || t.r);
    if (t.village) parts.push('village');
    if (t.ruin) parts.push('ruin');
    const s = startAt(x, y);
    if (s >= 0) parts.push('start ' + (s + 1));
    parts.push((T.db.tribes[t.k] || {}).name ? T.db.tribes[t.k].name + ' climate' : 'nearest climate');
    return `${x}, ${y}: ` + parts.join(', ');
  }

  function paintBars() {
    if (!root || !ed) return;
    const k = K(), h = k.h;
    const ib = (name, label, click, on) => h('button.iconbtn' + (on ? '.on' : ''), { type: 'button', 'aria-label': label, title: label, html: ICONS[name], click });
    const top = h('div.bar.topbar.ed-top', {},
      k.iconBtn('back', exit, 'Back to maps'),
      h('button.ed-name', { type: 'button', click: showMenu }, h('b', {}, ed.map.name), h('span.ed-status', {}, `${ed.map.size} × ${ed.map.size} · ${ed.map.starts.length} start${ed.map.starts.length === 1 ? '' : 's'}`)),
      ib('undo', 'Undo', () => step(-1)),
      ib('redo', 'Redo', () => step(1)),
      ib('more', 'Map options', showMenu));
    const items = itemsFor(ed.tool);
    if (!items.some(q => q.id === ed.item)) ed.item = items[0] && items[0].id;
    const palette = h('div.chips.ed-palette', {}, items.map(q => h('button.chip' + (q.id === ed.item ? '.gold' : ''), {
      type: 'button', 'aria-pressed': q.id === ed.item ? 'true' : 'false',
      click: () => { ed.item = q.id; if (!ed.paint) setPaint(true); paintBars(); },
    }, q.img ? h('img', { src: q.img, alt: '' }) : h('span.glyph', {}, q.glyph), h('span', {}, q.name))));
    const fillable = ed.tool === 'terrain' || ed.tool === 'climate';
    const brushRow = h('div.ed-row', {},
      h('div.seg', { role: 'group', 'aria-label': 'Mode' },
        h('button' + (ed.paint ? '.on' : ''), { type: 'button', click: () => setPaint(true), html: ICONS.paint + '<span>Paint</span>' }),
        h('button' + (!ed.paint ? '.on' : ''), { type: 'button', click: () => setPaint(false), html: ICONS.move + '<span>Move</span>' })),
      h('div.seg', { role: 'group', 'aria-label': 'Brush' },
        [1, 2, 3].map(n => h('button' + (ed.brush === n && !(ed.fill && fillable) ? '.on' : ''), { type: 'button', 'aria-label': 'Brush size ' + n, click: () => { ed.brush = n; ed.fill = false; paintBars(); } }, h('span.dot' + n))),
        fillable ? h('button' + (ed.fill ? '.on' : ''), { type: 'button', click: () => { ed.fill = !ed.fill; paintBars(); } }, 'Fill') : null),
      h('button.btn.small.ed-sym' + (ed.sym === 'off' ? '.ghost' : '.gold'), {
        type: 'button', 'aria-label': 'Symmetry: ' + SYMS.find(q => q[0] === ed.sym)[1], title: 'Symmetry',
        click: () => { const i = SYMS.findIndex(q => q[0] === ed.sym); ed.sym = SYMS[(i + 1) % SYMS.length][0]; paintBars(); },
      }, SYMS.find(q => q[0] === ed.sym)[2]));
    const tabs = h('div.tabs.ed-tabs', { role: 'tablist' }, TOOLS.map(([id, label]) => h('button.btn.small' + (ed.tool === id ? '.active' : ''), {
      type: 'button', role: 'tab', 'aria-selected': ed.tool === id ? 'true' : 'false',
      click: () => { ed.tool = id; ed.item = null; if (!ed.paint) setPaint(true); paintBars(); },
    }, label)));
    const bottom = h('div.ed-bottom', {}, brushRow, tabs, palette);
    root.replaceChildren(top, bottom);
  }
  function setPaint(on) { ed.paint = on; R.paintMode = on; paintBars(); }

  async function exit() {
    clearTimeout(saveTimer);
    if (ed) await E.save(ed.map);
    R.paintMode = false; R.onPaint = null; R.onTap = null;
    if (root) { root.remove(); root = null; }
    ed = null;
    E.showList();
  }

  // ---------- Map options ----------
  function showMenu() {
    const k = K(), h = k.h, m = ed.map;
    const name = h('input', { type: 'text', id: 'ed-name', value: m.name, maxLength: 40 });
    const desc = h('input', { type: 'text', id: 'ed-desc', value: m.desc || '', maxLength: 300, placeholder: 'What makes this map fun' });
    const toggle = (label, sub, get, set) => h('div.item', {}, h('div.grow', {}, h('b', {}, label), h('div.small', {}, sub)),
      h('button.toggle' + (get() ? '.on' : ''), { type: 'button', 'aria-label': label, click: e => { set(!get()); e.currentTarget.classList.toggle('on', get()); changed(); } }));
    const s = k.sheet([
      h('div.top', {}, h('h3', { style: 'flex:1' }, 'Map options'), k.iconBtn('close', () => { apply(); s.remove(); }, 'Close')),
      h('div.card', {},
        h('label.field', {}, 'Name', name),
        h('label.field', {}, 'Description', desc),
        h('div.fields', {},
          h('label.field', {}, 'Size', h('select', { id: 'ed-size' }, SIZES.map(n => h('option', { value: n, selected: n === m.size }, n + ' × ' + n)))),
          h('label.field', {}, 'Default climate', h('select', { id: 'ed-climate' }, T.db.tribeIds.map(id => h('option', { value: id, selected: id === m.climate }, T.db.tribes[id].name)))))),
      toggle('Automatic coastline', 'Water next to land becomes shallows, open sea becomes ocean', () => ed.auto, v => { ed.auto = v; }),
      toggle('Start help', 'Each start gets food nearby and its tribe’s growth resources', () => m.help, v => { m.help = v; }),
      h('div.row', {},
        k.btn('Check map', () => { apply(); s.remove(); showCheck(); }, 'grow'),
        k.btn('Play this map', () => { apply(); s.remove(); play(); }, 'gold grow')),
      h('div.row', {},
        k.btn('Save file', () => k.saveFile(fileName(m), JSON.stringify(m)), 'grow'),
        k.btn('Start over', () => { s.remove(); startOver(); }, 'grow ghost')),
      h('p.small', {}, 'Changes save on this device as you paint.'),
    ]);
    function apply() {
      const newName = name.value.trim() || 'Untitled map';
      const size = +s.querySelector('#ed-size').value, climate = s.querySelector('#ed-climate').value;
      let dirty = newName !== m.name || desc.value !== (m.desc || '') || climate !== m.climate;
      m.name = newName; m.desc = desc.value;
      if (climate !== m.climate) { m.climate = climate; iconCache.clear(); }
      if (size !== m.size) { resize(size); dirty = true; }
      ed.S = buildS(m); R.S = ed.S; R.touch();
      if (dirty) changed(); else paintBars();
    }
  }
  const fileName = m => (m.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'map') + '.tessarch-map.json';

  // Keeps the middle of the map; new edges are ocean
  function resize(n) {
    const m = ed.map, old = m.size, off = Math.floor((n - old) / 2), tiles = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const ox = x - off, oy = y - off;
      tiles.push(ox >= 0 && oy >= 0 && ox < old && oy < old ? m.tiles[oy * old + ox] : { t: 'ocean' });
    }
    m.tiles = tiles; m.size = n;
    m.starts = m.starts.map(([x, y]) => [x + off, y + off]).filter(([x, y]) => x >= 0 && y >= 0 && x < n && y < n);
    ed.undo = []; ed.redo = [];
    R.fit();
  }

  function showCheck() {
    const k = K(), h = k.h;
    const r = E.check(ed.map);
    R.targets = r.spots.map(([x, y]) => ({ x, y }));
    R.touch();
    const s = k.sheet([
      h('h3', {}, r.errors.length ? 'Fix before playing' : 'Ready to play'),
      r.errors.length ? h('div.msg.err', {}, h('ul', {}, r.errors.map(e => h('li', {}, e)))) : h('div.msg.ok', {}, `${ed.map.starts.length} start positions on a ${ed.map.size} × ${ed.map.size} map.`),
      r.warnings.length ? h('div.msg', {}, 'Worth a look:', h('ul', {}, r.warnings.map(e => h('li', {}, e)))) : null,
      r.spots.length ? h('p.small', {}, 'Problem tiles are outlined in red on the map.') : null,
      h('div.row', {}, k.btn('Close', () => s.remove(), 'grow ghost'), !r.errors.length ? k.btn('Play this map', () => { s.remove(); play(); }, 'gold grow') : null),
    ], { center: true });
    s.addEventListener('pointerdown', () => setTimeout(() => { if (!document.contains(s)) { R.targets = null; R.touch(); } }, 0));
  }

  async function play() {
    const r = E.check(ed.map);
    if (r.errors.length) { showCheck(); return; }
    await E.save(ed.map);
    R.paintMode = false; R.onPaint = null;
    if (root) { root.remove(); root = null; }
    const id = ed.map.id, n = ed.map.starts.length;
    ed = null;
    T.UI.playMap('custom:' + id, n);
  }

  function startOver() {
    const k = K(), h = k.h;
    const st = { from: 'generate', preset: 'continents', starts: Math.max(2, ed.map.starts.length || 4) };
    const s = k.sheet([
      h('h3', {}, 'Start over'),
      h('p.small', {}, 'This replaces the whole map. Undo cannot bring it back, but you can save a file first.'),
      newMapFields(st),
      h('div.row', {}, k.btn('Cancel', () => s.remove(), 'grow ghost'), k.btn('Replace map', () => {
        s.remove();
        const fresh = makeMap(st, ed.map.size);
        Object.assign(ed.map, { tiles: fresh.tiles, starts: fresh.starts });
        ed.undo = []; ed.redo = [];
        ed.S = buildS(ed.map); R.S = ed.S; R.fit();
        changed();
      }, 'danger grow')),
    ], { center: true });
  }
  function makeMap(st, size) {
    if (st.from === 'generate') return E.generate(st.preset, size, st.starts, (Math.random() * 2 ** 31) | 0);
    return E.blank(size, st.from === 'land' ? 'field' : 'ocean');
  }
  function newMapFields(st) {
    const k = K(), h = k.h;
    const box = h('div.stack', {});
    const draw = () => box.replaceChildren(
      h('label.field', {}, 'Begin with', h('select', { id: 'nm-from', on: { change: e => { st.from = e.target.value; draw(); } } },
        h('option', { value: 'generate', selected: st.from === 'generate' }, 'A generated map'),
        h('option', { value: 'ocean', selected: st.from === 'ocean' }, 'Open ocean'),
        h('option', { value: 'land', selected: st.from === 'land' }, 'Open land'))),
      st.from === 'generate' ? h('div.fields', {},
        h('label.field', {}, 'Style', h('select', { id: 'nm-preset', on: { change: e => { st.preset = e.target.value; } } }, Object.entries(T.db.maps).map(([id, q]) => h('option', { value: id, selected: id === st.preset }, q.name)))),
        h('label.field', {}, 'Starts', h('select', { id: 'nm-starts', on: { change: e => { st.starts = +e.target.value; } } }, [2, 3, 4, 5, 6, 8, 10, 12, 16].map(n => h('option', { value: n, selected: n === st.starts }, n))))) : null);
    draw();
    return box;
  }

  // ---------- Map list ----------
  function minimap(m) {
    const c = document.createElement('canvas'), n = m.size, s = 6;
    c.width = n * s * 2; c.height = n * s + 2;
    const g = c.getContext('2d');
    const col = t => {
      const cl = ((T.db.tribes[t.k] || T.db.tribes[m.climate] || {}).climate) || {};
      if (t.t === 'shallow') return A.palette.shallow;
      if (t.t === 'ocean') return A.palette.ocean;
      if (t.t === 'forest') return cl.forest || '#4a8a4a';
      if (t.t === 'mountain') return cl.mountain || '#8a8a8a';
      return (T.db.terrains[t.t] || {}).color || cl.ground || '#9ab86a';
    };
    m.tiles.forEach((t, i) => {
      const x = i % n, y = Math.floor(i / n), cx = (x - y + n) * s, cy = (x + y) * s / 2 + 1;
      g.fillStyle = col(t);
      g.beginPath(); g.moveTo(cx - s, cy + s / 2); g.lineTo(cx, cy); g.lineTo(cx + s, cy + s / 2); g.lineTo(cx, cy + s); g.closePath(); g.fill();
    });
    g.fillStyle = '#ffffff';
    for (const [x, y] of m.starts) { const cx = (x - y + n) * s, cy = (x + y) * s / 2 + 1 + s / 2; g.fillRect(cx - 2, cy - 2, 4, 4); }
    return c.toDataURL();
  }

  E.showList = async function () {
    const k = K(), h = k.h;
    R.paintMode = false; R.onPaint = null;
    if (root) { root.remove(); root = null; }
    await E.list();
    const metas = E.cache;
    const docs = await Promise.all(metas.map(q => E.load(q.id)));
    const st = { from: 'generate', preset: 'continents', starts: 4, size: 16, name: '' };
    const msg = h('div', {});
    const importText = h('textarea', { id: 'map-paste', placeholder: 'Or paste map JSON here', 'aria-label': 'Map JSON' });
    const bringIn = async obj => {
      try { const m = E.normalize(obj); m.id = newId(); await E.save(m); E.open(m); }
      catch (e) { msg.replaceChildren(h('div.msg.err', {}, e.message)); }
    };
    const body = h('div.stack', {},
      h('div.card', {},
        h('h3', {}, 'New map'),
        h('label.field', {}, 'Name', h('input', { type: 'text', id: 'nm-name', maxLength: 40, placeholder: 'Untitled map', on: { input: e => { st.name = e.target.value; } } })),
        h('label.field', {}, 'Size', h('select', { id: 'nm-size', on: { change: e => { st.size = +e.target.value; } } }, SIZES.map(n => h('option', { value: n, selected: n === st.size }, n + ' × ' + n)))),
        newMapFields(st),
        k.btn('Create and edit', async () => {
          const m = makeMap(st, st.size);
          m.name = st.name.trim() || m.name;
          await E.save(m);
          E.open(m);
        }, 'gold wide')),
      msg,
      h('h3', {}, 'Your maps'),
      metas.length ? h('div.stack', {}, metas.map((q, i) => {
        const m = docs[i];
        return h('div.item.ed-item', {},
          m ? h('img.ed-mini', { src: minimap(m), alt: '' }) : null,
          h('div.grow', {}, h('b', {}, q.name), h('div.small', {}, `${q.size} × ${q.size} · ${q.starts} start${q.starts === 1 ? '' : 's'}`)),
          h('div.stack', { style: 'gap:4px' },
            k.btn('Edit', () => m && E.open(m), 'small gold'),
            k.btn('Play', () => {
              if (!m) return;
              const r = E.check(m);
              if (r.errors.length) { msg.replaceChildren(h('div.msg.err', {}, `${q.name} is not ready:`, h('ul', {}, r.errors.map(e => h('li', {}, e))))); return; }
              T.UI.playMap('custom:' + q.id, q.starts);
            }, 'small'),
            k.btn('File', () => m && k.saveFile(fileName(m), JSON.stringify(m)), 'small'),
            k.btn('Delete', () => k.confirmBox(`Delete ${q.name}?`, 'Games already started on it are not affected.', 'Delete', async () => { await E.remove(q.id); E.showList(); }, true), 'small danger')));
      })) : h('p.small', {}, 'Maps you make are saved here.'),
      Object.keys(T.db.layouts || {}).length ? h('h3', {}, 'Maps from mods') : null,
      Object.entries(T.db.layouts || {}).map(([id, raw]) => {
        let m = null; try { m = E.normalize(Object.assign({ format: T.MAP_FORMAT }, raw)); } catch (e) { return null; }
        return h('div.item.ed-item', {}, h('img.ed-mini', { src: minimap(m), alt: '' }),
          h('div.grow', {}, h('b', {}, m.name), h('div.small', {}, `${m.size} × ${m.size} · ${m.starts.length} starts`)),
          h('div.stack', { style: 'gap:4px' },
            k.btn('Play', () => T.UI.playMap('modmap:' + id, m.starts.length), 'small gold'),
            k.btn('Copy to edit', async () => { m.id = newId(); m.name += ' (copy)'; await E.save(m); E.open(m); }, 'small')));
      }),
      h('div.card', {},
        h('h3', {}, 'Bring in a map'),
        k.btn('Open map file', () => k.pickFile('.json,application/json', async buf => {
          try { await bringIn(JSON.parse(new TextDecoder().decode(new Uint8Array(buf)))); }
          catch (e) { msg.replaceChildren(h('div.msg.err', {}, 'That file is not valid JSON.')); }
        }), 'wide'),
        importText,
        k.btn('Open pasted map', async () => {
          try { await bringIn(JSON.parse(importText.value)); }
          catch (e) { msg.replaceChildren(h('div.msg.err', {}, 'That text is not valid JSON.')); }
        }, 'wide ghost')));
    k.show(k.screen('Map editor', () => T.UI.showMenu(), body));
  };
})();
