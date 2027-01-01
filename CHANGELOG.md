# Changelog

## 2.1.1

This update ties the parts of 2.0 together. Online games need everyone on 2.1.

- A new tutorial: eight short lessons you learn by playing. Each is a small board with a goal and no instructions to
  tap through. Ask for a hint when you want one, start again as often as you like, and go for the bonus. The old
  tutorial only told you where to tap.
- The Grand Mosaic is a second way to win. With three different mosaics standing, lay four keystones around your capital and
  hold them for five turns. Everyone sees you start, and pillaging one keystone sets you back.
- Every tribe has a mosaic of its own that makes its power stronger, and every capital starts with room for it. Solmere's
  Terraces bring fruit back sooner, Karrow's Deep gate lets units step out of a tunnel and keep going, and so on.
- Mosaics are easier to follow. A line at the top of the screen leads you to your first one, the map marks where each piece
  goes until it is finished, and every pattern lists what is left to build.
- The shared mosaics are down from eleven to seven. The ones nobody built are gone or merged into others.
- Mosaics follow the seasons. Markets pay double in spring, harbours in summer, granaries triple in autumn and timber yards
  double in winter, when harbours pay nothing.
- The computer players train mixed armies now. Before, they only ever trained warriors. They also build and break Grand
  Mosaics.
- A finished mosaic turns into a landmark: a market with stalls, a lighthouse, a carved gate in the rock.
- Cities visibly grow as they level up, and a wider border washes out over the new land.
- The end screen plays the whole game back on a small map.
- Brannoch, Frostmark, Ophira, Solmere, Vorn and Zephari have small changes to keep the tribes even.
- Fixed: the gold animation for a finished mosaic never showed.
- Fixed: disbanding a caravan that carried your last city left the game stuck on your turn.
- Fixed: on a poor connection, a guest in a shared-link room could wait forever for the game to start.
- For modders: mosaics can belong to a tribe and change with the seasons, with new effects and texture keys.
- Saves from 2.0 still open. They carry on without the Grand Mosaic and the replay.

## 2.0.1

- The map looks the way it did before 2.0 again: smooth low-poly land and water, with clouds over what you haven't
  explored. The small-stone ground and the blank slabs are gone.
- Seasons colour the map lightly now. Trees turn in autumn and get some snow in winter, frozen water is pale ice, and
  each tribe's land keeps its own colours.
- Finished mosaics have one thin gold line, and the currency has a simpler gold icon.

## 2.0.0

The biggest update so far. Online games need everyone on 2.0, and the room now says so when versions differ.

- Mosaics. Certain patterns of buildings around a city give it a bonus: income, growth, walls, veterans, even a giant.
  They replace the choice of rewards when a city levels up. Tap a city, then Mosaics, to see all eleven, how close you
  are and where each would fit. An enemy can stand on a building and pillage it, which breaks the pattern.
- Seasons, four turns each. Spring floods the fields by the water, summer lets units see further, autumn harvests give
  double growth and winter freezes the shallows so armies can walk across. The calendar is at the top of the screen, and
  you can turn seasons off when you set up a game.
- Every tribe now breaks one rule:
  - Solmere's fruit grows back.
  - Karrow's units tunnel between cities and mountains.
  - Naiori build floating cities.
  - Brannoch hide in the forest.
  - Zephari pack up a city and move it.
  - Vorn earn from battles instead of from cities.
  - Ophira copy technologies from tribes they have met.
  - Frostmark freeze the water beside them.
  - Ixara grow jungle that catches anyone who walks in.
- A new look. The land is made of small stones, unexplored tiles are blank slabs that flip over, finished mosaics are
  edged in gold and the colours follow the seasons. Stars are now tesserae.
- A daily map: the same one for everyone, 20 turns, highest score. Share your result as a link and a friend can try to
  beat it.
- Cities get a wider border at level 3.
- The tutorial has a lesson on mosaics.
- For modders: `mosaics`, `seasons` and the rules behind all nine tribe powers can be used in mods. Mods made for earlier
  versions still work.
- Joining a room that is full or already playing now tells you why. Before, the screen just kept waiting.
- Saves from earlier versions still open. They carry on without seasons.

## 1.3.1

Fixed
- Online guests are now asked to choose their city rewards. Before, the first option was taken for them.
- Losing your last city now says so, and lets you go back to the title or watch the rest. Before, the computers just
  played on without you.
- Tapping End turn right after a level-up asks for the reward first, instead of choosing it for you.
- Computer tribes stuck on an island now build a port and sail. Before, they could sit there for the whole game saving
  up stars, and a conquest game on a watery map might never end.
- Taking a rival's capital could cut your own cities off from your capital and cost them growth. A captured capital is
  now an ordinary city, and if you lose yours, your road links stay down until you win it back.
- Demolishing a building takes back exactly the growth it gave. A windmill, sawmill or forge could be knocked down and
  rebuilt for endless growth, and demolishing a customs house cost growth it never gave.
- A shade that attacks stays visible for a round even if it steps back.
- Riders and shades can step away after a kill too, as their skill says.
- A unit won over by a mender can't use a move or attack left over from its old side.
- The Giant reward is no longer lost when every tile around the city is full.
- A ship that has already acted can't hunt a whale, and disbanding a ship refunds the unit aboard.
- A unit you had selected during someone else's turn shows its moves when yours begins.

## 1.3.0

- A tutorial. It's a real game on a small map with a coach that points at what to tap next: moving, growing a city,
  training, claiming a village, technology and a fight. It takes about five minutes.
- Skipping it is easy. Tap New game and it won't be offered again, or tap Skip tutorial part way and keep playing the
  map or start a new game. It stays available under How to play.
- Every tribe has a proper description: who they are, how to play them, what they start with, what makes them special
  and which resources their homeland has. Tapping a tribe in the picker shows all of it before you choose.
- The title screen no longer says "9 tribes, all unlocked".

## 1.2.0

- Room codes over the internet. Hosting gives you a five-letter code and a link; anyone who opens the link lands in
  your room, in the app or in a browser. The room stays open during the game, so players can join late or come back.
- The Android app updates itself from GitHub releases. It checks when it opens, shows what's new and asks before it
  downloads. Settings has a Check now button and a switch to turn the check off.
- The Back button closes the open dialog, or opens the game menu.
- A player who reloads gets their tribe back straight away when they rejoin under the same name.
- The About screen links to the website, the source code and Ko-fi.
- The app is now built with Gradle and signed with a new key. If you have a test build from before 1.1.0, uninstall it
  first. Export any saves you want to keep.

## 1.1.0

Added
- Tips during the first three turns of a game. They can be turned off in Settings.
- Settings screen with sound, ambience, vibration, tips and computer turn speed. The speed is now remembered.
- About and credits screen.
- A count of units that can still act, shown on the Next unit button.
- Layouts for phones held sideways and for tablets.
- A message and an autosave if the game hits an unexpected error.
- Fonts are bundled, so the game makes no network requests and looks the same offline.
- Installable web app files in `dist/web`.
- `LICENSE`, `THIRD-PARTY-NOTICES.md`, lint and CI.

Changed
- Many ids and names were replaced with Tessarch's own. The full list is in `docs/Modding.md` under "Changes from 1.0". Mods and saves made for 1.0 still load.
- Mods should now carry `"api": 2`. A mod without it is read as a 1.0 mod and translated.
- The source is split into `src/core`, `src/client` and `src/ui`. The load order lives in `tools/manifest.js`.

## 1.0.0

First version: nine tribes, mods and texture packs, the tribe creator, local multiplayer, transferable saves, sound and animation, the map editor.
