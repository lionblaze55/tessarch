// Connects the game controller to the interface and starts the app. Loaded last.
(function () {
  const T = globalThis.T, R = T.Render, M = T.Mods, G = T.Game, F = T.Feel;
  const UI = T.UI;
  const { $, app, h, toast } = T.UIkit;

  // ---------- Wiring ----------
  G.ui.refresh = () => UI.refresh();
  G.ui.toast = toast;
  G.ui.handoff = UI.handoff;
  G.ui.over = UI.gameOver;
  G.ui.fallen = UI.fallen;
  G.ui.reward = UI.pickReward;
  G.ui.ruin = text => toast(text);
  G.ui.netLost = () => {
    toast('The connection to the host was lost. Your phone still has the game: export it from the game menu, or rejoin.');
    if (!G.S) UI.showMulti();
  };
  G.ui.netFull = () => {};
  G.ui.netStarted = () => { UI.enterGame(); };
  G.ui.turnStart = UI.turnStart;


  async function boot() {
    // Every button answers a press with a click and, on phones, a tiny pulse
    document.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('button');
      if (!b || b.classList.contains('off') || b.disabled) return;
      F.sfx(b.classList.contains('gold') ? 'tapGold' : 'tap');
      F.buzz(6);
    }, true);
    // If something breaks, say so once and keep the player's game safe
    let lastCrash = 0;
    const crashed = () => {
      if (Date.now() - lastCrash < 15000) return;
      lastCrash = Date.now();
      if (G.S && !G.net) G.autosave().catch(() => {});
      toast(G.S ? 'Something went wrong. Your game is saved. If the screen stops responding, reload the page.' : 'Something went wrong. Reload the page if it stops responding.');
    };
    addEventListener('error', crashed);
    addEventListener('unhandledrejection', crashed);
    R.init($('#map canvas'));
    app().append(h('div', { id: 'toasts' }));
    await M.load();
    if (/^#(join|room)=/.test(location.hash)) { await M.applyAll(); await UI.showMulti(); }
    else { await UI.showMenu(); T.Daily.fromLink(); }
    addEventListener('hashchange', () => { if (!G.S) T.Daily.fromLink(); });
    // Android's Back button (MainActivity.kt asks this): close the top dialog, else open the game menu.
    // Returning false lets Android put the app in the background.
    globalThis.__back = () => {
      const sheets = document.querySelectorAll('.sheet');
      if (sheets.length) { sheets[sheets.length - 1].remove(); return true; }
      if (G.S && !R.demo && $('#hud')) { UI.showGameMenu(); return true; }
      return false;
    };
    T.Tutorial.watch();
    T.Updates.autoCheck();
    // Keeps the host's screen awake where the browser allows it
    const wake = () => { try { navigator.wakeLock && navigator.wakeLock.request('screen').catch(() => {}); } catch (e) { /* optional */ } };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && G.S) wake(); else if (G.S && !G.net) G.autosave(); });
    addEventListener('pagehide', () => { if (G.S && !G.net) G.autosave(); });
    wake();
    // When hosted over HTTPS, a small service worker lets the game open with no internet
    try {
      if ('serviceWorker' in navigator && location.protocol === 'https:' && !(globalThis.claude && globalThis.claude.use)) navigator.serviceWorker.register('sw.js').catch(() => {});
    } catch (e) { /* optional */ }
  }
  boot();
})();
