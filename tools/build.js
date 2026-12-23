// Builds the game into single self-contained files under dist/.
//   dist/index.html   the game, ready to open or host
//   dist/page.html    the same game as a bare document, for hosts that frame the page themselves
//   dist/web/         index.html plus what a static host needs for install and offline use
//   --app <folder>    also writes index.html into that folder, for the Android app
// No dependencies: it joins the files listed in tools/manifest.js and inlines the styles and fonts.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const pkg = require('../package.json');
const manifest = require('./manifest');
const SEARCH = 'Tessarch is a turn-based 4X strategy game for phones, played on a small low-poly isometric map. Pick one of nine tribes, explore, grow cities, research technology and fight rival tribes, against the computer or with friends. It includes a map editor, mods, texture packs and saves you can move between devices. Also called a mobile civilization-style or empire-building strategy game.';
const read = f => fs.readFileSync(path.join(root, 'src', f), 'utf8');

function build() {
  const files = [...manifest.core, ...manifest.client, ...manifest.ui];
  let js = files.map(f => `// ---- ${f} ----\n` + read(f)).join('\n');
  if (!js.includes("'0.0.0-dev'")) throw new Error('version placeholder missing from core/rules.js');
  js = js.replace("'0.0.0-dev'", JSON.stringify(pkg.version));
  if (js.includes('</script')) throw new Error('a source file contains a script end tag');

  const font = f => 'data:font/woff2;base64,' + fs.readFileSync(path.join(root, 'src/fonts', f)).toString('base64');
  const fonts = `@font-face { font-family: 'Lilita One'; font-weight: 400; font-display: swap; src: url(${font('lilita-one.woff2')}) format('woff2'); }
@font-face { font-family: 'Nunito Sans'; font-weight: 200 1000; font-display: swap; src: url(${font('nunito-sans.woff2')}) format('woff2-variations'); }`;

  const page = `<title>Tessarch</title>
<meta name="claude:viewport-fit-sides" content="cover">
<style>
${fonts}
${read('style.css')}
</style>
<div id="app"><div id="map"><canvas></canvas></div></div>
<script>
${js}
</script>
`;
  // `links` is the web app's manifest and icon, which only exist beside dist/web/index.html
  const shell = links => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no">
<meta name="theme-color" content="#0d2a38">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Tessarch">
${links}<style>:root{padding-top:env(safe-area-inset-top,0);padding-bottom:env(safe-area-inset-bottom,0)}body{margin:0}[hidden]{display:none!important}img{max-width:100%}</style>
</head>
<body>
${page}
</body>
</html>
`;
  const html = shell('');
  const dist = path.join(root, 'dist'), web = path.join(dist, 'web');
  fs.mkdirSync(web, { recursive: true });
  // A complete document for hosts that add their own frame around the page
  const hosted = '<!DOCTYPE html>\n<html lang="en">\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">\n' +
    page.replace('<title>Tessarch</title>', '<title>Tessarch</title>\n<meta name="claude:search" content="' + SEARCH + '">') + '</html>\n';
  fs.writeFileSync(path.join(dist, 'page.html'), hosted);
  fs.writeFileSync(path.join(dist, 'index.html'), html);
  fs.writeFileSync(path.join(web, 'index.html'), shell('<link rel="manifest" href="manifest.webmanifest">\n<link rel="icon" href="icon-192.png">\n'));
  fs.writeFileSync(path.join(web, 'sw.js'), fs.readFileSync(path.join(root, 'server/sw.js'), 'utf8').replace('tessarch-dev', 'tessarch-' + pkg.version));
  fs.writeFileSync(path.join(web, 'manifest.webmanifest'), JSON.stringify({
    name: 'Tessarch', short_name: 'Tessarch', description: pkg.description, start_url: './', scope: './',
    display: 'standalone', orientation: 'any', background_color: '#0d2a38', theme_color: '#0d2a38',
    icons: [192, 512].map(n => ({ src: `icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any maskable' })),
  }, null, 2));
  for (const n of [192, 512]) fs.copyFileSync(path.join(root, 'src/icons', `icon-${n}.png`), path.join(web, `icon-${n}.png`));
  return { bytes: html.length, version: pkg.version, html };
}

if (require.main === module) {
  const r = build();
  // --app <folder>: also put index.html there. The Android build (app/build.gradle.kts) uses this.
  const at = process.argv.indexOf('--app');
  if (at > 0) {
    fs.mkdirSync(process.argv[at + 1], { recursive: true });
    fs.writeFileSync(path.join(process.argv[at + 1], 'index.html'), r.html);
  }
  console.log(`built Tessarch ${r.version}: dist/index.html, ${(r.bytes / 1024).toFixed(0)} KB`);
}
module.exports = { build };
