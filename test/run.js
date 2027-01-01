// Runs the test suites in order and stops with a non-zero exit code if any fails.
//   node test/run.js quick   the rules only: no browser needed, under a minute
//   node test/run.js all     engine plus the browser suites (needs Playwright)
//   node test/run.js play    one suite by name
const { spawnSync } = require('child_process');
const path = require('path');
const SUITES = {
  engine: 'Rules engine, computer players, mod compatibility (no browser)',
  rules: 'Rules that were once broken, each on a small map (no browser)',
  fuzz: 'Random legal moves, checking the game after each one (no browser)',
  play: 'Art gallery and the path a player takes through a game',
  daily: 'The daily map: same day, same game; results, links and bad links',
  tutorial: 'Every lesson, played by hints and by mistakes, and the ways to skip them',
  feel: 'Sound levels and animation',
  editor: 'Map editor on a phone-size screen',
  multiplayer: 'LAN hub, direct WiFi link, saves, mods, pass and play',
  room: 'Shared-link play over a lossy channel',
  online: 'Room codes and room links over the internet, against a local stand-in server',
  polish: 'Tips, settings, About, the updater, error guard, sideways and tablet layouts',
};
const arg = process.argv[2] || 'quick';
const names = arg === 'quick' ? ['engine', 'rules', 'fuzz'] : arg === 'all' ? Object.keys(SUITES) : [arg];
let failed = 0;
for (const n of names) {
  if (!SUITES[n]) { console.error(`No suite called "${n}". Suites: ${Object.keys(SUITES).join(', ')}`); process.exit(2); }
  console.log(`\n== ${n}: ${SUITES[n]}`);
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join(__dirname, n + '.js')], { stdio: 'inherit', timeout: 600000 });
  const ok = r.status === 0;
  console.log(`-- ${n} ${ok ? 'passed' : 'FAILED'} in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  if (!ok) failed++;
}
console.log(failed ? `\n${failed} suite(s) failed` : '\nAll suites passed');
process.exit(failed ? 1 : 0);
