// Mod and texture pack handling: validation, install, zip reading, local storage.
(function () {
  const T = globalThis.T;
  const M = T.Mods = {};
  const STORE = 'tessarch.v1.';
  M.mods = [];      // installed { ...mod, enabled }
  M.packs = [];     // installed { ...pack, enabled }

  // ---------- Storage (IndexedDB holds big texture data, localStorage is a fallback) ----------
  let idb = null;
  function openDB() {
    return new Promise(res => {
      try {
        const r = indexedDB.open('tessarch', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => { idb = r.result; res(idb); };
        r.onerror = () => res(null);
      } catch (e) { res(null); }
    });
  }
  const Store = T.Store = {
    async get(k) {
      if (idb === null) await openDB();
      if (idb) {
        try {
          const v = await new Promise((res, rej) => { const q = idb.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = rej; });
          if (v !== undefined) return v;
        } catch (e) { /* fall through */ }
      }
      try { const s = localStorage.getItem(STORE + k); return s ? JSON.parse(s) : undefined; } catch (e) { return undefined; }
    },
    async set(k, v) {
      if (idb === null) await openDB();
      let ok = false;
      if (idb) {
        try {
          await new Promise((res, rej) => { const q = idb.transaction('kv', 'readwrite').objectStore('kv').put(v, k); q.onsuccess = res; q.onerror = rej; });
          ok = true;
        } catch (e) { /* fall through */ }
      }
      if (!ok) { try { localStorage.setItem(STORE + k, JSON.stringify(v)); ok = true; } catch (e) { /* storage full or blocked */ } }
      return ok;
    },
    async del(k) {
      if (idb === null) await openDB();
      if (idb) { try { idb.transaction('kv', 'readwrite').objectStore('kv').delete(k); } catch (e) { /* ignore */ } }
      try { localStorage.removeItem(STORE + k); } catch (e) { /* ignore */ }
    },
  };

  M.load = async function () {
    M.mods = (await Store.get('mods')) || [];
    M.packs = (await Store.get('packs')) || [];
  };
  M.persist = async function () { await Store.set('mods', M.mods); await Store.set('packs', M.packs); };

  M.activeMods = () => M.mods.filter(m => m.enabled);
  M.activePacks = () => M.packs.filter(p => p.enabled);

  // Installs what is enabled into the rules and the art
  M.applyAll = async function (modsOverride) {
    const mods = modsOverride || M.activeMods();
    T.useMods(orderMods(mods));
    await T.Art.setPacks(M.activePacks(), mods);
  };

  function orderMods(mods) {
    // Honour "requires" by moving dependencies first; otherwise keep the user's order
    const byId = Object.fromEntries(mods.map(m => [m.id, m]));
    const out = [], seen = new Set();
    const visit = (m, depth) => {
      if (seen.has(m.id) || depth > 20) return;
      seen.add(m.id);
      for (const r of m.requires || []) if (byId[r]) visit(byId[r], depth + 1);
      out.push(m);
    };
    mods.forEach(m => visit(m, 0));
    return out;
  }

  // ---------- Validation ----------
  const idRe = /^[a-z0-9][a-z0-9_-]{0,47}$/;
  M.validateMod = function (m) {
    const errors = [], warnings = [];
    if (!m || typeof m !== 'object') return { errors: ['This file is not a mod.'], warnings };
    if (m.format !== T.MOD_FORMAT) errors.push(`"format" must be "${T.MOD_FORMAT}".`);
    if (!idRe.test(m.id || '')) errors.push('"id" must be lowercase letters, digits, - or _, and start with a letter or digit.');
    if (m.id === 'base') errors.push('"base" is reserved for the core rules.');
    if (!m.name) errors.push('"name" is missing.');
    if (m.content && typeof m.content !== 'object') errors.push('"content" must be an object.');
    if (errors.length) return { errors, warnings };
    m = T.Compat.mod(m);

    // Merge on top of the base rules (plus any required mods that are installed) and check the result
    const deps = (m.requires || []).map(id => M.mods.find(q => q.id === id)).filter(Boolean);
    for (const id of m.requires || []) if (!M.mods.some(q => q.id === id)) warnings.push(`Requires "${id}", which is not installed.`);
    const db = T.buildDB([...deps, m]);
    const c = m.content || {};
    for (const id of Object.keys(c.tribes || {})) {
      const full = db.tribes[id];
      if (!full) continue;
      if (!full.name) errors.push(`Tribe "${id}" needs a name.`);
      if (!/^#[0-9a-f]{3,8}$/i.test(full.color || '')) errors.push(`Tribe "${id}" needs a hex "color".`);
      if (full.startTech && !db.techs[full.startTech]) errors.push(`Tribe "${id}" starts with unknown tech "${full.startTech}".`);
      if (full.startUnit && !db.units[full.startUnit]) errors.push(`Tribe "${id}" starts with unknown unit "${full.startUnit}".`);
      if (!full.climate || !full.climate.ground) warnings.push(`Tribe "${id}" has no climate.ground colour, so a default is used.`);
      if (!full.cities || !full.cities.length) warnings.push(`Tribe "${id}" has no city names.`);
      const gr = full.perks && full.perks.growth;
      if (gr && !Object.values(db.actions).some(x => x.pop && x.need && x.need.resource === gr)) warnings.push(`Tribe "${id}" grows from "${gr}", which no action harvests for population, so a default is used.`);
    }
    for (const [id, u] of Object.entries(db.units)) {
      if (!(c.units || {})[id]) continue;
      for (const f of ['hp', 'atk', 'def', 'mv', 'rng', 'cost']) if (typeof u[f] !== 'number') errors.push(`Unit "${id}" needs a number for "${f}".`);
      if (u.tech && !db.techs[u.tech]) errors.push(`Unit "${id}" needs unknown tech "${u.tech}".`);
      for (const s of u.skills || []) if (!db.skills[s]) warnings.push(`Unit "${id}" has skill "${s}", which has no built-in behaviour.`);
    }
    for (const id of Object.keys(c.techs || {})) {
      const full = db.techs[id];
      if (full && typeof full.tier !== 'number') errors.push(`Tech "${id}" needs a numeric "tier".`);
      if (full && full.requires && !db.techs[full.requires]) errors.push(`Tech "${id}" requires unknown tech "${full.requires}".`);
    }
    for (const id of Object.keys(c.actions || {})) {
      const a = db.actions[id];
      if (a && a.tech && !db.techs[a.tech]) errors.push(`Action "${id}" needs unknown tech "${a.tech}".`);
      if (a && a.building && !db.buildings[a.building]) errors.push(`Action "${id}" builds unknown building "${a.building}".`);
    }
    const WORDS = ['.', 'road', 'city', 'anytemple'];
    for (const id of Object.keys(c.mosaics || {})) {
      const q = db.mosaics[id];
      if (!q) continue;
      if (!q.name) errors.push(`Mosaic "${id}" needs a name.`);
      if (!Array.isArray(q.grids) || !q.grids.length || !q.grids.every(Array.isArray)) { errors.push(`Mosaic "${id}" needs "grids": a list of drawings, each a list of rows.`); continue; }
      for (const w of new Set(q.grids.flat().join(' ').trim().split(/\s+/))) if (!WORDS.includes(w) && !db.buildings[w] && !db.terrains[w]) errors.push(`Mosaic "${id}" uses "${w}", which is not a building or terrain.`);
      for (const tr of [].concat(q.tribe || [])) if (!db.tribes[tr]) errors.push(`Mosaic "${id}" belongs to unknown tribe "${tr}".`);
      if (q.effect && q.effect.unit && !db.units[q.effect.unit]) errors.push(`Mosaic "${id}" gives unknown unit "${q.effect.unit}".`);
    }
    if (c.seasons !== undefined) {
      if (!Array.isArray(c.seasons)) errors.push('"seasons" must be a list.');
      else c.seasons.forEach((q, i) => { if (!q || !q.id || !q.name || !Number.isInteger(q.turns) || q.turns < 1) errors.push(`Season ${i + 1} needs an id, a name and a whole number of turns.`); });
    }
    for (const [sec, ids] of Object.entries(m.remove || {})) {
      if (!Array.isArray(ids)) errors.push(`"remove.${sec}" must be a list of ids.`);
      if (sec === 'terrains') for (const id of ids) if (['field', 'forest', 'mountain', 'shallow', 'ocean'].includes(id)) errors.push(`The core terrain "${id}" cannot be removed.`);
    }
    for (const [id, L] of Object.entries(c.layouts || {})) {
      const err = T.layoutError(L);
      if (err) errors.push(`Map "${id}": ${err}`);
    }
    if (!db.units.warrior) errors.push('The "warrior" unit cannot be removed: the game needs a basic unit.');
    if (!Object.keys(db.tribes).length) errors.push('At least one tribe must remain.');
    return { errors, warnings };
  };

  M.validatePack = function (p) {
    const errors = [], warnings = [];
    if (!p || typeof p !== 'object') return { errors: ['This file is not a texture pack.'], warnings };
    if (p.format !== T.PACK_FORMAT) errors.push(`"format" must be "${T.PACK_FORMAT}".`);
    if (!idRe.test(p.id || '')) errors.push('"id" must be lowercase letters, digits, - or _.');
    if (!p.name) errors.push('"name" is missing.');
    let good = 0;
    for (const [k, v] of Object.entries(p.textures || {})) {
      const src = typeof v === 'string' ? v : v && v.src;
      if (typeof src === 'string' && /^data:image\/(png|jpeg|webp|gif|svg\+xml)[;,]/.test(src)) good++;
      else warnings.push(`Texture "${k}" is not an image and will be skipped.`);
    }
    if (!good && !p.palette) warnings.push('This pack has no textures or palette, so it changes nothing.');
    return { errors, warnings };
  };

  // ---------- Zip reader (stored and deflate entries) ----------
  async function inflate(bytes) {
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  M.readZip = async function (buf) {
    const b = new Uint8Array(buf), dv = new DataView(buf);
    let eocd = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('This zip file is damaged.');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const out = {};
    const dec = new TextDecoder();
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const name = dec.decode(b.subarray(p + 46, p + 46 + nlen));
      const lnlen = dv.getUint16(lo + 26, true), lxlen = dv.getUint16(lo + 28, true);
      const data = b.subarray(lo + 30 + lnlen + lxlen, lo + 30 + lnlen + lxlen + csize);
      if (!name.endsWith('/')) out[name] = method === 0 ? data : await inflate(data);
      p += 46 + nlen + xlen + clen;
    }
    return out;
  };

  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' };
  function bytesToDataUrl(bytes, ext) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return `data:${MIME[ext]};base64,${btoa(s)}`;
  }

  // A zip holds manifest.json (or mod.json / pack.json) plus images in any folder.
  // An image's key is its path with dots for slashes, without the folder "textures/":
  // textures/unit/warrior.png becomes unit.warrior
  async function zipToObject(buf) {
    const files = await M.readZip(buf);
    const names = Object.keys(files);
    const manifestName = names.find(n => /(^|\/)(manifest|mod|pack)\.json$/i.test(n));
    if (!manifestName) throw new Error('The zip needs a manifest.json file.');
    const obj = JSON.parse(new TextDecoder().decode(files[manifestName]));
    const base = manifestName.includes('/') ? manifestName.slice(0, manifestName.lastIndexOf('/') + 1) : '';
    obj.textures = obj.textures || {};
    for (const n of names) {
      const m = n.match(/\.([a-z]+)$/i);
      if (!m || !MIME[m[1].toLowerCase()]) continue;
      let key = n.startsWith(base) ? n.slice(base.length) : n;
      key = key.replace(/^textures\//, '').replace(/\.[a-z]+$/i, '').replace(/\//g, '.');
      const src = bytesToDataUrl(files[n], m[1].toLowerCase());
      const prior = obj.textures[key];
      obj.textures[key] = prior && typeof prior === 'object' ? { ...prior, src } : src;
    }
    // Lets a manifest refer to an image by file name
    for (const [k, v] of Object.entries(obj.textures)) {
      const src = typeof v === 'string' ? v : v && v.src;
      if (typeof src === 'string' && !src.startsWith('data:') && files[base + src]) {
        const e = src.split('.').pop().toLowerCase();
        const url = bytesToDataUrl(files[base + src], e);
        obj.textures[k] = typeof v === 'string' ? url : { ...v, src: url };
      }
    }
    return obj;
  }

  // Works out what a dropped file or pasted text is, then installs it
  M.importBlob = async function (buf, name) {
    const u8 = new Uint8Array(buf);
    let obj;
    if (u8[0] === 0x50 && u8[1] === 0x4b) obj = await zipToObject(buf);
    else {
      try { obj = JSON.parse(new TextDecoder().decode(u8)); }
      catch (e) { throw new Error(`${name || 'That file'} is not valid JSON or a zip file.`); }
    }
    return M.importObject(obj);
  };

  M.importObject = async function (obj) {
    if (obj && obj.format === T.SAVE_FORMAT) throw new Error('This is a saved game. Open it from Load game.');
    if (obj && obj.format === T.PACK_FORMAT) return M.installPack(obj);
    if (obj && obj.format === T.MOD_FORMAT) return M.installMod(obj);
    throw new Error(`The "format" field must be "${T.MOD_FORMAT}" or "${T.PACK_FORMAT}".`);
  };

  M.installMod = async function (m, enabled) {
    const v = M.validateMod(m);
    if (v.errors.length) return { ok: false, kind: 'mod', ...v };
    m = { ...T.Compat.mod(m), api: 2 };
    const i = M.mods.findIndex(q => q.id === m.id);
    const rec = { ...m, enabled: enabled !== false };
    if (i >= 0) M.mods[i] = rec; else M.mods.push(rec);
    await M.persist();
    return { ok: true, kind: 'mod', mod: rec, ...v };
  };
  M.installPack = async function (p, enabled) {
    const v = M.validatePack(p);
    if (v.errors.length) return { ok: false, kind: 'pack', ...v };
    const i = M.packs.findIndex(q => q.id === p.id);
    const rec = { ...p, enabled: enabled !== false };
    if (i >= 0) M.packs[i] = rec; else M.packs.push(rec);
    await M.persist();
    return { ok: true, kind: 'pack', pack: rec, ...v };
  };

  // A stable fingerprint, to confirm that two devices run the same rules
  M.fingerprint = function (mods) {
    const s = JSON.stringify((mods || []).map(m => [m.id, m.version, m.content, m.remove]));
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(36);
  };

  // ---------- Built-in samples ----------
  M.SAMPLE_MOD = {
    format: T.MOD_FORMAT, api: 2, id: 'emberwild', name: 'Emberwild', version: '1.0.0', author: 'Tessarch samples',
    description: 'Adds two tribes, a new unit, a new tech and a new terrain. A good file to copy when making your own.',
    content: {
      terrains: { ashfield: { name: 'Ash field', land: true, color: '#7a6a62', gen: { on: 'field', chance: 0.08 } } },
      techs: { pyromancy: { name: 'Pyromancy', tier: 3, requires: 'archery', desc: 'Train flame throwers.' } },
      units: {
        flamer: { name: 'Flame thrower', tech: 'pyromancy', hp: 10, atk: 3, def: 1, mv: 1, rng: 2, cost: 6, skills: ['charge', 'blast'], art: { weapon: 'staff', polys: [{ c: '#ff8a2a', p: [8, -38, 13, -38, 10.5, -48] }] } },
      },
      tribes: {
        cindermaw: {
          name: 'Cindermaw', color: '#ff6a1f', color2: '#3d1608', skin: '#c88e68',
          desc: 'Volcano cultists who start with archery. Fire is their answer to everything.',
          startTech: 'archery', startUnit: 'warrior', perks: { startStars: 1, freeTechs: ['hunting'] },
          climate: { ground: '#8c6f5a', forest: '#b5502a', trunk: '#332019', mountain: '#4a3a38', snow: '#ff9a3c', mods: { mountain: 1.5, crop: 0.5 } },
          art: { hat: 'horned', tree: 'dead', house: 'tower' },
          cities: ['Cindermaw', 'Pyrrha', 'Soot', 'Kiln', 'Brimstone', 'Calder', 'Tinder', 'Ignis'],
        },
        bloomkin: {
          name: 'Bloomkin', color: '#e85c9c', color2: '#5c1a44', skin: '#b7d48c',
          desc: 'Moss people whose roots run deep. They gain a free warrior at the start, and defend forests well.',
          startTech: 'cultivation', startUnit: 'warrior', perks: { startUnits: ['warrior'], freeTechs: ['archery'] },
          climate: { ground: '#9fce7e', forest: '#e07fb4', trunk: '#50704a', mountain: '#7e9a78', snow: '#ffe1f0', mods: { forest: 1.6, fruit: 1.5 } },
          // A tribe can draw its own headwear from flat polygons
          art: { tree: 'blossom', house: 'dome', headPolys: [
            { c: 'primary', p: [-6, -33, 0, -44, 6, -33] },
            { c: 'secondary', p: [-9, -36, -2, -40, -3, -33] },
            { c: 'secondary', p: [9, -36, 2, -40, 3, -33] },
          ] },
          cities: ['Bloomhollow', 'Petalis', 'Fernwick', 'Moss Hill', 'Rootsby', 'Thistledown', 'Clover', 'Sorrel'],
        },
      },
    },
  };

  M.SAMPLE_PACK = {
    format: T.PACK_FORMAT, id: 'nightfall', name: 'Nightfall', version: '1.0.0', author: 'Tessarch samples',
    description: 'A moonlit palette, plus hand-drawn SVG replacements for fish and ruins.',
    palette: { shallow: '#2f6f8f', ocean: '#163a5c', cloud: '#37465e', cloudShade: '#222d40', bg: '#0b1524', road: '#8a7c62' },
    textures: {
      'resource.fish': { src: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><polygon points="20,50 52,30 78,48 52,66" fill="#ffd27a"/><polygon points="20,50 4,34 8,66" fill="#ffb24d"/><circle cx="62" cy="44" r="3" fill="#222"/></svg>'), w: 56, ay: 14 },
      ruin: { src: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><polygon points="24,88 24,30 38,24 38,88" fill="#8fa8c4"/><polygon points="60,88 60,14 74,8 74,88" fill="#b9d0e8"/><polygon points="18,30 44,18 80,8 80,14 44,26 18,38" fill="#dbe9f6"/><circle cx="48" cy="48" r="6" fill="#ffe28a"/></svg>'), w: 62, ay: 18 },
    },
  };
})();
