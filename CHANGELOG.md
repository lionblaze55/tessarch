# Changelog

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
