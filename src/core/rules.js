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
      borderLevel: 3,         // a city's border reaches two tiles out from this level
      citySpacing: 3,         // the least distance between a new city and any other city or village
      pillageStars: 2,        // for wrecking a rival's building
      // The Grand Mosaic: how many kinds of mosaic a tribe needs before its first keystone, and how
      // many turns the finished pattern has to stand. Remove the mosaic called grand to play without it.
      grand: { kinds: 3, hold: 5 },
    },

    terrains: {
      field:    { name: 'Field', land: true },
      forest:   { name: 'Forest', land: true, stop: true, defTech: 'archery' },
      mountain: { name: 'Mountain', land: true, stop: true, needTech: 'climbing', defTech: 'climbing', vision: 1 },
      shallow:  { name: 'Shallows', water: true, freezes: true, needTech: 'fishing', defTech: 'tidecraft' },
      ocean:    { name: 'Ocean', water: true, needTech: 'sailing', defTech: 'tidecraft' },
    },

    resources: {
      fruit: { name: 'Wild fruit', terrain: 'field', gen: 0.22, wild: 0.05, color: '#d8484f' },
      crop:  { name: 'Crops', terrain: 'field', gen: 0.24, wild: 0.06, color: '#e8c548' },
      game:  { name: 'Wild game', terrain: 'forest', gen: 0.42, wild: 0.08, color: '#a8744a' },
      ore:   { name: 'Metal ore', terrain: 'mountain', gen: 0.60, wild: 0.20, color: '#c9d2d8' },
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
      keystone:  { name: 'Keystone', score: 100 },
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
      keystone: { name: 'Lay a keystone', cost: 20, need: { grand: true }, building: 'keystone', resource: null },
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
      caravan:  { name: 'Caravan', hp: 15, atk: 0, def: 1, mv: 2, rng: 1, cost: 5, noTrain: true, skills: [], art: { model: 'caravan' } },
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
      harpooning:     { name: 'Harpooning', tier: 2, requires: 'fishing', desc: 'Hunt whales from a ship for 10 tesserae.' },
      tidecraft:    { name: 'Tidecraft', tier: 3, requires: 'harpooning', desc: 'Build sea temples. Ships defend better.' },

      riding:      { name: 'Riding', tier: 1, requires: null, desc: 'Train riders.' },
      roads:       { name: 'Roads', tier: 2, requires: 'riding', desc: 'Build roads and bridges. Connect cities for extra population.' },
      trade:       { name: 'Trade', tier: 3, requires: 'roads', desc: 'Build customs houses that earn tesserae from nearby ports.' },
      devotion:  { name: 'Devotion', tier: 2, requires: 'riding', desc: 'Build temples. Disband units for half their cost.' },
      heraldry:    { name: 'Heraldry', tier: 3, requires: 'devotion', desc: 'Train knights.' },
    },

    // Choices offered when a city reaches a level. The core game has none: cities earn their
    // rewards through mosaics. Mods can still add some; see docs/Modding.md.
    rewards: [],

    /* Mosaics: what you build around a city forms patterns, and a finished pattern rewards the city.
       Each entry in `grids` is one drawing of the pattern, row by row, one word per tile. It may be
       turned or mirrored any way. A word is a building, a terrain (with nothing built on it), or
       road, city, anytemple; "." is any tile. Every tile belongs to one mosaic at most.
       pop, stars and unit are paid the first time only; the rest lasts while the pattern stands.
       `season` multiplies the income in that season. `tribe` keeps a pattern to one tribe. */
    mosaics: {
      // The nine tribe patterns: within reach by about turn 8, and each makes the tribe's power better
      terraces: { name: 'Terraces', tribe: 'solmere', desc: 'Fruit in this city grows back after three turns. +1 tessera a turn', color: '#e8b53a',
        grids: [['farm city farm'], ['farm city', '. farm'], ['farm . .', '. city .', '. . farm']], effect: { regrow: 3, income: 1 } },
      deepgate: { name: 'Deep gate', tribe: 'karrow', desc: 'Units that tunnel out of this city can move again afterwards. +1 tessera a turn', color: '#7f93ad',
        grids: [['mountain mine'], ['mountain .', '. mine']], effect: { gate: true, income: 1 } },
      seamarket: { name: 'Floating market', tribe: 'naiori', desc: 'Your new floating cities start at level 2. +1 tessera a turn', color: '#3fc1ad',
        grids: [['port city port'], ['port city', '. port'], ['port . .', '. city .', '. . port']], effect: { colony: 2, income: 1 } },
      lodge: { name: "Hunters' lodge", tribe: 'brannoch', desc: 'Your units have 1 more attack when they strike out of a forest. +1 tessera a turn', color: '#5fa35c',
        grids: [['forest lumberhut forest'], ['forest lumberhut', '. forest'], ['forest . .', '. lumberhut .', '. . forest']], effect: { ambush: 1, income: 1 } },
      camp: { name: "Riders' camp", tribe: 'zephari', desc: 'Riders cost one less here, and packing up a city is free. +1 tessera a turn', color: '#e2894a',
        grids: [['road city', '. road'], ['road .', 'road city']], effect: { discount: { rider: 1 }, freePack: true, income: 1 } },
      warcamp: { name: 'War camp', tribe: 'vorn', desc: 'You earn 2 more for every kill. +1 tessera a turn', color: '#d0513f',
        grids: [['forge city lumberhut'], ['forge city', '. lumberhut'], ['forge . .', '. city .', '. . lumberhut']], effect: { bounty: 2, income: 1 } },
      observatory: { name: 'Observatory', tribe: 'ophira', desc: 'You can copy a technology every four turns. +1 tessera a turn', color: '#b48ad8',
        grids: [['peaktemple city'], ['peaktemple .', '. city']], effect: { copyEvery: 4, income: 1 } },
      winterhall: { name: 'Winter hall', tribe: 'frostmark', desc: 'Your units cross ice twice as fast. +1 tessera a turn', color: '#7fd0e6',
        grids: [['lumberhut city mountain'], ['lumberhut city', '. mountain'], ['lumberhut . .', '. city .', '. . mountain']], effect: { glide: true, income: 1 } },
      thorns: { name: 'Thorn ring', tribe: 'ixara', desc: 'Rivals in this city\'s forests lose 2 health every turn. +1 tessera a turn', color: '#e0608c',
        grids: [['forest . forest', '. city .', 'forest . forest'], ['. forest .', 'forest city forest', '. forest .']], effect: { thorns: 2, income: 1 } },

      // Patterns for everyone
      granary: { name: 'Granary', desc: '+3 growth, once. +1 tessera a turn', color: '#e8c548', season: { autumn: 3 },
        grids: [['farm farm'], ['farm .', '. farm'], ['farm windmill'], ['farm .', '. windmill']], effect: { pop: 3, income: 1 } },
      market: { name: 'Market', desc: '+2 tesserae a turn', color: '#e2b04a', season: { spring: 2 },
        grids: [['road city road'], ['road . .', '. city .', '. . road']], effect: { income: 2 } },
      palisade: { name: 'Palisade', desc: 'City walls: garrisoned units defend four times as well', color: '#a8744a',
        grids: [['lumberhut city lumberhut'], ['lumberhut . .', '. city .', '. . lumberhut']], effect: { walls: true } },
      timberyard: { name: 'Timber yard', desc: '+2 tesserae a turn', color: '#8c6a3f', season: { winter: 2 },
        grids: [['lumberhut sawmill'], ['lumberhut .', '. sawmill']], effect: { income: 2 } },
      harbour: { name: 'Grand harbour', desc: '+3 tesserae a turn', color: '#4aa8c9', season: { summer: 2, winter: 0 },
        grids: [['port customs port'], ['port port', '. customs'], ['port customs', '. port'], ['port . .', '. customs .', '. . port']], effect: { income: 3 } },
      foundry: { name: 'Titan foundry', desc: 'A giant joins you, once. Units trained here start as veterans', color: '#c9573a',
        grids: [['mine forge mine'], ['mine forge', '. mine'], ['mine . .', '. forge .', '. . mine'], ['mine forge road'], ['mine forge', '. road'], ['mine . .', '. forge .', '. . road']], effect: { unit: 'giant', veteran: true } },
      pilgrims: { name: "Pilgrims' way", desc: 'Units in this city\'s borders recover fully in a turn. +1 tessera a turn and 250 points', color: '#b48ad8', season: { summer: 2 },
        grids: [['anytemple road city'], ['anytemple road', '. city'], ['anytemple . .', '. road .', '. . city']], effect: { income: 1, park: 1, heal: true } },

      // The way to win without conquering everyone; see rules.grand
      grand: { name: 'Grand Mosaic', grand: true, desc: 'Four keystones around your capital. Hold it for five turns to win', color: '#ffd35c',
        grids: [['. keystone .', 'keystone city keystone', '. keystone .'], ['keystone . keystone', '. city .', 'keystone . keystone']], effect: { park: 4 } },
    },

    /* Seasons follow each other in this order, and everyone can see what comes next. Effects:
       flood    fields by the water end a unit's move; some grow crops when the season ends
       vision   units see this many tiles further
       harvest  growth from harvesting fruit, game and fish is multiplied by this
       freeze   shallow water becomes ice: land units walk on it, ports close, ships crawl */
    seasons: [
      { id: 'spring', name: 'Spring', turns: 4, desc: 'Floods slow units on fields beside the water. Crops may grow there afterwards.', effect: { flood: 0.1 } },
      { id: 'summer', name: 'Summer', turns: 4, desc: 'Clear days. Units see one tile further.', effect: { vision: 1 } },
      { id: 'autumn', name: 'Autumn', turns: 4, desc: 'Harvest time. Gathering, hunting and fishing give double growth.', effect: { harvest: 2 } },
      { id: 'winter', name: 'Winter', turns: 4, desc: 'The shallows freeze. Land units can walk across, and ports are closed.', effect: { freeze: true } },
    ],

    tasks: {
      cartographer: { name: 'Cartographer', desc: 'Explore every tile', check: 'explored', n: 1 },
      sage: { name: 'Sage', desc: 'Research every technology', check: 'allTechs', n: 1 },
      treasurer: { name: 'Treasurer', desc: 'Hold 100 tesserae', check: 'stars', n: 100 },
      metropolis: { name: 'Metropolis', desc: 'Grow a city to level 5', check: 'cityLevel', n: 5 },
      roadmaster: { name: 'Roadmaster', desc: 'Connect 5 cities to your capital', check: 'connected', n: 5 },
      peacekeeper: { name: 'Peacekeeper', desc: 'Go 10 turns without attacking', check: 'peace', n: 10 },
      warlord: { name: 'Warlord', desc: 'Win 10 kills', check: 'kills', n: 10 },
    },

    tribes: {
      solmere: {
        name: 'Solmere', color: '#e8a21c', color2: '#7b3f12', skin: '#d9a673',
        desc: 'Farmers from sunlit terraces where fruit grows wild and most of the land can be ploughed.',
        play: 'The gentlest start. Gather the fruit beside your capital on the first turn and leave the tile empty: it grows back, so your cities never stop growing. Research Farming next. Two farms on opposite sides of a city make Terraces, and the fruit comes back faster still.',
        power: { name: 'Second harvest', desc: 'Fruit you gather grows back after seven turns.' },
        startTech: 'cultivation', startUnit: 'warrior', perks: { regrow: { resource: 'fruit', turns: 7 } },
        climate: { ground: '#b7c653', forest: '#6f9a35', trunk: '#70502a', mountain: '#a39b78', snow: '#efe8c8', mods: { crop: 1.5, fruit: 1.5, forest: 0.8, mountain: 0.7 } },
        art: { hat: 'sunhat', tree: 'round', house: 'hut' },
        cities: ['Solmere', 'Aureth', 'Tamsin', 'Oreda', 'Hallowfield', 'Ambrel', 'Corvane', 'Maizel', 'Sunder', 'Ettaby', 'Lurra', 'Wheaton'],
      },
      karrow: {
        name: 'Karrow', color: '#5778a4', color2: '#23344f', skin: '#c99a7a',
        desc: 'Cliff clans who carve their halls out of the rock and trust stone more than strangers.',
        play: 'No army is ever far away: units pass through the rock from city to city in a single turn. Take villages quickly, keep a small force, and send it wherever it is needed. A mine beside a bare mountain makes a Deep gate, and then units step out of the tunnel still able to move.',
        power: { name: 'Tunnels', desc: 'A unit in one of your cities, or on a mountain inside your borders, can move straight to any other.' },
        startTech: 'climbing', startUnit: 'warrior', perks: { growth: 'game', tunnels: true },
        climate: { ground: '#8fa382', forest: '#4a7a62', trunk: '#4b3b30', mountain: '#6f7b8a', snow: '#f2f6fa', mods: { mountain: 1.8, ore: 1.5, forest: 0.8 } },
        art: { hat: 'horned', tree: 'pine', house: 'stone' },
        cities: ['Karrow', 'Stennis', 'Dunmark', 'Holt', 'Brakka', 'Ironfell', 'Craig', 'Scarn', 'Tor', 'Glenn', 'Ulden', 'Ravick'],
      },
      naiori: {
        name: 'Naiori', color: '#17a59a', color2: '#0b4b58', skin: '#b5835a',
        desc: 'Navigators who live on stilts above the tide and think of the sea as a road.',
        play: 'Fish beside your capital from the first turn and build a port early. While others fight over villages, you make your own on the water. A second port beside the capital makes a Floating market, and every city you found at sea after that starts a level higher.',
        power: { name: 'Floating cities', desc: 'A unit on a raft or ship in shallow water can found a city there for 6 tesserae.' },
        startTech: 'fishing', startUnit: 'warrior', perks: { waterBias: 0.18, floatCities: { cost: 6 } },
        climate: { ground: '#9fd175', forest: '#3ea05e', trunk: '#8c6a3f', mountain: '#7f8f77', snow: '#e6f2dc', mods: { fish: 1.7, whale: 2, mountain: 0.5 } },
        art: { hat: 'shell', tree: 'palm', house: 'stilts' },
        cities: ['Naiori', 'Motuan', 'Kelawa', 'Aroa', 'Tepuki', 'Lualei', 'Hane', 'Marama', 'Oku', 'Waiora', 'Rangi', 'Paho'],
      },
      brannoch: {
        name: 'Brannoch', color: '#3f8f46', color2: '#1d3f22', skin: '#d8b08c',
        desc: 'Hunters of the old woods, patient and quiet, who know every deer path in them.',
        play: 'Hunt from the first turn and several cities grow quickly. Move through the trees and nobody sees you coming: wait at the edge with archers, which cost you one less, and strike first. A lumber hut between two forests makes a Hunters\' lodge, and those strikes hit harder. Attacking gives a unit away for a round.',
        power: { name: 'Woodcraft', desc: 'Your units walk through forests as if they were open fields, and nobody sees them there without standing next to them.' },
        startTech: 'hunting', startUnit: 'warrior', perks: { trainDiscount: { archer: 1 }, hideIn: ['forest'], swift: ['forest'], startStars: 1, actions: { hunt: { cost: 1 } } },
        climate: { ground: '#7fb04e', forest: '#2e7a3c', trunk: '#59402a', mountain: '#7a8768', snow: '#e8efd8', mods: { forest: 1.8, game: 1.6, crop: 0.6 } },
        art: { hat: 'hood', tree: 'birch', house: 'log' },
        cities: ['Brannoch', 'Oakmere', 'Fennick', 'Rowan', 'Thistley', 'Ashgrove', 'Harrow', 'Elmet', 'Wick', 'Sedge', 'Moss', 'Tarn'],
      },
      zephari: {
        name: 'Zephari', color: '#e25f2c', color2: '#6a2410', skin: '#b67e54',
        desc: 'Riders of the red steppe who pack up their tents and move before anyone hears of it.',
        play: 'You start with a rider, which covers two tiles a turn. Race for the nearest villages before the others arrive. When a border gets too hot, or better land turns up, pack the city and move it. Roads on two sides of a city make a Riders\' camp, which makes packing free. Guard the caravan: if it falls, the city is gone.',
        power: { name: 'Nomads', desc: 'Any city but the capital can be packed into a caravan and set up somewhere else, level and all.' },
        startTech: 'riding', startUnit: 'rider', perks: { growth: 'fruit', growthCount: 3, startStars: 1, unitOverrides: { rider: { def: 1.5 } }, nomad: { cost: 3 } },
        climate: { ground: '#d9b470', forest: '#a2a84a', trunk: '#7a5a34', mountain: '#b58a5c', snow: '#f4e5c8', mods: { forest: 0.45, mountain: 0.7, fruit: 1.2, game: 0.7 } },
        art: { hat: 'turban', tree: 'cactus', house: 'tent' },
        cities: ['Zephar', 'Qasim', 'Tirzah', 'Ouzal', 'Merou', 'Sahrin', 'Dafa', 'Iskra', 'Ilat', 'Nazir', 'Rumal', 'Bakhor'],
      },
      vorn: {
        name: 'Vorn', color: '#b4232f', color2: '#3c0f16', skin: '#c79079',
        desc: 'Smiths from the ash fields, where little grows and everyone learns to swing a hammer.',
        play: 'For players who like to attack. You have a swordsman on the first turn, and every fight you win pays for the next one. You can build a forge without a mine. One beside your capital with a lumber hut across from it makes a War camp, and kills pay more. Sitting still makes you poor, so find a neighbour early and do not let go.',
        power: { name: 'Spoils of war', desc: 'You earn 3 tesserae for every kill and 8 for every city you take. Your cities of level 2 and up earn one less.' },
        startTech: 'smithing', startUnit: 'swordsman', perks: { startStars: -2, growth: 'game', bounty: { kill: 3, city: 8 }, cityIncome: -1, actions: { forge: { need: { terrain: ['field'], empty: true } } } },
        climate: { ground: '#8a7d71', forest: '#5d5a3c', trunk: '#37291f', mountain: '#574d4d', snow: '#c9a59a', mods: { fruit: 0.25, crop: 0.25, game: 0.5, ore: 1.8, mountain: 1.3 } },
        art: { hat: 'helm', tree: 'dead', house: 'tower' },
        cities: ['Vorn', 'Skarhold', 'Cindrel', 'Maugh', 'Kharn', 'Ashen', 'Slagg', 'Dross', 'Ember', 'Grimm', 'Anvil', 'Coke'],
      },
      ophira: {
        name: 'Ophira', color: '#8d4fc4', color2: '#3b1d5e', skin: '#e0b89a',
        desc: 'Scholars of the blossom valleys who settle most arguments in a library.',
        play: 'Every technology costs you one less, and some cost nothing at all. Scout early: the more tribes you have met, the more there is to copy. A peak temple beside your capital makes an Observatory, and you copy more often. Nothing helps you in a fight, so guard your cities while you study.',
        power: { name: 'Borrowed knowledge', desc: 'Every six turns you can copy a technology for free from a tribe whose city you have seen.' },
        startTech: 'pilgrimage', startUnit: 'warrior', perks: { techDiscount: 1, startStars: 2, growth: 'fruit', copyTech: { every: 6 }, actions: { peaktemple: { cost: 9 } } },
        climate: { ground: '#a8c48f', forest: '#d27bb0', trunk: '#6d4a55', mountain: '#9b90ac', snow: '#f5ecf8', mods: { fruit: 1.3 } },
        art: { hat: 'diadem', tree: 'blossom', house: 'dome' },
        cities: ['Ophira', 'Lysant', 'Thessaly', 'Iolan', 'Amaris', 'Calyx', 'Selene', 'Vesper', 'Elysse', 'Mirea', 'Cythe', 'Orrin'],
      },
      frostmark: {
        name: 'Frostmark', color: '#3fb6d8', color2: '#11475e', skin: '#e8c8b8',
        desc: 'Wardens of the white north who have outlasted every winter so far.',
        play: 'Water that stops everyone else is a road for you, in any season. Your defenders are the toughest there are: put one in a village and it is very hard to move. A lumber hut and a mountain beside a city make a Winter hall, and your army crosses ice at twice the speed. They hit softly, so bring something sharper before you attack.',
        power: { name: 'Walking winter', desc: 'Water next to your land units freezes, so they can cross the sea on foot.' },
        startTech: 'shieldwall', startUnit: 'defender', perks: { unitOverrides: { defender: { def: 3.5 } }, growth: 'game', growthCount: 3, freeze: true, startStars: 5, actions: { fish: { cost: 1 }, hunt: { cost: 1 } } },
        climate: { ground: '#dfeaf0', forest: '#7fa4a0', trunk: '#4e4a4a', mountain: '#a4bccb', snow: '#ffffff', mods: { crop: 0.4, fruit: 0.6, game: 1.3, fish: 1.3 } },
        art: { hat: 'furcap', tree: 'frost', house: 'igloo' },
        cities: ['Frostmark', 'Vinter', 'Hrafn', 'Svala', 'Isgard', 'Tundel', 'Kolbe', 'Skadi', 'Rime', 'Norrby', 'Hvit', 'Sigurn'],
      },
      ixara: {
        name: 'Ixara', color: '#d6336c', color2: '#5a0f2c', skin: '#a8714a',
        desc: 'Huntresses of the deep jungle. Its women lead the tribe and do its fighting, and few outsiders see who shot first.',
        play: 'You start with an archer, which hits from two tiles away. Grow jungle on the side your enemies come from: they stumble in, lose their turn, and your archers do the rest. Forests on four sides of a city make a Thorn ring, which wounds anyone who stays. Fruit is everywhere, so Cultivation gives your capital its first level.',
        power: { name: 'Living jungle', desc: 'You can grow forest from the start for 2 tesserae. Forests in your borders catch rivals, who cannot act on the turn they enter. Your own units pass through any forest freely.' },
        startTech: 'archery', startUnit: 'archer', perks: { growth: 'fruit', snare: ['forest'], swift: ['forest'], actions: { grow: { tech: null, cost: 2 } } },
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
