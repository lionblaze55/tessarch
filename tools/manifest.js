// The one list of source files, in load order. The build, the tests and the linter all read it.
module.exports = {
  core: ['core/rules.js', 'core/compat.js', 'core/engine.js', 'core/ai.js'],
  client: ['client/art.js', 'client/landmarks.js', 'client/render.js', 'client/feel.js', 'client/mods.js', 'client/net.js', 'client/game.js'],
  ui: ['ui/kit.js', 'ui/replay.js', 'ui/updates.js', 'ui/menus.js', 'ui/hud.js', 'ui/modscreens.js', 'ui/multiplayer.js', 'ui/daily.js', 'ui/guide.js', 'ui/lessons.js', 'ui/tutorial.js', 'ui/editor.js', 'ui/boot.js'],
};
