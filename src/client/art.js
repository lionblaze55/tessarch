// Procedural low-poly art. Everything is drawn from flat polygons into cached sprites.
// A texture pack or mod can replace any sprite by key; see T.Art.keys() for the list.
(function () {
  const T = globalThis.T;
  const A = T.Art = {};
  const HW = 48, HH = 28, TH = 10;
  A.HW = HW; A.HH = HH; A.TH = TH;

  A.palette = { shallow: '#63c7cf', ocean: '#2a83ad', cloud: '#e4eef2', cloudShade: '#c3d5de', ice: '#cdebf4', bg: '#123a4d', road: '#c9ae7c', neutral: '#b9a98d', neutralDark: '#5e5344' };
  const BASE_PALETTE = { ...A.palette };
  A.overrides = {};   // key -> { img, scale, ax, ay }
  const cache = new Map();

  // ---------- Colour helpers ----------
  function hex(c) {
    if (c.startsWith('rgb')) return c.match(/[\d.]+/g).slice(0, 3).map(Number);
    if (c[0] !== '#') return [136, 136, 136];
    if (c.length === 4) c = '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
    return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  }
  function shade(c, k) { // k>0 lightens, k<0 darkens
    const [r, g, b] = hex(c);
    const f = v => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k));
    return `rgb(${f(r)},${f(g)},${f(b)})`;
  }
  A.shade = shade;

  function mix(a, b, k) {
    const p = hex(a), q = hex(b);
    return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * k)).join(',')})`;
  }
  // ---------- Seasons ----------
  // The season shows mostly in the trees, with a light touch on the ground, so each homeland keeps its own
  // colours. Spring and summer are the plain ones. Render sets this before each frame.
  A.season = null;
  const SEASON_TINT = {
    autumn: { ground: ['#d9a04a', 0.12], forest: ['#d9702a', 0.55] },
    winter: { ground: ['#f3f8fb', 0.3], forest: ['#f2f8fb', 0.34] },
  };
  const tints = new Map();
  function climate(tribe) {
    const cl = tribe.climate || {}, q = SEASON_TINT[A.season];
    if (!q) return cl;
    const k = tribe.color + A.season + cl.ground;
    let out = tints.get(k);
    if (!out) {
      out = { ...cl };
      for (const key of ['ground', 'forest', 'mountain']) if (q[key] && cl[key]) out[key] = mix(cl[key], q[key][0], q[key][1]);
      tints.set(k, out);
    }
    return out;
  }

  // ---------- Drawing primitives ----------
  function poly(g, col, ...p) {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
    g.closePath();
    g.fill();
    // A hairline in the same colour closes the seams between facets
    g.strokeStyle = col; g.lineWidth = 0.35; g.stroke();
  }
  // Isometric box centred at x,y (ground level), half width w, height h
  function box(g, x, y, w, h, col) {
    const d = w * 0.58;
    poly(g, shade(col, -0.2), x - w, y, x, y + d, x, y + d - h, x - w, y - h);
    poly(g, shade(col, -0.38), x + w, y, x, y + d, x, y + d - h, x + w, y - h);
    poly(g, shade(col, 0.1), x - w, y - h, x, y + d - h, x + w, y - h, x, y - d - h);
  }
  function pyramid(g, x, y, w, h, col) {
    const d = w * 0.58;
    poly(g, shade(col, 0.05), x - w, y, x, y + d, x, y - h);
    poly(g, shade(col, -0.25), x + w, y, x, y + d, x, y - h);
  }
  function gable(g, x, y, w, h, col) { // A pitched roof
    const d = w * 0.58;
    poly(g, shade(col, -0.25), x + w, y, x, y + d, x, y + d - h * 0.15, x + w * 0.5, y - h + d * 0.5, x + w, y - h * 0.15 + d * 0 - h * 0);
    poly(g, shade(col, 0.06), x - w, y, x, y + d, x + w * 0.5, y - h + d * 0.5, x - w * 0.5, y - h - d * 0.5);
    poly(g, shade(col, -0.4), x + w, y, x + w * 0.5, y - h + d * 0.5, x, y + d);
  }
  function gem(g, x, y, r, col) { // A faceted blob, used for tree crowns and bushes
    const h = r * 0.95;
    poly(g, shade(col, 0.2), x - r, y, x - r * 0.45, y - h, x + r * 0.1, y - h * 0.3);
    poly(g, shade(col, 0.05), x - r * 0.45, y - h, x + r * 0.5, y - h, x + r * 0.1, y - h * 0.3);
    poly(g, shade(col, -0.2), x + r * 0.5, y - h, x + r, y, x + r * 0.1, y - h * 0.3);
    poly(g, shade(col, -0.05), x - r, y, x + r * 0.1, y - h * 0.3, x, y + h * 0.75);
    poly(g, shade(col, -0.32), x + r, y, x + r * 0.1, y - h * 0.3, x, y + h * 0.75);
  }
  function shadow(g, x, y, w) {
    poly(g, 'rgba(10,30,30,.22)', x - w, y, x - w * 0.5, y - w * 0.3, x + w * 0.5, y - w * 0.3, x + w, y, x + w * 0.5, y + w * 0.3, x - w * 0.5, y + w * 0.3);
  }
  A.poly = poly; A.box = box; A.gem = gem; A.pyramid = pyramid; A.gable = gable; A.shadow = shadow; A.mix = mix;

  function jitter(v, i) { return ((v * 7 + i * 13) % 9 - 4); }

  // ---------- Terrain ----------
  function ground(g, col, v, opts) {
    opts = opts || {};
    const th = opts.th === undefined ? TH : opts.th;
    const cx = jitter(v, 1) * 1.6, cy = jitter(v, 2) * 0.8;
    if (th) {
      poly(g, shade(col, -0.32), -HW, 0, 0, HH, 0, HH + th, -HW, th);
      poly(g, shade(col, -0.48), HW, 0, 0, HH, 0, HH + th, HW, th);
    }
    poly(g, shade(col, 0.07), -HW, 0, 0, -HH, cx, cy);
    poly(g, shade(col, -0.02), 0, -HH, HW, 0, cx, cy);
    poly(g, shade(col, -0.09), HW, 0, 0, HH, cx, cy);
    poly(g, shade(col, 0.01), 0, HH, -HW, 0, cx, cy);
  }

  function water(g, col, v, frame, deep) {
    ground(g, col, v, { th: 0 });
    g.globalAlpha = deep ? 0.18 : 0.3;
    const glints = [[-20, -4], [10, -12], [14, 9], [-8, 12]];
    const [gx, gy] = glints[(v + frame) % 4];
    poly(g, '#ffffff', gx - 9, gy, gx, gy - 1.6, gx + 9, gy, gx, gy + 1.6);
    const [hx, hy] = glints[(v + frame + 2) % 4];
    poly(g, '#ffffff', hx - 6, hy, hx, hy - 1.2, hx + 6, hy, hx, hy + 1.2);
    g.globalAlpha = 1;
  }

  // Frozen shallows: the same facets as the water, pale, with a few cracks
  function ice(g, v) {
    ground(g, A.palette.ice, v, { th: 0 });
    const [a, b] = [jitter(v, 3) * 2, jitter(v, 4)];
    g.strokeStyle = 'rgba(120,175,200,.6)'; g.lineWidth = 1.3; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(a - 22, b - 3); g.lineTo(a - 6, b + 1); g.lineTo(a + 5, b - 7); g.moveTo(a - 6, b + 1); g.lineTo(a + 6, b + 9); g.stroke();
  }
  // Spring floods: a couple of shallow puddles, so the field underneath still reads as a field
  function flood(g, v) {
    const c = A.palette.shallow;
    for (const [x, y, w] of [[-15 + jitter(v, 1), -3, 17], [14, 6 + jitter(v, 2) * 0.6, 15]]) {
      poly(g, c, x - w, y, x - w * 0.4, y - w * 0.36, x + w * 0.5, y - w * 0.32, x + w, y + 1, x + w * 0.35, y + w * 0.38, x - w * 0.5, y + w * 0.34);
      poly(g, shade(c, 0.3), x - w * 0.5, y - 1, x + w * 0.1, y - w * 0.2, x + w * 0.5, y - 1, x, y + 1.5);
    }
  }

  function tree(g, x, y, s, style, cl) {
    const leaf = cl.forest, trunk = cl.trunk || '#6b4f2a';
    shadow(g, x, y + 2, 7 * s);
    switch (style) {
      case 'pine': case 'frost': {
        poly(g, trunk, x - 1.6 * s, y, x + 1.6 * s, y, x + 1.6 * s, y - 7 * s, x - 1.6 * s, y - 7 * s);
        for (let i = 0; i < 3; i++) {
          const yy = y - 4 * s - i * 7 * s, w = (10 - i * 2.4) * s, h = 13 * s;
          poly(g, shade(leaf, 0.08 + i * 0.05), x - w, yy, x, yy + 2.5 * s, x, yy - h);
          poly(g, shade(leaf, -0.22 + i * 0.05), x + w, yy, x, yy + 2.5 * s, x, yy - h);
          if (style === 'frost' && i === 2) {
            poly(g, '#ffffff', x - w * 0.5, yy - h * 0.5, x, yy - h * 0.42, x, yy - h);
            poly(g, '#dce9f2', x + w * 0.5, yy - h * 0.5, x, yy - h * 0.42, x, yy - h);
          }
        }
        break;
      }
      case 'palm': {
        poly(g, trunk, x - 1.8 * s, y, x + 1.6 * s, y, x + 4 * s, y - 22 * s, x + 2 * s, y - 22 * s);
        const tx = x + 3 * s, ty = y - 23 * s;
        const F = [[-13, 1], [-10, -6], [-1, -9], [9, -7], [13, 2]];
        F.forEach(([a, b], i) => poly(g, shade(leaf, 0.14 - i * 0.08), tx, ty, tx + a * s, ty + b * s + 5 * s, tx + a * 0.55 * s, ty + b * s - 1 * s));
        gem(g, tx, ty + 2 * s, 1.8 * s, '#7a5230');
        break;
      }
      case 'birch': {
        poly(g, '#e7e4d8', x - 1.6 * s, y, x + 1.6 * s, y, x + 1.1 * s, y - 15 * s, x - 1.1 * s, y - 15 * s);
        poly(g, '#3b3b34', x - 1.6 * s, y - 5 * s, x + 0.4 * s, y - 5 * s, x + 0.4 * s, y - 6 * s, x - 1.6 * s, y - 6 * s);
        poly(g, '#3b3b34', x - 0.3 * s, y - 10 * s, x + 1.2 * s, y - 10 * s, x + 1.2 * s, y - 11 * s, x - 0.3 * s, y - 11 * s);
        gem(g, x, y - 20 * s, 9 * s, leaf);
        break;
      }
      case 'cactus': {
        const c = leaf;
        box(g, x, y, 2.6 * s, 18 * s, c);
        box(g, x - 5 * s, y - 7 * s, 1.6 * s, 7 * s, c);
        box(g, x + 5 * s, y - 10 * s, 1.6 * s, 6 * s, c);
        poly(g, shade(c, -0.28), x - 5 * s, y - 7 * s, x, y - 8 * s, x, y - 10 * s, x - 5 * s, y - 9 * s);
        poly(g, shade(c, -0.38), x + 5 * s, y - 10 * s, x, y - 11 * s, x, y - 13 * s, x + 5 * s, y - 12 * s);
        break;
      }
      case 'dead': {
        poly(g, trunk, x - 2 * s, y, x + 2 * s, y, x + 1 * s, y - 16 * s, x - 1 * s, y - 16 * s);
        poly(g, trunk, x, y - 9 * s, x + 1 * s, y - 11 * s, x + 8 * s, y - 18 * s, x + 7 * s, y - 15 * s);
        poly(g, trunk, x, y - 12 * s, x - 1 * s, y - 14 * s, x - 7 * s, y - 21 * s, x - 7 * s, y - 18 * s);
        gem(g, x + 7 * s, y - 19 * s, 4 * s, leaf);
        gem(g, x - 7 * s, y - 22 * s, 3.5 * s, leaf);
        gem(g, x + 0.5 * s, y - 19 * s, 3.5 * s, leaf);
        break;
      }
      case 'blossom': {
        poly(g, trunk, x - 1.8 * s, y, x + 1.8 * s, y, x + 1 * s, y - 11 * s, x - 1 * s, y - 11 * s);
        gem(g, x - 4 * s, y - 15 * s, 7 * s, leaf);
        gem(g, x + 4 * s, y - 16 * s, 7 * s, shade(leaf, 0.12));
        gem(g, x, y - 22 * s, 6.5 * s, shade(leaf, 0.22));
        break;
      }
      case 'jungle': {
        poly(g, trunk, x - 2 * s, y, x + 2 * s, y, x + 2.6 * s, y - 24 * s, x + 0.6 * s, y - 24 * s);
        const tx = x + 1.6 * s, ty = y - 24 * s;
        // Two tiers of broad drooping leaves
        for (const [lift, w, sh] of [[0, 15, -0.2], [-6, 11, 0.05]]) {
          for (const dir of [-1, 1]) {
            poly(g, shade(leaf, sh), tx, ty + lift * s, tx + dir * w * s, ty + (lift + 3) * s, tx + dir * w * 0.85 * s, ty + (lift + 8) * s);
            poly(g, shade(leaf, sh - 0.18), tx, ty + lift * s, tx + dir * w * 0.85 * s, ty + (lift + 8) * s, tx + dir * w * 0.35 * s, ty + (lift + 6) * s);
          }
        }
        gem(g, tx, ty - 7 * s, 5 * s, shade(leaf, 0.15));
        gem(g, tx - 4 * s, ty - 1 * s, 1.8 * s, '#f0a43c');
        break;
      }
      default: { // round
        poly(g, trunk, x - 2 * s, y, x + 2 * s, y, x + 1.3 * s, y - 11 * s, x - 1.3 * s, y - 11 * s);
        gem(g, x, y - 16 * s, 10 * s, leaf);
      }
    }
  }

  function forest(g, cl, style, v) {
    const spots = [[-18, -4], [16, -6], [0, -13], [-2, 8], [22, 5], [-24, 6]];
    const n = 4 + (v % 2);
    spots.slice(0, n).sort((a, b) => a[1] - b[1]).forEach(([x, y], i) => tree(g, x, y, 0.92 + ((v + i) % 3) * 0.1, style, cl));
  }

  function peak(g, x, y, w, h, col, snow) {
    const d = w * 0.5, lean = w * 0.1;
    poly(g, shade(col, 0.1), x - w, y, x + lean - w * 0.08, y + d * 0.6, x + lean, y - h);
    poly(g, shade(col, -0.26), x + w, y, x + lean - w * 0.08, y + d * 0.6, x + lean, y - h);
    poly(g, shade(col, -0.1), x - w * 0.15, y + d * 0.2, x + w * 0.2, y + d * 0.55, x + lean, y - h * 0.55);
    const sx = 0.33;
    const lx = x + lean - w * sx, rx = x + lean + (w - lean) * sx, yy = y - h * (1 - sx);
    poly(g, snow, lx, yy, x + lean - w * 0.09, yy + h * 0.1, x + lean, y - h);
    poly(g, shade(snow, -0.14), rx, yy, x + lean - w * 0.09, yy + h * 0.1, x + lean, y - h);
  }
  function mountain(g, cl, v) {
    peak(g, -18, 0, 20, 26 + (v % 3) * 3, shade(cl.mountain, -0.1), cl.snow);
    peak(g, 15, 4, 22, 30 + (v % 2) * 4, shade(cl.mountain, -0.04), cl.snow);
    peak(g, 0, 14, 30, 50 + (v % 3) * 3, cl.mountain, cl.snow);
  }

  // ---------- Resources ----------
  const RES = {
    fruit(g) {
      for (const [x, y] of [[-12, 0], [10, -4], [2, 8]]) {
        shadow(g, x, y + 3, 9);
        gem(g, x, y - 5, 9, '#3f8f3c');
        for (const [a, b] of [[-4, -8], [3, -5], [0, -1]]) gem(g, x + a, y + b, 2.2, '#d8484f');
      }
    },
    crop(g) {
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
        const x = (c - r) * 11, y = (c + r - 2) * 6.4;
        poly(g, '#a3812c', x - 1, y + 2, x + 1, y + 2, x + 1, y - 9, x - 1, y - 9);
        poly(g, '#ecca4c', x - 3, y - 7, x, y - 16, x, y - 6);
        poly(g, '#c9a230', x + 3, y - 7, x, y - 16, x, y - 6);
      }
    },
    game(g) { // A stag among the trees
      g.translate(-1, 2); g.scale(0.72, 0.72);
      shadow(g, 2, 8, 12);
      poly(g, '#8f5f38', -8, 7, -6, 7, -6, -2, -8, -2);
      poly(g, '#7a5030', -3, 8, -1, 8, -1, -2, -3, -2);
      poly(g, '#8f5f38', 8, 7, 10, 7, 10, -2, 8, -2);
      poly(g, '#7a5030', 12, 6, 14, 6, 14, -3, 12, -3);
      poly(g, '#ad7a4c', -10, -6, 14, -6, 15, 0, -9, 1);
      poly(g, '#ad7a4c', 10, -5, 15, -4, 20, -17, 15, -17);
      poly(g, '#c48d58', 15, -21, 21, -20, 25, -15, 19, -13, 15, -16);
      poly(g, '#5c3f23', 17, -21, 18, -21, 14, -32, 13, -31);
      poly(g, '#5c3f23', 15, -26, 16, -27, 10, -30, 10, -28);
      poly(g, '#5c3f23', 19, -21, 20, -21, 25, -31, 24, -32);
      poly(g, '#5c3f23', 22, -26, 23, -27, 28, -27, 28, -26);
    },
    ore(g) {
      for (const [x, y, r] of [[-14, 12, 8], [8, 15, 9], [18, 9, 6]]) {
        gem(g, x, y, r, '#868f98');
        gem(g, x - r * 0.3, y - r * 0.2, r * 0.3, '#f2c94c');
        gem(g, x + r * 0.35, y + r * 0.15, r * 0.24, '#f2c94c');
      }
    },
    fish(g) {
      poly(g, 'rgba(255,255,255,.45)', -16, 8, 0, 3, 16, 8, 0, 13);
      poly(g, '#f0a43c', -10, -2, 2, -9, 12, -3, 2, 3);
      poly(g, '#d07f22', -10, -2, 2, 3, 12, -3);
      poly(g, '#f6c56c', -9, -2, -17, -9, -15, 3);
      poly(g, '#23282b', 7, -4.5, 9, -5, 9, -3, 7, -3);
    },
    whale(g) {
      poly(g, 'rgba(255,255,255,.4)', -26, 8, 0, -2, 26, 8, 0, 18);
      poly(g, '#54748c', -18, 6, -6, -9, 14, -7, 20, 6, 0, 10);
      poly(g, '#3b566b', -18, 6, 0, 10, 20, 6, 8, 2, -4, 2);
      poly(g, '#3b566b', 18, 4, 28, -8, 31, 2);
      poly(g, '#54748c', 18, 4, 21, -11, 28, -8);
      poly(g, '#ffffff', -6, -9, -8, -18, -5, -14);
      poly(g, '#ffffff', -6, -9, -2, -19, -3, -13);
    },
  };

  function genericResource(g, def) { gem(g, 0, -2, 10, def.color || '#d0a050'); gem(g, -6, 4, 4, shade(def.color || '#d0a050', 0.2)); }

  function ruin(g) {
    const c = '#a7a290';
    box(g, -16, 5, 4, 20, c);
    box(g, 12, -5, 4, 26, c);
    box(g, 16, 10, 4, 9, c);
    poly(g, shade(c, 0.12), -20, -13, 2, -21, 8, -17, -14, -8);
    poly(g, shade(c, -0.28), -14, -8, 8, -17, 8, -13, -14, -4);
    gem(g, -3, 12, 4, '#8d8877');
    gem(g, 4, 3, 3, '#8d8877');
    poly(g, '#6ca060', -22, 12, -14, 8, -10, 14, -18, 17);
  }

  // ---------- Buildings ----------
  function roofHouse(g, x, y, w, h, wall, roof) { box(g, x, y, w, h, wall); gable(g, x, y - h, w * 1.1, w * 0.9, roof); }

  const BUILD = {
    farm(g, col) {
      poly(g, '#8b6537', -30, 2, 0, -16, 30, 2, 0, 20);
      for (let i = -2; i <= 2; i++) {
        const x = i * 9, y = i * 5.2;
        poly(g, '#e6c14c', x - 16 - 3, y + 5, x + 16 - 3, y - 13, x + 19 - 3, y - 11, x - 13 - 3, y + 7);
      }
      roofHouse(g, 14, -4, 9, 8, '#d8c7a1', col);
    },
    mine(g) {
      poly(g, '#3c3a38', -13, 14, 13, 22, 13, -2, 0, -9, -13, -6);
      poly(g, '#151515', -8, 15, 8, 20, 8, 3, 0, -2, -8, -1);
      poly(g, '#7a5b34', -12, 16, -9, 17, -9, -6, -12, -6);
      poly(g, '#7a5b34', 9, 21, 12, 22, 12, 0, 9, -1);
      poly(g, '#8e6b3e', -14, -5, 0, -12, 14, 0, 14, 3, 0, -9, -14, -2);
      poly(g, '#7f8486', -22, 22, 0, 32, 2, 30, -20, 20);
      gem(g, 21, 20, 5, '#f2c94c');
    },
    lumberhut(g, col) {
      roofHouse(g, -8, 6, 11, 9, '#8f6a3e', col);
      for (const [x, y] of [[15, 9], [20, 5], [17.5, 3]]) {
        poly(g, '#a57a48', x - 7, y + 3, x + 2, y - 2, x + 2, y - 7, x - 7, y - 2);
        poly(g, '#d4b284', x + 2, y - 2, x + 4, y - 3, x + 4, y - 7, x + 2, y - 7);
      }
    },
    sawmill(g, col) {
      box(g, -2, 8, 17, 12, '#9c7746');
      gable(g, -2, -4, 18.5, 12, col);
      g.fillStyle = '#cdd5d9'; g.beginPath(); g.arc(16, 7, 7, 0, 7); g.fill();
      g.fillStyle = '#7a8388'; g.beginPath(); g.arc(16, 7, 2.2, 0, 7); g.fill();
      poly(g, '#b98b56', 7, 19, 26, 8, 28, 10, 9, 21);
    },
    windmill(g, col) {
      poly(g, '#d8d0bd', -9, 12, 0, 16, 9, 12, 5, -24, 0, -26, -5, -24);
      poly(g, '#a79f8b', 0, 16, 9, 12, 5, -24, 0, -26);
      pyramid(g, 0, -24, 7, 9, col);
      const c = [0, -22];
      const blades = [[0, -26], [24, -2], [0, 26], [-24, 2]];
      for (const [a, b] of blades) poly(g, '#efe7d4', c[0], c[1], c[0] + a * 0.95 + b * 0.2, c[1] + b * 0.9 - a * 0.1, c[0] + a * 0.95 - b * 0.1, c[1] + b * 0.9 + a * 0.2);
      gem(g, 0, -22, 2.5, '#6a5d4a');
    },
    forge(g, col) {
      box(g, -3, 8, 18, 13, '#6c5f58');
      gable(g, -3, -5, 19, 9, col);
      box(g, 11, 0, 4, 28, '#544a45');
      poly(g, 'rgba(235,235,235,.65)', 8, -33, 14, -33, 18, -43, 8, -41);
      poly(g, '#ef8c27', -15, 13, -7, 17, -7, 9, -15, 5);
      poly(g, '#ffd166', -13, 13, -9, 15, -9, 11, -13, 9);
    },
    port(g, col) {
      poly(g, '#a8814f', -26, 4, 0, -11, 26, 4, 0, 19);
      for (let i = -2; i <= 2; i++) poly(g, '#856338', i * 10 - 13, i * 5.8 + 11, i * 10 + 13, i * 5.8 - 4, i * 10 + 14, i * 5.8 - 3.2, i * 10 - 12, i * 5.8 + 12);
      for (const [x, y] of [[-26, 4], [26, 4], [0, 19]]) poly(g, '#5e4426', x - 1.5, y + 6, x + 1.5, y + 6, x + 1.5, y - 8, x - 1.5, y - 8);
      poly(g, '#5e4426', -1, -6, 1, -6, 1, -28, -1, -28);
      poly(g, col, 1, -28, 15, -23, 1, -18);
      poly(g, shade(col, -0.25), 1, -23, 15, -23, 1, -18);
    },
    customs(g, col) {
      box(g, 0, 8, 20, 14, '#d9c9a8');
      for (const x of [-14, -6]) poly(g, '#a38e68', x, 8 + (x + 20) * 0.58 - 12, x + 3, 8 + (x + 23) * 0.58 - 12, x + 3, 8 + (x + 23) * 0.58 - 2, x, 8 + (x + 20) * 0.58 - 2);
      gable(g, 0, -6, 22, 11, col);
      gem(g, 0, -18, 5, '#f2c94c');
    },
    temple(g, col) {
      box(g, 0, 12, 24, 5, '#d9d3bf');
      box(g, 0, 6, 18, 5, '#c9c2ac');
      box(g, 0, 0, 12, 12, '#efe9d6');
      pyramid(g, 0, -12, 14, 13, col);
      gem(g, 0, -28, 3, '#f2c94c');
    },
    foresttemple(g, col, cl, style) {
      box(g, 0, 10, 20, 7, '#837c66');
      tree(g, -16, 12, 0.85, style || 'round', cl);
      tree(g, 16, 12, 0.85, style || 'round', cl);
      pyramid(g, 0, 3, 14, 25, col);
      gem(g, 0, -25, 3, '#9ee07e');
    },
    peaktemple(g, col) {
      box(g, 0, 16, 15, 12, '#b2b3b5');
      pyramid(g, 0, 4, 18, 16, col);
      box(g, 0, -11, 5, 9, '#e8e8e2');
      pyramid(g, 0, -20, 7, 8, col);
      gem(g, 0, -30, 2.5, '#f2c94c');
    },
    seatemple(g, col) {
      poly(g, '#d8cdb4', -24, 6, 0, -8, 24, 6, 0, 20);
      for (const [x, y] of [[-14, 4], [14, 4], [0, -3], [0, 12]]) box(g, x, y, 2.4, 14, '#efe7d4');
      gable(g, 0, -11, 22, 11, col);
      gem(g, 0, -24, 3, '#79e4e0');
    },
    // One of the four corners of a Grand Mosaic: a cut stone with a band of gold
    keystone(g, col) {
      box(g, 0, 14, 22, 5, '#cfc6ae');
      box(g, 0, 9, 16, 5, '#e6dec8');
      poly(g, shade(col, 0.12), -11, 4, 0, 10, 0, -30, -8, -36);
      poly(g, shade(col, -0.22), 11, 4, 0, 10, 0, -30, 8, -36);
      poly(g, shade(col, 0.3), -8, -36, 0, -30, 8, -36, 0, -42);
      poly(g, '#ffd35c', -10.4, -4, 0, 2, 0, -5, -9.6, -11);
      poly(g, '#d99a22', 10.4, -4, 0, 2, 0, -5, 9.6, -11);
    },
    monument(g, col) {
      box(g, 0, 12, 16, 6, '#b9b4a2');
      poly(g, '#ded9c6', -8, 8, 0, 12, 8, 8, 4, -36, 0, -42, -4, -36);
      poly(g, '#a29c88', 0, 12, 8, 8, 4, -36, 0, -42);
      star(g, 0, -48, 8, col);
    },
  };
  function star(g, x, y, r, col) {
    const p = [];
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r; p.push(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    poly(g, col, ...p);
  }
  A.star = star; A.tree = tree;
  // The currency, drawn on the map: one cut gold stone
  A.tessera = function (g, x, y, r) {
    poly(g, '#7a4d00', x - r, y, x, y - r, x + r, y, x, y + r);
    const q = r * 0.84;
    for (const [c, a, b] of [['#ffe28a', -q, -q], ['#ffc83d', q, -q], ['#e09a1c', q, q], ['#f5b52e', -q, q]]) poly(g, c, x + a, y, x, y + b, x, y);
  };

  // ---------- Houses and cities ----------
  function house(g, x, y, s, style, col, wall) {
    const w = 8 * s;
    switch (style) {
      case 'stone': box(g, x, y, w, 9 * s, '#a4a7a9'); box(g, x, y - 9 * s, w * 1.12, 3 * s, col); break;
      case 'stilts':
        for (const [a, b] of [[-w * 0.8, 0], [w * 0.8, 0], [0, w * 0.45]]) poly(g, '#6c5535', x + a - 1, y + b, x + a + 1, y + b, x + a + 1, y + b - 6 * s, x + a - 1, y + b - 6 * s);
        box(g, x, y - 6 * s, w, 6 * s, '#caa87a');
        pyramid(g, x, y - 12 * s, w * 1.35, 11 * s, col);
        break;
      case 'log': box(g, x, y, w, 7 * s, '#7c5a36'); gable(g, x, y - 7 * s, w * 1.15, 8 * s, col); break;
      case 'tent': pyramid(g, x, y + 2, w * 1.25, 20 * s, col); poly(g, '#2e241b', x - 3 * s, y + w * 0.5, x + 1 * s, y + w * 0.6, x - 1 * s, y - 2 * s); break;
      case 'tower': box(g, x, y, w * 0.9, 18 * s, '#5b5150'); box(g, x, y - 18 * s, w * 1.08, 3 * s, col); break;
      case 'dome': {
        box(g, x, y, w, 7 * s, '#ece1cf');
        gem(g, x, y - 9 * s, w * 0.95, col);
        break;
      }
      case 'igloo': {
        const r = w * 1.15;
        poly(g, '#f4fafc', x - r, y, x - r * 0.65, y - r * 0.75, x, y - r, x + r * 0.1, y + r * 0.5);
        poly(g, '#c9dde7', x + r, y, x + r * 0.65, y - r * 0.75, x, y - r, x + r * 0.1, y + r * 0.5);
        poly(g, '#26404e', x - r * 0.55, y + r * 0.2, x - r * 0.15, y + r * 0.38, x - r * 0.15, y - r * 0.15, x - r * 0.55, y - r * 0.25);
        poly(g, col, x - 1, y - r, x + 1, y - r, x + 1, y - r - 6 * s, x - 1, y - r - 6 * s);
        break;
      }
      case 'treehut': {
        for (const [a, b] of [[-w * 0.6, 0], [w * 0.6, 0]]) poly(g, '#5a3b22', x + a - 1.4, y + b, x + a + 1.4, y + b, x + a + 1, y + b - 9 * s, x + a - 1, y + b - 9 * s);
        box(g, x, y - 8 * s, w * 1.15, 1.6 * s, '#8a6a3c');
        box(g, x, y - 9.6 * s, w * 0.75, 6 * s, '#c9a46a');
        pyramid(g, x, y - 15.6 * s, w * 1.15, 9 * s, col);
        gem(g, x + w * 0.8, y - 17 * s, 3.2 * s, '#3f9a52');
        break;
      }
      default: box(g, x, y, w, 7 * s, wall || '#d9bf8f'); pyramid(g, x, y - 7 * s, w * 1.25, 10 * s, col);
    }
  }

  function city(g, level, tribe, opts) {
    opts = opts || {};
    const col = tribe.color, style = (tribe.art || {}).house || 'hut';
    const cl = opts.climate || tribe.climate || {};
    poly(g, shade(cl.ground || '#b0a890', -0.18), -36, 0, 0, -21, 36, 0, 0, 21);
    poly(g, shade(cl.ground || '#b0a890', -0.1), -26, 0, 0, -15, 26, 0, 0, 15);
    const spots = [[0, -13], [-17, -4], [17, -4], [0, 3], [-10, 10], [12, 10], [-26, 3], [26, 3]];
    const n = Math.min(spots.length, level + 1);
    const plaza = Math.min(10, level * 1.6);
    poly(g, shade(cl.ground || '#b0a890', -0.18), -36 - plaza * 0.5, 0, 0, -21 - plaza * 0.3, 36 + plaza * 0.5, 0, 0, 21 + plaza * 0.3);
    const chosen = spots.slice(0, n).sort((a, b) => a[1] - b[1]);
    // The hall in the middle gains a storey at level 3, a second at 5, and a golden roof at 7
    const hall = level >= 7 ? 3 : level >= 5 ? 2 : level >= 3 ? 1 : 0;
    chosen.forEach(([x, y], i) => {
      const s = 1.12 + Math.min(0.4, level * 0.04) + (i === 0 ? 0.25 : 0);
      if (i === 0 && hall) {
        const w = 10 + hall * 1.6, fh = 11;
        for (let k = 0; k < Math.min(2, hall); k++) {
          box(g, x, y - k * (fh + 3), w - k * 2.5, fh, k ? '#efe6cf' : '#ddd0b2');
          box(g, x, y - k * (fh + 3) - fh, w - k * 2.5 + 1.6, 3, shade(col, k ? 0.1 : -0.05));
          for (const q of [-0.62, -0.28]) poly(g, '#5d4a35', x + q * w, y - k * (fh + 3) + (1 + q) * w * 0.58 - 3, x + q * w + 2.6, y - k * (fh + 3) + (1 + q) * w * 0.58 - 1.6, x + q * w + 2.6, y - k * (fh + 3) + (1 + q) * w * 0.58 - 7.6, x + q * w, y - k * (fh + 3) + (1 + q) * w * 0.58 - 9);
        }
        const top = y - Math.min(2, hall) * (fh + 3);
        pyramid(g, x, top, w - (hall > 1 ? 1.5 : 0), hall === 3 ? 20 : 14, hall === 3 ? '#ffcf4a' : col);
      } else house(g, x, y, s, style, i % 2 ? shade(col, -0.12) : col);
    });
    if (opts.capital) {
      const y0 = -13 - [0, 12, 24, 30][hall];
      poly(g, '#3a3027', -1.2, y0 - 20, 1.2, y0 - 20, 1.2, y0 - 52, -1.2, y0 - 52);
      poly(g, col, 1, y0 - 52, 20, y0 - 45, 1, y0 - 38);
      poly(g, shade(col, -0.25), 1, y0 - 45, 20, y0 - 45, 1, y0 - 38);
      star(g, 8, y0 - 45, 3.6, '#fff4c8');
    }
  }

  function walls(g, col, stone) {
    const seg = (a, b, c, d) => {
      const h = 7;
      const dark = c > a && d > b ? -0.35 : -0.2;
      poly(g, shade(stone, dark), a, b, c, d, c, d - h, a, b - h);
      poly(g, shade(stone, 0.15), a, b - h, c, d - h, c + (a < c ? -2 : 2), d - h - 2, a + (a < c ? 2 : -2), b - h - 2);
    };
    seg(-38, 0, 0, 22); seg(0, 22, 38, 0);
    for (const [x, y] of [[-38, 0], [38, 0], [0, 22]]) { box(g, x, y, 4, 12, stone); box(g, x, y - 12, 4.6, 2.5, col); }
  }
  function wallsBack(g, col, stone) {
    const h = 7;
    poly(g, shade(stone, -0.1), -38, 0, 0, -22, 0, -22 - h, -38, -h);
    poly(g, shade(stone, -0.25), 38, 0, 0, -22, 0, -22 - h, 38, -h);
    box(g, 0, -22, 4, 12, stone); box(g, 0, -34, 4.6, 2.5, col);
  }

  function village(g, cl) {
    const ground0 = cl.ground || '#b0a890';
    poly(g, shade(ground0, -0.14), -26, 2, 0, -13, 26, 2, 0, 17);
    const nc = A.palette.neutral;
    house(g, -10, -2, 0.9, 'hut', nc, '#e7dcc4');
    house(g, 12, -5, 0.85, 'hut', shade(nc, -0.12), '#e7dcc4');
    house(g, 2, 8, 0.95, 'hut', shade(nc, 0.08), '#e7dcc4');
    poly(g, '#5a4632', -22, 10, -20, 10, -20, -14, -22, -14);
    poly(g, '#efe7d0', -20, -14, -8, -10, -20, -6);
  }

  function cloud(g, v, x, y) {
    const c = A.palette.cloud, d = A.palette.cloudShade;
    poly(g, d, -HW - 1, 1, 0, HH + 1, 0, HH + 11, -HW - 1, 11);
    poly(g, shade(d, -0.08), HW + 1, 1, 0, HH + 1, 0, HH + 11, HW + 1, 11);
    poly(g, c, -HW - 1, 0, 0, -HH - 1, HW + 1, 0, 0, HH + 1);
    const puffs = [[-16, -2, 16], [12, -8, 15], [8, 9, 14], [-6, 12, 10], [24, 2, 11], [-26, 6, 10]];
    for (let i = 0; i < 4; i++) {
      const [a, b, r] = puffs[(v + i * 2) % puffs.length];
      poly(g, shade(c, 0.5), a - r, b + 3, a - r * 0.5, b - r * 0.45, a + r * 0.3, b - r * 0.5, a + r, b + 1, a + r * 0.2, b + r * 0.4, a - r * 0.5, b + r * 0.4);
      poly(g, shade(d, 0.25), a - r * 0.3, b + r * 0.4, a + r, b + 1, a + r * 0.5, b + r * 0.55);
    }
  }

  // ---------- Units ----------
  const HATS = {
    sunhat(g, c, c2) { poly(g, '#e8cf8a', -9, -35, 0, -39, 9, -35, 0, -31); pyramid(g, 0, -36, 5, 7, c); },
    horned(g, c, c2) { box(g, 0, -33, 4.6, 5, c2); poly(g, '#eee4cc', -5, -36, -10, -38, -9, -45, -4, -38); poly(g, '#d7cdb4', 5, -36, 10, -38, 9, -45, 4, -38); },
    shell(g, c, c2) { poly(g, c, -5, -35, 0, -44, 5, -35); poly(g, shade(c, 0.35), -2, -36, 0, -41, 2, -36); gem(g, -6, -37, 2, '#fff2d0'); gem(g, 6, -37, 2, '#fff2d0'); },
    hood(g, c, c2) { poly(g, c2, -6, -28, -6, -36, 0, -42, 6, -36, 6, -28, 3, -33, -3, -33); poly(g, shade(c2, 0.2), 0, -42, 6, -36, 6, -28, 3, -33); },
    turban(g, c, c2) { poly(g, shade(c, 0.45), -6, -33, -6, -37, 0, -41, 6, -37, 6, -33, 0, -30); poly(g, shade(c, 0.1), -6, -36, 6, -34, 6, -37, 0, -41); gem(g, 0, -38, 1.8, c2); },
    helm(g, c, c2) { box(g, 0, -33, 4.8, 5, '#7f8890'); poly(g, c, -1.5, -40, 1.5, -40, 3, -48, -3, -48); },
    diadem(g, c, c2) { poly(g, c2, -6, -30, -5, -37, 5, -37, 6, -30, 4, -34, -4, -34); poly(g, '#f4d36a', -5, -36, 5, -36, 5, -38, 2, -37.5, 0, -42, -2, -37.5, -5, -38); gem(g, 0, -39, 1.4, c); },
    feathers(g, c, c2) {
      poly(g, c2, -5.4, -32, 5.4, -32, 5.4, -34, -5.4, -34);
      poly(g, c, -2, -34, -4.5, -45, -0.5, -34.5);
      poly(g, '#f2c94c', 0.2, -34, 0, -47, 2.2, -34.2);
      poly(g, '#2fb3a8', 2.2, -34, 5, -44, 3.6, -33.8);
      gem(g, 0, -33, 1.4, '#f2c94c');
    },
    furcap(g, c, c2) { gem(g, 0, -36, 6.5, '#ece4d6'); poly(g, c, -5.5, -33, 5.5, -33, 5, -36, -5, -36); },
  };

  const WEAPONS = {
    club(g) { poly(g, '#6e5130', 8, -8, 10, -8, 13, -26, 11, -26); gem(g, 12, -27, 3.6, '#83613a'); },
    spear(g) { poly(g, '#7a5c36', 9, -3, 11, -3, 12, -38, 10, -38); poly(g, '#c9d2d8', 8.5, -38, 13.5, -38, 11, -47); },
    lance(g) { poly(g, '#a68b58', 7, -2, 9, -2, 22, -43, 20, -44); poly(g, '#d3dbe0', 18.5, -43, 23.5, -41.5, 24, -52); },
    bow(g) {
      g.strokeStyle = '#6f4e2a'; g.lineWidth = 2; g.beginPath(); g.moveTo(9, -30); g.quadraticCurveTo(18, -19, 9, -8); g.stroke();
      g.strokeStyle = '#e8e2d2'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(9, -30); g.lineTo(9, -8); g.stroke();
    },
    sword(g) { poly(g, '#d3dbe0', 9, -14, 12, -14, 12.5, -38, 10.5, -42, 9, -38); poly(g, '#8f6a2f', 6, -14, 15, -14, 15, -12, 6, -12); poly(g, '#5a4020', 9.5, -12, 11.5, -12, 11.5, -7, 9.5, -7); },
    dagger(g) { poly(g, '#d3dbe0', 9, -12, 11, -12, 12, -23, 10, -25); poly(g, '#2f2f33', 7.5, -12, 12.5, -12, 12.5, -10.5, 7.5, -10.5); },
    staff(g) { poly(g, '#a07c4a', 9, -2, 11, -2, 11.5, -36, 9.5, -36); gem(g, 10.5, -39, 3.8, '#7fe0c0'); },
    shield(g, c, c2) { poly(g, c2, 2, -24, 15, -22, 15, -9, 8, -3, 2, -8); poly(g, c, 4, -22, 13, -21, 13, -10, 8, -5.5, 4, -9); poly(g, '#f4e8c8', 7, -19, 10, -18.5, 10, -9, 7, -8); },
  };

  function drawFigure(g, tribe, def) {
    const art = def.art || {}, c = tribe.color, c2 = tribe.color2 || shade(c, -0.5), skin = tribe.skin || '#d8b08c';
    const hat = (tribe.art || {}).hat;
    const fem = (tribe.art || {}).figure === 'feminine' || art.figure === 'feminine';
    const hair = (tribe.art || {}).hair || '#3a2416';
    shadow(g, 0, 0, 11);
    // Long hair falls behind the shoulders
    if (fem) {
      poly(g, shade(hair, -0.1), -6.2, -34, 6.2, -34, 7, -19, 3, -16.5, -3, -16.5, -7, -19);
      poly(g, shade(hair, -0.3), 0, -34, 6.2, -34, 7, -19, 3, -16.5, 0, -17);
    }
    // Legs
    poly(g, shade(c2, -0.1), -5, 0, -1, 0, -1, -11, -5, -11);
    poly(g, shade(c2, -0.3), 1, 0, 5, 0, 5, -11, 1, -11);
    if (fem) { // A wrapped skirt over the legs
      poly(g, shade(c2, 0.1), -8, -4, 0, -2.5, 0, -12, -6.4, -12);
      poly(g, shade(c2, -0.12), 8, -4, 0, -2.5, 0, -12, 6.4, -12);
      poly(g, shade(c, 0.2), -7.6, -5, 7.6, -5, 7.8, -4, 0, -2.5, -7.8, -4);
    }
    // Torso: a trapezoid with two facets
    poly(g, shade(c, 0.05), -7, -10, 0, -8, 0, -25, -6, -25);
    poly(g, shade(c, -0.2), 7, -10, 0, -8, 0, -25, 6, -25);
    poly(g, shade(c2, 0.1), -6.6, -13, 6.6, -13, 6.8, -10.5, 0, -8, -6.8, -10.5);
    // Arms
    poly(g, shade(c, -0.05), -10, -24, -6, -25, -6, -14, -10, -13);
    poly(g, shade(c, -0.25), 10, -24, 6, -25, 6, -14, 10, -13);
    // Head
    poly(g, skin, -5, -25, 0, -24, 0, -33, -5, -33);
    poly(g, shade(skin, -0.18), 5, -25, 0, -24, 0, -33, 5, -33);
    poly(g, '#1f2428', -3.4, -30, -1.6, -30, -1.6, -28, -3.4, -28);
    poly(g, '#1f2428', 1.6, -30, 3.4, -30, 3.4, -28, 1.6, -28);
    if (fem) { // Hair framing the face, with a parting
      poly(g, hair, -5.6, -33, -0.4, -33.4, -0.4, -36.2, -3.4, -36.6, -5.8, -35.2);
      poly(g, shade(hair, -0.2), 5.6, -33, 0.4, -33.4, 0.4, -36.2, 3.4, -36.6, 5.8, -35.2);
      poly(g, hair, -5.6, -33.5, -4.2, -33.5, -4.6, -26.5, -6, -27);
      poly(g, shade(hair, -0.2), 5.6, -33.5, 4.2, -33.5, 4.6, -26.5, 6, -27);
      poly(g, '#b8484f', -1.2, -26.4, 1.2, -26.4, 0.9, -25.8, -0.9, -25.8);
    }
    if (art.hooded) { poly(g, '#2a2a33', -6.5, -24, -6.5, -35, 0, -41, 6.5, -35, 6.5, -24, 3.5, -33, -3.5, -33); poly(g, '#14141a', 0, -41, 6.5, -35, 6.5, -24, 3.5, -33); }
    else if (hat && HATS[hat]) HATS[hat](g, c, c2);
    else if (tribe.art && tribe.art.headPolys) customPolys(g, tribe.art.headPolys, tribe);
    const w = art.weapon;
    if (w && WEAPONS[w]) WEAPONS[w](g, c, c2);
    if (art.polys) customPolys(g, art.polys, tribe);
  }

  function customPolys(g, list, tribe) {
    for (const e of list) {
      if (!e || !Array.isArray(e.p) || e.p.length < 6) continue;
      const col = e.c === 'primary' ? tribe.color : e.c === 'secondary' ? (tribe.color2 || '#333') : e.c === 'skin' ? (tribe.skin || '#d8b08c') : String(e.c || '#888');
      poly(g, col, ...e.p.map(Number));
    }
  }

  function mount(g, kind, tribe) {
    const c = kind === 'warhorse' ? '#5a4b42' : '#a0754a';
    const d = shade(c, -0.25);
    shadow(g, 2, 2, 17);
    poly(g, d, -13, 0, -10, 0, -10, -11, -13, -11);
    poly(g, c, -7, 2, -4, 2, -4, -11, -7, -11);
    poly(g, d, 7, 0, 10, 0, 10, -11, 7, -11);
    poly(g, c, 12, 2, 15, 2, 15, -11, 12, -11);
    poly(g, c, -15, -19, 14, -19, 17, -10, -15, -8);
    poly(g, d, -15, -11, 17, -12, 17, -10, -15, -8);
    poly(g, c, 11, -19, 17, -14, 24, -31, 18, -33);
    poly(g, shade(c, 0.1), 18, -36, 24, -34, 31, -25, 26, -22, 19, -28);
    poly(g, d, -15, -19, -20, -14, -20, -5, -16, -9);
    poly(g, '#2e2620', 16, -33, 20, -34, 18, -25, 13, -19);
    if (kind === 'warhorse') { poly(g, tribe.color, -10, -19, 8, -19, 9, -7, -9, -7); poly(g, tribe.color2 || '#333', -10, -12, 9, -12, 9, -10, -10, -10); }
    else { poly(g, tribe.color, -8, -21, 6, -21, 6, -14, -8, -14); }
  }

  function catapult(g, tribe) {
    shadow(g, 0, 2, 17);
    const c = tribe.color, w = '#7d5d36';
    poly(g, w, -18, -8, 18, -8, 18, -4, -18, -4);
    poly(g, shade(w, -0.2), -18, -4, 18, -4, 16, -1, -16, -1);
    for (const [x, y] of [[-12, 0], [12, 0]]) { g.fillStyle = '#463420'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); g.fillStyle = c; g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill(); }
    poly(g, w, -5, -8, 5, -8, 1, -24, -1, -24);
    poly(g, '#9a7848', -19, -30, -16, -32, 16, -13, 14, -10);
    gem(g, -18, -34, 5, '#8c8c8c');
    poly(g, c, -7, -13, 7, -13, 7, -9, -7, -9);
  }

  function caravan(g, tribe) {
    const c = tribe.color, wood = '#8a673b';
    shadow(g, 0, 3, 24);
    // An ox in front, a tented wagon behind
    poly(g, '#7a5a42', -30, -12, -16, -15, -14, -4, -30, -3);
    poly(g, '#664833', -33, -15, -28, -15, -28, -8, -34, -8);
    for (const x of [-28, -18]) poly(g, '#4d3626', x, -4, x + 3, -4, x + 3, 2, x, 2);
    poly(g, wood, -12, -8, 24, -8, 21, -1, -9, -1);
    poly(g, shade(c, 0.1), -12, -8, -8, -26, 8, -30, 6, -8);
    poly(g, shade(c, -0.2), 6, -8, 8, -30, 20, -25, 24, -8);
    poly(g, '#f6ecd0', -4, -8, -2, -19, 3, -19, 4, -8);
    for (const x of [-4, 15]) { g.fillStyle = '#3f2d1c'; g.beginPath(); g.arc(x, 0, 5.5, 0, 7); g.fill(); g.fillStyle = '#c9ae7c'; g.beginPath(); g.arc(x, 0, 2, 0, 7); g.fill(); }
  }

  function boat(g, kind, tribe) {
    const c = tribe.color, c2 = tribe.color2 || shade(c, -0.5), wood = '#8a673b';
    poly(g, 'rgba(255,255,255,.35)', -24, 4, 0, -5, 24, 4, 0, 13);
    if (kind === 'raft') {
      for (let i = -2; i <= 2; i++) poly(g, i % 2 ? '#8f6e3e' : '#a78450', -15 + i * 4, 2 + i * 2, 11 + i * 4, -8 + i * 2, 14 + i * 4, -6 + i * 2, -12 + i * 4, 4 + i * 2);
      poly(g, '#5e4426', -1, -2, 1, -2, 1, -32, -1, -32);
      poly(g, c, 1, -31, 15, -13, 1, -11);
      poly(g, shade(c, -0.25), 1, -11, 15, -13, 1, -18);
      return;
    }
    if (kind === 'longship') {
      poly(g, wood, -26, -12, -18, -2, 16, -2, 28, -14, 16, 5, -16, 5);
      poly(g, shade(wood, -0.3), -16, 5, 16, 5, 13, 8, -13, 8);
      poly(g, c2, -26, -12, -28, -18, -22, -14);
      poly(g, '#5e4426', -1, -2, 1, -2, 1, -40, -1, -40);
      poly(g, c, -14, -36, 14, -36, 16, -14, -16, -14);
      poly(g, shade(c, -0.22), 0, -36, 14, -36, 16, -14, 0, -14);
      for (let i = -2; i <= 2; i++) gem(g, i * 6.5, 0, 2.6, i % 2 ? c : '#e8dfc8');
      return;
    }
    // Warship
    poly(g, shade(wood, -0.1), -30, -10, -22, 4, 22, 4, 32, -13, 18, -5, -18, -5);
    poly(g, shade(wood, -0.35), -22, 4, 22, 4, 18, 9, -18, 9);
    box(g, -8, -6, 9, 7, c2);
    box(g, 8, -8, 7, 12, shade(wood, 0.15));
    poly(g, '#3c2d1b', -1, -8, 1, -8, 1, -48, -1, -48);
    poly(g, c, -17, -44, 17, -44, 20, -18, -20, -18);
    poly(g, shade(c, -0.22), 0, -44, 17, -44, 20, -18, 0, -18);
    star(g, 0, -31, 6, '#fff4c8');
    poly(g, '#2d2d33', -28, -5, -20, -5, -20, -2, -28, -2);
  }

  function drawUnit(g, type, tribe) {
    const def = T.db.units[type] || { art: {} };
    const art = def.art || {};
    const sc = (art.scale || 1) * 1.28;
    g.save();
    g.scale(sc, sc);
    if (art.model === 'catapult') catapult(g, tribe);
    else if (art.model === 'caravan') caravan(g, tribe);
    else if (art.model === 'raft' || art.model === 'longship' || art.model === 'warship') boat(g, art.model, tribe);
    else if (art.mount) {
      mount(g, art.mount, tribe);
      g.save(); g.translate(0, -16); g.scale(0.82, 0.82);
      drawFigure(g, tribe, def);
      g.restore();
    } else drawFigure(g, tribe, def);
    g.restore();
  }

  // ---------- Sprite cache ----------
  const SS = () => Math.min(2.5, Math.max(1.5, (typeof devicePixelRatio === 'number' ? devicePixelRatio : 2)));

  function makeSprite(l, t, r, b, paint) {
    const c = document.createElement('canvas');
    const s = SS();
    c.width = Math.ceil((r - l) * s); c.height = Math.ceil((b - t) * s);
    const g = c.getContext('2d');
    g.scale(s, s); g.translate(-l, -t);
    g.lineJoin = 'round';
    paint(g);
    return { img: c, x: l, y: t, w: r - l, h: b - t };
  }

  function sprite(id, box2, paint) {
    let s = cache.get(id);
    if (!s) { s = makeSprite(box2[0], box2[1], box2[2], box2[3], paint); cache.set(id, s); }
    return s;
  }

  // Looks up pack art for the most specific key first. Pack art sits with its centre on the
  // tile centre and its bottom edge at the tile's lower corner, unless ax/ay say otherwise.
  function override(keys) {
    for (const k of keys) { const o = A.overrides[k]; if (o) return o; }
    return null;
  }

  A.draw = function (g, s, x, y, flip) {
    if (flip) { g.save(); g.translate(x, y); g.scale(-1, 1); g.drawImage(s.img, s.x, s.y, s.w, s.h); g.restore(); }
    else g.drawImage(s.img, x + s.x, y + s.y, s.w, s.h);
  };

  function fromImage(o) {
    if (o.sprite) return o.sprite;
    const iw = o.img.naturalWidth || o.img.width || 128, ih = o.img.naturalHeight || o.img.height || 128;
    const w = (o.w || HW * 2) * (o.scale || 1), h = w * ih / iw;
    const ax = o.ax === undefined ? 0.5 : o.ax;
    const by = o.ay === undefined ? HH : o.ay;
    o.sprite = { img: o.img, x: -w * ax, y: by - h, w, h };
    return o.sprite;
  }

  A.terrain = function (t, tribeId, frame, base) {
    const id = t.t, tribe = T.db.tribes[tribeId] || Object.values(T.db.tribes)[0], cl = climate(tribe);
    const def = T.db.terrains[id] || {};
    const v = t.v || 0;
    const o = override([`terrain.${id}.${tribeId}`, `terrain.${id}`]);
    if (o && !base) return fromImage(o);
    if (id === 'shallow') return sprite(`w${v}${frame}s`, [-50, -30, 50, 30], g => water(g, A.palette.shallow, v, frame, false));
    if (id === 'ocean') return sprite(`w${v}${frame}o`, [-50, -30, 50, 30], g => water(g, A.palette.ocean, v, frame, true));
    if (def.water) return sprite(`w${v}${frame}${id}`, [-50, -30, 50, 30], g => water(g, def.color || A.palette.shallow, v, frame, false));
    const key = `t.${id}.${tribeId}.${v}.${A.season || ''}`;
    if (base) {
      const c0 = id === 'forest' ? shade(cl.ground || '#a9b76a', -0.1) : id === 'mountain' ? shade(cl.mountain || '#888', 0.16) : (def.color || cl.ground || '#a9b76a');
      return sprite(key + '.base', [-50, -30, 50, 42], g => ground(g, c0, v));
    }
    if (id === 'forest') return sprite(key, [-52, -60, 52, 42], g => forest(g, cl, (tribe.art || {}).tree || 'round', v));
    if (id === 'mountain') return sprite(key, [-52, -70, 52, 42], g => mountain(g, cl, v));
    return sprite(key + '.base', [-50, -30, 50, 42], g => ground(g, def.color || cl.ground || '#a9b76a', v));
  };

  A.ice = v => { const o = override(['ice']); return o ? fromImage(o) : sprite('ice' + v, [-50, -30, 50, 30], g => ice(g, v)); };
  A.flood = v => sprite('flood' + v, [-50, -30, 50, 30], g => flood(g, v));
  A.raftwork = () => sprite('raftwork', [-50, -30, 50, 36], g => { // what a floating city stands on
    for (let i = -4; i <= 4; i++) { const a = i / 9, w = i % 2 ? '#9b7a48' : '#b08f58'; poly(g, w, (a - 0.5) * HW + 2, (a + 0.5) * HH - 4, (a + 0.5) * HW, (a - 0.5) * HH, (a + 0.6) * HW, (a - 0.4) * HH, (a - 0.4) * HW + 2, (a + 0.6) * HH - 4); }
  });
  A.resource = function (id) {
    const o = override([`resource.${id}`]);
    if (o) return fromImage(o);
    return sprite('r.' + id, [-36, -40, 36, 40], g => (RES[id] || (q => genericResource(q, T.db.resources[id] || {})))(g));
  };
  A.ruin = () => { const o = override(['ruin']); return o ? fromImage(o) : sprite('ruin', [-30, -32, 30, 26], ruin); };
  A.village = (tribeId) => {
    const o = override([`village.${tribeId}`, 'village']);
    if (o) return fromImage(o);
    const cl = climate(T.db.tribes[tribeId] || {});
    return sprite('v.' + tribeId + (A.season || ''), [-30, -30, 30, 26], g => village(g, cl));
  };
  A.building = function (id, tribeId) {
    const o = override([`building.${id}.${tribeId}`, `building.${id}`]);
    if (o) return fromImage(o);
    const tribe = T.db.tribes[tribeId] || Object.values(T.db.tribes)[0];
    return sprite(`b.${id}.${tribeId}`, [-34, -64, 34, 36], g => {
      const f = BUILD[id];
      if (f) f(g, tribe.color, tribe.climate || {}, (tribe.art || {}).tree);
      else { box(g, 0, 8, 16, 14, '#cfc5ad'); pyramid(g, 0, -6, 19, 13, tribe.color); }
    });
  };
  // For src/client/landmarks.js: a cached sprite, unless a texture pack has its own
  A.cached = (keys, id, box2, paint) => { const o = override(keys); return o ? fromImage(o) : sprite(id, box2, paint); };
  A.climate = tribeId => climate(T.db.tribes[tribeId] || {});
  A.city = function (level, tribeId, capital) {
    const lv = Math.min(level, 8);
    const o = override([`city.${lv}.${tribeId}`, `city.${tribeId}`, `city.${lv}`, 'city']);
    if (o) return fromImage(o);
    const tribe = T.db.tribes[tribeId] || Object.values(T.db.tribes)[0];
    return sprite(`c.${lv}.${tribeId}.${capital ? 1 : 0}${A.season || ''}`, [-46, -116, 46, 30], g => city(g, lv, tribe, { capital, climate: climate(tribe) }));
  };
  // Stone walls, or timber ones around a city with a palisade
  const wallOf = wood => (wood ? '#9a7448' : '#b8b2a0');
  A.wallsFront = (tribeId, wood) => sprite(`wf.${tribeId}.${!!wood}`, [-46, -18, 46, 30], g => walls(g, (T.db.tribes[tribeId] || {}).color || '#888', wallOf(wood)));
  A.wallsBack = (tribeId, wood) => sprite(`wb.${tribeId}.${!!wood}`, [-44, -42, 44, 6], g => wallsBack(g, (T.db.tribes[tribeId] || {}).color || '#888', wallOf(wood)));
  A.unit = function (type, tribeId) {
    const o = override([`unit.${type}.${tribeId}`, `unit.${type}`]);
    if (o) { const s0 = fromImage({ ...o, w: o.w || 56, ay: o.ay === undefined ? 4 : o.ay }); return s0; }
    const tribe = T.db.tribes[tribeId] || Object.values(T.db.tribes)[0];
    const big = (((T.db.units[type] || {}).art || {}).scale || 1);
    return sprite(`u.${type}.${tribeId}`, [-46 * big, -78 * big, 46 * big, 18], g => drawUnit(g, type, tribe));
  };
  A.cloud = (v) => { const o = override(['cloud']); return o ? fromImage(o) : sprite('cl' + v, [-52, -34, 52, 44], g => cloud(g, v)); };
  // Drawn at a size for menus: a tribe badge as a data URL.
  A.portrait = function (tribeId, px) {
    const tribe = T.db.tribes[tribeId];
    if (!tribe) return '';
    const o = override([`portrait.${tribeId}`]);
    if (o) return o.img.src;
    px = px || 96;
    const c = document.createElement('canvas');
    c.width = c.height = px;
    const g = c.getContext('2d');
    const s = px / 72;
    g.scale(s, s); g.translate(36, 60);
    g.save(); g.scale(1.25, 1.25); drawFigure(g, tribe, { art: { weapon: ((T.db.units[tribe.startUnit] || {}).art || {}).weapon || 'club' } }); g.restore();
    return c.toDataURL();
  };
  /* A small picture of a mosaic pattern: tiles with what belongs on each. `shape` is a list of
     [dx, dy, word], as in T.db.mosaicShapes. */
  A.mosaicPicture = function (shape, tribeId, px) {
    const xs = shape.map(([x, y]) => (x - y) * HW), ys = shape.map(([x, y]) => (x + y) * HH);
    const l = Math.min(...xs) - HW - 4, r = Math.max(...xs) + HW + 4, top = Math.min(...ys) - HH - 34, bot = Math.max(...ys) + HH + 16;
    const s = px / Math.max(r - l, bot - top), c = document.createElement('canvas');
    c.width = c.height = px;
    const g = c.getContext('2d');
    g.translate((px - (r - l) * s) / 2 - l * s, (px - (bot - top) * s) / 2 - top * s); g.scale(s, s);
    const words = [...shape].sort((a, b) => a[0] + a[1] - b[0] - b[1]);
    for (const [dx, dy, w] of words) {
      const x = (dx - dy) * HW, y = (dx + dy) * HH, acts = Object.values(T.db.actions).find(a => a.building === w), need = (acts && acts.need) || {};
      const terr = T.db.terrains[w] ? w : [].concat(need.terrain || 'field')[0];
      A.draw(g, A.terrain({ t: terr, v: (dx + dy * 3 + 9) % 5 }, tribeId, 0, terr === 'forest' || terr === 'mountain'), x, y);
      if (terr === 'forest' || terr === 'mountain') A.draw(g, A.terrain({ t: terr, v: 1 }, tribeId, 0), x, y);
      if (w === 'road') for (const [a, b] of [[1, 0], [-1, 0]]) { g.strokeStyle = A.palette.road; g.lineWidth = 11; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (a - b) * HW * 0.5, y + (a + b) * HH * 0.5); g.stroke(); }
      if (w === 'city') A.draw(g, A.city(2, tribeId, false), x, y);
      const b = w === 'anytemple' ? 'temple' : w;
      if (T.db.buildings[b]) A.draw(g, A.building(b, tribeId), x, y);
    }
    return c.toDataURL();
  };
  A.unitIcon = function (type, tribeId, px) {
    px = px || 64;
    const c = document.createElement('canvas');
    c.width = c.height = px;
    const g = c.getContext('2d');
    const big = (((T.db.units[type] || {}).art || {}).scale || 1);
    const s = px / 92 / Math.max(1, big * 0.8);
    const o = override([`unit.${type}.${tribeId}`, `unit.${type}`]);
    if (o) { g.drawImage(o.img, 0, 0, px, px); return c.toDataURL(); }
    g.translate(px / 2 - (s * 2), px * 0.82); g.scale(s, s);
    drawUnit(g, type, T.db.tribes[tribeId]);
    return c.toDataURL();
  };

  // Every key a texture pack can replace, for the pack guide and template export
  A.keys = function () {
    const out = [];
    for (const id of Object.keys(T.db.terrains)) out.push(`terrain.${id}`);
    for (const tr of T.db.tribeIds) { out.push(`terrain.field.${tr}`, `terrain.forest.${tr}`, `terrain.mountain.${tr}`); }
    for (const id of Object.keys(T.db.resources)) out.push(`resource.${id}`);
    for (const id of Object.keys(T.db.buildings)) out.push(`building.${id}`);
    for (const id of Object.keys(T.db.units)) out.push(`unit.${id}`);
    for (const id of T.db.mosaicIds) out.push(`mosaic.${id}`);
    for (const tr of T.db.tribeIds) out.push(`unit.warrior.${tr}`, `city.${tr}`, `portrait.${tr}`);
    for (let i = 1; i <= 8; i++) out.push(`city.${i}`);
    out.push('city', 'village', 'ruin', 'cloud', 'ice');
    return out;
  };

  // Texture packs ----------------------------------------------------------
  A.clearCache = function () { cache.clear(); tints.clear(); for (const o of Object.values(A.overrides)) delete o.sprite; };
  A.setPacks = async function (packs, extraTextureSources) {
    A.overrides = {};
    A.palette = { ...BASE_PALETTE };
    const sources = [...(extraTextureSources || []), ...(packs || [])];
    const jobs = [];
    for (const p of sources) {
      if (p.palette) for (const [k, v] of Object.entries(p.palette)) if (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v)) A.palette[k] = v;
      for (const [k, spec] of Object.entries(p.textures || {})) {
        const conf = typeof spec === 'string' ? { src: spec } : spec;
        if (!conf || typeof conf.src !== 'string' || !/^data:image\/(png|jpeg|webp|gif|svg\+xml)[;,]/.test(conf.src)) continue;
        jobs.push(new Promise(res => {
          const img = new Image();
          img.onload = () => { A.overrides[k] = { img, scale: conf.scale, w: conf.w, ax: conf.ax, ay: conf.ay }; res(); };
          img.onerror = () => res();
          img.src = conf.src;
        }));
      }
    }
    await Promise.all(jobs);
    A.clearCache();
  };
})();
