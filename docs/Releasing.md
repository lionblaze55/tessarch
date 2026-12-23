# Releasing

## Making a release

1. Add a section for the new version at the top of `CHANGELOG.md` (`## 1.3.0`, then the notes).
2. Change `version` in `package.json`. The game's version, and the app's version name and code, come from it.
3. Commit and push to `main`.
4. Publish it, in one of two ways:

**From your computer.** Run `tools/drop-release.sh`. It builds the signed APK and pushes it to the `apk-drop` branch. The
**Publish APK** workflow on that branch creates the tag and the GitHub release with that version's changelog section,
the APK, its checksum and the single-file browser version, then rebuilds the website.

**Fully on GitHub.** With the signing key in the repository secrets (below), the **Release** workflow does all of it as
soon as a new version reaches `main`. Without the secrets it skips quietly.

A version that already has a release is never published twice.

## The built-in updater

The app asks `api.github.com/repos/lionblaze55/tessarch/releases/latest` and offers the `.apk` attached to it. For that
to keep working:

- tag releases `v<version>`, like `v1.3.0`;
- attach one APK, signed with the same key as before.

The release text becomes the popup's notes, up to the line that starts with `**Install:**`.

## Signing

Every release has to be signed with the same key, or Android refuses to install it as an update. Keep a backup of the
keystore somewhere safe, and never commit it.

| Name | What it is |
|---|---|
| `TESSARCH_KEYSTORE` | Path to the keystore, on your computer |
| `TESSARCH_KEYSTORE_BASE64` | The keystore as base64, for the GitHub secret |
| `TESSARCH_KEYSTORE_PASSWORD` | Keystore password |
| `TESSARCH_KEY_ALIAS` | Key alias |
| `TESSARCH_KEY_PASSWORD` | Key password |

On your computer they're environment variables. On GitHub they go under **Settings › Secrets and variables › Actions**.
Without them, release builds use the debug key.

## The website

`site/build.py` builds the website, and the **Website** workflow publishes it to the `gh-pages` branch whenever the site,
this wiki, the changelog or the game changes, and after each release.

- The front page is `site/pages/index.html`. The header and footer are in `site/template.html`.
- Wiki pages are the files in `docs/`. Add new ones to the `WIKI` list in `site/build.py`.
- The game at `/play/` is built from `src/` at the same time.

To see it on your computer:

```
pip install markdown
python3 site/build.py
python3 -m http.server -d _site
```

New screenshots: `node tools/build.js && node tools/screenshots.js`. It writes WebP files into `site/assets/shots/`.
