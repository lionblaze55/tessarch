// Computer players. T.aiNext() returns one action at a time so the interface can animate each.
(function () {
  const T = globalThis.T;
  const AGGR = { easy: 0.55, normal: 0.85, hard: 1.0, crazy: 1.15 };

  function value(S, u) { const d = T.unitDef(S, u.o, u.t); return d.cost + 1 + (u.vet ? 3 : 0); }

  function bestTarget(S, u, aggr) {
    let best = null, bs = 0.1;
    for (const v of T.targets(S, u)) {
      const d = T.unitDef(S, u.o, u.t);
      if (d.skills.includes('sway')) { const s = value(S, v) * 2; if (s > bs) { bs = s; best = v; } continue; }
      const f = T.forecast(S, u, v);
      if (f.dmg <= 0) continue;
      let s = (f.dmg / v.max) * value(S, v) * aggr;
      if (f.kills) s += value(S, v) + 2;
      s -= (f.ret / u.max) * value(S, u) * 0.8;
      const t = T.tile(S, v.x, v.y);
      if (t.city) s += 2;
      if (s > bs) { bs = s; best = v; }
    }
    return best;
  }

  // Goal tiles this unit should head for, with weights
  function goals(S, u) {
    const p = u.o, pl = S.players[p], out = [];
    const d = T.unitDef(S, u.o, u.t);
    for (const t of S.tiles) {
      if (!pl.explored[T.idx(S, t.x, t.y)]) continue;
      if (t.village) out.push({ x: t.x, y: t.y, w: 30 });
      else if (t.city && S.cities[t.city].o !== p) out.push({ x: t.x, y: t.y, w: 24 });
      else if (t.ruin) out.push({ x: t.x, y: t.y, w: 14 });
    }
    for (const v of Object.values(S.units)) {
      if (v.o !== p && T.unitVisible(S, p, v)) out.push({ x: v.x, y: v.y, w: 8, enemy: true });
    }
    // The frontier of the fog
    if (!out.length || d.mv >= 2 || T.hasSkill(S, u, 'farsight') || Object.keys(S.units).length < 6) {
      const n = S.size;
      for (let i = 0; i < 12; i++) {
        const x = (S.turn * 7 + i * 13 + u.x * 3) % n, y = (S.turn * 11 + i * 5 + u.y * 3) % n;
        if (!pl.explored[T.idx(S, x, y)]) out.push({ x, y, w: 5 });
      }
    }
    return out;
  }

  function moveScore(S, u, x, y, gs, cap) {
    let s = 0;
    const t = T.tile(S, x, y);
    for (const g of gs) {
      const d = T.dist(x, y, g.x, g.y);
      s = Math.max(s, g.w - d * 1.6);
    }
    if (t.village) s += 30;
    if (t.city && S.cities[t.city].o !== u.o) s += 28;
    if (t.ruin) s += 12;
    // Do not block your own city when it is not under threat
    if (t.city && S.cities[t.city].o === u.o) s -= 2;
    const terr = T.db.terrains[t.t];
    if (terr.defTech && T.hasTech(S, u.o, terr.defTech)) s += 1;
    if (cap) s -= T.dist(x, y, cap.x, cap.y) * 0.02;
    const host = t.o && S.cities[t.o] ? S.cities[t.o].o : null, perks = T.tribeOf(S, u.o).perks || {};
    if (host !== null && host !== u.o) {
      if (t.b && t.b !== 'monument') s += 2; // something to wreck
      if ((T.perk(S, host, 'snare') || []).includes(t.t)) s -= 5;
    }
    if ((perks.hideIn || []).includes(t.t)) s += 2.5;
    // Thin ice: nobody wants to be out there when it melts
    if (terr.water && !t.road && !perks.freeze && t.b !== 'port' && !T.unitDef(S, u.o, u.t).naval) { const q = T.season(S); s -= q && q.effect.freeze && q.left > 2 ? 1 : 12; }
    return s;
  }

  // Has this tribe run out of things to do on its own land? Then it should look across the water.
  function landlocked(S, p) {
    const walks = T.perk(S, p, 'freeze');
    const pl = S.players[p], seen = new Set(), queue = T.citiesOf(S, p).map(c => [c.x, c.y]);
    for (const [x, y] of queue) seen.add(T.idx(S, x, y));
    let frontier = false;
    while (queue.length) {
      const [x, y] = queue.pop();
      for (const [a, b] of T.neighbors(S, x, y)) {
        const i = T.idx(S, a, b), t = S.tiles[i], terr = T.db.terrains[t.t];
        if (seen.has(i)) continue;
        if (!pl.explored[i]) { frontier = true; continue; }
        if (!terr.land && !t.road && !walks) continue;
        if (t.village || t.ruin || (t.city && S.cities[t.city].o !== p)) return false;
        seen.add(i); queue.push([a, b]);
      }
    }
    return !frontier || S.turn >= 8;
  }

  // The first leg of a trip that may cross water: walk to a port of ours, sail, land, walk on.
  // Returns the tile to move to now, or null when nothing worth the trip can be reached.
  function voyage(S, u, reach) {
    const p = u.o, pl = S.players[p], naval = !!T.unitDef(S, p, u.t).naval;
    const walks = T.perk(S, p, 'freeze'), sea = T.perk(S, p, 'floatCities');
    const settled = sea && pl.stars >= sea.cost ? S.tiles.filter(t => t.city || t.village) : null;
    const start = [u.x, u.y, naval ? 1 : 0]; // stage: 0 before boarding, 1 at sea, 2 landed again
    const key = (x, y, s) => T.idx(S, x, y) * 3 + s;
    const from = new Map([[key(...start), null]]), queue = [[...start, 0]];
    let best = null, bw = 0;
    for (let q = 0; q < queue.length; q++) {
      const [x, y, s, d] = queue[q];
      const t = T.tile(S, x, y);
      let w = 0;
      if (d) {
        if (t.village) w = 30; else if (t.city && S.cities[t.city].o !== p) w = 26; else if (t.ruin) w = 16;
        else if (s === 1 && settled && T.db.terrains[t.t].freezes && !t.b && !t.o && !settled.some(q2 => T.dist(x, y, q2.x, q2.y) < T.db.rules.citySpacing)) w = 24;
        else if (s === 1 && T.neighbors(S, x, y).some(([a, b]) => !pl.explored[T.idx(S, a, b)])) w = 12;
      }
      if (w && w - d * 0.5 > bw) { bw = w - d * 0.5; best = [x, y, s]; }
      for (const [a, b] of T.neighbors(S, x, y)) {
        const nt = T.tile(S, a, b), terr = T.db.terrains[nt.t];
        if (!pl.explored[T.idx(S, a, b)]) continue;
        let ns;
        if (terr.water && s !== 1 && (walks || T.frozen(S, nt))) ns = s;
        else if (terr.water) {
          if (s === 2 || (terr.needTech && !pl.techs[terr.needTech])) continue;
          if (s === 0 && !(nt.b === 'port' && nt.o && S.cities[nt.o] && S.cities[nt.o].o === p)) continue;
          ns = 1;
        } else {
          if (terr.needTech && !pl.techs[terr.needTech]) continue;
          ns = s === 1 ? 2 : s;
        }
        const k = key(a, b, ns);
        if (from.has(k)) continue;
        from.set(k, [x, y, s]); queue.push([a, b, ns, d + 1]);
      }
    }
    // Walk the route back from its end; the last tile that can be reached this turn is the move
    for (let n = best; n; n = from.get(key(...n))) if (reach[n[0] + ',' + n[1]]) return reach[n[0] + ',' + n[1]];
    return null;
  }

  // How much a mosaic is worth to a city, in tesserae more or less
  function mosaicWorth(S, c, id) {
    const e = T.db.mosaics[id].effect || {}, first = !(c.earned || {})[id];
    return (e.income || 0) * 2.4 + (e.walls && !T.walled(S, c) ? 1.6 : 0) + (e.veteran ? 3 : 0) + (e.heal ? 0.6 : 0) + (e.park || 0) * (S.mode === 'renown' ? 3 : 0.4)
      + (first ? (e.pop || 0) * 0.8 + (e.stars || 0) * 0.7 + (e.unit ? 7 : 0) : 0);
  }

  function aiEconomy(S, p, memo) {
    const pl = S.players[p];
    const cities = T.citiesOf(S, p);
    const units = T.unitsOf(S, p);
    const d = pl.difficulty;

    // Tile improvements, best population for the money first
    let best = null, bv = 0;
    for (const t of S.tiles) {
      if (!t.o || !S.cities[t.o] || S.cities[t.o].o !== p) continue;
      for (const { id, def, block } of T.tileActions(S, p, t.x, t.y)) {
        if (block || def.need.hasBuilding) continue;
        let v = 0;
        const pop = def.pop || 0;
        if (pop) v = pop / Math.max(1, def.cost || 1);
        if (def.building && T.db.buildings[def.building].popAdj) {
          const adj = T.db.buildings[def.building].popAdj;
          const n = T.neighbors(S, t.x, t.y).filter(([x, y]) => T.tile(S, x, y).b === adj).length;
          v = n / Math.max(1, def.cost);
        }
        if (def.building === 'port') v = memo.sea && !memo.port ? 6 : cities.length < 3 && !memo.port ? 0.5 : 0.08;
        if (def.building === 'monument') v = 5;
        // Harvests are worth more in their season, so hold on if it is nearly here
        if (def.resource === null && !def.building && pop) {
          const q = T.season(S);
          if (q && q.effect.harvest) v *= q.effect.harvest; else if (q && (q.next.effect || {}).harvest && q.left === 1) v *= 0.3;
        }
        if (def.building && T.db.buildings[def.building].temple) v = pl.stars > 40 ? 0.1 : 0;
        if (id === 'clear') v = 0;
        if (v > bv) { bv = v; best = { k: 'act', p, x: t.x, y: t.y, id }; }
      }
    }
    // Mosaics: the next piece of the pattern that pays best
    memo.plans = memo.plans || {};
    const plans = cities.flatMap(c => (memo.plans[c.id] = memo.plans[c.id] || T.mosaicPlans(S, c, 1).map(q => ({ ...q, c }))));
    const wantedTech = {};
    for (const q of plans) {
      const worth = mosaicWorth(S, q.c, q.id), v = worth / (q.cost + q.techs.length * 9 + 2);
      if (q.techs.length === 1) wantedTech[q.techs[0]] = Math.max(wantedTech[q.techs[0]] || 0, worth * 0.8);
      if (q.techs.length || v <= bv) continue;
      const step = q.steps.find(w => !T.actionBlock(S, p, w.x, w.y, w.id));
      if (step) { bv = v; best = { k: 'act', p, x: step.x, y: step.y, id: step.id }; }
    }
    const reserve = units.length < cities.length * 2 ? 3 : 0;
    if (best && (T.actionDef(S, p, best.id).cost || 0) <= pl.stars - reserve) {
      delete memo.plans[T.tile(S, best.x, best.y).o];
      if (T.db.actions[best.id].building === 'port') memo.port = true;
      return best;
    }

    // Research: favour what unlocks resources you already own
    const wanted = { ...wantedTech };
    for (const t of S.tiles) {
      if (!t.o || !S.cities[t.o] || S.cities[t.o].o !== p) continue;
      for (const def of Object.values(T.db.actions)) {
        if (def.tech && !pl.techs[def.tech] && def.need && def.need.resource && t.r === def.need.resource) wanted[def.tech] = (wanted[def.tech] || 0) + 2;
      }
      if (T.db.terrains[t.t].water) wanted.fishing = (wanted.fishing || 0) + 0.4;
      if (t.t === 'mountain') wanted.climbing = (wanted.climbing || 0) + 0.4;
    }
    const waterShare = S.tiles.filter(t => T.db.terrains[t.t].water).length / S.tiles.length;
    if (waterShare > 0.45) { wanted.fishing = (wanted.fishing || 0) + 6; wanted.sailing = (wanted.sailing || 0) + 3; }
    if (memo.sea) { wanted.fishing = (wanted.fishing || 0) + 14; wanted.sailing = (wanted.sailing || 0) + 12; wanted.navigation = (wanted.navigation || 0) + 4; }
    wanted.riding = (wanted.riding || 0) + 1.2; wanted.archery = (wanted.archery || 0) + 1; wanted.smithing = (wanted.smithing || 0) + 1.5; wanted.mining = (wanted.mining || 0) + 0.8;
    wanted.heraldry = (wanted.heraldry || 0) + 1; wanted.engineering = (wanted.engineering || 0) + 1;
    // Borrow what is wanted most from whoever knows it
    if (!T.copyWait(S, p)) {
      const free = T.copyable(S, p).sort((a, b) => ((wanted[b] || 0) + T.db.techs[b].tier) - ((wanted[a] || 0) + T.db.techs[a].tier));
      if (free.length) return { k: 'copy', p, id: free[0] };
    }
    let tb = null, tv = 0;
    for (const id of T.db.techIds) {
      if (!T.canResearch(S, p, id)) continue;
      const cost = T.techCost(S, p, id);
      if (cost > pl.stars) continue;
      let v = (wanted[id] || 0.15) / cost;
      // Parents of wanted techs inherit a little interest
      for (const c of T.db.techIds) if (T.db.techs[c].requires === id && wanted[c]) v += wanted[c] * 0.4 / cost;
      if (v > tv) { tv = v; tb = id; }
    }
    const army = units.length, wantArmy = Math.max(2, cities.length * (d === 'easy' ? 1.2 : 2) * (T.perk(S, p, 'bounty') ? 1.3 : 1));
    if (tb && (army >= wantArmy * 0.6 || pl.stars > 12) && (tv > 0.03 || pl.stars > 40)) return { k: 'tech', p, id: tb };

    // Training
    const train = T.trainable(S, p).map(id => [id, T.unitDef(S, p, id)]);
    if (army < wantArmy + Math.floor(S.turn / 4)) {
      const opts = train.filter(([, q]) => q.cost <= pl.stars).sort((a, b) => (b[1].atk + b[1].def + b[1].mv) / Math.sqrt(b[1].cost + 1) - (a[1].atk + a[1].def + a[1].mv) / Math.sqrt(a[1].cost + 1));
      for (const c of cities) {
        for (const [id] of opts) if (!T.trainBlock(S, c, id)) return { k: 'train', p, c: c.id, t: id };
      }
    }
    return null;
  }

  T.aiNext = function (S, p, memo) {
    const pl = S.players[p];
    memo.done = memo.done || {};
    memo.moves = memo.moves || 0;
    const aggr = (AGGR[pl.difficulty] || 0.85) * (T.perk(S, p, 'bounty') ? 1.3 : 1);
    if (++memo.moves > 600) return { k: 'end', p };

    // City rewards
    for (const c of T.citiesOf(S, p)) {
      if (c.pending.length) {
        const r = T.rewardFor(c.pending[0]);
        if (r) {
          let id = r.options[0].id;
          if (r.options.some(o => o.id === 'walls') && !T.isCapitalOf(S, c)) id = 'treasury';
          if (r.options.some(o => o.id === 'colossus') && pl.difficulty !== 'easy') id = 'colossus';
          return { k: 'reward', p, c: c.id, id };
        }
      }
    }

    if (memo.sea === undefined) {
      memo.sea = landlocked(S, p);
      memo.port = S.tiles.some(t => t.b === 'port' && t.o && S.cities[t.o] && S.cities[t.o].o === p);
      memo.home = T.citiesOf(S, p).length; // this many units stay behind
    }
    // Nomads pack up a city that is about to be lost
    if (T.perk(S, p, 'nomad')) {
      for (const c of T.citiesOf(S, p)) {
        if (T.packBlock(S, c) || (c.moved !== undefined && S.turn - c.moved < 8)) continue;
        const near = r2 => T.neighbors(S, c.x, c.y, r2).map(([x, y]) => T.unitAt(S, x, y)).filter(Boolean);
        if (near(2).some(q => q.o !== p && T.unitVisible(S, p, q) && T.unitDef(S, q.o, q.t).atk > 0) && !near(1).some(q => q.o === p)) return { k: 'pack', p, c: c.id };
      }
    }
    const cap = T.citiesOf(S, p)[0];
    const us = T.unitsOf(S, p).sort((a, b) => a.id.localeCompare(b.id));
    for (const u of us) {
      if (memo.done[u.id]) continue;
      const d = T.unitDef(S, p, u.t);
      if (!u.vet && u.kills >= T.db.rules.vetKills) return { k: 'promote', p, u: u.id };
      if (T.canCapture(S, u)) return { k: 'capture', p, u: u.id };
      const t = T.tile(S, u.x, u.y);
      if (t.ruin && !u.attacked) return { k: 'ruin', p, u: u.id };
      if (t.r === 'whale' && pl.techs.harpooning && !u.attacked) { const b = T.actionBlock(S, p, u.x, u.y, 'whale'); if (!b) return { k: 'act', p, x: u.x, y: u.y, id: 'whale' }; }

      // A place for a new city: caravans take the first good one, ships when there is money to spare
      if ((u.city || (d.naval && T.unitDef(S, p, u.cargo || 'warrior').cost <= 3 && pl.stars >= ((T.perk(S, p, 'floatCities') || {}).cost || 0) + 2)) && !T.foundBlock(S, u)) return { k: 'found', p, u: u.id };
      // Upgrades at a port
      if (d.upgrades && t.b === 'port') {
        for (const up of d.upgrades) {
          if ((!up.tech || pl.techs[up.tech]) && pl.stars >= up.cost + 2) return { k: 'upgrade', p, u: u.id, to: up.to };
        }
      }
      // Heal friends
      if (d.skills.includes('mend') && !u.attacked) {
        const n = T.neighbors(S, u.x, u.y).filter(([x, y]) => { const q = T.unitAt(S, x, y); return q && q.o === p && q.hp < q.max; }).length;
        if (n >= 1) return { k: 'healothers', p, u: u.id };
      }
      const tgt = bestTarget(S, u, aggr);
      if (tgt) return { k: 'attack', p, u: u.id, v: tgt.id };

      if (T.canPillage(S, u)) return { k: 'pillage', p, u: u.id };

      // Damaged and safe: rest
      if (!u.moved && !u.attacked && u.hp <= u.max * 0.45 && !T.neighbors(S, u.x, u.y).some(([x, y]) => { const q = T.unitAt(S, x, y); return q && q.o !== p; })) {
        memo.done[u.id] = true;
        return { k: 'recover', p, u: u.id };
      }

      const reach = T.reach(S, u);
      const keys = Object.keys(reach);
      if (keys.length && !u.attacked && (d.naval || (memo.sea && us.length > memo.home))) {
        const n = voyage(S, u, reach);
        if (n) return { k: 'move', p, u: u.id, x: n.x, y: n.y };
      }
      if (keys.length) {
        const gs = goals(S, u);
        let bv = moveScore(S, u, u.x, u.y, gs, cap), bk = null;
        for (const k of keys) {
          const n = reach[k];
          // Do not walk onto a port unless the sea is the way forward
          const nt = T.tile(S, n.x, n.y);
          let v = moveScore(S, u, n.x, n.y, gs, cap) + T.rnd({ rng: (u.x * 31 + n.y * 17 + S.turn) | 0 }) * 0.4;
          if (!d.naval && nt.b === 'port') {
            const landGoal = gs.some(g => g.w >= 20 && T.dist(u.x, u.y, g.x, g.y) <= 6);
            v += landGoal ? -8 : 6;
          }
          if (d.naval && T.db.terrains[nt.t].land) v += 4;
          if (v > bv + 0.01) { bv = v; bk = k; }
        }
        if (bk) { const n = reach[bk]; return { k: 'move', p, u: u.id, x: n.x, y: n.y }; }
      }
      memo.done[u.id] = true;
    }

    const eco = aiEconomy(S, p, memo);
    if (eco) return eco;
    return { k: 'end', p };
  };
})();
