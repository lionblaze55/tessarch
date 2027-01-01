// The in-game guide: how to play, mods, texture packs, multiplayer.
(function () {
  const T = globalThis.T;
  const UI = T.UI;
  const { h, btn, iconBtn, sheet, show, screen } = T.UIkit;

  // ---------- Guide ----------
  function showGuide(tab, inGame) {
    const SKILLS = Object.entries(T.db.skills).map(([k, v]) => h('li', {}, h('b', {}, k[0].toUpperCase() + k.slice(1)), ': ' + v));
    const content = {
      play: [
        inGame ? null : btn('Practise in short lessons', () => T.Tutorial.open(), 'gold'),
        h('h3', {}, 'Your turn'),
        h('p', {}, 'Each turn your cities earn tesserae, the gold stones at the top of the screen. Spend them on technology, buildings and units, then tap End turn. Every unit may move and attack once a turn.'),
        h('h3', {}, 'Using the map'),
        h('ul', {}, h('li', {}, 'Drag to move around. Pinch or use the wheel to zoom.'), h('li', {}, 'Tap a unit to see where it can go. White diamonds are moves, red outlines are attacks, with the expected damage shown.'), h('li', {}, 'Tap a tile to see what you can build. Tap a second time to look under a unit.'), h('li', {}, 'Tap your city to train units.')),
        h('h3', {}, 'Growing cities'),
        h('p', {}, 'Harvests and buildings add population inside a city’s borders. When a city fills up it gains a level, earns more tesserae and supports more units. At level 3 its border grows.'),
        h('h3', {}, 'Mosaics'),
        h('p', {}, 'A mosaic is a bonus for where you put your buildings. A road on each side of a city, for example, makes a Market, and that city earns 2 more tesserae every turn. It costs nothing on top of the roads. Tap a city, then Mosaics, then Show, and the map marks where each piece goes. The bonus lasts while every piece stands, and an enemy who pillages one breaks it. One pattern belongs to your tribe alone. Start with that one.'),
        T.db.mosaicIds.length ? h('div.patterns', {}, T.db.mosaicIds.map(id => h('div', {}, h('img', { src: T.patternImg(id, [].concat(T.db.mosaics[id].tribe || T.db.tribeIds[0])[0]), alt: '', width: 84, height: 84 }), h('b', {}, T.db.mosaics[id].name), T.db.mosaics[id].tribe ? h('i', {}, [].concat(T.db.mosaics[id].tribe).map(q => (T.db.tribes[q] || {}).name).join(', ') + ' only') : null, h('span', {}, T.mosaicText(id))))) : null,
        h('h3', {}, 'The Grand Mosaic'),
        h('p', {}, `With ${T.db.rules.grand.kinds} different mosaics standing you can lay keystones around your capital, one a turn. Four of them, on its sides or on its corners, make the Grand Mosaic. If it stands for ${T.db.rules.grand.hold} turns you win. Everyone is told when somebody starts, and pillaging one keystone sets the count back.`),
        (T.db.seasons || []).length ? [h('h3', {}, 'Seasons'), h('p', {}, 'The seasons follow each other in the same order all game. Some mosaics pay more or less depending on the season. Tap the season at the top of the screen for the calendar.'), h('ul', {}, T.db.seasons.map(q => h('li', {}, h('b', {}, q.name), ': ' + q.desc)))] : null,
        h('h3', {}, 'Tribe powers'),
        h('ul', {}, T.db.tribeIds.filter(id => T.db.tribes[id].power).map(id => h('li', {}, h('b', {}, T.db.tribes[id].name), ': ' + T.db.tribes[id].power.desc))),
        h('h3', {}, 'Daily map'),
        h('p', {}, 'One map a day, the same for everyone, played for the highest score. Share your result as a link and a friend can try the same map.'),
        h('h3', {}, 'Claiming land'),
        h('p', {}, 'Move a unit onto a village and claim it on your next turn. Enemy cities work the same way. Search ruins for technology, tesserae or new units. A unit that starts its turn on an enemy building can pillage it.'),
        h('h3', {}, 'Combat'),
        h('p', {}, 'Damage depends on attack, defence and remaining health. Forests, mountains and walls protect units once you know the right technology. Three kills let a unit become a veteran.'),
        h('h3', {}, 'Sea travel'),
        h('p', {}, 'With Fishing, build a port. A land unit stepping onto it becomes a raft, then returns to land by moving onto the shore. Upgrade ships at a port.'),
        h('h3', {}, 'Winning'),
        h('p', {}, `Conquest: be the last tribe with a city. Renown: have the top score after ${T.db.rules.renownTurns} turns.`),
        h('h3', {}, 'Unit skills'),
        h('ul', {}, SKILLS),
      ],
      mods: [
        h('p', {}, 'A mod is a JSON file, or a zip with a manifest.json and images. The core rules use the same format, so a mod can change anything: export the core rules from the Mods screen to see every value.'),
        h('h3', {}, 'The smallest tribe mod'),
        h('pre', {}, `{
  "format": "tessarch-mod",
  "id": "ashwalkers",
  "name": "Ashwalkers",
  "version": "1.0.0",
  "content": {
    "tribes": {
      "ashwalkers": {
        "name": "Ashwalkers",
        "color": "#d4552b",
        "color2": "#3a1408",
        "startTech": "climbing",
        "startUnit": "warrior",
        "climate": {
          "ground": "#8c7a6a", "forest": "#5a5a30",
          "trunk": "#3a2a1a", "mountain": "#5a4a4a",
          "snow": "#e8d8c8",
          "mods": { "mountain": 1.5 }
        },
        "art": { "hat": "helm", "tree": "dead", "house": "tower" },
        "cities": ["Ashgate", "Cinder Row", "Basalt"]
      }
    }
  }
}`),
        h('h3', {}, 'What each section does'),
        h('ul', {},
          h('li', {}, h('code', {}, 'tribes'), ': colours, climate, starting tech and unit, city names, art style. ', h('code', {}, 'perks'), ' supports startStars, techDiscount, freeTechs, startUnits, trainDiscount, unitOverrides, waterBias, growth, growthCount and the powers of the built-in tribes: regrow, tunnels, floatCities, hideIn, nomad, bounty, cityIncome, copyTech, freeze, snare, swift and actions.  "growth" names the resource every capital is promised two of, so a tribe whose start tech harvests nothing can still grow after one tech. "art.figure": "feminine" draws women with long hair in "art.hair".'),
          h('li', {}, h('code', {}, 'units'), ': hp, atk, def, mv, rng, cost, tech, skills, upgrades, naval, noTrain. ', h('code', {}, 'art'), ' picks a weapon, mount, scale and model, or draws extra polygons.'),
          h('li', {}, h('code', {}, 'techs'), ': name, tier, requires and desc. The tree builds itself from "requires".'),
          h('li', {}, h('code', {}, 'actions'), ': anything done on a tile. ', h('code', {}, 'need'), ' sets the conditions, then cost, pop, stars, building, terrain, resource and road set the results.'),
          h('li', {}, h('code', {}, 'buildings'), ': score, income, popAdj, incomeAdj, uniquePerCity, temple.'),
          h('li', {}, h('code', {}, 'terrains'), ' and ', h('code', {}, 'resources'), ': how the map generator places new land types and harvests.'),
          h('li', {}, h('code', {}, 'mosaics'), ': name, desc, color, grids and effect. A grid is drawn in words, row by row, such as "farm windmill farm".'),
          h('li', {}, h('code', {}, 'seasons'), ': the list of seasons in order, with turns and effect.'),
          h('li', {}, h('code', {}, 'rewards'), ', ', h('code', {}, 'tasks'), ', ', h('code', {}, 'maps'), ', ', h('code', {}, 'rules'), ': city level rewards, monuments, map presets and every combat and economy number.')),
        h('h3', {}, 'Changing and removing'),
        h('p', {}, 'Values merge, so changing one number takes one line. To take something out, list it under "remove".'),
        h('pre', {}, `{
  "format": "tessarch-mod", "id": "strong-warriors",
  "name": "Strong warriors", "version": "1.0.0",
  "requires": [],
  "content": { "units": { "warrior": { "atk": 3 } } },
  "remove": { "tribes": ["vorn"] }
}`),
        h('h3', {}, 'Art in a mod'),
        h('p', {}, 'Add a "textures" section, or images in a zip, using the keys from the texture pack guide. A tribe’s headwear can also be drawn from polygons with art.headPolys. The sample mod shows how.'),
        h('h3', {}, 'Sharing'),
        h('p', {}, 'Saves and multiplayer carry the mods they need, so a friend does not have to install anything to join your game or open your save.'),
      ],
      packs: [
        h('p', {}, 'A texture pack replaces art and colours. It never changes rules, so it works in any game, including multiplayer.'),
        h('h3', {}, 'Format'),
        h('pre', {}, `{
  "format": "tessarch-texture-pack",
  "id": "my-pack",
  "name": "My pack",
  "palette": { "ocean": "#163a5c", "shallow": "#2f6f8f" },
  "textures": {
    "unit.warrior": "data:image/png;base64,...",
    "unit.warrior.solmere": { "src": "data:image/png;base64,...", "w": 60 },
    "terrain.forest": { "src": "data:image/svg+xml,...", "w": 96, "ay": 28 }
  }
}`),
        h('p', {}, 'For a zip, put images in folders and name them after the key: textures/unit/warrior.png becomes unit.warrior. The zip needs a manifest.json with the format, id and name.'),
        h('h3', {}, 'Placing images'),
        h('ul', {}, h('li', {}, 'Images sit centred on the tile, with their lower edge at the tile’s lower corner.'), h('li', {}, h('code', {}, 'w'), ' sets the width in map units. A tile is 96 wide and 56 tall.'), h('li', {}, h('code', {}, 'ax'), ' moves the horizontal anchor from 0 to 1. ', h('code', {}, 'ay'), ' moves the lower edge in map units from the tile centre.')),
        h('h3', {}, 'Keys'),
        h('p', {}, 'A key with a tribe name, such as terrain.forest.brannoch, wins over the general terrain.forest. Export the template to get every key.'),
        h('ul', {}, ['terrain.<id>', 'terrain.<id>.<tribe>', 'resource.<id>', 'building.<id>', 'unit.<id>', 'unit.<id>.<tribe>', 'city.<level>', 'city.<tribe>', 'portrait.<tribe>', 'village', 'ruin', 'cloud', 'ice'].map(k => h('li', {}, h('code', {}, k)))),
        h('h3', {}, 'Palette names'),
        h('p', {}, 'shallow, ocean, ice, cloud, cloudShade, bg, road, neutral and neutralDark. "cloud" covers land nobody has seen.'),
      ],
      multi: [
        h('h3', {}, 'Room code, over the internet'),
        h('ol', {}, h('li', {}, 'Tap Multiplayer, then Host. You get a room code and a link.'), h('li', {}, 'Send the link, or read out the code. The link opens the game in a browser, already in your room.'), h('li', {}, 'When everyone is in, tap Start game.')),
        h('p.small', {}, 'The players connect to each other directly. A public matchmaking server only introduces them. This needs the internet and is not available inside claude.ai.'),
        h('h3', {}, 'Option 1: direct WiFi link, no computer needed'),
        h('ol', {}, h('li', {}, 'Open the game on each phone, all on the same WiFi.'), h('li', {}, 'On one phone tap Multiplayer, then Host, then Create an invite.'), h('li', {}, 'On the other tap Join and scan or paste the invite. It shows a reply.'), h('li', {}, 'Scan or paste the reply on the host. The phones link up, and the game then runs over WiFi with no internet.'), h('li', {}, 'Repeat for each extra phone, then tap Start game.')),
        h('h3', {}, 'Option 2: LAN hub, the easiest for groups'),
        h('ol', {}, h('li', {}, 'On a computer on your WiFi, or on an Android phone in Termux, run: node tessarch-lan.js'), h('li', {}, 'Open the address it prints on each phone.'), h('li', {}, 'One phone hosts and reads out a four-letter room code. The others enter it.')),
        h('h3', {}, 'Option 3: shared link'),
        h('p', {}, 'When the game is opened from its published link, people you share it with as Contributors can join with a room code. This uses the internet.'),
        h('h3', {}, 'Good to know'),
        h('ul', {}, h('li', {}, 'The host’s phone holds the true game. Keep its screen on.'), h('li', {}, 'If a guest drops out, the computer plays for them until they rejoin with the same name. Use a room code, or a new invite from the host’s game menu.'), h('li', {}, 'Any player can export the game to a file, so the host can continue on another phone.'), h('li', {}, 'Guest WiFi often blocks phones from seeing each other. A phone hotspot works well if that happens.')),
      ],
    };
    const titles = { play: 'Play', mods: 'Mods', packs: 'Texture packs', multi: 'Multiplayer' };
    const tabs = h('div.tabs', {}, Object.keys(titles).map(k => btn(titles[k], () => showGuide(k, inGame), k === tab ? 'active small' : 'small')));
    const body = h('div.prose', {}, content[tab]);
    if (inGame) {
      const s = sheet([h('div.top', {}, h('h3', { style: 'flex:1' }, 'Guide'), iconBtn('close', () => s.remove(), 'Close')), tabs, body], { full: true });
      return;
    }
    show(screen('Guide', UI.showMenu, tabs, body));
  }


  Object.assign(UI, { showGuide });
})();
