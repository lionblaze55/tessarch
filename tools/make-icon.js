// Draws the app icon from the game's own art. Run after a build: node tools/make-icon.js
// Writes src/icons/ (the web app) and the Android launcher icon.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 400, height: 400 } });
  await p.goto('file://' + path.join(__dirname, '../dist/index.html'));
  await p.waitForSelector('#menu');
  for (const [size, file] of [[192, 'icon-192.png'], [512, 'icon-512.png']]) {
    const url = await p.evaluate(px => {
      const c = document.createElement('canvas'); c.width = c.height = px;
      const g = c.getContext('2d'), k = px / 192;
      g.fillStyle = '#123a4d'; g.fillRect(0, 0, px, px);
      g.translate(96 * k, 104 * k); g.scale(1.7 * k, 1.7 * k);
      const A = T.Art;
      A.clearCache();
      A.draw(g, A.terrain({ t: 'field', v: 1 }, 'solmere', 0), 0, 0);
      A.draw(g, A.city(3, 'solmere', true), 0, -2);
      A.draw(g, A.unit('warrior', 'karrow'), 24, 12);
      return c.toDataURL('image/png');
    }, size);
    fs.writeFileSync(path.join(__dirname, '../src/icons', file), Buffer.from(url.split(',')[1], 'base64'));
  }
  fs.copyFileSync(path.join(__dirname, '../src/icons/icon-192.png'), path.join(__dirname, '../app/src/main/res/mipmap-xxxhdpi/ic_launcher.png'));
  await b.close();
})();
