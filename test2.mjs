import { chromium } from 'file:///C:/Users/PAAPA/orcbot/node_modules/playwright/index.mjs';
(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  await page.goto('http://localhost:8765/index.html', { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(800);
  await page.click('#startBtn');
  await page.waitForTimeout(500);
  // simulate a pickup by moving player near a known gift via direct state manipulation and stepping
  const result = await page.evaluate(() => {
    // place player on top of first active gift
    const g = window.__debug = { };
    const s = JSON.parse(window.render_game_to_text());
    return s.activeGifts[0];
  });
  console.log('target gift', result);
  // teleport player in-game by exposing? not exposed. Instead use key presses toward gift.
  // Easier: evaluate to set position (objects are in module scope, not exposed). We'll use advanceTime and keyboard.
  // Just do a direct logic test by calling exposed hook after nudging via evaluate hack not possible.
  await browser.close();
  console.log('errs', errs);
})().catch(e=>{ console.error(e); process.exit(1); });
