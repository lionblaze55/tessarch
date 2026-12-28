# Tessarch Modding Reference

For Tessarch 2.1

A Tessarch mod is one JSON object that is deep-merged over the core rules, so a mod states only what it adds or changes. The core game ships in the same format: open **Mods**, then **Export the core rules as a mod template** to get every default value as a starting file.

## How mods work

### Load order

The game builds its rule set at the start of every game, every load and every multiplayer join:

1. Start from the core rules (`id: "base"`).
2. Take each enabled mod in the order shown on the **Mods** screen, top to bottom. A mod listed in another mod's `requires` is moved ahead of it.
3. For each mod, deep-merge its `content`, then apply its `remove` list.
4. Build the final lists of tribes and technologies from the result.

A later mod wins any conflict. Players reorder mods with the **Up** button.

### Merge rules

| Value in the mod | Result |
| --- | --- |
| Object | Merged key by key into the existing object. Keys the mod leaves out keep their values. |
| Array | Replaces the whole existing array. It is never appended to. |
| Number, string, boolean or `null` | Replaces the existing value. |
| Key named `__proto__`, `constructor` or `prototype` | Ignored. |

So `{"units": {"warrior": {"atk": 3}}}` changes one number and keeps every other warrior field. But `{"units": {"warrior": {"skills": ["charge"]}}}` replaces the warrior's whole skill list, and setting `seasons` replaces the whole calendar (it is an array).

### Removing content

`remove` maps a section name to a list of ids to delete after the mod's `content` is merged:

```json
"remove": { "tribes": ["vorn"], "units": ["shade"] }
```

A later mod can add a removed id back. Removing something that other content still points at (a unit whose tech is removed, an action whose building is removed) leaves a broken reference, so remove both or repoint the survivor.

### Where mods travel

- **Saved games** store a full copy of every mod they were started with. A save opens on any device with the right rules, even where the mod was never installed.
- **Multiplayer:** the host's enabled mods are sent to every guest when the game starts. Guests use them for that game only and do not keep them.
- **Texture packs** are personal. They change art, never rules, so each player in a shared game can use different packs.

Every player in a multiplayer game must apply exactly the same rules, because each device replays every action from the same starting state. Never make a rule depend on anything outside the mod file.

## File formats and packaging

### The mod object

| Field | Required | Meaning |
| --- | --- | --- |
| `format` | Yes | Always `"tessarch-mod"`. |
| `api` | Yes for new mods | Always `2`. It tells the game the mod uses the current ids. A mod without it is treated as a 1.0 mod and its old ids are translated, see [Changes from 1.0](#changes-from-10). |
| `id` | Yes | 1–48 characters: lowercase letters, digits, `-` and `_`, starting with a letter or digit. `base` is reserved. Installing a mod with an existing id replaces it. |
| `name` | Yes | Shown on the Mods screen. |
| `version` | No | A version string such as `"1.2.0"`. Changing it changes the rules fingerprint. |
| `author`, `description` | No | Shown on the Mods screen. |
| `requires` | No | A list of mod ids that must load first. A missing one is a warning, not an error. |
| `content` | No | The sections to merge: `rules`, `tribes`, `units`, `skills`, `techs`, `terrains`, `resources`, `buildings`, `actions`, `mosaics`, `seasons`, `rewards`, `tasks`, `maps`, `layouts`. |
| `remove` | No | Section name to list of ids to delete. |
| `textures` | No | Images keyed by texture key, the same as a texture pack. They apply whenever the mod is enabled. |

The smallest valid mod:

```json
{ "format": "tessarch-mod", "api": 2, "id": "faster-riders", "name": "Faster riders", "version": "1.0.0",
  "content": { "units": { "rider": { "mv": 3 } } } }
```

### Zip mods

A zip carries art as image files instead of inline data. It needs a `manifest.json` (or `mod.json` / `pack.json`) holding the mod object. The game then turns every image in the zip into a texture:

- The key is the image's path relative to the manifest, with the extension removed, a leading `textures/` removed, and `/` turned into `.`. So `textures/unit/warrior.png` becomes `unit.warrior`, and `art/building/farm.webp` becomes `art.building.farm`.
- A manifest entry can point at a file by name instead: `"textures": { "unit.warrior.ixara": { "src": "art/hunter.png", "w": 58 } }`. The file is read in and the size settings are kept.
- Accepted images: PNG, JPEG, WebP, GIF and SVG. Both stored and deflate-compressed zip entries work.

### Texture packs

A texture pack uses `"format": "tessarch-texture-pack"` with `id`, `name`, an optional `palette` and `textures`. It never changes rules. The Art section lists every key.

### Installing

| Where | How |
| --- | --- |
| Mods screen | **Choose file** takes a `.json` or `.zip`. Or paste the JSON and tap **Install pasted JSON**. The game reads `format` and routes texture packs to the Texture packs screen. |
| Tribe creator | **Mods**, then **Create a tribe** builds a one-tribe mod from a form. **Save as file** exports it to start a hand-written mod from. |
| Saved games and multiplayer | Mods arrive automatically and are not installed. |

Installed mods live in the browser's own storage (IndexedDB, falling back to localStorage) on that device. In the Android app they live inside the app's storage.

## Global rules

`content.rules` holds every economy and combat number that is not tied to one unit or tribe. Change one key and the rest keep their defaults.

| Key | Default | What it controls |
| --- | --- | --- |
| `startStars` | 5 | Tesserae each player starts with, before the tribe's `perks.startStars`. The currency was called stars before 2.0, and the keys in files still are. |
| `startRevealRadius` | 2 | Tiles revealed around each capital at the start. |
| `techBase` | 4 | Tech cost = tier × number of cities + `techBase`. |
| `scholarshipDiscount` | 0.33 | Share taken off tech costs once the player knows the tech with id `scholarship`. |
| `renownTurns` | 30 | Game length in Renown mode. |
| `hitFactor` | 4.5 | Overall damage scale in the combat formula. |
| `garrisonBonus` | 1.5 | Defence multiplier for a unit with `garrison` in its own city. |
| `wallBonus` | 4 | That multiplier when the city has walls. |
| `terrainBonus` | 1.5 | Defence multiplier on terrain whose `defTech` the defender knows. |
| `recoverInBorders` | 4 | Health restored by Recover inside your borders. |
| `recoverOutside` | 2 | Health restored by Recover elsewhere. |
| `healOther` | 4 | Health a unit with `mend` gives each friend next to it. |
| `vetKills` | 3 | Kills before a unit can be promoted to veteran. |
| `vetHp` | 5 | Maximum health a promotion adds. |
| `unitCapBonus` | 1 | A city supports level + this many units. |
| `borderLevel` | 3 | City level at which borders grow to two tiles. |
| `citySpacing` | 3 | Smallest distance from a new city (a caravan settling, a floating city) to any other city or village. |
| `grand` | `{ "kinds": 3, "hold": 5 }` | The Grand Mosaic: different mosaics needed before the first keystone, and the turns it has to stand to win. |
| `pillageStars` | 2 | Tesserae for pillaging a building. |
| `villageDensity` | 22 | Map generator: about one village per this many land tiles. |
| `ruinDensity` | 70 | Map generator: about one ruin per this many tiles. |
| `score` | object | Points per tech tier (`tier` 100), explored tile (`tile` 5), city (`city` 100), city level (`cityLevel` 50), tessera of unit cost (`unitCost` 5), park (`park` 250) and temple level (`templeLevel` 50). |

### Economy formulas

- **Income** per turn = sum over cities of (level + 1 if capital + mosaic income + building income + reward income). A city with an enemy unit standing in it earns nothing.
- **Computer bonus**: computer players earn +1 tessera a turn on Hard and +3 on Crazy.
- **City growth**: a city at level L levels up when its population reaches L + 1. Extra population carries over. At `borderLevel` the city's borders grow. The core game has no other reward for a level; a mod can add [rewards](#rewards).
- **Road connections**: each city linked to the capital by roads, bridges, its own cities or ports gives +1 population to both that city and the capital. Two ports link across up to 5 water tiles.

## Tribes

A tribe is an entry in `content.tribes`, keyed by its id. Every tribe is playable from the start; there is no unlocking. The id is stored in saves, so never rename a released tribe's id.

| Field | Required | Meaning |
| --- | --- | --- |
| `name` | Yes | Display name. |
| `color` | Yes | Hex colour for borders, buildings, banners and clothing, such as `"#d6336c"`. |
| `color2` | No | Darker hex colour for trim, legs and flags. Defaults to a darkened `color`. |
| `skin` | No | Hex skin colour for figures. |
| `desc` | No | A sentence about who they are, shown in the tribe picker. |
| `play` | No | Two or three sentences on how to play them, shown under `desc`. The picker works out the start, bonuses and common resources from the data, so there is no need to list those. |
| `startTech` | No | A tech id the tribe starts with. Its prerequisites are not granted. |
| `startUnit` | No | A unit id placed in the capital. Defaults to `warrior`. |
| `power` | No | `{ "name", "desc" }`: the tribe's own rule in a sentence, shown first in the picker. This is only text. The rule itself comes from a perk. |
| `perks` | No | Bonuses and special rules (tables below). |
| `climate` | No | Colours and terrain mix of the tribe's homeland. |
| `art` | No | Figure, headwear, tree and house styles. See the Art section. |
| `cities` | No | City names in founding order. When they run out, the first name gets a number. |

### Perks

| Key | Type | Effect |
| --- | --- | --- |
| `startStars` | number | Added to the global `startStars`; may be negative. |
| `techDiscount` | number | Tesserae taken off every tech cost (minimum cost 1). |
| `freeTechs` | list of tech ids | Extra techs known at the start. |
| `startUnits` | list of unit ids | Extra units placed on free land next to the capital. |
| `trainDiscount` | unit id to number | Tesserae taken off that unit's training cost. |
| `unitOverrides` | unit id to partial unit | Merged over that unit for this tribe only, for example `{ "defender": { "def": 3.5 } }`. |
| `waterBias` | number | Adds to the map's water share, averaged over the tribes in the game. |
| `growth` | resource id | The resource every capital is promised (see below). |
| `growthCount` | number | How many of it are promised. Default 2. |

These perks are the rules behind the core tribes' powers. Any tribe can use them, on their own or together.

| Key | Type | Effect | Used by |
| --- | --- | --- | --- |
| `regrow` | `{ "resource", "turns" }` | A harvested resource of this kind comes back after that many turns, if the tile is still empty. | Solmere |
| `tunnels` | `true` | Units can move from one of the tribe's cities, or a mountain inside its borders, straight to any other. It takes the whole move. | Karrow |
| `floatCities` | `{ "cost" }` | A ship on water with `freezes: true` can found a city there. | Naiori |
| `hideIn` | list of terrain ids | Units are hidden on this terrain unless a rival is next to them. | Brannoch |
| `swift` | list of terrain ids | This terrain never ends the tribe's moves. | Brannoch, Ixara |
| `nomad` | `{ "cost" }` | Cities other than the capital can be packed into a `caravan` unit. | Zephari |
| `bounty` | `{ "kill", "city" }` | Tesserae for each kill and each city captured. | Vorn |
| `cityIncome` | number | Added to the income of every city of level 2 and up. | Vorn |
| `copyTech` | `{ "every" }` | One free technology per that many turns, from a tribe it has met. | Ophira |
| `freeze` | `true` | Water with `freezes: true` next to the tribe's land units turns to ice for a while. | Frostmark |
| `snare` | list of terrain ids | A rival that enters this terrain inside the tribe's borders can't act again that turn. | Ixara |
| `actions` | action id to partial action | Merged over that action for this tribe only, such as `{ "fish": { "cost": 1 } }`. Use `"tech": null` to make it available from the start. | Brannoch, Frostmark, Ixara, Ophira, Vorn |

### Growth guarantee

Every capital can level up with at most one technology. The map generator places `growthCount` tiles of the tribe's growth resource inside the capital's first borders, reshaping terrain if it must:

1. If the start tech or a free tech harvests a resource for population (an action with `pop` and `need.resource`), that resource is used and is ready on turn one.
2. Otherwise `perks.growth` is used.
3. Otherwise the game picks the first-tier harvest whose resource the climate favours most.

To stay fair, a tribe whose start tech harvests nothing should name a `growth` resource whose harvesting tech is tier 1, so it can be researched with the starting 5 tesserae.

### Climate

| Key | Meaning |
| --- | --- |
| `ground` | Hex colour of field tiles. |
| `forest`, `trunk` | Leaf and trunk colours. |
| `mountain`, `snow` | Rock and peak colours. |
| `mods` | Multipliers on how often things appear on this tribe's land. Keys `forest` and `mountain` change terrain; resource ids such as `fruit` or `fish` change resources; a modded terrain id changes that terrain. 1 is normal, 0.5 half, 1.8 nearly double. |

Each tile takes the climate of the nearest capital, so a tribe's homeland looks and plays like its climate.

## Units and skills

### Unit fields

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | string | Display name. |
| `hp` | number | Maximum health. Ships use 0 because they keep their cargo's health. |
| `atk`, `def` | number | Attack and defence. Decimals such as 3.5 are fine. |
| `mv` | number | Movement: tiles per turn on open ground. |
| `rng` | number | Attack range in tiles, counted with diagonals (1 = next to it). |
| `cost` | number | Tesserae to train. |
| `tech` | tech id | Needed to train it. Leave it out for a unit available from the start. |
| `skills` | list of skill ids | Behaviours, from the table below. |
| `naval` | boolean | A ship: moves only on water and lands on the shore. |
| `noTrain` | boolean | Not offered in cities. Gained only from rewards, ruins or upgrades. |
| `upgrades` | list | Ship upgrades at a port: `[{ "to": "warship", "cost": 15, "tech": "navigation" }]`. |
| `art` | object | How it is drawn. See the Art section. |

The unit `warrior` must exist: ruins and landing ships fall back to it. The unit `raft` is what a land unit becomes when it steps onto a friendly port.

### Movement

- Each turn a unit has `mv` × 2 movement points. Open ground costs 2. A step from road (or city) to road (or city) costs 1.
- Entering terrain with `stop: true` (forest, mountain) ends the move unless the tile has a road or the unit has `pathfinder`.
- Stepping next to a visible enemy ends the move unless the unit has `slip`.
- A unit may move then attack only with `charge`, and attack then move only with `withdraw`.

### Combat formula

The attacker deals damage; the defender strikes back if it survives, is in range, has attack above 0 and lacks `unwieldy`. Health scales both sides.

```text
a = atk_A × hp_A / maxHp_A
d = def_D × hp_D / maxHp_D × bonus_D
damage      = round(a / (a + d) × atk_A × hitFactor)
retaliation = round(d / (a + d) × def_D × hitFactor)
```

The defence bonus is `wallBonus` or `garrisonBonus` for a unit with `garrison` in its own city, else `terrainBonus` on terrain whose `defTech` the defender knows, else 1. A melee attacker (range 1, not `unwieldy`) that kills moves onto the empty tile.

### Skills with engine behaviour

Only these skill ids do anything. A mod can add other ids to `skills` for description only; the validator warns about them.

| Skill | Behaviour |
| --- | --- |
| `charge` | Can attack after moving. |
| `withdraw` | Can move one more step after attacking. |
| `rampage` | Can attack again after a kill. |
| `garrison` | Gets the city defence bonus. |
| `unwieldy` | Never strikes back. |
| `stealth` | Unseen by enemies unless one stands next to it; attacking reveals it for a round. |
| `pathfinder` | Forests and mountains do not stop its movement. |
| `slip` | Ignores enemy zones of control. |
| `farsight` | Sees 2 tiles away instead of 1. |
| `mend` | Gets a Heal others action for `healOther` health on each friend next to it. |
| `sway` | Its attack turns the target to your side instead of damaging it. Works with attack 0. |
| `blast` | Also deals half damage to enemies next to the target. |
| `seaborne` | Moves on water. |
| `transport` | Marks a ship that carries a land unit (description). |

`content.skills` maps a skill id to the sentence the game shows for it. Change the sentence to reword a skill; adding an entry does not create behaviour.

## Technologies

A tech is an entry in `content.techs`: `{ "name": "Pyromancy", "tier": 3, "requires": "archery", "desc": "Train flame throwers." }`. The in-game tree draws itself from `requires`, so a new tech only needs a parent.

| Field | Meaning |
| --- | --- |
| `name` | Display name. |
| `tier` | Cost tier. Cost = tier × number of cities + `techBase` (4), less the tribe's `techDiscount`, less a third after `scholarship`, minimum 1. |
| `requires` | The parent tech id, or `null` for a root. A list of ids means all of them are needed. |
| `desc` | One sentence shown on the tech card. |

A tech does nothing by itself. Things point at it: a unit's `tech`, an action's `tech`, a terrain's `needTech` or `defTech`, an upgrade's `tech`. The tech card lists everything that points at it automatically.

### Tech ids the engine knows by name

| Id | Hard-coded effect |
| --- | --- |
| `scholarship` | Later techs cost `scholarshipDiscount` less. |
| `devotion` | Units can be disbanded for half their cost. |
| `fishing` | Land units may step onto a friendly port and board a raft. |

Removing one of these removes its effect. Keeping the id while changing its name, tier or parent keeps the effect.

### The core tree

Five roots at tier 1, each with two tier-2 children, each with one tier-3 child:

| Tier 1 root | Tier 2 | Tier 3 under it |
| --- | --- | --- |
| `cultivation` Cultivation | `farming` Farming | `construction` Construction |
| | `shieldwall` Shieldwall | `subterfuge` Subterfuge |
| `hunting` Hunting | `archery` Archery | `druidry` Druidry |
| | `forestry` Forestry | `engineering` Engineering |
| `climbing` Climbing | `mining` Mining | `smithing` Smithing |
| | `pilgrimage` Pilgrimage | `scholarship` Scholarship |
| `fishing` Fishing | `sailing` Sailing | `navigation` Navigation |
| | `harpooning` Harpooning | `tidecraft` Tidecraft |
| `riding` Riding | `roads` Roads | `trade` Trade |
| | `devotion` Devotion | `heraldry` Heraldry |

Cost = tier × number of cities + 4.

A new branch is one tier-1 tech with `requires: null`; a new leaf is any tech whose `requires` names an existing one.

## Terrain, resources and map generation

### Terrains

The five core terrains are `field`, `forest`, `mountain`, `shallow` and `ocean`. They cannot be removed, but their fields can be changed.

| Field | Meaning |
| --- | --- |
| `name` | Display name. |
| `land` / `water` | Set exactly one to `true`. Land units walk on land; ships and `seaborne` units on water. |
| `stop` | Entering ends the move (unless the tile has a road or the unit has `pathfinder`). |
| `needTech` | Tech needed to enter. |
| `defTech` | Tech that gives units here the `terrainBonus`. |
| `vision` | Extra sight range for a unit standing here. |
| `color` | Hex colour of a modded terrain's ground. Core land terrains take the tribe climate colour instead. |
| `gen` | Map generation for a modded terrain: `{ "on": "field", "chance": 0.08 }` turns that share of the named terrain into this one. Climate `mods` with this terrain's id scale the chance. |

A modded land terrain is drawn as flat ground in its `color`, and a modded water terrain as water. Give it a texture to draw more.

### Resources

| Field | Meaning |
| --- | --- |
| `name` | Display name. |
| `terrain` | The terrain it appears on. |
| `gen` | Chance per matching tile next to a capital or village. |
| `wild` | Chance per matching tile elsewhere. |
| `color` | Colour of the generic gem drawn for a modded resource with no texture. |

A resource does nothing until an action harvests it (`need.resource`). A resource on a terrain with no matching tiles never appears.

### Map generation, in order

1. A height field and the preset's `water` share split land from water. Water next to land becomes `shallow`; the rest is `ocean`.
2. Capitals spread over a grid. Each tile takes the climate of the nearest capital.
3. Mountains and forests appear by climate `mods`, then modded terrains by their `gen`.
4. Villages are placed about one per `villageDensity` land tiles, at least 3 tiles from any settlement.
5. Resources are rolled: `gen` near settlements, `wild` elsewhere, each scaled by climate `mods`.
6. Every capital gets fruit, game, fish and crops nearby where its terrain allows.
7. Ruins are placed, then cities are founded and borders claimed.
8. Each capital receives its tribe's growth guarantee.

The generator uses the game's seeded random numbers, so the same seed and rules always give the same map.

## Tile actions and buildings

Everything a player does to a tile is an action in `content.actions`: harvesting, building, clearing, roads. An action has conditions in `need` and effects in its other fields. It shows up in the tile panel whenever its `need` matches the tile.

### Action fields

| Field | Meaning |
| --- | --- |
| `name` | Button label. |
| `tech` | Tech needed. Without it the button shows, greyed out, with the reason. |
| `cost` | Tesserae spent. |
| `need` | Conditions on the tile (next table). |
| `pop` | Population added to the city that owns the tile. |
| `stars` | Tesserae gained. |
| `building` | Building id placed on the tile, or `null` to remove the building there. |
| `terrain` | Terrain id the tile becomes. |
| `resource` | Resource id the tile gets, or `null` to clear it. Harvests set this to `null`. |
| `road` | `true` builds a road (on water: a bridge). |
| `unit` | `true` means one of your units must stand on the tile, and that unit's turn is used up. Used for harvesting whales from a ship. |

### Conditions in `need`

| Key | The tile must… |
| --- | --- |
| `terrain` | be one of these terrain ids (a list). |
| `resource` | hold this resource. |
| `empty` | have no building, city, village, ruin or resource. |
| `hasBuilding` | have a building. |
| `adjacent` | be next to a building with this id. |
| `noRoad` | have no road yet. |
| `noCity` | not be a city or village. |
| `anyBorder` | be neutral or yours. Without this key the tile must be inside your borders. |
| `monument` | have a completed task the player has not yet raised a monument for. |

### Buildings

| Field | Meaning |
| --- | --- |
| `name` | Display name. |
| `score` | Score while standing. |
| `income` | Tesserae per turn for the owning city. |
| `popAdj` | Id of a building it multiplies: +1 population for each such building next to it when it is built, and +1 more whenever one is built next to it later. |
| `incomeAdj` | Id of a building it feeds on: +1 tessera per turn for each such building next to it. |
| `uniquePerCity` | Only one per city. |
| `temple` | Gains a level every 3 turns, up to 5, each worth `score.templeLevel`. |

### Ids the engine knows by name

- `port` lets land units board rafts, links cities across water, and is where ships upgrade.
- `monument` counts toward tasks: each completed task allows one.
- The action `whale` and any action with `unit: true` act from a unit, not from the tile panel.

To add a harvest that grows cities, give the action `pop` and `need.resource`. That also makes its resource a valid `perks.growth` for tribes.

## Mosaics

A mosaic is a pattern of tiles around a city that gives it a bonus. Each entry in `content.mosaics` is one pattern:

```json
"mosaics": {
  "granary": {
    "name": "Granary",
    "desc": "+3 growth, once. +1 tessera a turn",
    "color": "#e8c548",
    "season": { "autumn": 3 },
    "grids": [
      ["farm farm"],
      ["farm .", ". farm"],
      ["farm windmill"]
    ],
    "effect": { "pop": 3, "income": 1 }
  }
}
```

`grids` lists the drawings that count. Each drawing is a list of rows, and each row is words separated by spaces. The game
also accepts every rotation and mirror image, so draw each shape once.

| Word | The tile must be |
| --- | --- |
| a building id, such as `farm` | that building |
| a terrain id, such as `forest` | that terrain, with no building |
| `road` | a road |
| `city` | the city itself |
| `anytemple` | any building with `temple: true` |
| `.` | anything; it isn't part of the pattern |

Every tile has to be inside the city's own border. A tile belongs to one mosaic at a time, and a city holds one of each kind.
Core cities have a border of one tile, then two, so a drawing wider than 5 can never fit.

| Effect key | Result | When |
| --- | --- | --- |
| `income` | +N tesserae a turn | while it stands |
| `walls` | `true`: the city counts as walled | while it stands |
| `heal` | `true`: units inside the city's borders recover fully in a turn | while it stands |
| `veteran` | `true`: units trained here start as veterans | while it stands |
| `park` | +N parks, each worth `score.park` | while it stands |
| `pop` | +N population | once per city |
| `unit` | a unit of this id joins | once per city |
| `discount` | `{ unit id: N }`: these units cost N less in this city | while it stands |
| `regrow` | harvested resources of a tribe with the `regrow` perk come back after N turns | while it stands |
| `gate` | `true`: units that tunnel out of this city can move again | while it stands |
| `thorns` | rivals on `snare` terrain in this city's borders lose N health at the start of its owner's turn | while it stands |
| `bounty` | +N tesserae for every kill, for a tribe with the `bounty` perk | while any city has it |
| `ambush` | +N attack for units striking from `hideIn` terrain | while any city has it |
| `colony` | new floating cities start at level N | while any city has it |
| `copyEvery` | the wait between copied technologies becomes N turns | while any city has it |
| `freePack` | `true`: packing up a city is free | while any city has it |
| `glide` | `true`: moving from ice to ice costs half | while any city has it |

Two more fields shape who can build a pattern and what it earns:

- `tribe`: a tribe id, or a list of them. Only cities of those tribes can have the mosaic, and every capital of the tribe starts
  with room for it. Give a new tribe a pattern of its own this way.
- `season`: season ids with a number that multiplies `income` in that season, such as `{ "summer": 2, "winter": 0 }`. The game adds
  "Pays double in summer" to the description by itself, so leave it out of `desc`.

The mosaic with `"grand": true` is the Grand Mosaic. It belongs to capitals and uses the `keystone` building. In a conquest game it
wins after `rules.grand.hold` turns. To play without it, remove `grand` under `mosaics`.

On the map, a finished mosaic gets a shared floor and a gold outline. A texture pack can give any mosaic a building of its
own with the key `mosaic.<id>`, drawn between its tiles, or `mosaic.<id>.<word>` for one kind of tile, such as `mosaic.market.road`.

A mosaic breaks when any tile stops matching. The computer players read the same data and build towards modded patterns
without extra setup. To take a mosaic out, list its id under `remove`.

## Seasons

`content.seasons` is an array, so a mod that sets it replaces the whole calendar. Seasons follow each other in list order and
then start again.

```json
"seasons": [
  { "id": "dry", "name": "Dry season", "turns": 6, "desc": "Clear days. Units see one tile further.", "effect": { "vision": 1 } },
  { "id": "wet", "name": "Rains", "turns": 3, "desc": "Fields by the water flood.", "effect": { "flood": 0.1 } }
]
```

`id`, `name` and `turns` (a whole number, at least 1) are required.

| Effect key | Result |
| --- | --- |
| `flood` | Fields next to water end a unit's move. When the season ends, each has this chance (0–1) of growing a crop. |
| `vision` | Units see this many tiles further. |
| `harvest` | Growth from harvesting fruit, game and fish is multiplied by this. |
| `freeze` | `true`: water with `freezes: true` becomes ice. Land units walk on it, ports close and ships crawl. |

The ids `spring`, `summer`, `autumn` and `winter` have their own icon and colours on the map. Other ids work and use a plain
icon. An empty list turns seasons off, and so does the option on the New game screen.

## Rewards, tasks and map presets

### Rewards

The core game has no level-up rewards since 2.0; mosaics took their place. A mod can still add them. `content.rewards` is an array, and each entry is a level and its options:

```json
{ "level": 3, "options": [
  { "id": "walls", "name": "City walls", "desc": "Garrisoned units defend four times as well here", "effect": { "walls": true } },
  { "id": "treasury", "name": "Treasury", "desc": "+5 tesserae now", "effect": { "stars": 5 } } ] }
```

The entry with `repeat: true` and the highest level at or below the city's level is used for every level past the list. A player who ends the turn without choosing gets the first option.

| Effect key | Result |
| --- | --- |
| `income` | +N tesserae per turn for this city. |
| `stars` | +N tesserae now. |
| `pop` | +N population now (can chain into another level-up). |
| `walls` | The city gets walls (`wallBonus`). |
| `border` | Borders grow to 2 tiles and the area is revealed. |
| `park` | +N parks, each worth `score.park`. |
| `unit` | A unit of this id appears in or next to the city. |
| `survey` | Reveals a 15-step random walk from the city. `explorer` is accepted as an older name. |

Option ids are free to choose.

### Tasks

`content.tasks` maps an id to `{ "name", "desc", "check", "n" }`. Each completed task lets the player raise one monument. `check` must be one of these:

| `check` | Completed when |
| --- | --- |
| `explored` | Every tile is explored. |
| `allTechs` | Every tech is known. |
| `stars` | The player holds at least `n` tesserae. |
| `cityLevel` | A city reaches level `n`. |
| `connected` | At least `n` cities are connected to the capital. |
| `peace` | `n` turns pass without attacking. |
| `kills` | The player has `n` kills. |

### Map presets

`content.maps` maps an id to `{ "name", "water", "centred"? }`. `water` is the share of the map under water, from 0 to 0.92. `centred: true` pushes land toward the middle, as in Supercontinent. New presets appear in the Map list automatically.

## Hand-made maps

The in-game **Map editor** saves maps in a JSON format that games, multiplayer hosts and mods all read. A mod ships maps in `content.layouts`, keyed by id; each appears in the New game map list as "Name (mod)".

### Map fields

| Field | Required | Meaning |
| --- | --- | --- |
| `format` | Yes in files | Always `"tessarch-map"`. Optional inside `content.layouts`. |
| `size` | Yes | Width and height in tiles, 6 to 40. The editor offers 11 to 30. |
| `tiles` | Yes | Exactly `size × size` tiles, row by row: the tile at column x, row y is at index `y × size + x`. |
| `starts` | Yes | Start positions as `[x, y]` pairs, 2 to 16. Player 1 takes the first, player 2 the second, and so on. |
| `name`, `desc`, `author` | No | Shown in map lists. |
| `help` | No | Default `true`: each start gets food nearby and its tribe's growth guarantee. `false` keeps only what is painted. |
| `climate` | No | Tribe id the editor uses for tiles with no `k`. Games ignore it. |

Each tile is `{ "t": "field", "r": "fruit", "village": true, "ruin": true, "k": "ixara" }` with only `t` required:

| Tile key | Meaning |
| --- | --- |
| `t` | Terrain id. An unknown id becomes the first land terrain. |
| `r` | Resource id. Dropped if it does not belong on terrain `t`. |
| `village`, `ruin` | `true` places one. Ignored on water. |
| `k` | Tribe id whose climate colours and trees this tile wears. Without it the tile takes the climate of the nearest start. A tribe that is not installed is ignored. |

### How a game uses a map

- A game holds at most as many tribes as the map has starts. Spare starts become free villages.
- A start on water is turned into field, and anything on its tile is cleared.
- No random ruins or villages are added. With `help` on, starts get the same fair-start resources as generated maps.
- Saves keep the whole map, so a saved game never needs the map file again.

### Rules of thumb for good maps

- Keep starts at least 4 tiles apart, so first borders do not overlap. The editor's **Check map** warns below 4 and refuses below 2.
- Shallow water belongs next to land and ocean away from it. The editor's automatic coastline keeps this rule; hand-written maps should too, because ports, fish and rafts need shallows.
- Use mirror or rotate symmetry for multiplayer maps, so every start sees the same land.

A minimal valid map, a 6 × 6 island for two tribes:

```json
{ "format": "tessarch-map", "name": "Tiny Isle", "size": 6, "starts": [[1, 1], [4, 4]],
  "tiles": [
    {"t":"shallow"},{"t":"shallow"},{"t":"shallow"},{"t":"shallow"},{"t":"shallow"},{"t":"ocean"},
    {"t":"shallow"},{"t":"field"},{"t":"field","r":"fruit"},{"t":"forest"},{"t":"shallow"},{"t":"shallow"},
    {"t":"shallow"},{"t":"field"},{"t":"field","village":true},{"t":"field"},{"t":"field"},{"t":"shallow"},
    {"t":"shallow"},{"t":"forest","r":"game"},{"t":"field"},{"t":"field"},{"t":"field"},{"t":"shallow"},
    {"t":"shallow"},{"t":"shallow"},{"t":"field"},{"t":"field","r":"fruit"},{"t":"field"},{"t":"shallow"},
    {"t":"ocean"},{"t":"shallow"},{"t":"shallow"},{"t":"shallow"},{"t":"shallow"},{"t":"shallow"}
  ] }
```

## Art

A mod gets art three ways, from least to most work: pick built-in styles, add flat polygons, or supply images. All three can be mixed in one mod.

### Built-in styles

| Where | Key | Options |
| --- | --- | --- |
| Tribe `art` | `hat` | `sunhat`, `horned`, `shell`, `hood`, `turban`, `helm`, `diadem`, `furcap`, `feathers` |
| Tribe `art` | `tree` | `round`, `pine`, `palm`, `birch`, `cactus`, `dead`, `blossom`, `frost`, `jungle` |
| Tribe `art` | `house` | `hut`, `stone`, `stilts`, `log`, `tent`, `tower`, `dome`, `igloo`, `treehut` |
| Tribe `art` | `figure`, `hair` | `"feminine"` draws women with long hair and wrapped skirts; `hair` is a hex colour. Leave `figure` out for the default figure. |
| Unit `art` | `weapon` | `club`, `spear`, `lance`, `bow`, `sword`, `dagger`, `staff`, `shield` |
| Unit `art` | `mount` | `horse`, `warhorse` (the rider is drawn on top) |
| Unit `art` | `model` | `catapult`, `raft`, `longship`, `warship` (replaces the figure) |
| Unit `art` | `scale`, `hooded` | Size multiplier (the giant uses 1.55); `true` draws a dark hood. |

Figures take the tribe's `color`, `color2` and `skin`, so one unit definition looks right for every tribe.

### Polygons

`art.polys` on a unit, and `art.headPolys` on a tribe (used in place of `hat`), draw extra flat shapes:

```json
"polys": [ { "c": "primary", "p": [8, -38, 13, -38, 10.5, -48] } ]
```

`p` is a flat list of x, y pairs, at least 3 points. `c` is `primary`, `secondary`, `skin` or a hex colour. Coordinates are in figure space: the feet sit at (0, 0), y grows downward, the head spans about x −5 to 5 and y −33 to −25, a hat reaches about y −45, and the right hand holds a weapon near x 10.

### Images

Images go in `textures` (in a mod or a texture pack) under a texture key. The most specific key wins.

| Key | Replaces |
| --- | --- |
| `terrain.<id>.<tribe>`, then `terrain.<id>` | A terrain. For forest and mountain, the trees or peaks standing on the tile. |
| `resource.<id>` | A resource. |
| `building.<id>.<tribe>`, then `building.<id>` | A building. |
| `unit.<id>.<tribe>`, then `unit.<id>` | A unit. |
| `city.<level>.<tribe>`, `city.<tribe>`, `city.<level>`, `city` | A city, levels 1–8. |
| `mosaic.<id>`, `mosaic.<id>.<word>` | What a finished mosaic looks like, between its tiles or on one of them. |
| `village.<tribe>`, `village`, `ruin`, `cloud`, `ice` | Villages, ruins, the clouds over land nobody has seen, and frozen water. |
| `portrait.<tribe>` | The tribe picture in menus. |

The **Texture packs** screen exports a template listing every key for the installed content.

A value is either an image data URL or `{ "src", "w", "ax", "ay" }`. Map units: a tile is 96 wide and 56 tall, and its centre is (0, 0).

| Setting | Default | Meaning |
| --- | --- | --- |
| `w` | 96 (units: 56) | Drawn width. Height follows the image's aspect ratio. |
| `ax` | 0.5 | Horizontal anchor: 0 puts the image's left edge on the tile centre, 1 its right edge. |
| `ay` | 28 (units: 4) | Where the image's bottom edge sits, measured down from the tile centre. 28 is the tile's lower corner. |

Draw images with a transparent background, viewed from above at the same angle as the map: a 2:1 diamond ground. Bake shading in from the upper left.

### Palette

A texture pack's `palette` recolours shared things with hex colours: `shallow`, `ocean`, `ice`, `cloud` and `cloudShade` (clouds over unseen land), `bg` (behind the map), `road`, `neutral` and `neutralDark` (villages).

## Validation and testing

The game validates a mod when it is installed, after merging it over the core rules and any installed mods it requires. An error blocks installing; a warning installs and lists the concern.

### Errors

| Message | Fix |
| --- | --- |
| `"format" must be "tessarch-mod".` | Set `format`. |
| `"id" must be lowercase letters, digits, - or _…` | Use an id like `ember-isles`. |
| `"base" is reserved for the core rules.` | Pick another id. |
| `"name" is missing.` | Add `name`. |
| `Tribe "x" needs a hex "color".` | Use `#rgb` or `#rrggbb`, not a colour word. |
| `Tribe "x" starts with unknown tech / unit "y".` | Use an existing id, or add it in the same mod. |
| `Unit "x" needs a number for "hp"` (and `atk`, `def`, `mv`, `rng`, `cost`) | A new unit must set all six as numbers. |
| `Unit "x" needs unknown tech "y".` | Fix the tech id or add the tech. |
| `Tech "x" needs a numeric "tier".` / `requires unknown tech` | Set `tier`; point `requires` at an existing tech. |
| `Action "x" needs unknown tech / builds unknown building` | Add the building in `content.buildings`. |
| `"remove.x" must be a list of ids.` | Use an array. |
| `The core terrain "x" cannot be removed.` | Change its fields instead. |
| `The "warrior" unit cannot be removed…` / `At least one tribe must remain.` | Keep them. |
| `Mosaic "x" needs "grids"…` / `uses "y", which is not a building or terrain.` | Draw each pattern as a list of rows, using the words listed under [Mosaics](#mosaics). |
| `Mosaic "x" belongs to unknown tribe "y".` | Use the id of a tribe in the base game or in this mod. |
| `Season N needs an id, a name and a whole number of turns.` | Fill in the missing field. |

### Warnings

- `Requires "x", which is not installed.`
- `Tribe "x" has no climate.ground colour, so a default is used.` and `…has no city names.`
- `Tribe "x" grows from "y", which no action harvests for population, so a default is used.`
- `Unit "x" has skill "y", which has no built-in behaviour.` (Only for skills missing from `content.skills`.)

### Not checked, so check by hand

- Ids inside `upgrades[].to`, reward `effect.unit`, terrain `needTech` / `defTech`, resource `terrain`, `need.resource`, `need.adjacent` and `need.terrain`.
- The shape of `rewards`, `tasks` and `maps` entries, and the values inside a tribe's special perks.
- Whether references survive another mod's `remove`.
- Balance.

### Testing checklist

1. Install the mod. Read every warning.
2. Start a game with each new tribe on two map types. Check the capital shows its growth resource and the seat text reads as expected.
3. Open **Technology**: new techs sit under the right parent and their cards list what they unlock.
4. Train every new unit, move it, attack with it and get attacked. Watch the damage forecast.
5. Try every new action on a valid tile and an invalid one. The invalid one should show greyed out with a reason.
6. Play 10 turns against computer players on Fast speed. Computer players use new units and techs without any extra setup.
7. Save, reload, and open the save on a device without the mod installed.
8. For multiplayer mods, host with the mod and join from a device without it.

## Worked examples

Each example below passes the validator and plays up to 40 computer turns on two seeds with no engine errors. Copy one as a starting point.

### 1. A new tribe

A coastal tribe whose start tech (Riding) harvests nothing, so it names `fish` as its growth resource. It uses the women's figures.

```json
{
  "format": "tessarch-mod",
  "id": "saltwardens",
  "name": "Saltwardens tribe",
  "version": "1.0.0",
  "author": "You",
  "description": "A coastal tribe of salt farmers who start with roads.",
  "content": {
    "tribes": {
      "saltwardens": {
        "name": "Saltwardens",
        "color": "#c9a227",
        "color2": "#4a3a0c",
        "skin": "#d9b38c",
        "desc": "Salt farmers of the white flats. They start with roads and a rider.",
        "startTech": "riding",
        "startUnit": "rider",
        "perks": { "growth": "fish", "startStars": 1 },
        "climate": {
          "ground": "#e3dcc2", "forest": "#7f9a6a", "trunk": "#6b5a3a",
          "mountain": "#a8a08a", "snow": "#ffffff",
          "mods": { "forest": 0.6, "fish": 1.5, "crop": 0.7 }
        },
        "art": { "hat": "turban", "tree": "palm", "house": "stilts", "figure": "feminine", "hair": "#6b3a1c" },
        "cities": ["Saltmere Flats", "Brinehold", "Crystal Bay", "Pan Hollow", "Whitecap"]
      }
    }
  }
}
```

### 2. A balance patch

Changes numbers without adding content, and removes a unit together with the tech that trains it, so no reference breaks. `skills` is an array, so it replaces the catapult's whole list.

```json
{
  "format": "tessarch-mod",
  "id": "slow-war",
  "name": "Slower war",
  "version": "1.0.0",
  "description": "Cheaper technology, tougher defenders, no shades.",
  "content": {
    "rules": { "techBase": 3, "wallBonus": 5, "renownTurns": 40 },
    "units": {
      "defender": { "hp": 18 },
      "knight": { "cost": 10 },
      "catapult": { "skills": ["unwieldy"] }
    }
  },
  "remove": { "units": ["shade"], "techs": ["subterfuge"] }
}
```

### 3. A new tech and unit

A tier-3 tech under Shieldwall and the unit it unlocks. The extra polygon draws a tabard over the chest in the tribe's dark colour.

```json
{
  "format": "tessarch-mod",
  "id": "pikes",
  "name": "Pikemen",
  "version": "1.0.0",
  "content": {
    "techs": {
      "pikecraft": { "name": "Pikecraft", "tier": 3, "requires": "shieldwall", "desc": "Train pikemen, who hold the line." }
    },
    "units": {
      "pikeman": {
        "name": "Pikeman", "tech": "pikecraft",
        "hp": 15, "atk": 2.5, "def": 3, "mv": 1, "rng": 1, "cost": 6,
        "skills": ["garrison"],
        "art": { "weapon": "spear", "polys": [ { "c": "secondary", "p": [-7, -24, 7, -24, 6, -14, -6, -14] } ] }
      }
    }
  }
}
```

### 4. Terrain, resource, harvest and building

A marsh terrain carved out of fields, reeds that grow cities, and a weaver that multiplies reed beds next to it. A building and an action can share an id because they live in different sections.

```json
{
  "format": "tessarch-mod",
  "id": "marshlands",
  "name": "Marshlands",
  "version": "1.0.0",
  "content": {
    "terrains": {
      "marsh": { "name": "Marsh", "land": true, "stop": true, "color": "#7d8f5a", "gen": { "on": "field", "chance": 0.1 } }
    },
    "resources": {
      "reeds": { "name": "Reeds", "terrain": "marsh", "gen": 0.5, "wild": 0.15, "color": "#c9b26a" }
    },
    "buildings": {
      "weaver": { "name": "Weaver", "popAdj": "reedbed", "uniquePerCity": true },
      "reedbed": { "name": "Reed bed" }
    },
    "actions": {
      "cutreeds": { "name": "Cut reeds", "tech": "cultivation", "cost": 2, "need": { "resource": "reeds" }, "pop": 1, "resource": null },
      "reedbed": { "name": "Plant reed bed", "tech": "farming", "cost": 4, "need": { "terrain": ["marsh"], "empty": true }, "pop": 1, "building": "reedbed" },
      "weaver": { "name": "Build weaver", "tech": "construction", "cost": 5, "need": { "terrain": ["field"], "empty": true, "adjacent": "reedbed" }, "building": "weaver" }
    }
  }
}
```

### 5. A total conversion

Removes every core tribe, adds two, shortens Renown games and adds a dry map preset. Saves made with other mods still open, because each save carries its own rules.

```json
{
  "format": "tessarch-mod",
  "id": "two-crowns",
  "name": "Two Crowns",
  "version": "1.0.0",
  "description": "Only two rival kingdoms, on short, hot maps.",
  "requires": [],
  "content": {
    "rules": { "startStars": 8, "renownTurns": 20 },
    "tribes": {
      "goldcrown": {
        "name": "Gold Crown", "color": "#e0b020", "startTech": "cultivation",
        "climate": { "ground": "#b9c25a", "forest": "#6f9a35", "trunk": "#70502a", "mountain": "#a39b78", "snow": "#efe8c8" },
        "art": { "hat": "diadem", "tree": "round", "house": "hut" },
        "cities": ["Aurum", "Gilt", "Sovereign"]
      },
      "ironcrown": {
        "name": "Iron Crown", "color": "#5a6b7a", "startTech": "climbing", "perks": { "growth": "game" },
        "climate": { "ground": "#8fa382", "forest": "#4a7a62", "trunk": "#4b3b30", "mountain": "#6f7b8a", "snow": "#f2f6fa" },
        "art": { "hat": "helm", "tree": "pine", "house": "stone" },
        "cities": ["Ferrum", "Anvilgate", "Coldforge"]
      }
    },
    "maps": { "badlands": { "name": "Badlands", "water": 0.1 } }
  },
  "remove": { "tribes": ["solmere", "karrow", "naiori", "brannoch", "zephari", "vorn", "ophira", "frostmark", "ixara"] }
}
```

## Changes from 1.0

Version 1.1 replaced a number of ids and display names with Tessarch's own. Mods, saves and maps made for 1.0 still load: a mod with no `"api": 2` and any older save are translated when they are read. New mods should use the new ids and set `"api": 2`.

| Kind | 1.0 id | 1.1 id |
| --- | --- | --- |
| Skill | `dash` | `charge` |
| Skill | `escape` | `withdraw` |
| Skill | `persist` | `rampage` |
| Skill | `fortify` | `garrison` |
| Skill | `stiff` | `unwieldy` |
| Skill | `hide` | `stealth` |
| Skill | `creep` | `pathfinder` |
| Skill | `sneak` | `slip` |
| Skill | `scout` | `farsight` |
| Skill | `heal` | `mend` |
| Skill | `convert` | `sway` |
| Skill | `splash` | `blast` |
| Skill | `carry` | `transport` |
| Skill | `float` | `seaborne` |
| Tech | `philosophy` | `scholarship` |
| Tech | `freespirit` | `devotion` |
| Tech | `spiritualism` | `druidry` |
| Tech | `meditation` | `pilgrimage` |
| Tech | `whaling` | `harpooning` |
| Tech | `aquatics` | `tidecraft` |
| Tech | `chivalry` | `heraldry` |
| Tech | `mathematics` | `engineering` |
| Tech | `diplomacy` | `subterfuge` |
| Tech | `strategy` | `shieldwall` |
| Mode | `domination` | `conquest` |
| Mode | `perfection` | `renown` |
| Map preset | `drylands` | `heartland` |
| Map preset | `lakes` | `lakeland` |
| Map preset | `pangea` | `supercontinent` |
| Map preset | `archipelago` | `islands` |
| Map preset | `waterworld` | `opensea` |
| Task | `explorer` | `cartographer` |
| Task | `genius` | `sage` |
| Task | `wealth` | `treasurer` |
| Task | `network` | `roadmaster` |
| Task | `pacifism` | `peacekeeper` |
| Task | `killer` | `warlord` |
| Rule | `perfectionTurns` | `renownTurns` |
| Rule | `philosophyDiscount` | `scholarshipDiscount` |
| Rule | `fortifyBonus` | `garrisonBonus` |
| Reward effect | `explorer` | `survey` |

The translation table lives in `src/core/compat.js`.

## Instructions for AI agents

This section is written for a language model asked to produce a Tessarch mod. Follow it exactly; the game cannot run code from a mod, only data.

### Output contract

- Output one JSON object, and nothing else when asked for the file alone. No comments, no trailing commas, double quotes only.
- Top level: `format`, `api` (always `2`), `id`, `name`, `version`, `description`, then `content`, then `remove` and `textures` only if used.
- Include only what changes. Never copy unchanged core values into a mod, except for the whole `seasons` array when changing any season.
- Images: inline data URLs (`data:image/png;base64,…` or `data:image/svg+xml,…`), or a zip described as a file list when the user wants files.

### Hard constraints

1. Ids are lowercase `a-z`, `0-9`, `-` and `_`. Never reuse a core id unless the intent is to change that core thing.
2. Every reference must resolve after merging: `startTech`, `startUnit`, unit `tech`, tech `requires`, action `tech`, `building`, `terrain`, `resource`, `need.*`, `upgrades[].to`, mosaic words and `effect.unit`, reward `effect.unit`, `perks.growth`, `freeTechs`, `startUnits`.
3. A new unit sets all of `name`, `hp`, `atk`, `def`, `mv`, `rng` and `cost` as numbers, plus `skills` (an array, possibly empty).
4. A new tech sets `name`, a numeric `tier`, `requires` (an existing id or `null`) and `desc`.
5. A new tribe sets `name`, a hex `color`, `climate.ground`, and `cities`. If its start tech harvests nothing, set `perks.growth` to a resource harvested by a tier-1 tech: `fruit` (cultivation), `game` (hunting) or `fish` (fishing).
6. Use only the skill ids, perk keys, art style options, mosaic, season and reward effect keys, task checks and `need` keys listed in this document. Invented ones do nothing.
7. Arrays replace. To add one skill, write the unit's whole new `skills` list.
8. Never remove `warrior`, `raft`, the five core terrains, or every tribe. When removing anything, also remove or repoint everything that refers to it.
9. Colours are hex strings. Numbers are plain numbers, never strings.

### Balance guardrails

| Thing | Core range | Treat as a strong signal of imbalance |
| --- | --- | --- |
| Unit attack, defence | 0–5 | Above 5 on a unit costing under 10 |
| Unit health | 5–40 | Above 20 for a trainable unit under 10 tesserae |
| Unit movement | 1–3 | Above 3 |
| Unit cost | 2–20 | Under 2 |
| Tech tier | 1–3 | A tier-1 tech that unlocks a unit stronger than a warrior |
| Tribe start bonus | One of: a tech, a unit, or ±3 tesserae | Two or more bonuses stacked |
| Tribe power | One special perk, with `power` text that says plainly what it does | More than one, or a power with no drawback in play |
| Tribe mosaic | 1 or 2 buildings the tribe can reach by turn 8; +1 tessera a turn and a stronger power | Needs a tier-3 technology, or helps before turn 3 |
| Mosaic | 2 or 3 tiles; +2 or +3 tesserae a turn, or one lasting bonus | +4 a turn, or a strong bonus from tier-1 buildings alone |

A rough unit value is (atk + def + mv + hp / 5) / cost. Core trainable units sit between about 0.75 (shade) and 3.5 (warrior). Computer players train new units and research new techs without extra setup; they favour techs that harvest resources they own.

### Procedure

1. Restate the request as a list of content to add, change and remove.
2. Pick ids, then write `content` section by section: techs, then units, then buildings, then actions, then terrains and resources, then mosaics and seasons, then tribes.
3. Fill art with built-in styles first. Add `polys` only for a feature the styles cannot show.
4. Run the self-check below, fix, and only then output.

### Self-check

- [ ] `format` is `"tessarch-mod"` and `id` matches the pattern.
- [ ] Every id referenced anywhere exists in core or in this mod, and none is removed by this mod.
- [ ] New units have all seven required fields; new techs have `tier` and `requires`.
- [ ] Every new tribe has a hex `color`, `climate.ground`, `cities`, and a growth path of at most one tier-1 tech.
- [ ] No array accidentally drops core entries (`skills`, `seasons`, `cities`, `need.terrain`).
- [ ] The JSON parses.
