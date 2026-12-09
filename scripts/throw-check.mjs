import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = process.env.RANGE_URL || 'http://127.0.0.1:5173/';
const browser = await chromium.launch({ headless: true, args: [...(process.platform==='win32' ? ['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist'] : []), '--enable-unsafe-swiftshader'] });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(base + '?mode=battle&debug=1&quality=performance&light=day&fullscreen=0');
  await page.getByRole('button', { name: '单人游戏' }).click();
  await page.locator('[data-battle-type="tdm"]').click();
  await page.locator('#launch').click();
  await page.locator('#action:enabled').waitFor({ timeout: 300000 });
  await page.waitForFunction(() => !!window.rangeDebug, undefined, { timeout: 300000 });
  await page.locator('#action').click();
  await page.waitForFunction(() => rangeDebug.stats().state === 'playing', undefined, { timeout: 60000 });
  await page.evaluate(() => rangeDebug.reset('battle', 'normal', 42));
  await page.bringToFront();
  await page.waitForTimeout(300);

  const state = () => page.evaluate(() => rangeDebug.getThrowables());
  const step = seconds => page.evaluate(seconds => { rangeDebug.step(seconds); return rangeDebug.getThrowables(); }, seconds);

  await page.evaluate(()=>rangeDiagnostics.start('throwables lifecycle'));

  // One of each per life, frag selected first.
  assert.deepEqual((await state()).counts, { frag: 1, smoke: 1, flash: 1 });
  assert.equal((await state()).kind, 'frag');

  // 4 cycles frag -> smoke -> flash -> frag.
  const cycle = [];
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => rangeDebug.step(.02));
    await page.keyboard.press('4');
    cycle.push(await page.evaluate(() => { rangeDebug.step(.02); return rangeDebug.getThrowables().kind; }));
  }
  assert.deepEqual(cycle, ['smoke', 'flash', 'frag']);

  // The throw arm winds up before the projectile exists, then the grenade is spent.
  await page.keyboard.press('q');
  const early = await step(.12);
  assert.equal(early.throwing, true);
  assert.equal(early.playerProjectiles, 0);
  const flying = await step(.3);
  assert.equal(flying.playerProjectiles, 1);
  assert.equal(flying.counts.frag, 0);
  const fragBoom = await step(3.2);
  assert.equal(fragBoom.playerProjectiles, 0);
  assert.equal(fragBoom.smokes, 0);

  // The next spawn's throwable (smoke) leaves a cloud; the last one is the flash.
  const smokeFlying = await step(.01);
  assert.equal(smokeFlying.kind, 'smoke');
  await page.keyboard.press('q');
  assert.equal((await step(.35)).playerProjectiles, 1);
  const smokeCloud = await step(1.6);
  assert.ok(smokeCloud.smokes >= 1, 'smoke grenade should leave a cloud');
  const flashFlying = await step(.01);
  assert.equal(flashFlying.kind, 'flash');
  await page.keyboard.press('q');
  await step(.35);
  const flashBoom = await step(2.2);
  assert.equal(flashBoom.playerProjectiles, 0);
  assert.deepEqual(flashBoom.counts, { frag: 0, smoke: 0, flash: 0 });

  // Death refills all three and reselects the frag.
  await page.evaluate(() => rangeDebug.forceKill(0));
  await page.waitForFunction(() => rangeDebug.getReplayState().playing, undefined, { timeout: 30000 });
  await page.keyboard.press('f');
  await page.waitForTimeout(2500);
  const respawn = await state();
  assert.deepEqual(respawn.counts, { frag: 1, smoke: 1, flash: 1 });
  assert.equal(respawn.kind, 'frag');
  const diagnostics=await page.evaluate(()=>rangeDiagnostics.report());
  assert.equal(diagnostics.shaderGrowth,0,'throwables must not link new shader programs');
  assert.equal(diagnostics.contextLost,0);
  assert.ok(diagnostics.frames.every(f=>f.errors.length===0));
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ cycle, early, flying, fragBoom, smokeCloud, flashBoom, respawn }, null, 1));
} finally {
  await browser.close();
}
