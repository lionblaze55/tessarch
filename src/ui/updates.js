// The update popup and check, for the Android app. In a browser there is nothing to update and
// `available` is false, so none of this shows.
//
// The work happens in Kotlin (app/.../UpdateBridge.kt), reached through window.AndroidUpdate:
//   check(manual)  asks GitHub for a newer release
//   install()      downloads what was found and opens Android's installer
// It answers by calling the on* functions below.
(function () {
  const T = globalThis.T, F = T.Feel;
  const { h, btn, sheet, toast } = T.UIkit;

  // Shortest time between automatic checks, so opening the game often doesn't bother GitHub.
  const CHECK_GAP = 6 * 3600 * 1000;
  const LAST_KEY = 'tessarch.updateCheck';
  const available = !!globalThis.AndroidUpdate;
  let waiting = null; // a release found while another dialog was open, shown on the title screen
  let status = null;  // the line under the notes, while the popup is open
  let buttons = [];   // the popup's Update and "Don't show again" buttons

  function lastCheck() {
    try { return +localStorage.getItem(LAST_KEY) || 0; } catch (e) { return 0; }
  }

  // Called once when the game opens. "Check for updates" in Settings turns it off.
  function autoCheck() {
    if (available && F.prefs.updates && Date.now() - lastCheck() > CHECK_GAP) globalThis.AndroidUpdate.check(false);
  }
  // The "Check now" button in Settings.
  function checkNow() {
    if (!available) return;
    toast('Checking for updates…');
    globalThis.AndroidUpdate.check(true);
  }
  // Shows a release that was found while something else was open. The title screen calls this.
  function showWaiting() {
    if (waiting && !document.querySelector('.sheet')) popup(waiting);
  }

  // The popup: what is new, and the choice to update, wait or never be asked again.
  function popup(release) {
    waiting = null;
    const size = release.size ? ' · ' + (release.size / 1048576).toFixed(1) + ' MB' : '';
    status = h('div.small', { role: 'status' });
    const go = btn('Update', () => {
      buttons.forEach(b => { b.disabled = true; });
      onProgress(0);
      globalThis.AndroidUpdate.install();
    }, 'gold grow');
    const never = btn("Don't show again", () => {
      F.setPref('updates', false);
      s.remove();
      toast('You can turn update checks back on in Settings.');
    }, 'ghost small');
    buttons = [go, never];
    const s = sheet([
      h('h3', {}, 'Update available'),
      h('div.small', {}, `Tessarch ${release.version}${size}. You have ${T.VERSION}.`),
      h('div.notes', {}, release.notes || 'No notes for this version.'),
      status,
      h('div.row', {}, btn('Later', () => s.remove(), 'ghost grow'), go),
      never,
    ], { center: true });
    s.classList.add('update');
  }

  // ---------- Answers from Kotlin ----------

  // release: { version, notes, size }, or null when this is the latest version.
  function onChecked(release, manual) {
    try { localStorage.setItem(LAST_KEY, Date.now()); } catch (e) { /* storage blocked */ }
    if (!release) { if (manual) toast('You have the latest version.'); return; }
    if (manual) document.querySelectorAll('.sheet').forEach(e => e.remove());
    if (document.querySelector('.sheet')) waiting = release; else popup(release);
  }
  // Automatic checks fail quietly: being offline is normal.
  function onCheckFailed(manual) {
    if (manual) toast("Couldn't reach GitHub. Check your connection.");
  }
  function onProgress(percent) {
    if (status) status.textContent = 'Downloading… ' + percent + '%';
  }
  // Android's installer is now on screen; the popup has done its job.
  function onInstalling() {
    document.querySelectorAll('.sheet.update').forEach(e => e.remove());
  }
  function onInstallFailed() {
    if (status) status.textContent = "The download didn't work. Try again later.";
    buttons.forEach(b => { b.disabled = false; });
  }

  T.Updates = { available, lastCheck, autoCheck, checkNow, showWaiting, onChecked, onCheckFailed, onProgress, onInstalling, onInstallFailed };
})();
