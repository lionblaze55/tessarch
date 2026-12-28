// Mods, texture packs and the tribe creator.
(function () {
  const T = globalThis.T, A = T.Art, M = T.Mods;
  const UI = T.UI;
  const { $, h, btn, toast, confirmBox, saveFile, pickFile, tribeImg, show, screen } = T.UIkit;

  // ---------- Mods ----------
  function report(box, res) {
    const kids = [];
    if (res.ok) kids.push(h('div.msg.ok', {}, `Installed ${(res.mod || res.pack).name}.`));
    if (res.errors && res.errors.length) kids.push(h('div.msg.err', {}, 'This file was not installed:', h('ul', {}, res.errors.map(e => h('li', {}, e)))));
    if (res.warnings && res.warnings.length) kids.push(h('div.msg', {}, 'Things to check:', h('ul', {}, res.warnings.map(e => h('li', {}, e)))));
    box.replaceChildren(...kids);
  }

  function importer(box, after, accept) {
    const paste = h('textarea', { id: 'paste-mod', placeholder: 'Or paste mod JSON here', 'aria-label': 'Mod JSON' });
    return h('div.card', {},
      h('h3', {}, 'Add from a file'),
      h('p.small', {}, 'A .json file, or a .zip with a manifest.json and images.'),
      btn('Choose file', () => pickFile('.json,.zip,application/json,application/zip', async (buf, name) => {
        try { const r = await M.importBlob(buf, name); await after(); report($('#report'), r); }
        catch (e) { box.replaceChildren(h('div.msg.err', {}, e.message)); }
      }), 'gold wide'),
      paste,
      btn('Install pasted JSON', async () => {
        try { const r = await M.importObject(JSON.parse(paste.value)); await after(); report($('#report'), r); }
        catch (e) { box.replaceChildren(h('div.msg.err', {}, e instanceof SyntaxError ? 'That text is not valid JSON.' : e.message)); }
      }, 'wide'));
  }

  async function showMods() {
    const box = h('div', { id: 'report' });
    const again = async () => { await M.applyAll(); await showMods(); };
    const item = (m, i) => h('div.item', {},
      h('button.toggle' + (m.enabled ? '.on' : ''), { type: 'button', 'aria-label': (m.enabled ? 'Turn off ' : 'Turn on ') + m.name, click: async () => { m.enabled = !m.enabled; await M.persist(); again(); } }),
      h('div.grow', {}, h('b', {}, m.name), h('div.small', {}, `${m.version ? 'v' + m.version : ''}${m.author ? ' · ' + m.author : ''}`), h('div.small', {}, m.description || '')),
      h('div.stack', { style: 'gap:4px' },
        i > 0 ? btn('Up', async () => { [M.mods[i - 1], M.mods[i]] = [M.mods[i], M.mods[i - 1]]; await M.persist(); again(); }, 'small') : null,
        btn('File', () => { const c = { ...m }; delete c.enabled; saveFile(m.id + '.json', JSON.stringify(c, null, 1)); }, 'small'),
        btn('Delete', () => confirmBox(`Delete ${m.name}?`, 'Saved games keep their own copy of it.', 'Delete', async () => { M.mods.splice(i, 1); await M.persist(); again(); }, true), 'small danger')));
    const body = h('div.stack', {},
      box,
      h('div.row', {},
        btn('Create a tribe', () => showForge(), 'gold grow'),
        btn('Modding guide', () => UI.showGuide('mods'), 'grow')),
      h('h3', {}, 'Installed'),
      M.mods.length ? h('div.stack', {}, M.mods.map(item)) : h('p.small', {}, 'No mods yet. Install the sample to see what a mod can do.'),
      M.mods.length > 1 ? h('p.small', {}, 'Mods apply from top to bottom, so a later mod wins any conflict.') : null,
      !M.mods.some(m => m.id === M.SAMPLE_MOD.id) ? btn('Install sample mod: Emberwild, 2 new tribes', async () => { await M.installMod(M.SAMPLE_MOD); again(); }, 'wide') : null,
      importer(box, () => again()),
      btn('Export the core rules as a mod template', () => saveFile('tessarch-core-rules.json', JSON.stringify(T.BASE, null, 1)), 'ghost wide'));
    show(screen('Mods', UI.showMenu, body));
  }

  async function showPacks() {
    const box = h('div', { id: 'report' });
    const again = async () => { await M.applyAll(); await showPacks(); };
    const item = (p, i) => h('div.item', {},
      h('button.toggle' + (p.enabled ? '.on' : ''), { type: 'button', 'aria-label': (p.enabled ? 'Turn off ' : 'Turn on ') + p.name, click: async () => { p.enabled = !p.enabled; await M.persist(); again(); } }),
      h('div.grow', {}, h('b', {}, p.name), h('div.small', {}, `${Object.keys(p.textures || {}).length} textures${p.palette ? ', custom palette' : ''}`), h('div.small', {}, p.description || '')),
      h('div.stack', { style: 'gap:4px' },
        btn('File', () => { const c = { ...p }; delete c.enabled; saveFile(p.id + '.json', JSON.stringify(c, null, 1)); }, 'small'),
        btn('Delete', () => confirmBox(`Delete ${p.name}?`, 'You can install it again from its file.', 'Delete', async () => { M.packs.splice(i, 1); await M.persist(); again(); }, true), 'small danger')));
    const pal = { shallow: A.palette.shallow, ocean: A.palette.ocean, cloud: A.palette.cloud, bg: A.palette.bg, road: A.palette.road };
    const labels = { shallow: 'Shallow water', ocean: 'Ocean', cloud: 'Unseen land', bg: 'Background', road: 'Roads' };
    const body = h('div.stack', {},
      box,
      h('p', {}, 'Packs change how the game looks without changing its rules, so players on the same game can each use their own.'),
      h('h3', {}, 'Installed'),
      M.packs.length ? h('div.stack', {}, M.packs.map(item)) : h('p.small', {}, 'No texture packs yet.'),
      !M.packs.some(p => p.id === M.SAMPLE_PACK.id) ? btn('Install sample pack: Nightfall', async () => { await M.installPack(M.SAMPLE_PACK); again(); }, 'wide') : null,
      importer(box, () => again()),
      h('div.card', {}, h('h3', {}, 'Make a palette pack'),
        h('div.fields', {}, Object.keys(pal).map(k => h('label.field', {}, labels[k], h('input', { type: 'color', id: 'pal-' + k, value: pal[k], on: { input: e => { pal[k] = e.target.value; } } })))),
        btn('Save as pack', async () => { await M.installPack({ format: T.PACK_FORMAT, id: 'palette-' + Date.now().toString(36), name: 'My palette', palette: { ...pal } }); again(); }, 'wide')),
      btn('Export a pack template with every texture key', () => {
        const textures = {};
        for (const k of A.keys()) textures[k] = '';
        saveFile('tessarch-pack-template.json', JSON.stringify({ format: T.PACK_FORMAT, id: 'my-pack', name: 'My pack', version: '1.0.0', author: '', palette: { ...pal }, textures }, null, 1));
      }, 'ghost wide'),
      btn('Texture pack guide', () => UI.showGuide('packs'), 'ghost wide'));
    show(screen('Texture packs', UI.showMenu, body));
  }

  // ---------- Tribe creator ----------
  function showForge() {
    const st = {
      name: 'Saltmere', color: '#d1567a', color2: '#4d1730', skin: '#d8b08c', ground: '#a4c07a', forest: '#548f5a', mountain: '#83878f',
      startTech: 'fishing', startUnit: 'warrior', hat: 'shell', tree: 'palm', house: 'stilts', stars: 0, disc: 0, figure: '', hair: '#3a2416', growth: '',
      forestM: 1, mountM: 1, foodM: 1, cities: 'Saltmere, Brack, Tidewell, Oyster Row, Marram, Gullhaven, Sandwick, Kelpie',
      desc: 'A people of salt flats and tide pools.',
    };
    const HATS = ['sunhat', 'horned', 'shell', 'hood', 'turban', 'helm', 'diadem', 'furcap', 'feathers'];
    const TREES = ['round', 'pine', 'palm', 'birch', 'cactus', 'dead', 'blossom', 'frost', 'jungle'];
    const HOUSES = ['hut', 'stone', 'stilts', 'log', 'tent', 'tower', 'dome', 'igloo', 'treehut'];
    const slug = () => st.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tribe';
    const build = () => {
      const id = slug();
      return {
        format: T.MOD_FORMAT, api: 2, id: 'tribe-' + id, name: st.name + ' tribe', version: '1.0.0', author: '',
        description: st.desc,
        content: { tribes: { [id]: {
          name: st.name, color: st.color, color2: st.color2, skin: st.skin, desc: st.desc,
          startTech: st.startTech, startUnit: st.startUnit,
          perks: Object.assign({ startStars: st.stars, techDiscount: st.disc }, st.growth ? { growth: st.growth } : {}),
          climate: { ground: st.ground, forest: st.forest, trunk: '#6b4f2a', mountain: st.mountain, snow: '#f4f4ef', mods: { forest: st.forestM, mountain: st.mountM, fruit: st.foodM, crop: st.foodM } },
          art: Object.assign({ hat: st.hat, tree: st.tree, house: st.house }, st.figure ? { figure: st.figure, hair: st.hair } : {}),
          cities: st.cities.split(',').map(s => s.trim()).filter(Boolean),
        } } },
      };
    };
    const preview = h('div.forgeview', {});
    const repaint = () => {
      const mod = build();
      const id = Object.keys(mod.content.tribes)[0];
      const prevTribe = T.db.tribes[id];
      T.db.tribes[id] = mod.content.tribes[id];
      preview.replaceChildren(tribeImg(id, 192), h('div', {}, h('b', {}, st.name), h('p.small', {}, st.desc)));
      if (prevTribe) T.db.tribes[id] = prevTribe; else delete T.db.tribes[id];
    };
    const text = (k, label) => h('label.field', {}, label, h('input', { type: 'text', id: 'forge-' + k, value: st[k], maxLength: k === 'name' ? 24 : 300, on: { input: e => { st[k] = e.target.value; repaint(); } } }));
    const color = (k, label) => h('label.field', {}, label, h('input', { type: 'color', id: 'forge-' + k, value: st[k], on: { input: e => { st[k] = e.target.value; repaint(); } } }));
    const sel = (k, label, opts) => h('label.field', {}, label, h('select', { id: 'forge-' + k, on: { change: e => { st[k] = e.target.value; repaint(); } } }, opts.map(([v, n]) => h('option', { value: v, selected: st[k] === v }, n))));
    const cap = s => s[0].toUpperCase() + s.slice(1);
    const num = (k, label, opts) => h('label.field', {}, label, h('select', { id: 'forge-' + k, on: { change: e => { st[k] = +e.target.value; } } }, opts.map(([v, n]) => h('option', { value: v, selected: st[k] === v }, n))));
    const amount = [[0.4, 'Little'], [1, 'Normal'], [1.7, 'Plenty']];
    const box = h('div', { id: 'report' });
    const body = h('div.stack', {},
      h('div.card', {}, preview),
      h('div.card', {}, h('h3', {}, 'Identity'), text('name', 'Name'), text('desc', 'Description'), text('cities', 'City names, separated by commas'),
        h('div.fields', {}, color('color', 'Main colour'), color('color2', 'Dark colour'), color('skin', 'Skin')),
        h('div.fields', {}, sel('hat', 'Headwear', HATS.map(x => [x, cap(x)])), sel('tree', 'Trees', TREES.map(x => [x, cap(x)])), sel('house', 'Houses', HOUSES.map(x => [x, cap(x)]))),
        h('div.fields', {}, sel('figure', 'Figures', [['', 'Men'], ['feminine', 'Women']]), color('hair', 'Hair'))),
      h('div.card', {}, h('h3', {}, 'Homeland'),
        h('div.fields', {}, color('ground', 'Ground'), color('forest', 'Leaves'), color('mountain', 'Rock')),
        h('div.fields', {}, num('forestM', 'Forest', amount), num('mountM', 'Mountains', amount), num('foodM', 'Fruit and crops', amount))),
      h('div.card', {}, h('h3', {}, 'Start'),
        h('div.fields', {},
          sel('startTech', 'Technology', T.db.techIds.map(t => [t, T.db.techs[t].name])),
          sel('startUnit', 'Unit', Object.keys(T.db.units).filter(u => !T.db.units[u].naval).map(u => [u, T.db.units[u].name])),
          num('stars', 'Extra tesserae', [[-2, '-2'], [0, 'None'], [2, '+2'], [4, '+4']]),
          num('disc', 'Cheaper tech', [[0, 'No'], [1, '1 tessera less'], [2, '2 tesserae less']]),
          sel('growth', 'First growth', [['', 'Best for the homeland'], ...Object.values(T.db.actions).filter(a => a.pop && a.need && a.need.resource).map(a => [a.need.resource, T.db.resources[a.need.resource].name + ' (' + T.db.techs[a.tech].name + ')'])])),
        h('p.small', {}, 'The capital always gets two of its growth resource, so it can level up with at most one technology.')),
      box,
      h('div.row', {},
        btn('Save tribe', async () => {
          const r = await M.installMod(build());
          if (r.ok) { await M.applyAll(); showMods(); setTimeout(() => toast(`${st.name} is ready in the tribe list.`), 50); }
          else report(box, r);
        }, 'gold grow'),
        btn('Save as file', () => saveFile(build().id + '.json', JSON.stringify(build(), null, 1)), 'grow')));
    repaint();
    show(screen('Create a tribe', showMods, body));
  }


  Object.assign(UI, { showForge, showMods, showPacks });
})();
