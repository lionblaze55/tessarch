# Architecture

Tessarch is one HTML file. `tools/build.js` joins the files under `src/` in the order given by `tools/manifest.js` and inlines the stylesheet and fonts. There is no bundler and no runtime dependency.

Every source file is a plain script wrapped in a function. They share one global object, `T`.

## Layers

| Folder | What it holds | May use |
| --- | --- | --- |
| `src/core` | Rules and game logic. No DOM, runs in Node. | nothing else |
| `src/client` | Drawing, sound, storage, mods, networking, the game controller. | core |
| `src/ui` | Screens and the in-game interface. | core, client |

### core

- `rules.js`: `T.BASE`, the whole base game written as a mod. Tribes, units, techs, terrain, buildings, mosaics, seasons and rule numbers are data here.
- `compat.js`: `T.Compat`, which translates mods and saves made for older versions.
- `engine.js`: `T.buildDB` merges mods into `T.db`. `T.newGame` makes a game. `T.check` and `T.apply` validate and perform an action. Also map generation, movement, combat, seasons, mosaics and scoring. `T.mosaicPlans` lists what a city could still complete; the interface shows it and the computer players build from it.
- `ai.js`: `T.aiNext` returns the next action for a computer player.

### client

- `art.js`: draws every sprite with canvas calls and caches the result. Texture packs replace sprites here.
- `landmarks.js`: what each finished mosaic looks like on the map.
- `render.js`: the map canvas, camera, touch input and animations.
- `feel.js`: synthesised sound, vibration and the animation timeline. Preferences live here.
- `mods.js`: storage, and installing and validating mods, packs and zip files.
- `net.js`: multiplayer transports and the QR code generator.
- `game.js`: `T.Game` owns the running game. It submits actions, runs computer turns, saves and syncs.

### ui

- `lessons.js`: `T.Lessons`. What is on each tutorial board: a map drawn in letters, its goals, what the coach says about the things you do, how a hint finds the next tap, and how the rival behaves. To add a lesson, add an entry to the list; the comment at the top explains the fields.
- `tutorial.js`: `T.Tutorial`. Runs the lessons. A lesson is a normal game with its notes in `S.tutorial`. Goals look at the game to decide whether they are done, `G.onEvents` lets the lesson comment on what happened, and `G.scripted` plays the rival's turns. Boards are set up directly in the state, which is the one exception to the rule that only `T.apply` changes a game. Lessons are not saved, apart from the last one, which carries on as a normal game.
- `replay.js`: `T.Replay`, the small map on the end screen. It draws from `S.hist`, which the engine adds to every turn: the tiles that changed hands and the events worth a caption.
- `daily.js`: `T.Daily`, the daily map. A day's map, tribe and rivals all come from its date, so there is no server. The game is a normal one with `S.daily` set to the date. Results go in the link as plain text and are checked for shape, not for honesty. Changing the rules, the map generator or the computer players changes what a date produces, so the link carries the version and says when it differs.
- `updates.js`: `T.Updates`, the app's update popup and check.
- `kit.js`: `T.UIkit`, the helpers every screen uses: `h` for elements, `btn`, `sheet`, `toast`, file save and pick.
- `menus.js`, `hud.js`, `modscreens.js`, `multiplayer.js`, `guide.js`, `editor.js`: one area each. Each adds its public functions to `T.UI`.
- `boot.js`: wires the controller to the interface and starts the app. Loaded last.

## Game state

A game is one JSON object, `S`. Nothing outside `T.apply(S, action)` changes it. Actions are small objects such as `{ k: 'move', u: 12, x: 4, y: 7 }`.

Random numbers come from a seeded generator stored inside `S`. So the same state and the same action give the same result everywhere, which is what saves, replays and multiplayer rely on. `T.hash(S)` gives a short fingerprint for comparing two devices.

## Multiplayer

One device hosts and holds the true state. A guest sends the action it wants. The host checks it, applies it and sends it to everyone, and each guest applies the same action to its own copy. Every device works out the rules for itself, so the host only lets in guests on its own version. Hashes are compared as play goes on, and a guest that differs is sent the full state again.

There are four ways to connect, all behind the same connection interface in `net.js`:

- **Online room.** A room code and link. The players' browsers connect directly over WebRTC; PeerJS's public server only introduces them, and its TURN servers relay when a direct link is impossible. `?sig=host:port` in the address points the game at another PeerJS server, which is how `test/online.js` runs without the internet.
- **Direct Wi-Fi link.** The same WebRTC link with no server at all: the phones pass an invite and a reply by QR code.
- **Relay.** `server/tessarch-lan.js`, a small WebSocket relay for one network.
- **Shared-link room.** Used only when the game runs as a claude.ai artifact.

## Storage

`T.Store` wraps IndexedDB and falls back to localStorage. Keys: `mods`, `packs`, `saves`, `save:<id>`, `maps`, `map:<id>`, `daily` (results by date), `shareName`. Sound and tip preferences are in localStorage under `tessarch.feel`.

## File formats

`tessarch-mod`, `tessarch-texture-pack`, `tessarch-save` and `tessarch-map` are JSON. [Modding](Modding.md) describes them.

## Build outputs

| File | Use |
| --- | --- |
| `dist/index.html` | The game. Open it or host it anywhere. Attached to every release. |
| `dist/web/` | The same game with a web app manifest, icons and a service worker. The website serves it at `/play/`. |
| `dist/page.html` | The same game as a bare document, for publishing as a claude.ai artifact. |

## Android

`app/` is a small Kotlin app that shows `index.html` in a WebView. Gradle runs `tools/build.js` before every build, and reads the version from `package.json`.

- `MainActivity.kt`: the WebView, the file picker for imports, and the Back button. The page asks it to save a file or copy text by calling `prompt('tessarch-save:<name>', text)` or `prompt('tessarch-copy', text)`.
- `AppUpdater.kt` and `UpdateBridge.kt`: the updater. The page talks to it through `window.AndroidUpdate`, and `src/ui/updates.js` has the popup and the settings rows.

## Website

`site/build.py` turns `site/`, the wiki in `docs/` and `CHANGELOG.md` into the website, and puts the game at `/play/`. See [Releasing](Releasing.md#the-website).

## Tests

`test/run.js` runs suites by name. `engine` runs in Node and plays whole games with every tribe. The others drive the built file in headless Chromium. [Building and testing](Building-and-testing.md#tests) lists them.
