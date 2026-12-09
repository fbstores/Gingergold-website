const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ deviceScaleFactor: 2, viewport: { width: 900, height: 800 } });
  await p.goto('file:///tmp/mock/labels.html'); await p.waitForTimeout(500);
  await p.locator('#big').screenshot({ path: '/tmp/mock/label300.png' });
  await p.locator('#small').screenshot({ path: '/tmp/mock/labelshot.png' });
  await b.close();
})();
