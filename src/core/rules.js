// Tessarch core content. The base game is loaded exactly like a mod: everything
// here can be replaced, extended or removed by a mod using the same format.
const T = globalThis.T = globalThis.T || {};

T.VERSION = '0.0.0-dev'; // set from package.json by tools/build.js
T.SAVE_FORMAT = 'tessarch-save';
T.MOD_FORMAT = 'tessarch-mod';
T.PACK_FORMAT = 'tessarch-texture-pack';

T.BASE = {
  format: T.MOD_FORMAT, api: 2, id: 'base', name: 'Tessarch Core', version: T.VERSION, author: 'Tessarch',
  description: 'The base rules. Every other mod is layered on top of this.',
  content: {
    rules: {
      startStars: 5,
      startRevealRadius: 2,
      techBase: 4,            // tech cost = tier * cities + techBase
      scholarshipDiscount: 0.33,
      renownTurns: 30,
      hitFactor: 4.5,
      garrisonBonus: 1.5, wallBonus: 4, terrainBonus: 1.5,
      recoverInBorders: 4, recoverOutside: 2, healOther: 4,
      vetKills: 3, vetHp: 5,
      score: { tier: 100, tile: 5, city: 100, cityLevel: 50, unitCost: 5, park: 250, templeLevel: 50 },
      unitCapBonus: 1,        // a city supports level + this many units
      villageDensity: 22,     // one village per this many tiles
      ruinDensity: 70,
    },

    terrains: {
      field:    { name: 'Field', land: true },
      forest:   { name: 'Forest', land: true, stop: true, defTech: 'archery' },
      mountain: { name: 'Mountain', land: true, stop: true, needTech: 'climbing', defTech: 'climbing', vision: 1 },
      shallow:  { name: 'Shallows', water: true, needTech: 'fishing', defTech: 'tidecraft' },
      ocean:    { name: 'Ocean', water: true, needTech: 'sailing', defTech: 'tidecraft' },
    },

    resources: {
      fruit: { name: 'Wild fruit', terrain: 'field', gen: 0.22, wild: 0.05, color: '#d8484f' },
      crop:  { name: 'Crops', terrain: 'field', gen: 0.20, wild: 0.04, color: '#e8c548' },
      game:  { name: 'Wild game', terrain: 'forest', gen: 0.42, wild: 0.08, color: '#a8744a' },
      ore:   { name: 'Metal ore', terrain: 'mountain', gen: 0.45, wild: 0.10, color: '#c9d2d8' },
      fish:  { name: 'Fish', terrain: 'shallow', gen: 0.40, wild: 0.10, color: '#f0a43c' },
      whale: { name: 'Whale', terrain: 'ocean', gen: 0.0, wild: 0.05, color: '#54748c' },
    },

    buildings: {
      farm:      { name: 'Farm' },
      mine:      { name: 'Mine' },
      lumberhut: { name: 'Lumber hut' },
      sawmill:   { name: 'Sawmill', popAdj: 'lumberhut', uniquePerCity: true },
      windmill:  { name: 'Windmill', popAdj: 'farm', uniquePerCity: true },
      forge:     { name: 'Forge', popAdj: 'mine', uniquePerCity: true },
      port:      { name: 'Port' },
      customs:   { name: 'Customs house', incomeAdj: 'port', uniquePerCity: true },
      temple:    { name: 'Temple', score: 100, temple: true },
      foresttemple: { name: 'Grove temple', score: 100, temple: true },
      peaktemple:   { name: 'Peak temple', score: 100, temple: true },
      seatemple:    { name: 'Sea temple', score: 100, temple: true },
      monument:  { name: 'Monument', score: 400 },
    },

    // Tile actions. "need" is checked against the tile, the effects are applied in order.
    actions: {
      gather:   { name: 'Gather fruit', tech: 'cultivation', cost: 2, need: { resource: 'fruit' }, pop: 1, resource: null },
      hunt:     { name: 'Hunt game', tech: 'hunting', cost: 2, need: { resource: 'game' }, pop: 1, resource: null },
      fish:     { name: 'Catch fish', tech: 'fishing', cost: 2, need: { resource: 'fish' }, pop: 1, resource: null },
      whale:    { name: 'Hunt whale', tech: 'harpooning', cost: 0, need: { resource: 'whale' }, stars: 10, resource: null, unit: true },
      farm:     { name: 'Build farm', tech: 'farming', cost: 5, need: { resource: 'crop' }, pop: 2, building: 'farm', resource: null },
      mine:     { name: 'Build mine', tech: 'mining', cost: 5, need: { resource: 'ore' }, pop: 2, building: 'mine', resource: null },
      lumber:   { name: 'Build lumber hut', tech: 'forestry', cost: 3, need: { terrain: ['forest'], empty: true }, pop: 1, building: 'lumberhut' },
      sawmill:  { name: 'Build sawmill', tech: 'engineering', cost: 5, need: { terrain: ['field'], empty: true, adjacent: 'lumberhut' }, building: 'sawmill' },
      windmill: { name: 'Build windmill', tech: 'construction', cost: 5, need: { terrain: ['field'], empty: true, adjacent: 'farm' }, building: 'windmill' },
      forge:    { name: 'Build forge', tech: 'smithing', cost: 5, need: { terrain: ['field'], empty: true, adjacent: 'mine' }, building: 'forge' },
      port:     { name: 'Build port', tech: 'fishing', cost: 7, need: { terrain: ['shallow'], empty: true }, pop: 1, building: 'port' },
      customs:  { name: 'Build customs house', tech: 'trade', cost: 8, need: { terrain: ['field'], empty: true, adjacent: 'port' }, building: 'customs' },
      temple:   { name: 'Build temple', tech: 'devotion', cost: 20, need: { terrain: ['field'], empty: true }, pop: 1, building: 'temple' },
      foresttemple: { name: 'Build grove temple', tech: 'druidry', cost: 15, need: { terrain: ['forest'], empty: true }, pop: 1, building: 'foresttemple' },
      peaktemple:   { name: 'Build peak temple', tech: 'pilgrimage', cost: 20, need: { terrain: ['mountain'], empty: true }, pop: 1, building: 'peaktemple' },
      seatemple:    { name: 'Build sea temple', tech: 'tidecraft', cost: 20, need: { terrain: ['shallow', 'ocean'], empty: true }, pop: 1, building: 'seatemple' },
      monument: { name: 'Raise monument', cost: 0, need: { terrain: ['field'], empty: true, monument: true }, pop: 3, building: 'monument' },
      clear:    { name: 'Clear forest', tech: 'forestry', cost: 0, need: { terrain: ['forest'], empty: true }, stars: 1, terrain: 'field', resource: null },
      burn:     { name: 'Burn forest to farmland', tech: 'construction', cost: 2, need: { terrain: ['forest'], empty: true }, terrain: 'field', resource: 'crop' },
      grow:     { name: 'Grow forest', tech: 'druidry', cost: 5, need: { terrain: ['field'], empty: true }, terrain: 'forest' },
      demolish: { name: 'Demolish building', tech: 'construction', cost: 0, need: { hasBuilding: true }, building: null },
      road:     { name: 'Build road', tech: 'roads', cost: 3, need: { terrain: ['field', 'forest'], noRoad: true, noCity: true, anyBorder: true }, road: true },
      bridge:   { name: 'Build bridge', tech: 'roads', cost: 5, need: { terrain: ['shallow'], noRoad: true, empty: true, anyBorder: true }, road: true },
    },

    units: {
      warrior:  { name: 'Warrior', hp: 10, atk: 2, def: 2, mv: 1, rng: 1, cost: 2, skills: ['charge', 'garrison'], art: { weapon: 'club' } },
      rider:    { name: 'Rider', tech: 'riding', hp: 10, atk: 2, def: 1, mv: 2, rng: 1, cost: 3, skills: ['charge', 'withdraw', 'garrison'], art: { weapon: 'spear', mount: 'horse' } },
      archer:   { name: 'Archer', tech: 'archery', hp: 10, atk: 2, def: 1, mv: 1, rng: 2, cost: 3, skills: ['charge', 'garrison'], art: { weapon: 'bow' } },
      defender: { name: 'Defender', tech: 'shieldwall', hp: 15, atk: 1, def: 3, mv: 1, rng: 1, cost: 3, skills: ['garrison'], art: { weapon: 'shield' } },
      swordsman:{ name: 'Swordsman', tech: 'smithing', hp: 15, atk: 3, def: 3, mv: 1, rng: 1, cost: 5, skills: ['charge'], art: { weapon: 'sword' } },
      catapult: { name: 'Catapult', tech: 'engineering', hp: 10, atk: 4, def: 0, mv: 1, rng: 3, cost: 8, skills: ['unwieldy'], art: { model: 'catapult' } },
      knight:   { name: 'Knight', tech: 'heraldry', hp: 10, atk: 3.5, def: 1, mv: 3, rng: 1, cost: 8, skills: ['charge', 'rampage', 'garrison'], art: { weapon: 'lance', mount: 'warhorse' } },
      mender:   { name: 'Mender', tech: 'scholarship', hp: 10, atk: 0, def: 1, mv: 1, rng: 1, cost: 5, skills: ['mend', 'sway', 'unwieldy'], art: { weapon: 'staff' } },
      shade:    { name: 'Shade', tech: 'subterfuge', hp: 5, atk: 1, def: 0.5, mv: 2, rng: 1, cost: 6, skills: ['stealth', 'pathfinder', 'slip', 'farsight', 'charge', 'withdraw'], art: { weapon: 'dagger', hooded: true } },
      giant:    { name: 'Giant', hp: 40, atk: 5, def: 4, mv: 1, rng: 1, cost: 20, noTrain: true, skills: [], art: { weapon: 'club', scale: 1.55 } },
      raft:     { name: 'Raft', naval: true, hp: 0, atk: 0, def: 1, mv: 2, rng: 1, cost: 0, noTrain: true, skills: ['transport', 'seaborne'], art: { model: 'raft' },
                  upgrades: [{ to: 'longship', cost: 5, tech: 'sailing' }, { to: 'warship', cost: 15, tech: 'navigation' }] },
      longship: { name: 'Longship', naval: true, hp: 0, atk: 2, def: 2, mv: 3, rng: 2, cost: 5, noTrain: true, skills: ['transport', 'seaborne', 'charge'], art: { model: 'longship' },
                  upgrades: [{ to: 'warship', cost: 10, tech: 'navigation' }] },
      warship:  { name: 'Warship', naval: true, hp: 0, atk: 4, def: 3, mv: 3, rng: 2, cost: 15, noTrain: true, skills: ['transport', 'seaborne', 'blast'], art: { model: 'warship' } },
    },

    // Unit abilities. Only these ids have behaviour in the engine; the text is what players read.
    skills: {
      charge: 'Can attack after moving.',
      withdraw: 'Can step away after attacking.',
      rampage: 'Attacks again after each kill.',
      garrison: 'Defends better inside its own cities, and far better behind walls.',
      unwieldy: 'Cannot strike back when attacked.',
      stealth: 'Enemies cannot see it unless they stand next to it. Attacking gives it away for a round.',
      pathfinder: 'Forests and mountains do not end its move.',
      slip: 'Moves past enemy units without stopping.',
      farsight: 'Sees two tiles away.',
      mend: 'Can restore health to every friendly unit next to it.',
      sway: 'Its attack wins an enemy unit over to your side.',
      blast: 'Also deals half damage to enemies next to its target.',
      transport: 'Carries a land unit, which keeps its health and steps off on reaching land.',
      seaborne: 'Moves on water.',
    },

    techs: {
      cultivation: { name: 'Cultivation', tier: 1, requires: null, desc: 'Gather wild fruit.' },
      farming:     { name: 'Farming', tier: 2, requires: 'cultivation', desc: 'Build farms on crops.' },
      construction:{ name: 'Construction', tier: 3, requires: 'farming', desc: 'Windmills, burning forests and demolishing buildings.' },
      shieldwall:    { name: 'Shieldwall', tier: 2, requires: 'cultivation', desc: 'Train defenders.' },
      subterfuge:   { name: 'Subterfuge', tier: 3, requires: 'shieldwall', desc: 'Train shades, hidden scouts that slip past enemy lines.' },

      hunting:     { name: 'Hunting', tier: 1, requires: null, desc: 'Hunt wild game.' },
      archery:     { name: 'Archery', tier: 2, requires: 'hunting', desc: 'Train archers. Units defend better in forests.' },
      druidry:{ name: 'Druidry', tier: 3, requires: 'archery', desc: 'Grow forests and build grove temples.' },
      forestry:    { name: 'Forestry', tier: 2, requires: 'hunting', desc: 'Build lumber huts and clear forests.' },
      engineering: { name: 'Engineering', tier: 3, requires: 'forestry', desc: 'Build sawmills and train catapults.' },

      climbing:    { name: 'Climbing', tier: 1, requires: null, desc: 'Move onto mountains. Units defend better there.' },
      mining:      { name: 'Mining', tier: 2, requires: 'climbing', desc: 'Build mines on ore.' },
      smithing:    { name: 'Smithing', tier: 3, requires: 'mining', desc: 'Build forges and train swordsmen.' },
      pilgrimage:  { name: 'Pilgrimage', tier: 2, requires: 'climbing', desc: 'Build peak temples.' },
      scholarship:  { name: 'Scholarship', tier: 3, requires: 'pilgrimage', desc: 'Train menders. Later techs cost a third less.' },

      fishing:     { name: 'Fishing', tier: 1, requires: null, desc: 'Catch fish, build ports and sail shallows on rafts.' },
      sailing:     { name: 'Sailing', tier: 2, requires: 'fishing', desc: 'Cross the open ocean. Upgrade rafts to longships.' },
      navigation:  { name: 'Navigation', tier: 3, requires: 'sailing', desc: 'Upgrade ships to warships.' },
      harpooning:     { name: 'Harpooning', tier: 2, requires: 'fishing', desc: 'Hunt whales from a ship for 10 stars.' },
      tidecraft:    { name: 'Tidecraft', tier: 3, requires: 'harpooning', desc: 'Build sea temples. Ships defend better.' },

      riding:      { name: 'Riding', tier: 1, requires: null, desc: 'Train riders.' },
      roads:       { name: 'Roads', tier: 2, requires: 'riding', desc: 'Build roads and bridges. Connect cities for extra population.' },
      trade:       { name: 'Trade', tier: 3, requires: 'roads', desc: 'Build customs houses that earn stars from nearby ports.' },
      devotion:  { name: 'Devotion', tier: 2, requires: 'riding', desc: 'Build temples. Disband units for half their cost.' },
      heraldry:    { name: 'Heraldry', tier: 3, requires: 'devotion', desc: 'Train knights.' },
    },

    rewards: [
      { level: 2, options: [
        { id: 'guildhall', name: 'Guildhall', desc: '+1 star per turn', effect: { income: 1 } },
        { id: 'survey', name: 'Survey', desc: 'Maps the land around the city', effect: { survey: 1 } } ] },
      { level: 3, options: [
        { id: 'walls', name: 'City walls', desc: 'Garrisoned units defend four times as well here', effect: { walls: true } },
        { id: 'treasury', name: 'Treasury', desc: '+5 stars now', effect: { stars: 5 } } ] },
      { level: 4, options: [
        { id: 'census', name: 'Population boom', desc: '+3 population', effect: { pop: 3 } },
        { id: 'frontier', name: 'Frontier', desc: 'Claims land two tiles out', effect: { border: true } } ] },
      { level: 5, repeat: true, options: [
        { id: 'gardens', name: 'Gardens', desc: '+250 score and +1 star per turn', effect: { park: 1, income: 1 } },
        { id: 'colossus', name: 'Giant', desc: 'A giant joins your army', effect: { unit: 'giant' } } ] },
    ],

    tasks: {
      cartographer: { name: 'Cartographer', desc: 'Explore every tile', check: 'explored', n: 1 },
      sage: { name: 'Sage', desc: 'Research every technology', check: 'allTechs', n: 1 },
      treasurer: { name: 'Treasurer', desc: 'Hold 100 stars', check: 'stars', n: 100 },
      metropolis: { name: 'Metropolis', desc: 'Grow a city to level 5', check: 'cityLevel', n: 5 },
      roadmaster: { name: 'Roadmaster', desc: 'Connect 5 cities to your capital', check: 'connected', n: 5 },
      peacekeeper: { name: 'Peacekeeper', desc: 'Go 10 turns without attacking', check: 'peace', n: 10 },
      warlord: { name: 'Warlord', desc: 'Win 10 kills', check: 'kills', n: 10 },
    },

    tribes: {
      solmere: {
        name: 'Solmere', color: '#e8a21c', color2: '#7b3f12', skin: '#d9a673',
        desc: 'Farmers from sunlit terraces where fruit grows wild and most of the land can be ploughed.',
        play: 'The gentlest start. Gather the fruit beside your capital on the first turn, then research Farming and let big cities pay for everything else. Open fields give you little cover, so keep a few units at home.',
        startTech: 'cultivation', startUnit: 'warrior', perks: {},
        climate: { ground: '#b7c653', forest: '#6f9a35', trunk: '#70502a', mountain: '#a39b78', snow: '#efe8c8', mods: { crop: 1.5, fruit: 1.5, forest: 0.8, mountain: 0.7 } },
        art: { hat: 'sunhat', tree: 'round', house: 'hut' },
        cities: ['Solmere', 'Aureth', 'Tamsin', 'Oreda', 'Hallowfield', 'Ambrel', 'Corvane', 'Maizel', 'Sunder', 'Ettaby', 'Lurra', 'Wheaton'],
      },
      karrow: {
        name: 'Karrow', color: '#5778a4', color2: '#23344f', skin: '#c99a7a',
        desc: 'Cliff clans who carve their halls out of the rock and trust stone more than strangers.',
        play: 'Their homeland is full of mountains, and they can cross them from the first turn. Hunt early for a quick first level, then go for Mining, because every ore vein is a fast-growing city. Smithing comes right after it.',
        startTech: 'climbing', startUnit: 'warrior', perks: { growth: 'game' },
        climate: { ground: '#8fa382', forest: '#4a7a62', trunk: '#4b3b30', mountain: '#6f7b8a', snow: '#f2f6fa', mods: { mountain: 1.8, ore: 1.5, forest: 0.8 } },
        art: { hat: 'horned', tree: 'pine', house: 'stone' },
        cities: ['Karrow', 'Stennis', 'Dunmark', 'Holt', 'Brakka', 'Ironfell', 'Craig', 'Scarn', 'Tor', 'Glenn', 'Ulden', 'Ravick'],
      },
      naiori: {
        name: 'Naiori', color: '#17a59a', color2: '#0b4b58', skin: '#b5835a',
        desc: 'Navigators who live on stilts above the tide and think of the sea as a road.',
        play: 'Fish beside your capital from the first turn and build a port early. Rafts reach villages nobody else can get to. There is more sea on the map when they play, and the way to rule it is Sailing, then Navigation.',
        startTech: 'fishing', startUnit: 'warrior', perks: { waterBias: 0.18 },
        climate: { ground: '#9fd175', forest: '#3ea05e', trunk: '#8c6a3f', mountain: '#7f8f77', snow: '#e6f2dc', mods: { fish: 1.7, whale: 2, mountain: 0.5 } },
        art: { hat: 'shell', tree: 'palm', house: 'stilts' },
        cities: ['Naiori', 'Motuan', 'Kelawa', 'Aroa', 'Tepuki', 'Lualei', 'Hane', 'Marama', 'Oku', 'Waiora', 'Rangi', 'Paho'],
      },
      brannoch: {
        name: 'Brannoch', color: '#3f8f46', color2: '#1d3f22', skin: '#d8b08c',
        desc: 'Hunters of the old woods, patient and quiet, who know every deer path in them.',
        play: 'Game is everywhere and you can hunt it from the first turn, so several cities grow quickly. Archers cost them one star less: research Archery and hold the forest edges. Crops are rare, so skip Farming for a while.',
        startTech: 'hunting', startUnit: 'warrior', perks: { trainDiscount: { archer: 1 } },
        climate: { ground: '#7fb04e', forest: '#2e7a3c', trunk: '#59402a', mountain: '#7a8768', snow: '#e8efd8', mods: { forest: 1.8, game: 1.6, crop: 0.6 } },
        art: { hat: 'hood', tree: 'birch', house: 'log' },
        cities: ['Brannoch', 'Oakmere', 'Fennick', 'Rowan', 'Thistley', 'Ashgrove', 'Harrow', 'Elmet', 'Wick', 'Sedge', 'Moss', 'Tarn'],
      },
      zephari: {
        name: 'Zephari', color: '#e25f2c', color2: '#6a2410', skin: '#b67e54',
        desc: 'Riders of the red steppe who pack up their tents and move before anyone hears of it.',
        play: 'You start with a rider, which covers two tiles a turn. Race for the nearest villages and ruins before the others arrive. Riders hit and run well but fall quickly when caught, and there are few forests to hide in.',
        startTech: 'riding', startUnit: 'rider', perks: { growth: 'fruit' },
        climate: { ground: '#d9b470', forest: '#a2a84a', trunk: '#7a5a34', mountain: '#b58a5c', snow: '#f4e5c8', mods: { forest: 0.45, mountain: 0.7, fruit: 1.2, game: 0.7 } },
        art: { hat: 'turban', tree: 'cactus', house: 'tent' },
        cities: ['Zephar', 'Qasim', 'Tirzah', 'Ouzal', 'Merou', 'Sahrin', 'Dafa', 'Iskra', 'Ilat', 'Nazir', 'Rumal', 'Bakhor'],
      },
      vorn: {
        name: 'Vorn', color: '#b4232f', color2: '#3c0f16', skin: '#c79079',
        desc: 'Smiths from the ash fields, where little grows and everyone learns to swing a hammer.',
        play: 'A hard start, for players who like to attack. You have a swordsman on the first turn and can train more, but two stars fewer and hardly any food. Take a neighbour\'s cities early, or mine the ore in your mountains.',
        startTech: 'smithing', startUnit: 'swordsman', perks: { startStars: -2, growth: 'game' },
        climate: { ground: '#8a7d71', forest: '#5d5a3c', trunk: '#37291f', mountain: '#574d4d', snow: '#c9a59a', mods: { fruit: 0.25, crop: 0.25, game: 0.5, ore: 1.8, mountain: 1.3 } },
        art: { hat: 'helm', tree: 'dead', house: 'tower' },
        cities: ['Vorn', 'Skarhold', 'Cindrel', 'Maugh', 'Kharn', 'Ashen', 'Slagg', 'Dross', 'Ember', 'Grimm', 'Anvil', 'Coke'],
      },
      ophira: {
        name: 'Ophira', color: '#8d4fc4', color2: '#3b1d5e', skin: '#e0b89a',
        desc: 'Scholars of the blossom valleys who settle most arguments in a library.',
        play: 'Every technology costs them one star less, and they start with two extra stars, so they learn faster than anyone. Scholarship makes the later ones cheaper still. Nothing helps them in a fight, so guard your cities while you study.',
        startTech: 'pilgrimage', startUnit: 'warrior', perks: { techDiscount: 1, startStars: 2, growth: 'fruit' },
        climate: { ground: '#a8c48f', forest: '#d27bb0', trunk: '#6d4a55', mountain: '#9b90ac', snow: '#f5ecf8', mods: { fruit: 1.3 } },
        art: { hat: 'diadem', tree: 'blossom', house: 'dome' },
        cities: ['Ophira', 'Lysant', 'Thessaly', 'Iolan', 'Amaris', 'Calyx', 'Selene', 'Vesper', 'Elysse', 'Mirea', 'Cythe', 'Orrin'],
      },
      frostmark: {
        name: 'Frostmark', color: '#3fb6d8', color2: '#11475e', skin: '#e8c8b8',
        desc: 'Wardens of the white north who have outlasted every winter so far.',
        play: 'You start with a defender, and theirs are the toughest there are. Put one in a village and it is very hard to move. Fruit and crops are scarce in the snow, so grow by hunting and fishing. Defenders hit softly: train something sharper before you attack.',
        startTech: 'shieldwall', startUnit: 'defender', perks: { unitOverrides: { defender: { def: 3.5 } }, growth: 'game' },
        climate: { ground: '#dfeaf0', forest: '#7fa4a0', trunk: '#4e4a4a', mountain: '#a4bccb', snow: '#ffffff', mods: { crop: 0.4, fruit: 0.6, game: 1.3, fish: 1.3 } },
        art: { hat: 'furcap', tree: 'frost', house: 'igloo' },
        cities: ['Frostmark', 'Vinter', 'Hrafn', 'Svala', 'Isgard', 'Tundel', 'Kolbe', 'Skadi', 'Rime', 'Norrby', 'Hvit', 'Sigurn'],
      },
      ixara: {
        name: 'Ixara', color: '#d6336c', color2: '#5a0f2c', skin: '#a8714a',
        desc: 'Huntresses of the deep jungle. Its women lead the tribe and do its fighting, and few outsiders see who shot first.',
        play: 'You start with an archer, which hits from two tiles away. Keep a warrior in front of it, because archers are weak up close. The jungle is thick with fruit, so Cultivation gives your capital its first level.',
        startTech: 'archery', startUnit: 'archer', perks: { growth: 'fruit' },
        climate: { ground: '#64a84c', forest: '#2f8f4e', trunk: '#5a3b22', mountain: '#6f8a62', snow: '#d8f0c8', mods: { forest: 1.7, fruit: 1.6, game: 1.3, crop: 0.6 } },
        art: { hat: 'feathers', tree: 'jungle', house: 'treehut', figure: 'feminine', hair: '#2b1a12' },
        cities: ['Ixara', 'Yaxhi', 'Coralla', 'Mixil', 'Teonah', 'Ulmira', 'Zinnia', 'Quila', 'Sabaya', 'Oyana', 'Kesh', 'Liriel'],
      },
    },

    // Hand-made maps shipped by mods, in the map editor's file format (see T.MAP_FORMAT)
    layouts: {},

    // Map presets, in order of how much of the map is water.
    maps: {
      heartland: { name: 'Heartland', water: 0.05 },
      lakeland: { name: 'Lakeland', water: 0.25 },
      supercontinent: { name: 'Supercontinent', water: 0.42, centred: true },
      continents: { name: 'Continents', water: 0.5 },
      islands: { name: 'Islands', water: 0.65 },
      opensea: { name: 'Open sea', water: 0.85 },
    },
  },
};
