// What a finished mosaic looks like on the map. The separate buildings turn into parts of one place:
// a shared floor joins the tiles, and one or more of them get a bigger, special version of themselves.
//
// LAND[id].tiles[word] draws over a tile of the pattern (word: a building, a terrain or "road") in place
// of its ordinary building. LAND[id].mid draws one building between the tiles, and LAND[id].floor is the
// colour of the shared floor. A pattern added by a mod gets the floor alone, or its own picture through
// the texture key "mosaic.<id>".
(function () {
  const T = globalThis.T, A = T.Art;
  const { poly, box, gem, pyramid, gable, shade, tree } = A;
  const WOOD = '#8f6a3e', DARK = '#5a4128', GOLD = '#ffcf4a', CREAM = '#efe6cf';

  // ---------- Parts ----------
  const pole = (g, x, y, h, col, w) => poly(g, col || DARK, x - (w || 1.2), y, x + (w || 1.2), y, x + (w || 1.2), y - h, x - (w || 1.2), y - h);
  const flag = (g, x, y, col, s) => { s = s || 1; poly(g, col, x, y, x + 13 * s, y + 4 * s, x, y + 8 * s); poly(g, shade(col, -0.25), x, y + 4 * s, x + 13 * s, y + 4 * s, x, y + 8 * s); };
  const lamp = (g, x, y) => { gem(g, x, y, 2.6, '#ffd97a'); };
  // Rows of a crop over a whole tile
  function rows(g, soil, crop) {
    g.save(); g.beginPath(); g.moveTo(-38, 0); g.lineTo(0, -22); g.lineTo(38, 0); g.lineTo(0, 22); g.closePath(); g.clip();
    poly(g, soil, -38, 0, 0, -22, 38, 0, 0, 22);
    for (let i = -3; i <= 3; i++) {
      const x = i * 9.4, y = i * 5.45;
      poly(g, i % 2 ? crop : shade(crop, 0.12), x - 17, y + 8, x + 15, y - 10.5, x + 18, y - 8.700, x - 14, y + 9.800);
    }
    g.restore();
  }
  // A striped awning on posts, open at the front
  function stall(g, x, y, col, s) {
    s = s || 1;
    for (const [a, b] of [[-12, 0], [12, 0], [0, 7]]) pole(g, x + a * s, y + b * s, 13 * s, DARK);
    box(g, x, y + 1 * s, 9 * s, 5 * s, '#b98b56');
    for (const [a, b, c] of [[-4, -4, '#d8484f'], [0, -2, '#e8c548'], [4, -4, '#7fb04e']]) gem(g, x + a * s, y + b * s, 2.4 * s, c);
    const tw = 15 * s, d = tw * 0.58, t = y - 13 * s;
    for (let k = 0; k < 4; k++) {
      const c = k % 2 ? CREAM : col, a = k / 4, b = (k + 1) / 4;
      poly(g, c, x - tw + tw * a, t + d * a, x - tw + tw * b, t + d * b, x, t - 9 * s);
      poly(g, shade(c, -0.22), x + tw * a, t + d - d * a, x + tw * b, t + d - d * b, x, t - 9 * s);
    }
  }
  function tent(g, x, y, col, s) {
    pyramid(g, x, y, 15 * s, 25 * s, col);
    poly(g, shade(col, 0.35), x - 15 * s, y, x - 10 * s, y + 2.900 * s, x, y - 25 * s);
    poly(g, '#2e241b', x - 7 * s, y + 4.600 * s, x - 2 * s, y + 7.500 * s, x - 2.500 * s, y - 7 * s);
    pole(g, x, y - 24 * s, 7 * s, DARK, 0.8);
  }
  const logs = (g, x, y, n) => { for (let i = 0; i < n; i++) { const a = x + (i % 3) * 5 - (i > 2 ? -2.500 : 0), b = y + (i % 3) * 2.900 - (i > 2 ? 4.500 : 0); poly(g, '#a57a48', a - 9, b + 4, a + 3, b - 3, a + 3, b - 8, a - 9, b - 1); poly(g, '#e0c293', a + 3, b - 3, a + 6, b - 1.500, a + 6, b - 6.500, a + 3, b - 8); } };

  // ---------- The landmarks ----------
  const LAND = {
    granary: {
      floor: '#c89b4a', tiles: { farm: g => rows(g, '#8b6537', '#e6c14c') },
      mid(g, col) { // a big barn with a round store beside it
        box(g, -7, 6, 17, 15, '#b5533c'); gable(g, -7, -9, 19, 15, col);
        poly(g, '#f4ead0', -17, 9, -11, 12.500, -11, 2, -17, -1.500);
        poly(g, '#e9dfc6', 9, 8, 15, 11, 21, 8, 21, -18, 15, -21, 9, -18); poly(g, '#c2b797', 15, 11, 21, 8, 21, -18, 15, -15);
        pyramid(g, 15, -17, 8, 11, GOLD);
      },
    },
    timberyard: {
      floor: '#b08a55', tiles: { lumberhut: () => {}, sawmill: () => {} },
      mid(g, col) {
        box(g, -4, 2, 22, 13, '#9c7746'); gable(g, -4, -11, 24, 15, col);
        g.fillStyle = '#dbe2e5'; g.beginPath(); g.arc(-15, 9, 8, 0, 7); g.fill(); g.fillStyle = '#7a8388'; g.beginPath(); g.arc(-15, 9, 2.400, 0, 7); g.fill();
        logs(g, 17, 16, 5);
        pole(g, 26, 8, 40, DARK, 1.500); poly(g, WOOD, 26, -32, 26, -29, 2, -22, 2, -24.500); pole(g, 4, -8, 15, '#d8cba8', 0.5);
      },
    },
    foundry: {
      floor: '#8d8078', tiles: {
        forge(g, col) {
          box(g, -2, 10, 23, 17, '#6c5f58'); box(g, -2, -7, 24.500, 3, col);
          for (const [x, y, h] of [[-9, -8, 28], [9, -8, 36]]) { box(g, x, y, 5.500, h, '#5a4e48'); box(g, x, y - h, 6.500, 3, '#c9573a'); poly(g, 'rgba(240,240,240,.6)', x - 4, y - h - 6, x + 3, y - h - 5, x + 9, y - h - 17, x - 1, y - h - 15); }
          poly(g, '#ef8c27', -18, 12, -7, 18.500, -7, 6, -18, -0.5); poly(g, '#ffe08a', -15, 12, -10, 15, -10, 8, -15, 5);
        },
      },
    },
    harbour: {
      floor: '#a8814f', tiles: {
        customs(g, col) { // a lighthouse
          box(g, -9, 12, 14, 9, '#d9c9a8'); gable(g, -9, 3, 15.500, 8, col);
          for (let k = 0; k < 4; k++) box(g, 8, 6 - k * 11, 8.500 - k * 0.9, 11, k % 2 ? col : CREAM);
          box(g, 8, -38, 7.500, 2, DARK); box(g, 8, -40, 4.500, 7, '#ffe79a'); pyramid(g, 8, -47, 7, 8, col);
        },
      },
    },
    pilgrims: {
      floor: '#d8cba8', tiles: {
        road(g, col) { // an arch over the road
          for (const x of [-15, 15]) { box(g, x, 6, 5, 28, '#e3dbc6'); box(g, x, -22, 6, 3, col); }
          poly(g, '#efe8d6', -20, -25, 20, -25, 20, -31, 0, -37, -20, -31); poly(g, shade(col, 0.1), -20, -31, 0, -37, 20, -31, 0, -42);
          for (const x of [-9, 9]) { poly(g, col, x - 3, -25, x + 3, -25, x + 3, -11, x, -8, x - 3, -11); }
          gem(g, 0, -42, 3, GOLD);
        },
      },
    },
    palisade: {
      floor: null, tiles: {
        lumberhut(g, col) { // a watchtower and a row of stakes
          for (let i = 0; i < 6; i++) { const x = -26 + i * 8, y = 6 + i * 2.600; poly(g, i % 2 ? WOOD : shade(WOOD, -0.15), x, y + 6, x + 6, y + 9, x + 6, y - 9, x + 3, y - 14, x, y - 11); }
          for (const [a, b] of [[-9, 0], [9, 0], [0, 6]]) pole(g, a, b, 28, DARK, 1.500);
          box(g, 0, -20, 12, 7, WOOD); for (const [a, b] of [[-10, -27], [10, -27]]) pole(g, a, b, 8, DARK, 1); pyramid(g, 0, -34, 14, 12, col);
        },
      },
    },
    market: { floor: '#dcc48f', tiles: { road(g, col) { stall(g, -13, -4, col, 0.92); stall(g, 15, 6, '#5aa9a3', 0.86); } } },
    terraces: {
      floor: '#a7bb52', tiles: {
        farm(g, col) { // three steps with crops, and fruit along the edge
          for (const [w, y, c] of [[31, 5, '#b98c4a'], [22, -2, '#c59a55'], [13, -9, '#d1a961']]) { box(g, 0, y, w, 7, c); poly(g, '#e6c14c', -w + 2, y - 7, 0, y - 7 + (w - 2) * 0.58, w - 2, y - 7, 0, y - 7 - (w - 2) * 0.58); }
          for (const [x, y] of [[-21, 3], [-12, 8], [0, 15], [12, 8], [21, 3]]) gem(g, x, y - 1, 2.800, '#d8484f');
          pyramid(g, 0, -17, 9, 9, col); for (const x of [-6, 6]) pole(g, x, -13, 7, CREAM, 0.9);
        },
      },
    },
    deepgate: {
      floor: '#8d97a3', tiles: {
        mine(g, col) { // a carved door as tall as the cliff
          box(g, 0, 14, 25, 9, '#8b929b'); box(g, 0, 3, 21, 30, '#77808b');
          poly(g, '#23282f', -15, 1, -4, 7.500, -4, -17, -9.500, -23, -15, -21); poly(g, GOLD, -15, 1, -13, 2.200, -13, -21, -9.500, -21, -6, -18, -6, 6.300, -4, 7.500, -4, -17, -9.500, -23, -15, -21);
          box(g, 0, -27, 23, 4, col); pyramid(g, 0, -31, 17, 12, '#9aa3ad'); lamp(g, -18, -6); lamp(g, 2, 8);
        },
      },
    },
    seamarket: {
      floor: '#b98f58', tiles: {
        port(g, col) { // a pier full of awnings, with a boat alongside
          poly(g, '#a8814f', -30, 4, 0, -14, 30, 4, 0, 22); for (let i = -2; i <= 2; i++) poly(g, '#856338', i * 11 - 15, i * 6.400 + 12.500, i * 11 + 15, i * 6.400 - 5, i * 11 + 16, i * 6.400 - 4.200, i * 11 - 14, i * 6.400 + 13.300);
          stall(g, -10, -1, col, 0.8); stall(g, 11, 4, '#f08a5a', 0.76);
          poly(g, '#7a4f2c', -34, 12, -10, 25, -13, 30, -28, 23); poly(g, CREAM, -23, 17, -23, -4, -11, 14);
          for (const [x, y] of [[-27, -10], [0, -22], [26, -12]]) lamp(g, x, y);
        },
      },
    },
    lodge: {
      floor: '#6f8a4a', tiles: {
        lumberhut(g, col) { // a long hall with antlers over the door
          box(g, 0, 8, 23, 12, '#7c5a36'); gable(g, 0, -4, 26, 22, col);
          poly(g, '#2e241b', -15, 9, -7, 13.500, -7, 3, -15, -1.500);
          for (const s of [-1, 1]) poly(g, '#e9dfc6', -11, -4, -11 + s * 7, -9, -11 + s * 10, -17, -11 + s * 5, -12, -11 + s * 3, -18, -11 + s * 1.500, -10);
          gem(g, 19, 14, 4, '#ef8c27'); gem(g, 19, 11, 2.500, '#ffe08a');
        },
      },
    },
    camp: { floor: '#d6b274', tiles: { road(g, col) { tent(g, -13, -3, col, 0.95); tent(g, 14, 2, shade('#e8c98a', 0.1), 0.8); tent(g, 1, 13, shade(col, -0.18), 0.72); flag(g, -13, -33, GOLD, 0.7); } } },
    warcamp: {
      floor: '#7d6a60', tiles: {
        forge(g, col) {
          box(g, 0, 10, 23, 16, '#544a45'); box(g, 0, -6, 25, 3, '#3a3230'); pyramid(g, 0, -9, 20, 16, col); box(g, 13, -3, 4.500, 30, '#443b37');
          poly(g, '#ef8c27', -17, 12, -7, 18, -7, 5, -17, -1); poly(g, '#ffe08a', -14, 12, -10, 14.500, -10, 7, -14, 4.500);
          for (const [x, y] of [[-27, 6], [27, 8]]) { pole(g, x, y + 4, 34, DARK, 1.300); poly(g, col, x + 1, y - 29, x + 10, y - 26, x + 10, y - 10, x + 5.500, y - 13, x + 1, y - 12); }
        },
        lumberhut(g, col) { // spears in a rack, shields and a tent
          tent(g, -8, 0, col, 1.050);
          pole(g, 8, 14, 16, DARK, 1.300); pole(g, 26, 5, 16, DARK, 1.300); poly(g, WOOD, 7, 1, 27, -9, 27, -6.500, 7, 3.500);
          for (let i = 0; i < 4; i++) { const x = 10 + i * 4.700, y = 11 - i * 2.300; pole(g, x, y, 30, '#8f6a3e', 0.8); poly(g, '#dfe6ea', x - 2, y - 30, x, y - 38, x + 2, y - 30); }
          gem(g, 0, 17, 5, GOLD);
        },
      },
    },
    observatory: {
      floor: '#b9a9c9', tiles: {
        peaktemple(g, col) {
          box(g, 0, 15, 22, 9, '#b2b3b5'); box(g, 0, 5, 17, 17, '#efe9f4');
          for (const x of [-12, -6]) poly(g, '#6d5a80', x, 8 + (x + 14) * 0.4, x + 3, 9.500 + (x + 14) * 0.4, x + 3, -1 + (x + 14) * 0.4, x, -2.500 + (x + 14) * 0.4);
          const y = -14; // the dome, open towards a telescope
          poly(g, shade(col, 0.15), -18, y, -14, y - 13, -4, y - 20, 0, y + 9); poly(g, col, -4, y - 20, 7, y - 19, 0, y + 9); poly(g, shade(col, -0.25), 7, y - 19, 15, y - 12, 18, y, 0, y + 9);
          poly(g, '#2b2140', 1, y - 1, 7, y - 4, 8, y - 18, 3, y - 19.500); poly(g, GOLD, 3, y - 8, 7, y - 6, 24, y - 28, 18, y - 31); poly(g, '#fff4c8', 18, y - 31, 24, y - 28, 25.500, y - 31, 20, y - 34);
        },
      },
    },
    winterhall: {
      floor: '#c4dbe6', tiles: {
        lumberhut(g, col) {
          box(g, 0, 9, 24, 12, '#6f7f8c'); gable(g, 0, -3, 27, 24, '#f2f8fb');
          poly(g, col, -27, -3, 0, 12.500, 0, 15.500, -27, 0); poly(g, '#1f2d38', -15, 10, -7, 14.500, -7, 4, -15, -0.5);
          for (const [x, y] of [[-26, 12], [22, 17]]) { pole(g, x, y, 10, DARK, 1.300); gem(g, x, y - 12, 4.500, '#6fd6f5'); gem(g, x, y - 13.500, 2.400, '#eafcff'); }
          for (const x of [-20, -12, -4]) poly(g, '#dff4fb', x, 1 + (x + 27) * 0.58, x + 3, 3 + (x + 27) * 0.58, x + 1.500, 10 + (x + 27) * 0.58);
        },
      },
    },
    thorns: {
      floor: null, tiles: {
        forest(g, col, cl, style) { // the same trees, wound about with thorns and flowers
          for (const [x, y, s] of [[-14, -4, 0.95], [13, -7, 1], [1, 9, 1.050]]) tree(g, x, y, s, style || 'jungle', cl);
          g.strokeStyle = '#5b2a3d'; g.lineWidth = 3; g.lineJoin = 'round'; g.lineCap = 'round';
          for (const q of [[-32, 8, -20, -8, -6, 12, 8, 2, 20, 14, 32, 2], [-24, 14, -8, 4, 4, 20, 22, 10]]) {
            g.beginPath(); g.moveTo(q[0], q[1]); for (let i = 2; i < q.length; i += 2) g.lineTo(q[i], q[i + 1]); g.stroke();
            for (let i = 0; i < q.length - 2; i += 2) { const x = (q[i] + q[i + 2]) / 2, y = (q[i + 1] + q[i + 3]) / 2; poly(g, '#7d3a52', x - 2.500, y, x + 2.500, y, x + 0.8, y - 8); }
          }
          for (const [x, y] of [[-20, -8], [-6, 12], [20, 14], [8, 2]]) { gem(g, x, y, 4, col); gem(g, x, y - 1, 1.600, '#ffe28a'); }
        },
      },
    },
    grand: {
      floor: '#f0d58a', tiles: {
        keystone(g, col) {
          box(g, 0, 15, 26, 5, '#d9cfb4'); box(g, 0, 10, 20, 5, CREAM);
          poly(g, shade(col, 0.16), -13, 5, 0, 12, 0, -38, -9, -45); poly(g, shade(col, -0.2), 13, 5, 0, 12, 0, -38, 9, -45); poly(g, shade(col, 0.35), -9, -45, 0, -38, 9, -45, 0, -52);
          for (const y of [-2, -28]) { poly(g, GOLD, -12.300 + (y < -9 ? 1.800 : 0), y, 0, y + 7, 0, y - 1, -11.500 + (y < -9 ? 1.800 : 0), y - 8); poly(g, '#d99a22', 12.300 - (y < -9 ? 1.800 : 0), y, 0, y + 7, 0, y - 1, 11.500 - (y < -9 ? 1.800 : 0), y - 8); }
          poly(g, '#fff6d4', -6, -60, 0, -56, 0, -72); poly(g, GOLD, 6, -60, 0, -56, 0, -72); poly(g, '#e0a02a', -6, -60, 0, -56, 0, -50); poly(g, '#b97c18', 6, -60, 0, -56, 0, -50);
        },
      },
    },
  };
  A.LAND = LAND;

  const wordFor = (set, t) => {
    if (t.b) return set[t.b] ? t.b : set.anytemple && (T.db.buildings[t.b] || {}).temple ? 'anytemple' : null;
    return t.road && set.road ? 'road' : set[t.t] ? t.t : null;
  };
  const BOX = [-48, -88, 48, 40];
  // The special look of one tile of a finished mosaic, or null when it keeps its own
  A.landmark = function (id, t, tribeId) {
    const def = LAND[id], w = def && wordFor(def.tiles || {}, t);
    if (!w) return null;
    const tr = T.db.tribes[tribeId] || {};
    return A.cached([`mosaic.${id}.${w}`], `lm.${id}.${w}.${tribeId}.${w === 'forest' ? A.season : ''}`, BOX, g => def.tiles[w](g, tr.color || '#999', A.climate(tribeId), (tr.art || {}).tree));
  };
  // The building between the tiles, or null
  A.landmarkMid = function (id, tribeId) {
    const def = LAND[id], key = `mosaic.${id}`;
    if (!A.overrides[key] && !(def && def.mid)) return null;
    return A.cached([key], `lm.${id}.mid.${tribeId}`, BOX, g => def.mid(g, (T.db.tribes[tribeId] || {}).color || '#999'));
  };
  A.landmarkFloor = id => (LAND[id] ? LAND[id].floor : (T.db.mosaics[id] || {}).color || '#e2c27a');
})();
