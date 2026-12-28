// Tessarch rules engine. Pure game logic with no DOM: the state is plain JSON and
// every change goes through T.apply(), so saves and network play stay deterministic.
(function () {
  const T = globalThis.T;

  // ---------- Mod merging ----------
  const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  function merge(a, b) {
    if (Array.isArray(b) || typeof b !== 'object' || b === null) return b;
    const out = (typeof a === 'object' && a && !Array.isArray(a)) ? { ...a } : {};
    for (const k of Object.keys(b)) { if (!BAD_KEYS.has(k)) out[k] = merge(out[k], b[k]); }
    return out;
  }
  T.merge = merge;

  T.buildDB = function (mods) {
    let content = {};
    const applied = [];
    for (const m0 of [T.BASE, ...(mods || [])]) {
      const m = T.Compat.mod(m0);
      if (!m || !m.content && !m.remove) continue;
      content = merge(content, m.content || {});
      if (m.remove) for (const sec of Object.keys(m.remove)) {
        if (!content[sec] || BAD_KEYS.has(sec)) continue;
        for (const id of m.remove[sec]) delete content[sec][id];
      }
      applied.push(m.id);
    }
    content.applied = applied;
    content.techIds = Object.keys(content.techs);
    content.tribeIds = Object.keys(content.tribes);
    content.mosaicShapes = {};
    for (const [id, m] of Object.entries(content.mosaics || {})) { const shapes = shapesOf(m && m.grids); if (shapes.length) content.mosaicShapes[id] = shapes; }
    content.mosaicIds = Object.keys(content.mosaicShapes);
    content.seasons = (Array.isArray(content.seasons) ? content.seasons : []).filter(q => q && q.id && Number.isInteger(q.turns) && q.turns > 0);
    return content;
  };
  /* Turns the drawings of a mosaic into lists of cells, one list for each way it can be turned or
     mirrored: [[dx, dy, what], ...]. The first cell is always at 0, 0. */
  function shapesOf(grids) {
    const out = new Map();
    for (const grid of Array.isArray(grids) ? grids : []) {
      if (!Array.isArray(grid)) continue;
      const cells = [];
      grid.forEach((row, y) => String(row).trim().split(/\s+/).forEach((what, x) => { if (what !== '.') cells.push([x, y, what]); }));
      if (!cells.length) continue;
      for (let k = 0; k < 8; k++) {
        const turned = cells.map(([x, y, w]) => { if (k & 1) x = -x; if (k & 2) y = -y; return k & 4 ? [y, x, w] : [x, y, w]; })
          .sort((p, q) => p[1] - q[1] || p[0] - q[0]);
        const [ox, oy] = turned[0];
        const shape = turned.map(([x, y, w]) => [x - ox, y - oy, w]);
        out.set(JSON.stringify(shape), shape);
      }
    }
    return [...out.values()];
  }
  T.db = T.buildDB([]);
  T.useMods = function (mods) { T.db = T.buildDB(mods); defCache = {}; return T.db; };

  // ---------- Small helpers ----------
  const idx = (S, x, y) => y * S.size + x;
  const inb = (S, x, y) => x >= 0 && y >= 0 && x < S.size && y < S.size;
  const tile = (S, x, y) => S.tiles[idx(S, x, y)];
  const NB8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const dist = (ax, ay, bx, by) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
  T.idx = idx; T.inb = inb; T.tile = tile; T.dist = dist; T.NB8 = NB8;

  function neighbors(S, x, y, r) {
    r = r || 1;
    const out = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if ((dx || dy) && inb(S, x + dx, y + dy)) out.push([x + dx, y + dy]);
    }
    return out;
  }
  T.neighbors = neighbors;

  function rnd(S) { // mulberry32, stored in the state so that replays match
    S.rng = (S.rng + 0x6D2B79F5) | 0;
    let t = S.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  T.rnd = rnd;
  const pick = (S, arr) => arr[Math.floor(rnd(S) * arr.length)];

  T.hash = function (S) {
    const s = JSON.stringify([S.tiles, S.units, S.cities, S.players.map(p => [p.stars, p.techs, p.alive]), S.turn, S.cur]);
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(36);
  };

  // ---------- Definitions, with tribe overrides ----------
  let defCache = {};
  T.tribeOf = (S, p) => T.db.tribes[S.players[p].tribe] || Object.values(T.db.tribes)[0];
  T.unitDef = function (S, p, type) {
    const tribeId = p == null ? '' : S.players[p].tribe;
    const key = tribeId + '/' + type;
    if (defCache[key]) return defCache[key];
    let d = T.db.units[type];
    if (!d) d = { name: type, hp: 10, atk: 1, def: 1, mv: 1, rng: 1, cost: 1, skills: [], art: {} };
    const tribe = T.db.tribes[tribeId];
    const over = tribe && tribe.perks && tribe.perks.unitOverrides && tribe.perks.unitOverrides[type];
    if (over) d = merge(d, over);
    const disc = tribe && tribe.perks && tribe.perks.trainDiscount && tribe.perks.trainDiscount[type];
    if (disc) d = { ...d, cost: Math.max(0, d.cost - disc) };
    d = { skills: [], art: {}, ...d };
    defCache[key] = d;
    return d;
  };
  const hasSkill = (S, u, sk) => T.unitDef(S, u.o, u.t).skills.includes(sk);
  T.hasSkill = hasSkill;
  // What a tribe can do that others can't; the ids are listed in docs/Modding.md
  const perk = (S, p, id) => (T.tribeOf(S, p).perks || {})[id];
  T.perk = perk;
  // An action as this tribe knows it: perks.actions can change its cost or the tech it needs
  T.actionDef = function (S, p, id) {
    const def = T.db.actions[id], own = (perk(S, p, 'actions') || {})[id];
    return def && own ? { ...def, ...own } : def;
  };
  T.hasTech = (S, p, tech) => !tech || !!S.players[p].techs[tech];

  // ---------- New game and map generation ----------
  function noiseField(S, n, cell) {
    const gs = Math.ceil(n / cell) + 2;
    const g = [];
    for (let i = 0; i < gs * gs; i++) g.push(rnd(S));
    const sm = t => t * t * (3 - 2 * t);
    return (x, y) => {
      const fx = x / cell, fy = y / cell;
      const ix = Math.floor(fx), iy = Math.floor(fy);
      const tx = sm(fx - ix), ty = sm(fy - iy);
      const v = (a, b) => g[b * gs + a];
      const a = v(ix, iy) * (1 - tx) + v(ix + 1, iy) * tx;
      const b = v(ix, iy + 1) * (1 - tx) + v(ix + 1, iy + 1) * tx;
      return a * (1 - ty) + b * ty;
    };
  }

  /* How a tribe first grows its capital: the resource it can harvest for population, the
     tech that harvests it, and whether the tribe starts with that tech. A tribe whose start
     tech harvests nothing names a resource in perks.growth, or gets the best first-tier one. */
  T.growthOf = function (tribe) {
    const db = T.db, perks = tribe.perks || {};
    const have = [tribe.startTech, ...(perks.freeTechs || [])].filter(Boolean);
    const acts = Object.values(db.actions).filter(a => a.pop && a.need && a.need.resource && db.resources[a.need.resource] && db.techs[a.tech]);
    const own = acts.find(a => have.includes(a.tech));
    if (own) return { resource: own.need.resource, tech: own.tech, free: true };
    let a = perks.growth && acts.find(q => q.need.resource === perks.growth);
    if (!a) {
      const mods = (tribe.climate || {}).mods || {};
      a = acts.filter(q => db.techs[q.tech].tier === 1).sort((p, q) => (mods[q.need.resource] ?? 1) - (mods[p.need.resource] ?? 1))[0] || acts[0];
    }
    return a ? { resource: a.need.resource, tech: a.tech, free: have.includes(a.tech) } : null;
  };

  // The first drawing of a mosaic in words: "Farm, city and farm"
  function patternWords(id) {
    const db = T.db, name = w => ({ road: 'road', city: 'city', anytemple: 'temple' }[w] || (db.buildings[w] || db.terrains[w] || { name: w }).name.toLowerCase());
    const count = {}; for (const q of db.mosaicShapes[id][0]) if (q[2] !== 'city') count[name(q[2])] = (count[name(q[2])] || 0) + 1;
    const NUM = ['', 'a', 'two', 'three', 'four', 'five', 'six'], many = w => (w === 'city' ? 'cities' : w + 's');
    const parts = Object.entries(count).map(([w, n]) => (n === 1 ? (/^[aeiou]/.test(w) ? 'an ' : 'a ') + w : `${NUM[n] || n} ${many(w)}`));
    const list = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0];
    const total = Object.values(count).reduce((a, b) => a + b, 0), city = db.mosaicShapes[id][0].some(q => q[2] === 'city');
    return `Your own mosaic. Put ${list} ${!city ? 'next to each other' : total === 1 ? 'beside a city' : total === 2 ? 'on two sides of a city' : 'around a city'}`;
  }

  /* What sets a tribe apart, worked out from its data: [[label, text], ...]. The tribe picker and the
     wiki both use this, so neither can drift from the rules. */
  T.tribeFacts = function (tribe) {
    const db = T.db, p = tribe.perks || {}, mods = (tribe.climate || {}).mods || {};
    const unit = db.units[tribe.startUnit] || db.units.warrior, tech = db.techs[tribe.startTech];
    const low = id => db.units[id] ? db.units[id].name.toLowerCase() : id;
    const cap = s => s[0].toUpperCase() + s.slice(1);
    const stars = n => `${n} tessera${n === 1 ? '' : 'e'}`;
    const facts = tribe.power ? [[tribe.power.name, tribe.power.desc]] : [];
    facts.push(['Starts with', `${tech ? tech.name + ' and ' : ''}${/^[aeiou]/i.test(unit.name) ? 'an' : 'a'} ${unit.name.toLowerCase()}`]);
    const own = db.mosaicIds.find(id => [].concat(db.mosaics[id].tribe || []).some(k => db.tribes[k] === tribe || (db.tribes[k] || {}).name === tribe.name));
    if (own) facts.push([db.mosaics[own].name, `${patternWords(own)}. ${T.mosaicText(own)}`]);
    const extra = [];
    if (p.startStars) extra.push(`${stars(Math.abs(p.startStars))} ${p.startStars > 0 ? 'more' : 'fewer'} at the start`);
    if (p.techDiscount) extra.push(`every technology costs ${stars(p.techDiscount)} less`);
    for (const [u, n] of Object.entries(p.trainDiscount || {})) extra.push(`${low(u)}s cost ${stars(n)} less`);
    const STAT = { def: 'defence', atk: 'attack', hp: 'health', mv: 'movement', rng: 'range', cost: 'cost' };
    for (const [u, o] of Object.entries(p.unitOverrides || {})) for (const [k, v] of Object.entries(o)) if (STAT[k] && db.units[u]) extra.push(`${low(u)}s have ${v} ${STAT[k]} instead of ${db.units[u][k]}`);
    const cheap = {};
    for (const [a, o] of Object.entries(p.actions || {})) if (db.actions[a] && o.cost < db.actions[a].cost && !('tech' in o)) (cheap[o.cost] = cheap[o.cost] || []).push(db.actions[a].name);
    for (const [n, names] of Object.entries(cheap)) extra.push(`${names.map(q => q[0].toLowerCase() + q.slice(1)).join(' and ')} for ${+n ? stars(+n) : 'nothing'}`);
    if (p.waterBias > 0) extra.push('more sea on the map');
    if (extra.length) facts.push(['Also', cap(extra.join('; '))]);
    const gr = T.growthOf(tribe);
    if (gr) facts.push(['First level', `${p.growthCount || 2} ${db.resources[gr.resource].name.toLowerCase()} by the capital, ${gr.free ? 'ready from turn 1' : 'with ' + db.techs[gr.tech].name}`]);
    const named = ok => Object.keys(mods).filter(k => ok(mods[k])).sort((a, b) => mods[b] - mods[a]).map(k => (db.resources[k] ? db.resources[k].name : db.terrains[k] ? db.terrains[k].name + 's' : '').toLowerCase()).filter(Boolean);
    const lots = named(v => v >= 1.3), few = named(v => v <= 0.6);
    if (lots.length) facts.push(['Plenty of', cap(lots.join(', '))]);
    if (few.length) facts.push(['Short of', cap(few.join(', '))]);
    return facts;
  };

  // ---------- Hand-made maps ----------
  /* A map made in the editor: { format: 'tessarch-map', size, tiles: [{ t, r?, village?, ruin?, k? }],
     starts: [[x, y], ...], help? }. k names a tribe whose climate the tile wears. */
  T.MAP_FORMAT = 'tessarch-map';
  T.tileVariant = i => ((i * 2654435761) >>> 0) % 4;
  T.climateOf = (S, t) => (t.k && T.db.tribes[t.k]) ? t.k : S.players[t.c] ? S.players[t.c].tribe : T.db.tribeIds[0];
  T.layoutError = function (L, players) {
    if (!L || !Number.isInteger(L.size) || L.size < 6 || L.size > 40) return 'This map has no valid size.';
    if (!Array.isArray(L.tiles) || L.tiles.length !== L.size * L.size) return 'This map is damaged: its tiles do not match its size.';
    const starts = (L.starts || []).filter(q => Array.isArray(q) && q[0] >= 0 && q[1] >= 0 && q[0] < L.size && q[1] < L.size);
    if (starts.length < 2) return 'This map needs at least two start positions.';
    if (players !== undefined && players > starts.length) return `This map has ${starts.length} start positions, so it holds at most ${starts.length} tribes.`;
    return null;
  };
  function fromLayout(S, L, n) {
    const db = T.db, size = L.size;
    const land = Object.keys(db.terrains).find(k => db.terrains[k].land) || 'field';
    L.tiles.forEach((src, i) => {
      const x = i % size, y = Math.floor(i / size);
      let t = src && db.terrains[src.t] ? src.t : land;
      const r = src && src.r && db.resources[src.r] && db.resources[src.r].terrain === t ? src.r : null;
      const tl = { x, y, t, r, b: null, o: null, c: 0, road: false, age: 0, v: T.tileVariant(i) };
      if (src && src.k && db.tribes[src.k]) tl.k = src.k;
      if (src && src.village && db.terrains[t].land) { tl.village = true; tl.r = null; }
      if (src && src.ruin && db.terrains[t].land && !tl.village) { tl.ruin = true; tl.r = null; }
      S.tiles.push(tl);
    });
    const starts = L.starts.filter(q => Array.isArray(q) && T.inb(S, q[0], q[1]));
    const caps = starts.slice(0, n).map(q => [q[0], q[1]]);
    // Spare start positions become free villages
    for (const [x, y] of starts.slice(n)) { const t = tile(S, x, y); if (db.terrains[t.t].land) { t.village = true; t.r = null; t.ruin = false; } }
    for (const [x, y] of caps) { const t = tile(S, x, y); if (!db.terrains[t.t].land) t.t = land; t.village = false; t.ruin = false; t.r = null; }
    for (const t of S.tiles) {
      let best = 0, bd = 1e9;
      caps.forEach((q, i) => { const d = Math.hypot(t.x - q[0], t.y - q[1]); if (d < bd) { bd = d; best = i; } });
      t.c = best;
    }
    const settle = caps.map(([x, y], i) => [x, y, i]);
    for (const t of S.tiles) if (t.village) settle.push([t.x, t.y, -1]);
    return { caps, settle };
  }

  /* opts: { size, map, mode, seed, players:[{name,tribe,kind,difficulty}], layout? } */
  T.newGame = function (opts) {
    const db = T.db;
    const L = opts.layout || null;
    if (L) {
      const err = T.layoutError(L, opts.players.length);
      if (err) throw new Error(err);
    }
    const size = L ? L.size : (opts.size || 14);
    const S = {
      v: 1, size, seed: (opts.seed >>> 0) || 1, rng: (opts.seed >>> 0) || 1,
      tiles: [], cities: {}, units: {}, players: [], turn: 0, cur: 0, nextId: 1,
      mode: opts.mode || 'conquest', maxTurns: opts.maxTurns || db.rules.renownTurns,
      mapType: L ? 'custom' : (opts.map || 'continents'), mapName: L ? (L.name || 'Custom map') : undefined, seasons: opts.seasons !== false, grand: opts.grand !== false, over: null, log: [], difficulty: opts.difficulty || 'normal',
    };
    const n = opts.players.length;
    opts.players.forEach((pl, i) => {
      S.players.push({
        id: i, name: pl.name || db.tribes[pl.tribe].name, tribe: pl.tribe, kind: pl.kind || 'ai', alive: true,
        stars: 0, techs: {}, explored: new Array(size * size).fill(0), kills: 0, lastAttack: 0,
        tasks: {}, monuments: 0, score: 0, difficulty: pl.difficulty || S.difficulty, slot: pl.slot,
      });
    });

    let caps, settle;
    if (L) ({ caps, settle } = fromLayout(S, L, n));
    else ({ caps, settle } = generate());
    function generate() {
    // Terrain height field
      const preset = db.maps[S.mapType] || db.maps.continents;
      const avgBias = S.players.reduce((a, p) => a + ((db.tribes[p.tribe].perks || {}).waterBias || 0), 0) / n;
      const water = Math.min(0.92, preset.water + avgBias);
      const a = noiseField(S, size, Math.max(3, size / 3.2));
      const b = noiseField(S, size, Math.max(2, size / 7));
      const h = [];
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        let v = a(x, y) * 0.7 + b(x, y) * 0.3;
        const ex = Math.abs(x - (size - 1) / 2) / (size / 2), ey = Math.abs(y - (size - 1) / 2) / (size / 2);
        const edge = Math.max(ex, ey);
        if (preset.centred) v -= edge * edge * 0.55;
        else v -= Math.pow(edge, 5) * 0.12;
        h.push(v);
      }
      const sorted = [...h].sort((p, q) => p - q);
      const cut = sorted[Math.min(sorted.length - 1, Math.floor(water * sorted.length))];
      const isLand = h.map(v => v >= cut);
  
      // Capitals are spread across a jittered grid
      const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
      const cells = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push([c, r]);
      for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(rnd(S) * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
      const caps = [];
      for (let i = 0; i < n; i++) {
        const [c, r] = cells[i];
        const x0 = Math.floor(c * size / cols), x1 = Math.floor((c + 1) * size / cols) - 1;
        const y0 = Math.floor(r * size / rows), y1 = Math.floor((r + 1) * size / rows) - 1;
        let best = null, bestV = -1e9;
        for (let k = 0; k < 40; k++) {
          const x = Math.min(size - 3, Math.max(2, x0 + Math.floor(rnd(S) * (x1 - x0 + 1))));
          const y = Math.min(size - 3, Math.max(2, y0 + Math.floor(rnd(S) * (y1 - y0 + 1))));
          let v = isLand[y * size + x] ? 1 : 0;
          for (const q of caps) if (dist(x, y, q[0], q[1]) < Math.max(3, size / (cols + 1))) v -= 3;
          v += rnd(S) * 0.3;
          if (v > bestV) { bestV = v; best = [x, y]; }
        }
        caps.push(best);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) isLand[(best[1] + dy) * size + best[0] + dx] = true;
      }
  
      // Each tile takes the climate of the closest capital
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        let c = 0, bd = 1e9;
        caps.forEach((q, i) => {
          const d = Math.hypot(x - q[0], y - q[1]) + a(x, y) * 1.5 * (i % 2 ? 1 : -1);
          if (d < bd) { bd = d; c = i; }
        });
        S.tiles.push({ x, y, t: 'field', r: null, b: null, o: null, c, road: false, age: 0, v: Math.floor(rnd(S) * 4) });
      }
      const climate = t => (db.tribes[S.players[t.c].tribe].climate || {});
      const mod = (t, k) => ((climate(t).mods || {})[k] ?? 1);
  
      // Land and water types
      const forestN = noiseField(S, size, 3), mountN = noiseField(S, size, 2.5);
      for (const t of S.tiles) {
        if (!isLand[idx(S, t.x, t.y)]) {
          const coast = neighbors(S, t.x, t.y).some(([x, y]) => isLand[idx(S, x, y)]);
          t.t = coast ? 'shallow' : 'ocean';
          continue;
        }
        const f = forestN(t.x, t.y) * 0.5 + rnd(S) * 0.5, m = mountN(t.x, t.y) * 0.4 + rnd(S) * 0.6;
        if (m > 1 - 0.15 * mod(t, 'mountain')) t.t = 'mountain';
        else if (f > 1 - 0.34 * mod(t, 'forest')) t.t = 'forest';
      }
      // Modded terrain replaces a fraction of an existing terrain
      for (const [id, def] of Object.entries(db.terrains)) {
        if (!def.gen) continue;
        for (const t of S.tiles) if (t.t === def.gen.on && rnd(S) < def.gen.chance * mod(t, id)) t.t = id;
      }
  
      // Capitals, villages
      const settle = [];
      caps.forEach(([x, y], i) => {
        const t = tile(S, x, y);
        t.t = 'field'; t.r = null;
        for (const [nx, ny] of neighbors(S, x, y)) {
          const q = tile(S, nx, ny);
          if (q.t === 'mountain') q.t = 'field';
        }
        settle.push([x, y, i]);
      });
      const villageTarget = Math.max(2, Math.round(size * size * (1 - water * 0.55) / db.rules.villageDensity));
      const land = S.tiles.filter(t => db.terrains[t.t].land && t.x > 0 && t.y > 0 && t.x < size - 1 && t.y < size - 1);
      const villages = [];
      for (let tries = 0; tries < 900 && villages.length < villageTarget && land.length; tries++) {
        const t = pick(S, land);
        if (settle.some(q => dist(t.x, t.y, q[0], q[1]) < 3)) continue;
        villages.push(t);
        settle.push([t.x, t.y, -1]);
        t.t = 'field'; t.r = null; t.village = true;
      }
  
      // Resources: dense around future cities, sparse elsewhere
      const nearSettle = new Set();
      for (const [x, y] of settle) for (const [nx, ny] of neighbors(S, x, y)) nearSettle.add(idx(S, nx, ny));
      const resIds = Object.keys(db.resources);
      for (const t of S.tiles) {
        if (t.village || settle.some(q => q[0] === t.x && q[1] === t.y)) continue;
        const near = nearSettle.has(idx(S, t.x, t.y));
        for (const id of resIds) {
          const r = db.resources[id];
          if (r.terrain !== t.t) continue;
          const p = (near ? (r.gen || 0) : (r.wild || 0)) * mod(t, id);
          if (rnd(S) < p) { t.r = id; break; }
        }
      }
      return { caps, settle };
    }
    const help = !L || L.help !== false;

    // Guarantee a fair start: every capital gets food within reach
    if (help) caps.forEach(([x, y]) => {
      const nb = neighbors(S, x, y).map(([a2, b2]) => tile(S, a2, b2));
      const ensure = (id, terr) => {
        if (nb.some(q => q.r === id)) return;
        const opts2 = nb.filter(q => q.t === terr && !q.r);
        if (opts2.length && db.resources[id]) pick(S, opts2).r = id;
      };
      ensure('fruit', 'field'); ensure('game', 'forest'); ensure('fish', 'shallow');
      if (!nb.some(q => q.t === 'field' && !q.r)) { const q = nb.find(z => z.t === 'forest' && !z.r); if (q) q.t = 'field'; }
      ensure('crop', 'field');
    });
    // Ruins
    const ruinN = L ? 0 : Math.max(1, Math.round(size * size / db.rules.ruinDensity));
    for (let k = 0, tries = 0; k < ruinN && tries < 300; tries++) {
      const t = pick(S, S.tiles);
      if (t.t === 'mountain' || t.village || settle.some(q => dist(t.x, t.y, q[0], q[1]) < 2)) continue;
      t.ruin = true; t.r = null; k++;
    }

    // Players start
    caps.forEach(([x, y], i) => {
      const p = S.players[i], tribe = db.tribes[p.tribe], perks = tribe.perks || {};
      p.stars = db.rules.startStars + (perks.startStars || 0);
      if (tribe.startTech) p.techs[tribe.startTech] = true;
      for (const tt of perks.freeTechs || []) p.techs[tt] = true;
      const c = foundCity(S, x, y, i, true);
      reveal(S, i, x, y, db.rules.startRevealRadius);
      const ut = tribe.startUnit && db.units[tribe.startUnit] ? tribe.startUnit : 'warrior';
      spawn(S, i, ut, x, y, c.id, true);
      for (const extra of perks.startUnits || []) {
        const spot = neighbors(S, x, y).find(([a2, b2]) => !unitAt(S, a2, b2) && db.terrains[tile(S, a2, b2).t].land);
        if (spot && db.units[extra]) spawn(S, i, extra, spot[0], spot[1], c.id, true);
      }
    });
    // Every capital can grow with at most one technology, like a coastal tribe that is
    // promised two fish: the tribe's growth resource is placed inside its first borders.
    if (help) S.players.forEach((pl, i) => {
      const tribe = db.tribes[pl.tribe];
      const cap = T.citiesOf(S, i)[0];
      if (!cap) return;
      const [x, y] = [cap.x, cap.y];
      const gr = T.growthOf(tribe);
      if (!gr) return;
      const terr = db.resources[gr.resource].terrain;
      const want = (tribe.perks || {}).growthCount || 2;
      const nb = neighbors(S, x, y).map(([a2, b2]) => tile(S, a2, b2)).filter(q => !q.city && !q.village && !q.u && q.o === cap.id);
      let have = nb.filter(q => q.r === gr.resource).length;
      const terrIsWater = !!(db.terrains[terr] || {}).water;
      // Use a tile of the right kind first, then reshape a plain one
      const order = q => (q.t === terr ? 0 : !!(db.terrains[q.t] || {}).water === terrIsWater ? 1 : 2) + (q.ruin ? 3 : 0);
      while (have < want) {
        // Free tiles first; a crowded start gives up another resource instead
        const free = nb.filter(q => q.r !== gr.resource).sort((a2, b2) => (a2.r ? 10 : 0) - (b2.r ? 10 : 0) || order(a2) - order(b2) || rnd(S) - 0.5);
        if (!free.length) break;
        const q = free[0];
        q.t = terr; q.r = gr.resource; q.ruin = false;
        have++;
      }
    });
    if (help) for (const c of Object.values(S.cities)) prepare(S, c);
    for (const p of S.players) p.score = T.score(S, p.id);
    S.hist = { o: '.'.repeat(S.tiles.length), d: [], e: [] };
    record(S);
    S.startedAt = opts.startedAt || 0;
    return S;
  };

  function cityName(S, p) {
    const tribe = T.tribeOf(S, p), names = tribe.cities || [tribe.name];
    const used = Object.values(S.cities).map(c => c.name);
    for (const nm of names) if (!used.includes(nm)) return nm;
    return names[0] + ' ' + (used.length + 1);
  }

  // ---------- History ----------
  /* What the replay at the end of a game needs: S.hist.d has one entry for each turn, a list of
     [tile, owner, tile, owner, ...] that changed hands (owner -1 is nobody), and S.hist.e the events worth
     a caption, as [turn, kind, player, name, tile]. `o` is the last picture, one character a tile. */
  const mark = (S, t) => { const c = t.o && S.cities[t.o]; return c ? String.fromCharCode(97 + c.o) : '.'; };
  function record(S) {
    const H = S.hist;
    if (!H) return; // a save from before 2.1
    const now = S.tiles.map(t => mark(S, t)).join(''), d = [];
    for (let i = 0; i < now.length; i++) if (now[i] !== H.o[i]) d.push(i, now[i] === '.' ? -1 : now.charCodeAt(i) - 97);
    while (H.d.length < S.turn) H.d.push([]);
    H.d[S.turn] = (H.d[S.turn] || []).concat(d);
    H.o = now;
  }
  function note(S, kind, p, name, x, y) { if (S.hist) S.hist.e.push([S.turn, kind, p, name || '', idx(S, x || 0, y || 0)]); }

  // ---------- Seasons ----------
  /* The season on a given turn (now, by default): its data plus `left`, the turns until the next one,
     and `next`. Null when the game is played without seasons. */
  T.season = function (S, turn) {
    const list = T.db.seasons || [];
    if (!S.seasons || !list.length) return null;
    const year = list.reduce((n, q) => n + q.turns, 0);
    let t = (turn === undefined ? S.turn : turn) % year;
    for (let i = 0; i < list.length; i++) {
      if (t < list[i].turns) return { ...list[i], effect: list[i].effect || {}, left: list[i].turns - t, next: list[(i + 1) % list.length] };
      t -= list[i].turns;
    }
    return null;
  };
  const seasonal = (S, key) => { const q = T.season(S); return q ? q.effect[key] : undefined; };
  // Is this water solid enough to walk on? Either winter froze it, or a tribe that brings its own frost.
  T.frozen = (S, t) => !!T.db.terrains[t.t].water && (t.ice > S.turn || (!!T.db.terrains[t.t].freezes && !!seasonal(S, 'freeze')));
  T.flooded = (S, t) => t.t === 'field' && !t.city && !t.road && !!seasonal(S, 'flood') && neighbors(S, t.x, t.y).some(([x, y]) => T.db.terrains[tile(S, x, y).t].water);

  // Runs whenever the turn number goes up
  function newRound(S, ev) {
    record(S);
    const before = T.season(S, S.turn - 1), now = T.season(S);
    if (now && before && now.id !== before.id) {
      if (before.effect.flood) for (const t of S.tiles) {
        // The water leaves good soil behind
        const wet = t.t === 'field' && !t.r && !t.b && !t.city && !t.village && !t.ruin && !t.road && neighbors(S, t.x, t.y).some(([x, y]) => T.db.terrains[tile(S, x, y).t].water);
        if (wet && T.db.resources.crop && rnd(S) < before.effect.flood) t.r = 'crop';
      }
      ev.push({ type: 'season', id: now.id });
    }
    for (const t of S.tiles) {
      if (t.ice !== undefined && t.ice <= S.turn) delete t.ice;
      if (t.back && t.back[1] <= S.turn) {
        if (!t.r && !t.b && !t.city && !t.village && T.db.resources[t.back[0]] && T.db.resources[t.back[0]].terrain === t.t) t.r = t.back[0];
        delete t.back;
      }
    }
    // Whoever stands on ice that has melted takes to a raft
    for (const u of Object.values(S.units)) {
      const t = tile(S, u.x, u.y);
      if (!T.db.terrains[t.t].water || t.road || T.frozen(S, t) || T.unitDef(S, u.o, u.t).naval || hasSkill(S, u, 'seaborne') || !T.db.units.raft) continue;
      u.cargo = u.t; u.t = 'raft';
      ev.push({ type: 'afloat', u: u.id, x: u.x, y: u.y });
    }
  }
  // Frost follows the units of a tribe that brings it
  function frost(S, u) {
    if (!perk(S, u.o, 'freeze') || T.unitDef(S, u.o, u.t).naval) return;
    for (const [x, y] of [[u.x, u.y], ...neighbors(S, u.x, u.y)]) {
      const t = tile(S, x, y);
      if (T.db.terrains[t.t].water) t.ice = S.turn + 2;
    }
  }

  // ---------- Mosaics ----------
  const landMark = (S, t) => t.city || t.village;
  // Does a tile fit a word of a mosaic's drawing?
  function fits(S, c, t, what) {
    if (what === 'city') return t.city === c.id;
    if (t.o !== c.id || landMark(S, t)) return false;
    if (what === 'road') return !!t.road && t.b !== 'keystone'; // a keystone has its tile to itself
    if (what === 'anytemple') return !!(t.b && (T.db.buildings[t.b] || {}).temple);
    if (T.db.buildings[what]) return t.b === what;
    return t.t === what && !t.b;
  }
  const usedTiles = (S, c, except) => {
    const out = new Set();
    for (const [id, cells] of Object.entries(c.mosaics || {})) if (id !== except) for (const i of cells) out.add(i);
    return out;
  };
  // Where a shape lands when its first cell is on tile x, y: a list of [tile, what], or null when it leaves the city
  function lay(S, c, shape, x, y) {
    const out = [];
    for (const [dx, dy, what] of shape) {
      if (!inb(S, x + dx, y + dy)) return null;
      const t = tile(S, x + dx, y + dy);
      if (what === 'city' ? t.city !== c.id : t.o !== c.id || landMark(S, t)) return null;
      out.push([t, what]);
    }
    return out;
  }
  const landOf = (S, c) => S.tiles.filter(t => t.o === c.id);
  // Can this city have this mosaic at all? Tribes have patterns of their own, and the Grand Mosaic is for capitals.
  T.mosaicFor = function (S, c, id) {
    const m = T.db.mosaics[id];
    if (!m) return false;
    if (m.tribe && ![].concat(m.tribe).includes(S.players[c.o].tribe)) return false;
    return !m.grand || (!!S.grand && T.isCapitalOf(S, c));
  };
  // What a season does to a mosaic's income: 2 is double, 0 is nothing
  T.mosaicSeason = function (S, id, season) {
    const q = season || (S && T.season(S) || {}).id, m = (T.db.mosaics[id] || {}).season;
    return q && m && m[q] !== undefined ? m[q] : 1;
  };
  // What a mosaic does, in words. The seasons part comes from its data, and is left out of games without seasons.
  T.mosaicText = function (id, S) {
    const m = T.db.mosaics[id], out = [m.desc];
    if (!S || S.seasons) for (const q of T.db.seasons) {
      const n = (m.season || {})[q.id];
      if (n !== undefined && n !== 1) out.push(`${n === 0 ? 'Pays nothing' : n === 2 ? 'Pays double' : n === 3 ? 'Pays triple' : 'Pays ' + n + ' times as much'} in ${q.name.toLowerCase()}`);
    }
    return out.filter(Boolean).join('. ');
  };
  // The strongest such effect a tribe has in any of its cities
  T.tribeEffect = (S, p, key) => {
    let best = 0;
    for (const c of T.citiesOf(S, p)) for (const id of Object.keys(c.mosaics || {})) { const v = ((T.db.mosaics[id] || {}).effect || {})[key]; if (v && +v > best) best = +v; }
    return best;
  };

  // ---------- The Grand Mosaic ----------
  T.grandId = () => T.db.mosaicIds.find(id => T.db.mosaics[id].grand) || null;
  // The different mosaics a tribe has standing
  T.mosaicKinds = (S, p) => [...new Set(T.citiesOf(S, p).flatMap(c => Object.keys(c.mosaics || {})))].filter(id => T.db.mosaics[id] && !T.db.mosaics[id].grand);
  const capitalOf = (S, p) => T.citiesOf(S, p).find(c => T.isCapitalOf(S, c));
  /* Where a tribe stands with it: { city, stones, kinds, done, left }, or null for a tribe without its
     capital and for games without it. `left` counts down the turns until it wins. */
  T.grandState = function (S, p) {
    const id = T.grandId(), c = id && S.grand && S.players[p].alive && capitalOf(S, p);
    if (!c) return null;
    const done = !!(c.mosaics || {})[id];
    return {
      id, city: c, done, kinds: T.mosaicKinds(S, p).length,
      stones: neighbors(S, c.x, c.y).filter(([x, y]) => tile(S, x, y).b === 'keystone' && tile(S, x, y).o === c.id),
      left: done && S.players[p].grand !== undefined ? Math.max(0, S.players[p].grand + T.db.rules.grand.hold - S.turn) : null,
    };
  };
  /* The placings still open: each is the list of its stones' tiles. All of them have to be on the capital's
     own land, and once a stone is down only the placings that use it count, so none is ever wasted. */
  function grandShapes(S, g) {
    const c = g.city;
    return T.db.mosaicShapes[g.id].map(s => { const o = s.find(w => w[2] === 'city'); return s.filter(w => w[2] !== 'city').map(([x, y]) => [c.x + x - o[0], c.y + y - o[1]]); })
      .filter(s => s.every(([x, y]) => inb(S, x, y) && tile(S, x, y).o === c.id && !landMark(S, tile(S, x, y))) && g.stones.every(([x, y]) => s.some(([a, b]) => a === x && b === y)));
  }
  function checkGrand(S, p, ev) {
    const pl = S.players[p], g = T.grandState(S, p);
    if (g && g.done && pl.grand === undefined) { pl.grand = S.turn; note(S, 'grand', p, '', g.city.x, g.city.y); ev.push({ type: 'grand', p, x: g.city.x, y: g.city.y, left: T.db.rules.grand.hold }); }
    else if ((!g || !g.done) && pl.grand !== undefined) { delete pl.grand; note(S, 'grandlost', p); ev.push({ type: 'grandlost', p }); }
  }
  T.mosaicEffect = (S, c, key) => {
    let n = 0;
    for (const id of Object.keys(c.mosaics || {})) { const v = ((T.db.mosaics[id] || {}).effect || {})[key]; if (v) n += (v === true ? 1 : v) * (key === 'income' ? T.mosaicSeason(S, id) : 1); }
    return n;
  };
  T.walled = (S, c) => !!c.walls || !!T.mosaicEffect(S, c, 'walls');

  // Drops patterns that no longer hold and finds the ones just finished
  function checkMosaics(S, c, ev) {
    if (!c) return;
    c.mosaics = c.mosaics || {}; c.earned = c.earned || {};
    const land = landOf(S, c);
    for (const id of Object.keys(c.mosaics)) {
      if (!T.db.mosaics[id]) { delete c.mosaics[id]; continue; } // from an older version or a mod that is gone
      const set = new Set(c.mosaics[id]);
      const holds = (T.db.mosaicShapes[id] || []).some(shape => land.some(t => { const p = lay(S, c, shape, t.x, t.y); return p && p.every(([q, w]) => fits(S, c, q, w) && (w === 'city' || set.has(idx(S, q.x, q.y)))); }));
      if (!holds || !T.mosaicFor(S, c, id)) { delete c.mosaics[id]; ev.push({ type: 'mosaicbroken', id, city: c.id, x: c.x, y: c.y, o: c.o }); }
    }
    for (const id of T.db.mosaicIds) {
      if (c.mosaics[id] || !T.mosaicFor(S, c, id)) continue;
      const used = usedTiles(S, c);
      let hit = null;
      for (const shape of T.db.mosaicShapes[id]) {
        for (const t of land) {
          const p = lay(S, c, shape, t.x, t.y);
          if (p && p.every(([q, w]) => fits(S, c, q, w) && !used.has(idx(S, q.x, q.y)))) { hit = p; break; }
        }
        if (hit) break;
      }
      if (!hit) continue;
      c.mosaics[id] = hit.filter(([, w]) => w !== 'city').map(([q]) => idx(S, q.x, q.y));
      const first = !c.earned[id], e = T.db.mosaics[id].effect || {};
      c.earned[id] = true;
      ev.push({ type: 'mosaic', id, city: c.id, x: c.x, y: c.y, o: c.o, first, cells: hit.map(([q]) => [q.x, q.y]) });
      if (first) applyReward(S, c, { effect: { pop: e.pop, stars: e.stars, unit: e.unit, border: e.border, survey: e.survey } }, ev);
    }
    checkGrand(S, c.o, ev);
  }

  // The action that turns a tile into what a pattern asks for, if this tile allows it: { id, beside } or null.
  // `beside` is a building it needs next door that is not there yet.
  function maker(S, p, t, what) {
    for (const id of Object.keys(T.db.actions)) {
      const def = T.actionDef(S, p, id), need = def.need || {};
      const makes = what === 'road' ? def.road : what === 'anytemple' ? (T.db.buildings[def.building] || {}).temple : T.db.buildings[what] ? def.building === what : def.terrain === what && !('building' in def);
      if (!makes || need.monument) continue;
      if (needOk(S, p, t, need)) return { id };
      if (need.adjacent && needOk(S, p, t, { ...need, adjacent: null })) return { id, beside: need.adjacent };
    }
    return null;
  }
  /* What a city could still complete: [{ id, cells: [[x, y, what, done]], steps: [{x, y, id, tech}], cost, techs }],
     the closest to done first, at most `per` for each pattern. The interface shows these as hints and the
     computer players build towards them. */
  // Whether a tile already holds what a pattern asks for there
  T.patternHas = (S, c, x, y, what) => (what === 'city' ? T.tile(S, x, y).city === c.id : !!fits(S, c, T.tile(S, x, y), what));
  T.mosaicPlans = function (S, c, per) {
    const land = landOf(S, c), used = usedTiles(S, c), out = [], p = c.o, pl = S.players[p];
    // For each tile and word, worked out once: true when it fits already, false when it can't, else how to make it
    const known = new Map();
    const look = (x, y, what) => {
      if (!inb(S, x, y)) return false;
      const i = idx(S, x, y), k = i + what;
      let v = known.get(k);
      if (v === undefined) {
        const t = S.tiles[i];
        v = what === 'city' ? t.city === c.id : t.o === c.id && !landMark(S, t) && !used.has(i) && (fits(S, c, t, what) || maker(S, p, t, what) || false);
        known.set(k, v);
      }
      return v;
    };
    const weight = q => q.steps.length + q.techs.length * 1.5;
    const order = (a, b) => weight(a) - weight(b) || a.cost - b.cost;
    for (const id of T.db.mosaicIds) {
      if ((c.mosaics || {})[id] || !T.mosaicFor(S, c, id)) continue;
      const found = [];
      for (const shape of T.db.mosaicShapes[id]) for (const t of land) {
        const steps = [];
        let ok = true;
        for (const [dx, dy, what] of shape) {
          const v = look(t.x + dx, t.y + dy, what);
          if (!v) { ok = false; break; }
          if (v !== true) steps.push({ x: t.x + dx, y: t.y + dy, id: v.id, beside: v.beside });
        }
        // A pattern with nothing left to do finishes by itself; it is not a plan
        if (!ok || !steps.length) continue;
        // A neighbour that is part of the same plan counts as there already
        if (steps.some(q => q.beside && !shape.some(w => w[2] === q.beside))) continue;
        for (const q of steps) q.tech = T.actionDef(S, p, q.id).tech;
        const cost = steps.reduce((n, q) => n + (T.actionDef(S, p, q.id).cost || 0), 0);
        const techs = [...new Set(steps.map(q => q.tech).filter(q => q && !pl.techs[q]))];
        found.push({ id, cells: shape.map(([dx, dy, w]) => [t.x + dx, t.y + dy, w, look(t.x + dx, t.y + dy, w) === true]), steps, cost, techs });
      }
      found.sort(order);
      out.push(...found.slice(0, per || 1));
    }
    return out.sort(order);
  };

  /* Makes sure a capital has room for its tribe's own mosaic: picks the placing that changes the least and
     turns its tiles into something the pattern can be built on. */
  function prepare(S, c) {
    if (!T.isCapitalOf(S, c)) return;
    const gr = T.growthOf(T.tribeOf(S, c.o)) || {}, land = landOf(S, c);
    for (const id of T.db.mosaicIds) {
      if (!T.db.mosaics[id].tribe || !T.mosaicFor(S, c, id)) continue;
      const base = what => {
        const def = Object.keys(T.db.actions).map(a => T.actionDef(S, c.o, a)).find(a => (what === 'road' ? a.road : a.building === what)), need = (def || {}).need || {};
        if (need.resource && T.db.resources[need.resource]) return { t: T.db.resources[need.resource].terrain, r: need.resource };
        return { t: T.db.terrains[what] ? what : [].concat(need.terrain || 'field')[0], r: null };
      };
      let best = null;
      for (const shape of T.db.mosaicShapes[id]) for (const t of land) {
        const cells = lay(S, c, shape, t.x, t.y);
        if (!cells) continue;
        let v = 0;
        for (const [q, w] of cells) {
          if (w === 'city' || fits(S, c, q, w) || maker(S, c.o, q, w)) continue;
          v += 1 + (q.r === gr.resource ? 20 : q.r ? 0.5 : 0) + (T.db.terrains[q.t].water ? 0.7 : 0);
        }
        if (!best || v < best.v) best = { v, cells };
      }
      if (best) for (const [q, w] of best.cells) {
        if (w === 'city' || fits(S, c, q, w) || maker(S, c.o, q, w)) continue;
        const b = base(w), food = q.r === gr.resource;
        q.t = b.t; q.r = b.r; q.ruin = false;
        // What the tribe first grows on moves over to a tile the pattern doesn't need
        const spare = food && land.filter(z => !landMark(S, z) && z.r !== gr.resource && !best.cells.some(([k]) => k === z)).sort((m, k) => (m.r ? 1 : 0) - (k.r ? 1 : 0))[0];
        if (spare) { spare.t = T.db.resources[gr.resource].terrain; spare.r = gr.resource; spare.ruin = false; }
      }
      // Nothing comes finished: a pattern made of landscape alone keeps at least three tiles to fill in
      for (let guard = 0; guard < 8; guard++) {
        let whole = null;
        for (const shape of T.db.mosaicShapes[id]) for (const t of land) {
          const cells = lay(S, c, shape, t.x, t.y);
          if (!cells || cells.some(([, w]) => T.db.buildings[w] || w === 'road')) continue;
          const have = cells.filter(([q, w]) => w !== 'city' && fits(S, c, q, w)).map(([q]) => q);
          if (cells.length - 1 - have.length < 3 && have.length) whole = have;
        }
        if (!whole) break;
        const q = whole.find(z => z.r !== gr.resource) || whole[0];
        q.t = 'field'; q.r = null;
      }
    }
  }

  function foundCity(S, x, y, owner, capital) {
    const t = tile(S, x, y);
    const c = {
      id: 'c' + (S.nextId++), x, y, o: owner, name: cityName(S, owner), level: 1, pop: 0, cap: !!capital, capOf: capital ? owner : undefined,
      walls: false, income: 0, parks: 0, pending: [], radius: 1, connected: false, born: S.turn, mosaics: {}, earned: {},
    };
    S.cities[c.id] = c;
    t.city = c.id; t.village = false; t.r = null; t.ruin = false; t.t = 'field'; t.b = null; t.road = false;
    t.o = c.id;
    claim(S, c);
    return c;
  }

  // Takes the free land within the city's reach, and says which tiles those were
  function claim(S, c) {
    const got = [];
    for (const [x, y] of neighbors(S, c.x, c.y, c.radius)) {
      const q = tile(S, x, y);
      if (!q.o) { q.o = c.id; got.push(idx(S, x, y)); }
    }
    return got;
  }

  function reveal(S, p, x, y, r) {
    const pl = S.players[p];
    let n = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (!inb(S, x + dx, y + dy)) continue;
      const i = idx(S, x + dx, y + dy);
      if (!pl.explored[i]) { pl.explored[i] = 1; n++; }
    }
    return n;
  }
  T.reveal = reveal;

  function visionOf(S, u) {
    const t = tile(S, u.x, u.y);
    return (hasSkill(S, u, 'farsight') ? 2 : 1) + (T.db.terrains[t.t].vision || 0) + (seasonal(S, 'vision') || 0);
  }

  const unitAt = (S, x, y) => { const id = tile(S, x, y).u; return id ? S.units[id] : null; };
  T.unitAt = unitAt;

  function spawn(S, p, type, x, y, home, ready) {
    const d = T.unitDef(S, p, type);
    const u = {
      id: 'u' + (S.nextId++), t: type, o: p, x, y, hp: d.hp, max: d.hp, home: home || null,
      moved: !ready, attacked: !ready, kills: 0, vet: false, cargo: null,
    };
    S.units[u.id] = u;
    tile(S, x, y).u = u.id;
    reveal(S, p, x, y, visionOf(S, u));
    return u;
  }
  T.spawn = spawn;

  function removeUnit(S, u) {
    const t = tile(S, u.x, u.y);
    if (t.u === u.id) t.u = null;
    delete S.units[u.id];
  }

  // ---------- Queries ----------
  T.citiesOf = (S, p) => Object.values(S.cities).filter(c => c.o === p);
  T.unitsOf = (S, p) => Object.values(S.units).filter(u => u.o === p);
  // A capital only counts as one for the tribe that founded it. In anyone else's hands it is an ordinary city.
  T.isCapitalOf = (S, c) => !!c.cap && c.capOf === c.o;
  T.supported = (S, c) => Object.values(S.units).filter(u => u.home === c.id).length;
  T.unitCap = (S, c) => c.level + T.db.rules.unitCapBonus;

  T.techCost = function (S, p, id) {
    const def = T.db.techs[id], pl = S.players[p];
    const perks = T.tribeOf(S, p).perks || {};
    let cost = def.tier * T.citiesOf(S, p).length + T.db.rules.techBase;
    if (pl.techs.scholarship) cost = Math.ceil(cost * (1 - T.db.rules.scholarshipDiscount));
    cost -= perks.techDiscount || 0;
    return Math.max(1, cost);
  };
  T.canResearch = function (S, p, id) {
    const def = T.db.techs[id], pl = S.players[p];
    if (!def || pl.techs[id]) return false;
    return !def.requires || !!pl.techs[def.requires] || (Array.isArray(def.requires) && def.requires.every(r => pl.techs[r]));
  };

  T.cityIncome = function (S, c) {
    let n = c.level + (T.isCapitalOf(S, c) ? 1 : 0) + (c.workshop || 0) + (c.income || 0); // workshop: saves from before 1.1
    const occupant = unitAt(S, c.x, c.y);
    if (occupant && occupant.o !== c.o) return 0;
    if (c.level > 1) n += perk(S, c.o, 'cityIncome') || 0;
    n += T.mosaicEffect(S, c, 'income');
    for (const t of S.tiles) {
      if (t.o !== c.id || !t.b) continue;
      const b = T.db.buildings[t.b]; if (!b) continue;
      n += b.income || 0;
      if (b.incomeAdj) n += neighbors(S, t.x, t.y).filter(([x, y]) => tile(S, x, y).b === b.incomeAdj).length;
    }
    return n;
  };
  T.income = (S, p) => {
    let n = T.citiesOf(S, p).reduce((a, c) => a + T.cityIncome(S, c), 0);
    const bonus = ({ easy: 0, normal: 0, hard: 1, crazy: 3 })[S.players[p].kind === 'ai' ? S.players[p].difficulty : 'easy'] || 0;
    return n + bonus;
  };

  T.score = function (S, p) {
    const R = T.db.rules.score, pl = S.players[p];
    let s = 0;
    for (const id of Object.keys(pl.techs)) s += ((T.db.techs[id] || {}).tier || 0) * R.tier;
    for (const e of pl.explored) if (e) s += R.tile;
    for (const c of T.citiesOf(S, p)) s += R.city + c.level * R.cityLevel + (c.parks + T.mosaicEffect(S, c, 'park')) * R.park;
    for (const u of T.unitsOf(S, p)) s += T.unitDef(S, p, u.t).cost * R.unitCost;
    for (const t of S.tiles) {
      if (!t.b || !t.o || !S.cities[t.o] || S.cities[t.o].o !== p) continue;
      const b = T.db.buildings[t.b]; if (!b) continue;
      s += b.score || 0;
      if (b.temple) s += Math.min(5, Math.floor((t.age || 0) / 3)) * R.templeLevel;
    }
    return s;
  };

  T.unitVisible = function (S, viewer, u) {
    if (viewer == null || u.o === viewer) return true;
    if (!S.players[viewer].explored[idx(S, u.x, u.y)]) return false;
    const hides = perk(S, u.o, 'hideIn');
    if (u.revealed || !(hasSkill(S, u, 'stealth') || (hides && hides.includes(tile(S, u.x, u.y).t) && !tile(S, u.x, u.y).city))) return true;
    return neighbors(S, u.x, u.y).some(([x, y]) => {
      const q = unitAt(S, x, y);
      return (q && q.o === viewer);
    });
  };

  // Tiles a unit can walk to. Returns { "x,y": {x,y,left,from} }
  T.canEnter = function (S, u, x, y) {
    const t = tile(S, x, y), terr = T.db.terrains[t.t];
    if (t.u) return false;
    if (!S.players[u.o].explored[idx(S, x, y)]) return false;
    const d = T.unitDef(S, u.o, u.t);
    if (d.naval) {
      if (terr.land) {
        if (!u.cargo) return false;
        return !terr.needTech || T.hasTech(S, u.o, terr.needTech);
      }
      // Anyone already afloat can manage the shallows, even a tribe that never learned to fish
      return !terr.needTech || !!terr.freezes || T.hasTech(S, u.o, terr.needTech);
    }
    if (terr.water) {
      if (hasSkill(S, u, 'seaborne')) return true;
      // A land unit may only step on water at a friendly port, or along a bridge
      if (t.road || T.frozen(S, t)) return true;
      if (t.b !== 'port') return false;
      const ct = t.o && S.cities[t.o];
      return !!ct && ct.o === u.o && T.hasTech(S, u.o, 'fishing');
    }
    return !terr.needTech || T.hasTech(S, u.o, terr.needTech);
  };

  function enemyAdj(S, u, x, y) {
    return neighbors(S, x, y).some(([a, b]) => {
      const q = unitAt(S, a, b);
      return q && q.o !== u.o && T.unitVisible(S, u.o, q);
    });
  }

  T.reach = function (S, u) {
    const out = {};
    if (u.moved && !(u.attacked && hasSkill(S, u, 'withdraw') && u.canEscape)) return out;
    const d = T.unitDef(S, u.o, u.t);
    const swift = perk(S, u.o, 'swift') || [];
    const glide = !d.naval && T.tribeEffect(S, u.o, 'glide');
    const creep = hasSkill(S, u, 'pathfinder'), sneak = hasSkill(S, u, 'slip');
    const best = {};
    const budget = (u.canEscape ? 1 : d.mv) * 2;
    const q = [{ x: u.x, y: u.y, left: budget, from: null }];
    best[u.x + ',' + u.y] = budget;
    while (q.length) {
      q.sort((a, b) => b.left - a.left);
      const cur = q.shift();
      if (cur.left <= 0) continue;
      const curT = tile(S, cur.x, cur.y);
      for (const [nx, ny] of neighbors(S, cur.x, cur.y)) {
        if (!T.canEnter(S, u, nx, ny)) continue;
        const nt = tile(S, nx, ny), terr = T.db.terrains[nt.t];
        const roadLink = !d.naval && (nt.road || nt.city) && (curT.road || curT.city);
        const slide = glide && T.frozen(S, nt) && T.frozen(S, curT);
        let left = cur.left - (roadLink || slide ? 1 : 2);
        if (left < 0) continue;
        const naval = d.naval;
        const ice = T.frozen(S, nt);
        if (!creep && terr.stop && !nt.road && !swift.includes(nt.t)) left = 0;
        if (!naval && nt.b === 'port' && !nt.road && !ice) left = 0;
        if (naval && ice) left = 0;
        if (!naval && !creep && T.flooded(S, nt)) left = 0;
        if (naval && terr.land) left = 0;
        if (!sneak && enemyAdj(S, u, nx, ny)) left = 0;
        const k = nx + ',' + ny;
        if (best[k] !== undefined && best[k] >= left) continue;
        best[k] = left;
        const node = { x: nx, y: ny, left, from: cur.x + ',' + cur.y };
        out[k] = node;
        q.push(node);
      }
    }
    // Tunnels: from one end straight to any other that is free. It takes the whole move.
    if (perk(S, u.o, 'tunnels') && !d.naval && !u.canEscape && !u.gated && T.tunnel(S, u.o, tile(S, u.x, u.y))) {
      for (const t of S.tiles) {
        const k = t.x + ',' + t.y;
        if (!out[k] && !(t.x === u.x && t.y === u.y) && T.tunnel(S, u.o, t) && T.canEnter(S, u, t.x, t.y)) out[k] = { x: t.x, y: t.y, left: 0, from: u.x + ',' + u.y, tunnel: true };
      }
    }
    return out;
  };
  // The ends of a tribe's tunnels: its cities, and mountains inside its borders
  T.tunnel = (S, p, t) => !!t.o && !!S.cities[t.o] && S.cities[t.o].o === p && (!!t.city || t.t === 'mountain');

  T.pathTo = function (reach, u, x, y) {
    const path = [[x, y]];
    let k = x + ',' + y;
    for (let g = 0; g < 40 && reach[k] && reach[k].from; g++) {
      k = reach[k].from;
      const [a, b] = k.split(',').map(Number);
      path.unshift([a, b]);
    }
    if (path[0][0] !== u.x || path[0][1] !== u.y) path.unshift([u.x, u.y]);
    return path;
  };

  const canAttackNow = (S, u) => {
    if (u.attacked && !u.persist) return false;
    if (u.moved && !u.persist && !hasSkill(S, u, 'charge')) return false;
    return true;
  };

  T.targets = function (S, u) {
    const d = T.unitDef(S, u.o, u.t);
    if (!canAttackNow(S, u)) return [];
    const canConvert = d.skills.includes('sway');
    if (d.atk <= 0 && !canConvert) return [];
    const out = [];
    for (const [x, y] of neighbors(S, u.x, u.y, d.rng)) {
      const q = unitAt(S, x, y);
      if (q && q.o !== u.o && T.unitVisible(S, u.o, q) && S.players[u.o].explored[idx(S, x, y)]) out.push(q);
    }
    return out;
  };

  function defBonus(S, v) {
    const t = tile(S, v.x, v.y), terr = T.db.terrains[t.t], R = T.db.rules;
    const c = t.city && S.cities[t.city];
    if (c && c.o === v.o && hasSkill(S, v, 'garrison')) return T.walled(S, c) ? R.wallBonus : R.garrisonBonus;
    if (terr.defTech && T.hasTech(S, v.o, terr.defTech)) return R.terrainBonus;
    return 1;
  }
  T.defBonus = defBonus;

  // The combat formula. Returns damage dealt, and damage taken if the target survives.
  T.forecast = function (S, a, v) {
    const R = T.db.rules;
    const da = T.unitDef(S, a.o, a.t), dv = T.unitDef(S, v.o, v.t);
    // Hunters hit harder out of cover
    const cover = (perk(S, a.o, 'hideIn') || []).includes(tile(S, a.x, a.y).t);
    const atk = da.atk + (cover && da.atk > 0 ? T.tribeEffect(S, a.o, 'ambush') : 0);
    const af = atk * (a.hp / a.max);
    const df = dv.def * (v.hp / v.max) * defBonus(S, v);
    const tot = af + df || 1;
    const dmg = Math.max(0, Math.round(af / tot * atk * R.hitFactor));
    let ret = Math.max(0, Math.round(df / tot * dv.def * R.hitFactor));
    const inRange = dist(a.x, a.y, v.x, v.y) <= dv.rng;
    if (dmg >= v.hp || !inRange || dv.skills.includes('unwieldy') || dv.atk <= 0) ret = 0;
    return { dmg, ret, kills: dmg >= v.hp };
  };

  T.canCapture = function (S, u) {
    if (u.moved || u.attacked) return false;
    const t = tile(S, u.x, u.y);
    if (T.unitDef(S, u.o, u.t).naval) return false;
    if (t.village) return true;
    if (t.city && S.cities[t.city].o !== u.o) return true;
    return false;
  };

  function needOk(S, p, t, need) {
    if (!need) return true;
    if (need.terrain && !need.terrain.includes(t.t)) return false;
    if (need.resource && t.r !== need.resource) return false;
    if (need.empty && (t.b || t.city || t.village || t.ruin || t.r)) return false;
    if (need.hasBuilding && !t.b) return false;
    if (need.noRoad && t.road) return false;
    if (need.noCity && (t.city || t.village)) return false;
    if (need.adjacent && !neighbors(S, t.x, t.y).some(([x, y]) => tile(S, x, y).b === need.adjacent)) return false;
    if (need.grand) {
      const g = T.grandState(S, p);
      if (!g || t.o !== g.city.id || dist(t.x, t.y, g.city.x, g.city.y) !== 1 || t.b === 'keystone' || t.village) return false;
      if (!g.stones.length && g.kinds < T.db.rules.grand.kinds) return false;
      if (!grandShapes(S, g).some(s => s.some(([x, y]) => x === t.x && y === t.y))) return false;
    }
    if (need.monument) {
      const done = Object.keys(S.players[p].tasks).length;
      if (S.players[p].monuments >= done) return false;
    }
    return true;
  }

  /* Why an action is not available right now, or null when it is. Anything that
     returns a string here is shown disabled in the interface with that reason. */
  T.actionBlock = function (S, p, x, y, id) {
    const def = T.actionDef(S, p, id), t = tile(S, x, y), pl = S.players[p];
    if (!def) return 'Unknown action';
    if (!pl.explored[idx(S, x, y)]) return 'Not explored';
    const owned = t.o && S.cities[t.o] && S.cities[t.o].o === p;
    const need = def.need || {};
    if (need.anyBorder) {
      if (t.o && !owned) return 'Inside enemy borders';
    } else if (!def.unit && !owned) return 'Outside your borders';
    if (!needOk(S, p, t, need)) return 'Not possible here';
    if (def.tech && !pl.techs[def.tech]) return 'Needs ' + ((T.db.techs[def.tech] || {}).name || def.tech);
    if (def.building) {
      const bd = T.db.buildings[def.building];
      if (bd && bd.uniquePerCity && S.tiles.some(q => q.o === t.o && q.b === def.building)) return 'One per city';
    }
    if (need.grand && pl.laid === S.turn) return 'One keystone a turn';
    if (def.unit) {
      const u = unitAt(S, x, y);
      if (!u || u.o !== p) return 'Needs one of your units here';
      if (u.attacked) return 'This unit has already acted';
    }
    const occ = unitAt(S, x, y);
    if (occ && occ.o !== p) return 'An enemy is standing here';
    if ((def.cost || 0) > pl.stars) return 'Not enough tesserae';
    return null;
  };

  T.tileActions = function (S, p, x, y) {
    const out = [];
    const t = tile(S, x, y);
    const owned = t.o && S.cities[t.o] && S.cities[t.o].o === p;
    for (const id of Object.keys(T.db.actions)) {
      const def = T.actionDef(S, p, id);
      const need = def.need || {};
      if (!needOk(S, p, t, need)) continue;
      if (!owned && !need.anyBorder && !def.unit) continue;
      if (need.anyBorder && t.o && !owned) continue;
      out.push({ id, def, block: T.actionBlock(S, p, x, y, id) });
    }
    return out;
  };

  T.trainable = function (S, p) {
    return Object.entries(T.db.units).filter(([, d]) => !d.noTrain && (!d.tech || T.hasTech(S, p, d.tech))).map(([id]) => id);
  };

  // What a unit costs in this city
  T.trainCost = function (S, c, id) {
    let n = T.unitDef(S, c.o, id).cost;
    for (const m of Object.keys(c.mosaics || {})) n -= (((T.db.mosaics[m] || {}).effect || {}).discount || {})[id] || 0;
    return Math.max(0, n);
  };
  T.trainBlock = function (S, c, id) {
    const pl = S.players[c.o], d = T.unitDef(S, c.o, id);
    if (d.noTrain) return 'Cannot be trained';
    if (d.tech && !pl.techs[d.tech]) return 'Needs ' + ((T.db.techs[d.tech] || {}).name || d.tech);
    if (tile(S, c.x, c.y).u) return 'The city tile is occupied';
    if (T.supported(S, c) >= T.unitCap(S, c)) return 'City is at its unit limit';
    if (T.trainCost(S, c, id) > pl.stars) return 'Not enough tesserae';
    return null;
  };

  // ---------- Network (roads and ports) ----------
  function recomputeConnections(S, p, events) {
    // Without a capital nothing is linked, until it is won back
    const cap = T.citiesOf(S, p).find(c => T.isCapitalOf(S, c));
    const seen = new Set(cap ? [idx(S, cap.x, cap.y)] : []);
    const q = cap ? [[cap.x, cap.y]] : [];
    const passable = t => {
      if (t.o && S.cities[t.o] && S.cities[t.o].o !== p) return false;
      return t.road || t.b === 'port' || (t.city && S.cities[t.city].o === p);
    };
    while (q.length) {
      const [x, y] = q.pop();
      const t = tile(S, x, y);
      for (const [nx, ny] of neighbors(S, x, y)) {
        const i = idx(S, nx, ny);
        if (!seen.has(i) && passable(tile(S, nx, ny))) { seen.add(i); q.push([nx, ny]); }
      }
      if (t.b === 'port') { // Ports link across up to five tiles of water
        const wseen = new Set([idx(S, x, y)]);
        let wave = [[x, y]];
        for (let step = 0; step < 5; step++) {
          const nxt = [];
          for (const [a, b] of wave) for (const [c, d] of neighbors(S, a, b)) {
            const j = idx(S, c, d);
            const w = tile(S, c, d);
            if (wseen.has(j) || !T.db.terrains[w.t].water) continue;
            wseen.add(j); nxt.push([c, d]);
            if (w.b === 'port' && !seen.has(j) && S.cities[w.o] && S.cities[w.o].o === p) { seen.add(j); q.push([c, d]); }
          }
          wave = nxt;
        }
      }
    }
    for (const c of T.citiesOf(S, p)) {
      if (c === cap) continue;
      const now = seen.has(idx(S, c.x, c.y));
      if (now !== c.connected) {
        c.connected = now;
        const delta = now ? 1 : -1;
        addPop(S, c, delta, events);
        if (cap) addPop(S, cap, delta, events);
        if (now) events.push({ type: 'connect', city: c.id });
      }
    }
  }
  // A city about to change hands loses its links first, so the growth they gave is not kept or counted twice
  function unlink(S, c, events) {
    const cap = T.citiesOf(S, c.o).find(q => T.isCapitalOf(S, q));
    const cut = c === cap ? T.citiesOf(S, c.o).filter(q => q.connected) : c.connected ? [c] : [];
    for (const q of cut) {
      q.connected = false;
      addPop(S, q, -1, events);
      if (cap) addPop(S, cap, -1, events);
    }
  }
  T.connectedCount = (S, p) => T.citiesOf(S, p).filter(c => c.connected).length;

  function addPop(S, c, n, events) {
    c.pop += n;
    while (c.pop >= c.level + 1) {
      c.pop -= c.level + 1;
      c.level++;
      let grew;
      if (T.rewardFor(c.level)) c.pending.push(c.level);
      if (c.level >= (T.db.rules.borderLevel || 99) && c.radius < 2) { c.radius = 2; grew = claim(S, c); reveal(S, c.o, c.x, c.y, 3); }
      events.push({ type: 'levelup', city: c.id, level: c.level, x: c.x, y: c.y, grew });
    }
  }

  T.rewardFor = function (level) {
    const list = T.db.rewards;
    let r = list.find(q => q.level === level);
    if (!r) { const rep = list.filter(q => q.repeat && q.level <= level); r = rep[rep.length - 1]; }
    return r || null;
  };

  function applyReward(S, c, opt, events) {
    const e = opt.effect || {}, pl = S.players[c.o];
    if (e.income) c.income = (c.income || 0) + e.income;
    if (e.walls) c.walls = true;
    if (e.stars) pl.stars += e.stars;
    if (e.pop) addPop(S, c, e.pop, events);
    if (e.border) { c.radius = 2; claim(S, c); reveal(S, c.o, c.x, c.y, 3); }
    if (e.park) c.parks += e.park;
    if (e.unit && T.db.units[e.unit]) {
      let spot = !tile(S, c.x, c.y).u ? [c.x, c.y] : null;
      // A crowded city: the closest free land, up to three tiles away
      for (let r = 1; r <= 3 && !spot; r++) {
        spot = neighbors(S, c.x, c.y, r).find(([x, y]) => {
          const t = tile(S, x, y), terr = T.db.terrains[t.t];
          return !t.u && !t.city && terr.land && (!terr.needTech || T.hasTech(S, c.o, terr.needTech));
        });
      }
      if (!spot) pl.stars += T.db.units[e.unit].cost || 0; // nowhere at all to stand: its worth in stars instead
      else { const u = spawn(S, c.o, e.unit, spot[0], spot[1], null, true); events.push({ type: 'spawn', unit: u.id, x: u.x, y: u.y }); }
    }
    if (e.survey || e.explorer) {
      let x = c.x, y = c.y;
      for (let i = 0; i < 15; i++) {
        const ns = neighbors(S, x, y);
        const fresh = ns.filter(([a, b]) => !S.players[c.o].explored[idx(S, a, b)]);
        const nx = fresh.length ? pick(S, fresh) : pick(S, ns);
        x = nx[0]; y = nx[1];
        reveal(S, c.o, x, y, 1);
      }
    }
  }

  // ---------- Things only some units or tribes can do ----------
  // Wrecking a rival's building: the unit has to start its turn on it, so the owner gets a turn to respond
  T.canPillage = function (S, u) {
    const t = tile(S, u.x, u.y);
    return !u.moved && !u.attacked && !!t.b && t.b !== 'monument' && !!t.o && !!S.cities[t.o] && S.cities[t.o].o !== u.o && !T.unitDef(S, u.o, u.t).noPillage;
  };
  const tooClose = (S, x, y) => S.tiles.some(t => (t.city || t.village) && dist(x, y, t.x, t.y) < T.db.rules.citySpacing);
  /* Why this unit cannot found a city where it stands, or null when it can. Two kinds can: a caravan
     carrying a packed city, and a ship of a tribe that builds on the water. */
  T.foundBlock = function (S, u) {
    const t = tile(S, u.x, u.y), terr = T.db.terrains[t.t], sea = perk(S, u.o, 'floatCities');
    const naval = !!T.unitDef(S, u.o, u.t).naval;
    if (u.city) { if (naval || !terr.land || terr.needTech) return 'Needs open land'; }
    else if (!sea || !naval) return 'This unit cannot found a city';
    else if (!terr.freezes) return 'Needs shallow water';
    if (u.attacked) return 'This unit has already acted';
    if (t.b || t.ruin || t.village || t.city) return 'Something is in the way';
    if (t.o && S.cities[t.o] && S.cities[t.o].o !== u.o) return 'Inside enemy borders';
    if (tooClose(S, u.x, u.y)) return `At least ${T.db.rules.citySpacing} tiles from any other city or village`;
    if (!u.city && S.players[u.o].stars < sea.cost) return 'Not enough tesserae';
    return null;
  };
  T.packCost = (S, p) => (T.tribeEffect(S, p, 'freePack') ? 0 : (perk(S, p, 'nomad') || {}).cost || 0);
  T.packBlock = function (S, c) {
    const nomad = perk(S, c.o, 'nomad');
    if (!nomad || !T.db.units.caravan) return 'Only nomads can move a city';
    if (T.isCapitalOf(S, c)) return 'The capital stays where it is';
    if (T.citiesOf(S, c.o).length < 2) return 'You need another city to stay behind';
    if (tile(S, c.x, c.y).u) return 'The city tile is occupied';
    if (S.players[c.o].stars < T.packCost(S, c.o)) return 'Not enough tesserae';
    return null;
  };
  // Two tribes have met once one has seen a city of the other
  T.hasMet = (S, p, q) => p !== q && S.players[q].alive && T.citiesOf(S, q).some(c => S.players[p].explored[idx(S, c.x, c.y)]);
  // Technologies a scholar tribe could copy right now, and why not if it can't
  T.copyable = (S, p) => (perk(S, p, 'copyTech') ? T.db.techIds.filter(id => T.canResearch(S, p, id) && S.players.some(q => q.techs[id] && T.hasMet(S, p, q.id))) : []);
  T.copyWait = (S, p) => { const every = T.tribeEffect(S, p, 'copyEvery') || (perk(S, p, 'copyTech') || {}).every || 0, at = S.players[p].copied; return at === undefined ? Math.max(0, 3 - S.turn) : Math.max(0, at + every - S.turn); };
  T.copyBlock = function (S, p, id) {
    if (!perk(S, p, 'copyTech')) return 'Your tribe cannot copy technologies';
    const wait = T.copyWait(S, p);
    if (wait) return `Ready in ${wait} turn${wait > 1 ? 's' : ''}`;
    return T.copyable(S, p).includes(id) ? null : 'No tribe you have met knows this';
  };

  // ---------- Applying actions ----------
  /* Every action: { k: kind, p: player, ...args }. Returns an error string or null. */
  T.check = function (S, a) {
    if (S.over && a.k !== 'noop') return 'The game is over';
    if (!a || typeof a.p !== 'number' || a.p !== S.cur) return 'It is not your turn';
    const pl = S.players[a.p];
    switch (a.k) {
      case 'move': {
        const u = S.units[a.u]; if (!u || u.o !== a.p) return 'No such unit';
        const r = T.reach(S, u);
        return r[a.x + ',' + a.y] ? null : 'Cannot move there';
      }
      case 'attack': {
        const u = S.units[a.u], v = S.units[a.v];
        if (!u || !v || u.o !== a.p) return 'No such unit';
        return T.targets(S, u).includes(v) ? null : 'Target is out of reach';
      }
      case 'capture': {
        const u = S.units[a.u]; if (!u || u.o !== a.p) return 'No such unit';
        return T.canCapture(S, u) ? null : 'Cannot capture yet';
      }
      case 'ruin': {
        const u = S.units[a.u]; if (!u || u.o !== a.p) return 'No such unit';
        return tile(S, u.x, u.y).ruin && !u.attacked ? null : 'No ruin here';
      }
      case 'recover': {
        const u = S.units[a.u]; if (!u || u.o !== a.p) return 'No such unit';
        return !u.moved && !u.attacked && u.hp < u.max ? null : 'Cannot recover now';
      }
      case 'healothers': {
        const u = S.units[a.u]; if (!u || u.o !== a.p) return 'No such unit';
        return !u.attacked && hasSkill(S, u, 'mend') ? null : 'Cannot heal now';
      }
      case 'promote': {
        const u = S.units[a.u]; if (!u || u.o !== a.p) return 'No such unit';
        return !u.vet && u.kills >= T.db.rules.vetKills ? null : 'Needs more kills';
      }
      case 'disband': {
        const u = S.units[a.u]; if (!u || u.o !== a.p) return 'No such unit';
        return pl.techs.devotion ? null : 'Needs Devotion';
      }
      case 'pillage': {
        const u = S.units[a.u]; if (!u || u.o !== a.p) return 'No such unit';
        return T.canPillage(S, u) ? null : 'Nothing to pillage here';
      }
      case 'found': {
        const u = S.units[a.u]; if (!u || u.o !== a.p) return 'No such unit';
        return T.foundBlock(S, u);
      }
      case 'pack': {
        const c = S.cities[a.c]; if (!c || c.o !== a.p) return 'Not your city';
        return T.packBlock(S, c);
      }
      case 'copy': return T.copyBlock(S, a.p, a.id);
      case 'upgrade': {
        const u = S.units[a.u]; if (!u || u.o !== a.p) return 'No such unit';
        const d = T.unitDef(S, a.p, u.t);
        const up = (d.upgrades || []).find(q => q.to === a.to);
        if (!up) return 'No such upgrade';
        if (up.tech && !pl.techs[up.tech]) return 'Needs ' + T.db.techs[up.tech].name;
        const t = tile(S, u.x, u.y);
        if (t.b !== 'port') return 'Must be at a port';
        if (pl.stars < up.cost) return 'Not enough tesserae';
        return null;
      }
      case 'train': {
        const c = S.cities[a.c]; if (!c || c.o !== a.p) return 'Not your city';
        if (!T.db.units[a.t]) return 'No such unit';
        return T.trainBlock(S, c, a.t);
      }
      case 'act': {
        if (!inb(S, a.x, a.y)) return 'Outside the map';
        return T.actionBlock(S, a.p, a.x, a.y, a.id);
      }
      case 'tech': {
        if (!T.canResearch(S, a.p, a.id)) return 'Cannot research this yet';
        return T.techCost(S, a.p, a.id) > pl.stars ? 'Not enough tesserae' : null;
      }
      case 'reward': {
        const c = S.cities[a.c]; if (!c || c.o !== a.p || !c.pending.length) return 'No reward to pick';
        const r = T.rewardFor(c.pending[0]);
        return r && r.options.some(o => o.id === a.id) ? null : 'No such reward';
      }
      case 'end': case 'resign': return null;
    }
    return 'Unknown action';
  };

  T.apply = function (S, a) {
    const err = T.check(S, a);
    if (err) return { ok: false, err, events: [] };
    const ev = [];
    const pl = S.players[a.p];
    switch (a.k) {
      case 'move': doMove(S, S.units[a.u], a.x, a.y, ev); break;
      case 'attack': doAttack(S, S.units[a.u], S.units[a.v], ev); break;
      case 'capture': doCapture(S, S.units[a.u], ev); break;
      case 'ruin': doRuin(S, S.units[a.u], ev); break;
      case 'recover': {
        const u = S.units[a.u], t = tile(S, u.x, u.y);
        const own = t.o && S.cities[t.o] && S.cities[t.o].o === u.o;
        const amt = own ? T.db.rules.recoverInBorders : T.db.rules.recoverOutside;
        const before = u.hp;
        u.hp = own && T.mosaicEffect(S, S.cities[t.o], 'heal') ? u.max : Math.min(u.max, u.hp + amt);
        u.moved = u.attacked = true;
        ev.push({ type: 'heal', x: u.x, y: u.y, n: u.hp - before });
        break;
      }
      case 'healothers': {
        const u = S.units[a.u];
        for (const [x, y] of neighbors(S, u.x, u.y)) {
          const q = unitAt(S, x, y);
          if (q && q.o === u.o && q.hp < q.max) {
            const before = q.hp; q.hp = Math.min(q.max, q.hp + T.db.rules.healOther);
            ev.push({ type: 'heal', x, y, n: q.hp - before });
          }
        }
        u.moved = u.attacked = true;
        break;
      }
      case 'promote': {
        const u = S.units[a.u];
        u.vet = true; u.max += T.db.rules.vetHp; u.hp = u.max;
        ev.push({ type: 'promote', x: u.x, y: u.y });
        break;
      }
      case 'disband': {
        const u = S.units[a.u];
        // A ship is paid for together with the unit aboard
        pl.stars += Math.floor((T.unitDef(S, u.o, u.t).cost + (u.cargo ? T.unitDef(S, u.o, u.cargo).cost : 0)) / 2);
        ev.push({ type: 'death', x: u.x, y: u.y, t: u.t, o: u.o });
        removeUnit(S, u);
        break;
      }
      case 'upgrade': {
        const u = S.units[a.u], d = T.unitDef(S, a.p, u.t);
        const up = d.upgrades.find(q => q.to === a.to);
        pl.stars -= up.cost; u.t = a.to; u.hp = u.max;
        ev.push({ type: 'upgrade', x: u.x, y: u.y });
        break;
      }
      case 'pillage': {
        const u = S.units[a.u], t = tile(S, u.x, u.y), c = S.cities[t.o];
        const was = t.b, gain = T.db.rules.pillageStars || 0;
        raze(S, t, c, ev);
        pl.stars += gain;
        u.moved = u.attacked = true; u.revealed = true;
        ev.push({ type: 'pillage', x: t.x, y: t.y, b: was, o: u.o, from: c.o, n: gain });
        recomputeConnections(S, c.o, ev);
        checkMosaics(S, c, ev);
        break;
      }
      case 'found': {
        const u = S.units[a.u], t = tile(S, u.x, u.y), old = u.city;
        removeUnit(S, u);
        if (!old) { pl.stars -= perk(S, a.p, 'floatCities').cost; t.float = true; }
        delete t.ice;
        const c = foundCity(S, u.x, u.y, a.p, false);
        const colony = !old && T.tribeEffect(S, a.p, 'colony');
        if (colony > 1) c.level = colony;
        if (old) { Object.assign(c, { name: old.name, level: old.level, pop: old.pop, walls: old.walls, income: old.income, parks: old.parks, earned: old.earned, moved: S.turn }); if (c.level >= (T.db.rules.borderLevel || 99)) { c.radius = 2; claim(S, c); } }
        reveal(S, a.p, c.x, c.y, 2);
        ev.push({ type: 'capture', city: c.id, x: c.x, y: c.y, fresh: true, o: a.p, how: old ? 'settle' : 'float' });
        recomputeConnections(S, a.p, ev);
        checkMosaics(S, c, ev);
        break;
      }
      case 'pack': {
        const c = S.cities[a.c];
        pl.stars -= T.packCost(S, a.p);
        unlink(S, c, ev);
        dropCity(S, c);
        const u = spawn(S, a.p, 'caravan', c.x, c.y, null, true);
        u.city = { name: c.name, level: c.level, pop: c.pop, walls: c.walls, income: c.income, parks: c.parks, earned: c.earned || {} };
        ev.push({ type: 'pack', unit: u.id, x: c.x, y: c.y, o: a.p });
        recomputeConnections(S, a.p, ev);
        break;
      }
      case 'copy': {
        const from = S.players.find(q => q.techs[a.id] && T.hasMet(S, a.p, q.id));
        pl.techs[a.id] = true; pl.copied = S.turn;
        ev.push({ type: 'tech', id: a.id, p: a.p, from: from && from.id });
        break;
      }
      case 'train': {
        const c = S.cities[a.c];
        pl.stars -= T.trainCost(S, c, a.t);
        const u = spawn(S, a.p, a.t, c.x, c.y, c.id, false);
        if (T.mosaicEffect(S, c, 'veteran')) { u.vet = true; u.max += T.db.rules.vetHp; u.hp = u.max; }
        ev.push({ type: 'spawn', unit: u.id, x: u.x, y: u.y });
        break;
      }
      case 'act': doAct(S, a.p, a.x, a.y, a.id, ev); break;
      case 'tech': {
        pl.stars -= T.techCost(S, a.p, a.id);
        pl.techs[a.id] = true;
        ev.push({ type: 'tech', id: a.id, p: a.p });
        break;
      }
      case 'reward': {
        const c = S.cities[a.c];
        const lv = c.pending.shift();
        applyReward(S, c, T.rewardFor(lv).options.find(o => o.id === a.id), ev);
        ev.push({ type: 'reward', id: a.id, city: c.id, x: c.x, y: c.y });
        break;
      }
      case 'end': doEnd(S, a.p, ev); break;
      case 'resign': killPlayer(S, a.p, ev); if (!S.over && S.cur === a.p) doEnd(S, a.p, ev); break;
    }
    // Out of the game: no city left, and none on the road either
    for (const p of S.players) checkElimination(S, p.id, ev);
    // Knocked out by their own hand, such as by disbanding the caravan with their last city: play passes on
    if (!S.over && !S.players[S.cur].alive && S.players.some(p => p.alive)) doEnd(S, S.cur, ev);
    checkTasks(S, a.p, ev);
    for (const p of S.players) p.score = T.score(S, p.id);
    checkVictory(S, ev);
    return { ok: true, events: ev };
  };

  function doMove(S, u, x, y, ev) {
    const reach = T.reach(S, u);
    const path = T.pathTo(reach, u, x, y);
    const node = reach[x + ',' + y];
    const from = tile(S, u.x, u.y);
    const type0 = u.t;
    from.u = null;
    u.x = x; u.y = y;
    const dest = tile(S, x, y);
    dest.u = u.id;
    const d = T.unitDef(S, u.o, u.t);
    const escaping = u.canEscape;
    u.moved = true;
    u.canEscape = false;
    if (escaping) u.attacked = true;
    else u.left = node.left;
    // Embark or land
    let morph = null;
    if (!d.naval && T.db.terrains[dest.t].water && dest.b === 'port' && !hasSkill(S, u, 'seaborne') && !dest.road && !T.frozen(S, dest)) {
      u.cargo = u.t; u.t = 'raft'; u.attacked = true; u.left = 0; morph = 'embark';
    } else if (d.naval && T.db.terrains[dest.t].land) {
      u.t = u.cargo || 'warrior'; u.cargo = null; u.attacked = true; u.left = 0; morph = 'land';
    }
    // Multi-step movement: a unit that still has budget may move again only through "left"
    if (u.left > 0 && !u.attacked && !escaping) { /* the remaining budget is dropped: moves are one go */ }
    for (const [px, py] of path) reveal(S, u.o, px, py, visionOf(S, u));
    frost(S, u);
    // A rival's jungle: whoever steps in is stuck for the rest of the turn
    const host = dest.o && S.cities[dest.o] && S.cities[dest.o].o;
    const caught = host !== null && host !== undefined && host !== u.o && (perk(S, host, 'snare') || []).includes(dest.t) && !hasSkill(S, u, 'pathfinder');
    if (caught) { u.attacked = true; u.canEscape = false; }
    // Out of a deep gate a unit still has its own move left
    const gate = node.tunnel && from.o && S.cities[from.o] && T.mosaicEffect(S, S.cities[from.o], 'gate');
    if (gate) { u.moved = false; u.gated = true; }
    ev.push({ type: 'move', u: u.id, path, o: u.o, t: type0, morph, tunnel: node.tunnel, caught });
  }

  function hit(S, u, v, dmg, ev) {
    v.hp -= dmg;
    ev.push({ type: 'damage', x: v.x, y: v.y, n: dmg });
    if (v.hp <= 0) {
      const killer = u;
      if (killer) { killer.kills = (killer.kills || 0) + 1; S.players[killer.o].kills++; loot(S, killer, v, ev); }
      ev.push({ type: 'death', x: v.x, y: v.y, t: v.t, o: v.o });
      removeUnit(S, v);
      return true;
    }
    return false;
  }

  // Some tribes are paid for winning
  function loot(S, u, v, ev) {
    const b = perk(S, u.o, 'bounty');
    if (!b) return;
    const n = b.kill + T.tribeEffect(S, u.o, 'bounty');
    S.players[u.o].stars += n;
    ev.push({ type: 'loot', x: v.x, y: v.y, o: u.o, n });
  }

  function doAttack(S, u, v, ev) {
    const d = T.unitDef(S, u.o, u.t);
    const pl = S.players[u.o];
    pl.lastAttack = S.turn;
    u.revealed = true;
    if (d.skills.includes('sway')) {
      ev.push({ type: 'convert', x: v.x, y: v.y, from: u.x, fromY: u.y });
      v.o = u.o; v.home = null; v.moved = v.attacked = true; v.persist = v.canEscape = false;
      reveal(S, u.o, v.x, v.y, visionOf(S, v));
      u.attacked = true; u.moved = true; u.persist = false;
      return;
    }
    const f = T.forecast(S, u, v);
    const tx = v.x, ty = v.y;
    ev.push({ type: 'attack', fx: u.x, fy: u.y, tx, ty, rng: d.rng, weapon: (d.art || {}).weapon, o: u.o, u: u.id, v: v.id, t: u.t });
    const killed = hit(S, u, v, f.dmg, ev);
    if (d.skills.includes('blast')) {
      for (const [x, y] of neighbors(S, tx, ty)) {
        const q = unitAt(S, x, y);
        if (q && q.o !== u.o) hit(S, u, q, Math.round(f.dmg / 2), ev);
      }
    }
    if (!killed && f.ret > 0) {
      u.hp -= f.ret;
      ev.push({ type: 'damage', x: u.x, y: u.y, n: f.ret });
      if (u.hp <= 0) {
        if (S.units[v.id]) { v.kills = (v.kills || 0) + 1; S.players[v.o].kills++; loot(S, v, u, ev); }
        ev.push({ type: 'death', x: u.x, y: u.y, t: u.t, o: u.o });
        removeUnit(S, u);
        return;
      }
    }
    const canPersist = killed && d.skills.includes('rampage');
    // A melee kill moves the attacker onto the empty tile
    if (killed && d.rng === 1 && !d.skills.includes('unwieldy') && T.canEnter(S, u, tx, ty)) {
      const from = tile(S, u.x, u.y);
      const fx = u.x, fy = u.y;
      from.u = null; u.x = tx; u.y = ty; tile(S, tx, ty).u = u.id;
      reveal(S, u.o, tx, ty, visionOf(S, u));
      ev.push({ type: 'move', u: u.id, path: [[fx, fy], [tx, ty]], o: u.o, t: u.t });
      const dest = tile(S, tx, ty);
      if (!d.naval && dest.b === 'port' && !dest.road && !T.frozen(S, dest)) { u.cargo = u.t; u.t = 'raft'; }
      else if (d.naval && T.db.terrains[dest.t].land) { u.t = u.cargo || 'warrior'; u.cargo = null; }
      u.moved = true;
      frost(S, u);
    }
    u.attacked = true;
    u.persist = canPersist;
    u.moved = true;
    u.canEscape = hasSkill(S, u, 'withdraw'); // asked of what it is now: a rider that ended up on a raft stays put
  }

  function doCapture(S, u, ev) {
    const t = tile(S, u.x, u.y);
    let c;
    const pl = S.players[u.o];
    if (t.village) {
      c = foundCity(S, u.x, u.y, u.o, false);
      if (u.home == null) u.home = null;
      ev.push({ type: 'capture', city: c.id, x: c.x, y: c.y, fresh: true, o: u.o });
    } else {
      c = S.cities[t.city];
      const prev = c.o;
      unlink(S, c, ev);
      c.o = u.o;
      c.pending = [];
      for (const q of Object.values(S.units)) if (q.home === c.id && q.o === prev) q.home = null;
      ev.push({ type: 'capture', city: c.id, x: c.x, y: c.y, from: prev, o: u.o });
      note(S, c.cap ? 'capital' : 'capture', u.o, c.name, c.x, c.y);
      checkGrand(S, prev, ev);
      if (perk(S, u.o, 'bounty')) { pl.stars += perk(S, u.o, 'bounty').city; ev.push({ type: 'loot', x: c.x, y: c.y, o: u.o, n: perk(S, u.o, 'bounty').city }); }
      recomputeConnections(S, prev, ev);
    }
    if (!u.home) u.home = c.id;
    u.moved = u.attacked = true;
    reveal(S, pl.id, c.x, c.y, 2);
    recomputeConnections(S, u.o, ev);
    checkMosaics(S, c, ev);
  }

  function doRuin(S, u, ev) {
    const t = tile(S, u.x, u.y), pl = S.players[u.o];
    t.ruin = false;
    u.moved = u.attacked = true;
    const undiscovered = T.db.techIds.filter(id => T.canResearch(S, u.o, id));
    const roll = rnd(S);
    let reward;
    if (roll < 0.3 && undiscovered.length) {
      const id = pick(S, undiscovered); pl.techs[id] = true;
      reward = 'You recovered the secret of ' + T.db.techs[id].name + '.';
    } else if (roll < 0.55) {
      pl.stars += 10; reward = 'You found a cache worth 10 tesserae.';
    } else if (roll < 0.8) {
      const spot = neighbors(S, u.x, u.y).find(([x, y]) => T.canEnter(S, u, x, y) && !T.db.terrains[tile(S, x, y).t].water);
      if (spot) {
        const n = spawn(S, u.o, 'warrior', spot[0], spot[1], null, true);
        ev.push({ type: 'spawn', unit: n.id, x: n.x, y: n.y });
        reward = 'A lost warrior joined you.';
      } else { pl.stars += 8; reward = 'You found 8 tesserae.'; }
    } else {
      reveal(S, u.o, u.x, u.y, 4);
      reward = 'Old maps reveal the land around you.';
    }
    ev.push({ type: 'ruin', x: u.x, y: u.y, text: reward, o: u.o });
  }

  // Takes a building down, together with exactly the growth it gave
  function raze(S, t, c, ev) {
    const gone = t.b, lost = T.db.buildings[gone] || {};
    const made = Object.values(T.db.actions).find(q => q.building === gone) || {};
    t.b = null; t.age = 0;
    const beside = neighbors(S, t.x, t.y).map(([a, b]) => tile(S, a, b));
    if (c) addPop(S, c, -((made.pop || 0) + (lost.popAdj ? beside.filter(q => q.b === lost.popAdj).length : 0)), ev);
    // Mills and forges next door lose what this building fed them
    for (const q of beside) {
      const qd = q.b && T.db.buildings[q.b];
      if (qd && qd.popAdj === gone && c && S.cities[q.o] && S.cities[q.o].o === c.o) addPop(S, S.cities[q.o], -1, ev);
    }
  }

  // A harvest takes the resource and builds nothing. It is worth more in its season.
  const isHarvest = def => !!def.pop && !def.building && !!def.need && !!def.need.resource && def.resource === null;
  // How much an action adds to a city's growth right now
  T.popGain = (S, p, id) => { const def = T.actionDef(S, p, id); return (def.pop || 0) * (isHarvest(def) ? seasonal(S, 'harvest') || 1 : 1); };

  function doAct(S, p, x, y, id, ev) {
    const def = T.actionDef(S, p, id), t = tile(S, x, y), pl = S.players[p];
    const need = def.need || {};
    pl.stars -= def.cost || 0;
    const gain = T.popGain(S, p, id);
    ev.push({ type: 'act', id, x, y, p, pop: gain });
    const cid = t.o;
    const c = cid && S.cities[cid] && S.cities[cid].o === p ? S.cities[cid] : null;
    if (def.stars) pl.stars += def.stars;
    if ('terrain' in def && def.terrain) t.t = def.terrain;
    if ('resource' in def) t.r = def.resource;
    if ('building' in def) {
      if (def.building === null && t.b) {
        // Removing a building takes back the population it was worth
        raze(S, t, c, ev);
      } else if (def.building) {
        const under = t.b;
        t.b = def.building; t.age = 0;
        if (need.grand) layKeystone(S, p, t, under, ev);
        const bd = T.db.buildings[def.building] || {};
        if (def.building === 'monument') pl.monuments++;
        // Adjacent multipliers: this building feeds any neighbour that counts it, and vice versa
        if (bd.popAdj && c) addPop(S, c, neighbors(S, x, y).filter(([a, b]) => tile(S, a, b).b === bd.popAdj).length, ev);
        for (const [a, b] of neighbors(S, x, y)) {
          const q = tile(S, a, b);
          const qd = q.b && T.db.buildings[q.b];
          if (qd && qd.popAdj === def.building && S.cities[q.o] && S.cities[q.o].o === p) addPop(S, S.cities[q.o], 1, ev);
        }
      }
    }
    if (def.road) t.road = true;
    // Some tribes see what they harvest grow back
    const again = isHarvest(def) && perk(S, p, 'regrow');
    if (again && again.resource === def.need.resource) t.back = [again.resource, S.turn + ((c && T.mosaicEffect(S, c, 'regrow')) || again.turns)];
    if (gain && c) addPop(S, c, gain, ev);
    recomputeConnections(S, p, ev);
    checkMosaics(S, c, ev);
    if (def.unit) { const u = unitAt(S, x, y); if (u) { u.moved = u.attacked = true; } }
  }

  // Everyone hears about a keystone, and the first one shows them where the capital is
  function layKeystone(S, p, t, under, ev) {
    const pl = S.players[p], g = T.grandState(S, p);
    pl.laid = S.turn;
    t.ruin = false;
    if (g.stones.length === 1) for (const q of S.players) if (q.id !== p && q.alive) reveal(S, q.id, g.city.x, g.city.y, 2);
    if (g.stones.length === 1) note(S, 'keystone', p, '', g.city.x, g.city.y);
    ev.push({ type: 'keystone', p, x: t.x, y: t.y, n: g.stones.length, under });
  }

  function doEnd(S, p, ev) {
    // Unclaimed city rewards default to the first option
    for (const c of T.citiesOf(S, p)) {
      while (c.pending.length) {
        const r = T.rewardFor(c.pending.shift());
        if (r) applyReward(S, c, r.options[0], ev);
      }
    }
    let n = S.cur, wraps = 0;
    do {
      n = (n + 1) % S.players.length;
      if (n === 0) { wraps++; S.turn++; newRound(S, ev); }
    } while (!S.players[n].alive && wraps < 2);
    S.cur = n;
    beginTurn(S, n, ev);
    ev.push({ type: 'turn', p: n, turn: S.turn });
  }

  function beginTurn(S, p, ev) {
    const pl = S.players[p];
    if (S.turn > 0) pl.stars += T.income(S, p);
    checkGrand(S, p, ev);
    const g = T.grandState(S, p);
    if (g && g.done && S.mode !== 'renown') {
      if (g.left <= 0) { S.over = { winner: p, reason: 'grand' }; record(S); ev.push({ type: 'over', over: S.over }); return; }
      if (g.left < T.db.rules.grand.hold) ev.push({ type: 'grand', p, x: g.city.x, y: g.city.y, left: g.left });
    }
    // Thorns: rivals standing in this tribe's snares are hurt
    const snare = perk(S, p, 'snare') || [];
    for (const c of T.citiesOf(S, p)) {
      const n = T.mosaicEffect(S, c, 'thorns');
      if (n) for (const t of landOf(S, c)) { const u = snare.includes(t.t) && !t.city && unitAt(S, t.x, t.y); if (u && u.o !== p) hit(S, null, u, n, ev); }
    }
    for (const u of T.unitsOf(S, p)) {
      u.moved = false; u.attacked = false; u.persist = false; u.canEscape = false; u.left = 0; u.revealed = false; u.gated = false;
      reveal(S, p, u.x, u.y, visionOf(S, u));
      frost(S, u);
    }
    for (const t of S.tiles) {
      if (t.b && T.db.buildings[t.b] && T.db.buildings[t.b].temple && t.o && S.cities[t.o] && S.cities[t.o].o === p) t.age = (t.age || 0) + 1;
    }
  }

  function checkElimination(S, p, ev) {
    const pl = S.players[p];
    if (!pl.alive) return;
    if (T.citiesOf(S, p).length === 0 && !T.unitsOf(S, p).some(u => u.city)) killPlayer(S, p, ev);
  }

  // Takes a city off the map and leaves its land to whoever comes next
  function dropCity(S, c) {
    delete S.cities[c.id];
    tile(S, c.x, c.y).city = null;
    for (const q of S.tiles) if (q.o === c.id) q.o = null;
    for (const u of Object.values(S.units)) if (u.home === c.id) u.home = null;
  }

  function killPlayer(S, p, ev) {
    const pl = S.players[p];
    if (!pl.alive) return;
    pl.alive = false;
    for (const u of T.unitsOf(S, p)) removeUnit(S, u);
    // Cities of a resigned player revert to free villages
    for (const c of T.citiesOf(S, p)) { dropCity(S, c); tile(S, c.x, c.y).village = true; }
    delete pl.grand;
    note(S, 'out', p);
    ev.push({ type: 'eliminated', p });
  }

  function checkTasks(S, p, ev) {
    const pl = S.players[p];
    if (!pl.alive) return;
    for (const [id, task] of Object.entries(T.db.tasks)) {
      if (pl.tasks[id]) continue;
      let ok = false;
      switch (task.check) {
        case 'explored': ok = pl.explored.every(Boolean); break;
        case 'allTechs': ok = T.db.techIds.every(tt => pl.techs[tt]); break;
        case 'stars': ok = pl.stars >= task.n; break;
        case 'cityLevel': ok = T.citiesOf(S, p).some(c => c.level >= task.n); break;
        case 'connected': ok = T.connectedCount(S, p) >= task.n; break;
        case 'peace': ok = S.turn - pl.lastAttack >= task.n; break;
        case 'kills': ok = pl.kills >= task.n; break;
      }
      if (ok) { pl.tasks[id] = true; ev.push({ type: 'task', id, p }); }
    }
  }

  function checkVictory(S, ev) {
    if (S.over) return;
    const alive = S.players.filter(p => p.alive);
    if (alive.length <= 1 && S.players.length > 1) {
      S.over = { winner: alive[0] ? alive[0].id : null, reason: 'conquest' };
    } else if (S.mode === 'renown' && S.turn >= S.maxTurns) {
      const top = [...alive].sort((a, b) => b.score - a.score)[0];
      S.over = { winner: top.id, reason: 'score' };
    }
    if (S.over) { record(S); ev.push({ type: 'over', over: S.over }); }
  }

  // Drops finished mosaics that no longer exist: a save from an older version, or one whose mod has changed
  T.tidy = S => { for (const c of Object.values(S.cities)) for (const id of Object.keys(c.mosaics || {})) if (!T.db.mosaicShapes[id]) delete c.mosaics[id]; return S; };

  // Lets the hub change who controls a seat, for instance after a save is moved to another phone
  T.setKind = (S, p, kind) => { S.players[p].kind = kind; };
})();
