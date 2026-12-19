import { chromium } from 'file:///C:/Users/PAAPA/orcbot/node_modules/playwright/index.mjs';
(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e.stack||e)));
  page.on('console', msg => { if(msg.type()==='error'||msg.type()==='warning') errs.push(msg.text()); });
  await page.goto('http://localhost:8765/index.html', { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(800);
  await page.click('#startBtn');
  await page.waitForTimeout(500);
  // step a bit
  for(let i=0;i<10;i++){
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(200);
    const s = await page.evaluate(()=>window.render_game_to_text());
    console.log(i, s);
  }
  await page.keyboard.up('ArrowUp');
  console.log('ERRS', errs.slice(0,5));
  await browser.close();
})().catch(e=>{ console.error(e); process.exit(1); });
