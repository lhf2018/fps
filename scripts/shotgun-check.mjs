import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const base = process.env.RANGE_URL || 'http://127.0.0.1:5173/';
const browser = await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
const errors = [];
try {
  const page = await browser.newPage({viewport:{width:1280,height:720}});
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base + 'play.html?mode=mission&primary=shotgun&quality=performance&debug=1&fullscreen=0');
  await page.locator('#action:enabled').waitFor({timeout:180000});
  await page.waitForFunction(()=>!!window.rangeDebug,undefined,{timeout:180000});

  const result = await page.evaluate(() => {
    const d = rangeDebug;
    d.reset('mission');
    d.place(0, 0);
    d.stepTicks(2);
    const weapon = d.stats().weapon;
    const ammoStart = d.getLoadout().ammo;
    const shootAt = (z) => {
      d.spawn('soldier', 0, 0, z);
      d.lookAt(0, 1.2, z);
      d.stepTicks(2);
      d.fire();
      d.stepTicks(4);
      const enemy = d.enemies().find(e => e.id === 'soldier');
      return { hp: enemy?.hp ?? 0, alive: !!enemy, ammo: d.getLoadout().ammo };
    };
    // Point blank: every pellet should connect and end a full-health soldier.
    const close = shootAt(-4);
    d.stepTicks(50);
    // Buckshot still covers a torso at 10 m.
    const mid = shootAt(-10);
    d.stepTicks(50);
    // Past the pattern's effective reach: few, if any, pellets connect.
    const far = shootAt(-32);
    return { weapon, ammoStart, close, mid, far, stats: d.stats() };
  });
  console.log(JSON.stringify({weapon:result.weapon,ammoStart:result.ammoStart,close:result.close,mid:result.mid,far:result.far,confirmedHits:result.stats.confirmedHits}, null, 2));
  assert.equal(result.weapon, 'shotgun');
  assert.equal(result.close.alive, false, 'close-range buckshot should be a one-shot');
  assert.equal(result.close.ammo, result.ammoStart - 1, 'one shell per shot');
  assert.ok(!result.mid.alive || result.mid.hp < 50, '10 m pattern should still cover the torso');
  assert.ok(result.far.alive, 'a 32 m shot should not reliably one-shot a full-health soldier');
  assert.deepEqual(errors, []);
  console.log('shotgun checks ok');
} finally {
  await browser.close();
}
