# Building and testing

## The game

You need Node 18 or newer. The build has no dependencies.

```
node tools/build.js
```

writes `dist/index.html`, the complete game in one file. Open it in a browser.

Adding `?sig=127.0.0.1:9000` to the address makes room codes use your own matchmaking server
(`node test/signaling.js`) instead of the public one. It also writes `dist/web/`, the same
game with a web app manifest, icons and a service worker, which is what the website serves at `/play/`.

## The Android app

You need JDK 17 or newer, Node, and the Android SDK with platform 35. Android Studio installs the SDK. Point Gradle at
it with `ANDROID_HOME`, or a `local.properties` file containing `sdk.dir=/path/to/sdk`.

| Command | Builds |
|---|---|
| `./gradlew assembleDebug` | `app/build/outputs/apk/debug/app-debug.apk` |
| `./gradlew assembleRelease` | `app/build/outputs/apk/release/app-release.apk` |
| `./gradlew installDebug` | Builds it and installs it on a connected phone |

The game is rebuilt from `src/` every time. Release builds need the signing key to install over a published version;
see [Releasing](Releasing.md#signing).

## Tests

```
npm install
npx playwright install chromium
npm test             # rules only, under a minute
npm run test:all     # rules and the browser suites, about three minutes
./gradlew testDebugUnitTest
```

| Suite | What it covers |
|---|---|
| `engine` | Runs in Node. Plays whole games with every tribe, checks that the same seed gives the same game, and that mods and saves from older versions still load. |
| `rules` | One small check for every rule that was once broken. Add one when you fix a gameplay bug. |
| `fuzz` | Plays random legal moves and checks after each one that units, tiles, cities and tesserae still add up. `node test/fuzz.js 500` runs more games. |
| `play` | Draws every unit and building, then goes through research, a harvest, a mosaic, training and the victory screen. |
| `daily` | The daily map: the same day gives the same game, results, links and what happens with bad ones. |
| `tutorial` | Plays every lesson by asking for hints and tapping only what they point at, on four screen sizes. Makes the mistakes the lessons are there for. Then leaving, skipping and coming back, and the tribe picker. |
| `feel` | Every sound's loudness and length, and the animations. |
| `editor` | The map editor on a phone-size screen. |
| `multiplayer` | The relay, a direct link between two pages, saves, mods and pass-and-play. |
| `room` | Play over a channel that drops and reorders messages. |
| `online` | Room codes and room links, against `test/signaling.js`, a stand-in for the PeerJS server. |
| `polish` | Tips, settings, the About screen, the update popup, the error message, and layouts for sideways phones and tablets. |

`node test/run.js <suite>` runs one. Screenshots go to `dist/test-shots/`. The Kotlin tests cover version comparison
and release notes. GitHub runs everything on every push.

## Style

`npm run lint` checks the JavaScript with ESLint. It should print nothing.

- Plain JavaScript with no framework and no runtime dependencies, so the game stays one file.
- Anything that changes a game goes through `T.apply` and must give the same result on every device. Use `T.rand(S)`,
  never `Math.random()` or the clock.
- Text a player reads is short and plain. Buttons say what they do.
- Names, drawings and sounds are original to this project or under a licence that allows them, and third-party items
  are listed in `THIRD-PARTY-NOTICES.md`.

## Where things go

- A new rule, unit, technology or tribe: `src/core/rules.js`. Most additions are data only.
- Behaviour behind a rule: `src/core/engine.js`.
- Drawing: `src/client/art.js` for sprites, `src/client/render.js` for the map.
- Screens: `src/ui/`. Shared helpers are in `src/ui/kit.js`.
- A new source file: add it to `tools/manifest.js`. That list is the load order.
- Renaming an id that mods or saves use: add the old and new id to `src/core/compat.js` and to the table in
  [Modding](Modding.md#changes-from-10), so older files keep working.

After changing tribes, units, mosaics or seasons, run `node tools/wiki-tables.js`. It rewrites [Tribes](Tribes.md),
[Units](Units.md) and the lists in [How to play](How-to-play.md).
