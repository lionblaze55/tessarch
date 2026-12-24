// Keeps mods and saves from version 1.0 working. Version 1.1 renamed a set of ids; a mod
// without "api": 2, and any save, is translated here on the way in. This file is the only
// place that knows the old names. To retire 1.0 support, delete it and its two call sites.
(function () {
  const T = globalThis.T;
  const C = T.Compat = {
    skills: { dash: 'charge', escape: 'withdraw', persist: 'rampage', fortify: 'garrison', stiff: 'unwieldy', hide: 'stealth', creep: 'pathfinder', sneak: 'slip', scout: 'farsight', heal: 'mend', convert: 'sway', splash: 'blast', carry: 'transport', float: 'seaborne' },
    techs: { philosophy: 'scholarship', freespirit: 'devotion', spiritualism: 'druidry', meditation: 'pilgrimage', whaling: 'harpooning', aquatics: 'tidecraft', chivalry: 'heraldry', mathematics: 'engineering', diplomacy: 'subterfuge', strategy: 'shieldwall' },
    tasks: { explorer: 'cartographer', genius: 'sage', wealth: 'treasurer', network: 'roadmaster', pacifism: 'peacekeeper', killer: 'warlord' },
    maps: { drylands: 'heartland', lakes: 'lakeland', pangea: 'supercontinent', archipelago: 'islands', waterworld: 'opensea' },
    modes: { domination: 'conquest', perfection: 'renown' },
    rules: { perfectionTurns: 'renownTurns', philosophyDiscount: 'scholarshipDiscount', fortifyBonus: 'garrisonBonus' },
  };
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const one = (map, v) => (typeof v === 'string' && own(map, v) ? map[v] : v);
  const list = (map, v) => (Array.isArray(v) ? v.map(x => one(map, x)) : one(map, v));
  function keys(map, obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
    const out = {};
    for (const k of Object.keys(obj)) out[own(map, k) ? map[k] : k] = obj[k];
    return out;
  }
  function unit(u) {
    if (!u || typeof u !== 'object') return u;
    const o = { ...u };
    if (o.skills) o.skills = list(C.skills, o.skills);
    if (o.tech) o.tech = one(C.techs, o.tech);
    if (Array.isArray(o.upgrades)) o.upgrades = o.upgrades.map(q => (q && q.tech ? { ...q, tech: one(C.techs, q.tech) } : q));
    return o;
  }
  const each = (obj, f) => { const out = {}; for (const k of Object.keys(obj || {})) out[k] = f(obj[k]); return out; };

  /* Returns a 1.0 mod rewritten with today's ids. Mods that declare "api": 2 pass through. */
  C.mod = function (m) {
    if (!m || typeof m !== 'object' || m.api >= 2 || m.id === 'base') return m;
    const c = { ...(m.content || {}) };
    if (c.rules) c.rules = keys(C.rules, c.rules);
    if (c.skills) c.skills = keys(C.skills, c.skills);
    if (c.tasks) c.tasks = keys(C.tasks, c.tasks);
    if (c.maps) c.maps = keys(C.maps, c.maps);
    if (c.techs) c.techs = each(keys(C.techs, c.techs), t => (t && t.requires ? { ...t, requires: list(C.techs, t.requires) } : t));
    if (c.units) c.units = each(c.units, unit);
    if (c.actions) c.actions = each(c.actions, a => (a && a.tech ? { ...a, tech: one(C.techs, a.tech) } : a));
    if (c.terrains) c.terrains = each(c.terrains, t => (t ? { ...t, ...(t.needTech ? { needTech: one(C.techs, t.needTech) } : {}), ...(t.defTech ? { defTech: one(C.techs, t.defTech) } : {}) } : t));
    if (c.tribes) c.tribes = each(c.tribes, t => {
      if (!t || typeof t !== 'object') return t;
      const o = { ...t };
      if (o.startTech) o.startTech = one(C.techs, o.startTech);
      if (o.perks) {
        o.perks = { ...o.perks };
        if (o.perks.freeTechs) o.perks.freeTechs = list(C.techs, o.perks.freeTechs);
        if (o.perks.unitOverrides) o.perks.unitOverrides = each(o.perks.unitOverrides, unit);
      }
      return o;
    });
    const out = { ...m, content: c };
    if (m.remove) {
      out.remove = { ...m.remove };
      for (const [sec, map] of [['skills', C.skills], ['techs', C.techs], ['tasks', C.tasks], ['maps', C.maps]]) {
        if (Array.isArray(out.remove[sec])) out.remove[sec] = list(map, out.remove[sec]);
      }
    }
    return out;
  };

  /* Brings a saved game up to date, in place. Safe to run on a current save. */
  C.save = function (o) {
    const S = o && o.state;
    if (!S || !Array.isArray(S.players)) return o;
    for (const p of S.players) {
      if (p.techs) p.techs = keys(C.techs, p.techs);
      if (p.tasks) p.tasks = keys(C.tasks, p.tasks);
    }
    // Before 1.3.1 a capital did not record whose it was. Capitals are founded in player order.
    const caps = Object.values(S.cities || {}).filter(c => c.cap);
    if (caps.some(c => c.capOf === undefined)) {
      const byAge = caps.sort((a, b) => +a.id.slice(1) - +b.id.slice(1));
      if (byAge.length === S.players.length) byAge.forEach((c, i) => { c.capOf = i; });
      else for (const c of byAge) c.capOf = byAge.some(q => q.capOf === c.o) ? -1 : c.o; // a resigned tribe took its capital with it
    }
    S.mode = one(C.modes, S.mode);
    S.mapType = one(C.maps, S.mapType);
    if (S.over && S.over.reason) S.over.reason = one(C.modes, S.over.reason);
    return o;
  };
})();
