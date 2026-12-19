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

  async function state(){ return JSON.parse(await page.evaluate(()=>window.render_game_to_text())); }
  async function steerToward(tx,tz,ms=800){
    const s=await state();
    const dx=tx-s.player.x, dz=tz-s.player.z;
    // map desired direction to keys (screen/world: +x east, +z south)
    // player forward = (sin(dir)*speed, cos(dir)*speed). Up key increases speed along dir.
    // easier: use absolute steering by pressing arrows based on relative pos.
    // We'll just press toward target in world axes by turning then going up.
    const ang = Math.atan2(dx,dz); // desired dir
    // approximate: hold up and left/right based on angle diff
    // simpler heuristic: just tap keys
    const keys = [];
    if(dz < -2) keys.push('ArrowUp'); // moving -z means need to face dir ~PI; but controls are turn+forward
    // fallback: just drive up and steer randomly
    return keys;
  }

  // Simple autopilot: read state, compute desired heading, press keys accordingly
  for(let step=0; step<60; step++){
    const s = await state();
    if(s.carrying) break;
    let target = s.activeGifts[0];
    if(!target) break;
    // pick nearest
    for(const g of s.activeGifts){ if(Math.hypot(g.x-s.player.x,g.z-s.player.z) < Math.hypot(target.x-s.player.x,target.z-s.player.z)) target=g; }
    const dx=target.x-s.player.x, dz=target.z-s.player.z;
    const desired = Math.atan2(dx,dz); // matches player.dir convention: forward is (sin(dir), cos(dir))
    // get current dir by inferring? not exposed. Just use a greedy approach: press up always, and steer based on cross product estimate
    // We'll estimate current facing from movement by sampling
    const s1=s;
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(100);
    const s2=await state();
    const mdx=s2.player.x-s1.player.x, mdz=s2.player.z-s1.player.z;
    await page.keyboard.up('ArrowUp');
    let curDir = Math.atan2(mdx, mdz);
    if(Math.hypot(mdx,mdz) < 0.01) curDir = desired; // not moving
    // angle diff
    let diff = desired - curDir;
    while(diff>Math.PI) diff-=Math.PI*2;
    while(diff<-Math.PI) diff+=Math.PI*2;
    // apply
    await page.keyboard.down('ArrowUp');
    if(diff > 0.15) await page.keyboard.down('ArrowLeft');
    else await page.keyboard.up('ArrowLeft');
    if(diff < -0.15) await page.keyboard.down('ArrowRight');
    else await page.keyboard.up('ArrowRight');
    await page.waitForTimeout(250);
    await page.keyboard.up('ArrowLeft'); await page.keyboard.up('ArrowRight');
  }
  await page.keyboard.up('ArrowUp');
  await page.waitForTimeout(300);
  const sFinal = await state();
  console.log('carrying:', sFinal.carrying);
  console.log('score:', sFinal.score, 'time:', sFinal.timeLeft);
  console.log('player:', sFinal.player);
  await page.screenshot({ path: 'D:/santaride/shot-pickup.png', fullPage: false });
  console.log('errs', errs.filter(e=>!e.includes('favicon')).slice(0,5));
  await browser.close();
})().catch(e=>{ console.error(e); process.exit(1); });
