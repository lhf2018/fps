import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const base = process.env.RANGE_URL || 'http://127.0.0.1:5173/';
const output = process.env.RANGE_SCREENSHOTS || join(tmpdir(), 'range60-upgrade');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: process.env.RANGE_HEADLESS === '1',
  args: [...(process.platform==='win32' ? ['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist'] : []), '--enable-unsafe-swiftshader', '--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding'],
});
const errors = [];
async function open(width, height, query, launch = false) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('requestfailed', request => errors.push(request.url() + ' ' + request.failure()?.errorText));
  page.on('response', response => { if (response.status() >= 400) errors.push(response.url() + ' ' + response.status()); });
  await page.goto(new URL((launch ? './' : './play.html') + '?' + query + '&debug=1&fullscreen=0', base).href);
  if (!launch) {
    await page.locator('#action:enabled').waitFor({ timeout: 300000 });
    await page.waitForFunction(()=>!!window.rangeDebug,undefined,{timeout:300000});
  }
  return page;
}
async function enter(page, selector = '#action') {
  await page.bringToFront();
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.locator(selector).click();
    try {
      await page.waitForFunction(() => !!document.pointerLockElement && rangeDebug.stats().state === 'playing',
        undefined, { timeout: 3000 });
      return;
    } catch (error) {
      if (attempt === 2) {
        throw Error(error.message + ' ' + await page.locator('#result').textContent()
          + ' ' + await page.locator('#settlement-error').textContent());
      }
    }
  }
}
const screenshot = (page, name) => page.screenshot({ path: join(output, name + '.jpg'), type: 'jpeg', quality: 86 });
try {
  const page = await open(1920, 1080, 'quality=high', true);
  console.time('browser-smoke');
  await page.bringToFront();
  const requests = [];
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  await page.getByRole('button', {name:'画面设置'}).click();
  await screenshot(page, 'verified-launcher-night');
  await page.getByRole('radio', { name:'白天' }).check();
  await page.locator('select[name="quality"]').selectOption('performance');
  await page.locator('select[name="quality"]').selectOption('high');
  await page.getByRole('button', {name:'返回',exact:true}).click();
  console.time('browser-smoke-first-match');
  await page.getByRole('button', {name:'单人游戏'}).click();
  await page.locator('[data-mode="mission"]').click();
  await page.locator('input[name="difficulty"][value="easy"]').check();
  assert.equal(await page.locator('canvas').count(), 0);
  assert.ok(!requests.some(url => /\/game\.js|\/materials\/|\/characters\/|\/hands\//.test(url)));
  const initialRequests = await page.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name));
  assert.ok(!initialRequests.some(url => /\/game\.js|\/materials\/|\/characters\/|\/hands\//.test(url)));
  await screenshot(page, 'verified-launcher-day');

  await page.addInitScript(() => {
    window.loadValues = [];
    const observer = new MutationObserver(() => {
      const meter = document.querySelector('#load-meter');
      if (meter && window.loadValues.at(-1) !== meter.value) window.loadValues.push(meter.value);
    });
    observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['value'] });
  });
  let releaseSky;
  const skyGate = new Promise(resolve => { releaseSky = resolve; });
  await page.route('**/materials/dock-day.hdr', async route => { await skyGate; await route.continue(); });
  const dayRequest = page.waitForRequest('**/materials/dock-day.hdr');
  await page.locator('#launch').click();
  try {
    await dayRequest;
    await page.locator('#loading:visible').waitFor();
    await page.waitForFunction(() => document.querySelector('#load-meter').value > 15);
    assert.equal(await page.locator('#action').isDisabled(), true);
    await screenshot(page, 'verified-loading-progress');
  } finally {
    releaseSky();
  }
  await page.locator('#action:enabled').waitFor({ timeout: 300000 });
  await page.waitForFunction(()=>!!window.rangeDebug,undefined,{timeout:300000});
  const values = await page.evaluate(() => window.loadValues);
  assert.ok(values.length >= 5 && values.at(-1) === 100 && values.every((value, i) => i === 0 || value >= values[i - 1]),
    JSON.stringify(values));
  assert.equal(await page.evaluate(() => rangeDebug.stats().light), 'day');
  assert.equal(await page.evaluate(() => rangeDebug.stats().threeRevision), '180');
  assert.equal(await page.evaluate(() => rangeDebug.stats().mission.difficulty), 'easy');
  assert.equal(await page.evaluate(() => rangeDebug.stats().soldiers), 3);
  assert.ok(!requests.some(url => /\/hands\//.test(url)));
  assert.ok(!requests.some(url => url.endsWith('/materials/dock-sky.jpg')));
  await screenshot(page, 'verified-entry-ready');
  assert.match(await page.locator('#result').textContent(), /终端.*警报.*电池.*32 秒/);
  if (!process.env.RANGE_HEADLESS) {
    await enter(page);
    await page.keyboard.press('KeyM');
    await page.locator('#mission-map:visible').waitFor();
    await page.waitForFunction(() => {
      const pixels = document.querySelector('#mission-map canvas').getContext('2d').getImageData(0,0,540,510).data;
      let count = 0;
      const routeColors = new Set(['157,216,236', '237,150,105', '197,227,140']);
      for (let i=0; i<pixels.length; i+=4) if (routeColors.has(pixels[i]+','+pixels[i+1]+','+pixels[i+2])) count++;
      return count > 120;
    });
    await screenshot(page,'verified-objective-route');
    await page.keyboard.press('KeyM');
    await page.locator('#mission-map').waitFor({state:'hidden'});
    await page.evaluate(() => document.exitPointerLock());
    await page.waitForFunction(() => rangeDebug.stats().state === 'paused');
  }
  await page.evaluate(() => { rangeDebug.reset(); rangeDebug.stepTicks(2); });
  await screenshot(page, 'verified-custom-gloves-hip');
  await page.evaluate(() => { rangeDebug.ads(true); rangeDebug.stepTicks(26); });
  await screenshot(page, 'verified-custom-gloves-ads');

  await page.goto(new URL('./?quality=high&debug=1&fullscreen=0', base).href);
  await page.getByRole('button',{name:'画面设置'}).click();
  assert.equal(await page.getByRole('radio', { name: '白天' }).isChecked(), true);
  await page.getByRole('radio', { name: '夜晚' }).check();
  await page.locator('.menu-back').click();
  await page.getByRole('button', {name:'单人游戏'}).click();
  await page.locator('[data-mode="training"]').click();
  await page.locator('#launch').click();
  await page.locator('#action:enabled').waitFor({ timeout: 300000 });
  await page.waitForFunction(()=>!!window.rangeDebug,undefined,{timeout:300000});
  assert.equal(await page.evaluate(() => rangeDebug.stats().light), 'night');
  assert.equal(await page.evaluate(() => rangeDebug.stats().mission), null);
  if (!process.env.RANGE_HEADLESS) {
    await enter(page);
    const start = await page.evaluate(() => rangeDebug.stats());
    await page.keyboard.down('KeyW');
    await page.waitForFunction(z => rangeDebug.stats().position[2] < z - .5, start.position[2]);
    await page.keyboard.up('KeyW');
    await page.mouse.down({ button: 'right' });
    await page.waitForFunction(() => rangeDebug.stats().aim > .85);
    await page.mouse.up({ button: 'right' });
    await page.mouse.down();
    await page.waitForFunction(() => rangeDebug.stats().shots > 1);
    assert.deepEqual(await page.evaluate(()=>rangeDebug.getAudioState().lastShot),
      {requested:'shot-ax',recording:'shot-ax',route:'player-direct'});
    await page.mouse.up();
    await page.keyboard.press('KeyR');
    await page.waitForFunction(() => rangeDebug.stats().reloadProgress > .2);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.pointerLockElement && rangeDebug.stats().state === 'paused');
    await enter(page);
    await page.evaluate(() => document.exitPointerLock());
    await page.waitForFunction(() => !document.pointerLockElement && rangeDebug.stats().state === 'paused');
  }

  const training = await page.evaluate(() => {
    const d = rangeDebug;
    d.reset();
    d.stepTicks(1);
    const hip = d.stats();
    d.lookAt(...hip.target);
    d.ads(true);
    d.stepTicks(25);
    const ads = d.stats();
    d.lookAt(...ads.target);
    d.fire();
    d.stepTicks();
    const fire = d.stats();
    return { hip, ads, fire };
  });
  assert.equal(training.fire.confirmedHits, 1);
  assert.ok(training.ads.aim > .9);
  await screenshot(page, 'verified-high-fire');
  await page.evaluate(() => rangeDebug.stepTicks(20));
  await screenshot(page, 'verified-high-ads');
  await page.evaluate(() => { rangeDebug.reload(); rangeDebug.stepTicks(43); });
  await screenshot(page, 'verified-high-reload');

  const controls = await page.evaluate(() => {
    const d = rangeDebug;
    const reload = d.stats();
    const phases = new Set();
    d.reset();
    d.fire();
    d.stepTicks(8);
    d.reload();
    for (let i = 0; i < 108; i++) { d.stepTicks(); phases.add(d.stats().phase); }
    d.move('KeyW', true);
    d.move('ShiftLeft', true);
    d.stepTicks(35);
    d.move('KeyW', false);
    d.move('ShiftLeft', false);
    const run = d.stats();
    d.pause();
    d.stepTicks(60);
    const paused = d.stats();
    d.resume();
    d.stepTicks(3600);
    return { reload, phases: [...phases], run, paused, trainingFinish: d.stats() };
  });
  assert.ok(controls.reload.reloadProgress > .4, JSON.stringify(controls.reload));
  for (const phase of ['release', 'grab', 'extract', 'pouch', 'fetch', 'insert', 'rack', 'return']) assert.ok(controls.phases.includes(phase));
  assert.equal(controls.run.ammo, 30);
  assert.ok(controls.run.position[2] < 1);
  assert.equal(controls.paused.elapsed, controls.run.elapsed);
  assert.equal(controls.trainingFinish.state, 'finished');
  assert.ok(controls.run.worstWristError <= .02, 'Maximum wrist error: ' + controls.run.worstWristError);
  assert.ok(controls.reload.elbow <= .02);

  console.timeEnd('browser-smoke-first-match');
  await page.evaluate(() => {
    const d = rangeDebug;
    d.reset('mission');
    d.spawn('drone', 0, 1.85, -1.1);
    d.spawn('armor', -1.45, 1.66, -1.3);
    d.spawn('scout', 1.44, 2.14, -1.4);
    d.stepTicks(6);
  });
  assert.match(await page.locator('#mission-task').textContent(), /读取终端.*西侧控制台.*米/);
  assert.equal(await page.locator('#mission-marker span').isVisible(), true);
  assert.match(await page.locator('#mission-marker').textContent(), /数据终端/);
  await screenshot(page, 'verified-mission-drones');
  await page.evaluate(() => {
    const d = rangeDebug;
    d.reset('mission');
    d.lookAt(-5.3, .62, -3);
    d.stepTicks(2);
  });
  await screenshot(page, 'verified-mission-terminal');
  await page.evaluate(() => { rangeDebug.lookAt(5.3,1.6,10); rangeDebug.stepTicks(8); });
  assert.match(await page.locator('#mission-marker').textContent(), /身后/);
  await page.evaluate(() => { rangeDebug.place(-5.3,-3); rangeDebug.interact(); rangeDebug.stepTicks(8); });
  assert.match(await page.locator('#mission-hint').textContent(), /已抵达.*秒后可操作/);
  await page.evaluate(() => {
    const d = rangeDebug;
    d.reset('mission');
    d.place(-.3, 1.5);
    d.lookAt(-.8, 0, -1.9);
    d.fire();
    d.stepTicks(6);
  });
  assert.equal(await page.evaluate(() => rangeDebug.stats().waterImpacts.length), 1);
  await screenshot(page, 'verified-water-splash');
  await page.evaluate(() => rangeDebug.stepTicks(23));
  await screenshot(page, 'verified-water-ripples');
  await page.evaluate(() => rangeDebug.stepTicks(27));
  assert.deepEqual(await page.evaluate(() => rangeDebug.stats().waterImpacts), []);
  await page.evaluate(() => {
    const d = rangeDebug;
    d.reset('mission');
    d.lookAt(2, 0, 2.6);
    d.fire();
    d.stepTicks(6);
  });
  assert.deepEqual(await page.evaluate(() => rangeDebug.stats().waterImpacts), []);

  const collision = await page.evaluate(() => {
    const d = rangeDebug;
    d.reset();
    const solid = [[-14, -23.5], [-17.2, -13.8], [18.6, 4], [14.5, 6.65], [-8.8, -4.8]];
    const placedInSolid = solid.map(point => d.place(...point));
    if (!d.place(-1.1, -20)) throw Error('Approach to the building is obstructed');
    d.lookAt(-1.1, 1.7, -25);
    d.move('KeyW', true);
    d.stepTicks(80);
    d.move('KeyW', false);
    return { placedInSolid, ...d.stats() };
  });
  assert.deepEqual(collision.placedInSolid, [false, false, false, false, false]);
  assert.ok(collision.position[2] > -23.23 && collision.position[2] < -22.2, JSON.stringify(collision));
  assert.ok(collision.clearance > .75, JSON.stringify(collision));
  await screenshot(page, 'verified-wall-clearance');

  const footing = await page.evaluate(() => {
    const d = rangeDebug;
    d.reset();
    if (!d.place(-4.35,-2.8)) throw Error('Pallet approach is blocked');
    d.lookAt(-4.35,1.7,-5);
    d.move('KeyW',true);
    d.stepTicks(17);
    d.move('KeyW',false);
    const onPallet = d.stats();
    d.jump();
    d.stepTicks(18);
    const rising = d.stats();
    d.stepTicks(45);
    const landed = d.stats();
    d.move('KeyS',true);
    d.stepTicks(30);
    d.move('KeyS',false);
    d.stepTicks(30);
    return {onPallet,rising,landed,floor:d.stats()};
  });
  assert.ok(footing.onPallet.grounded && footing.onPallet.feet > .20);
  assert.ok(!footing.rising.grounded && footing.rising.feet > footing.onPallet.feet+.75);
  assert.equal(footing.landed.feet,footing.onPallet.feet);
  assert.ok(footing.floor.grounded && footing.floor.feet === 0);

  const reloadStage = await page.evaluate(() => {
    const d = rangeDebug;
    d.reset();
    d.fire();
    d.stepTicks(11);
    d.reload();
    d.stepTicks(49);
    return d.stats();
  });
  assert.equal(reloadStage.oldMagazine, false);
  assert.equal(reloadStage.spareMagazine, false);
  await screenshot(page, 'verified-reload-empty-well');
  await page.evaluate(() => rangeDebug.stepTicks(14));
  const fetched = await page.evaluate(() => rangeDebug.stats());
  assert.equal(fetched.oldMagazine, false);
  assert.equal(fetched.spareMagazine, true);
  await screenshot(page, 'verified-reload-new-magazine');
  await page.evaluate(() => rangeDebug.stepTicks(11));
  await screenshot(page, 'verified-reload-seat-magazine');
  await page.evaluate(() => rangeDebug.stepTicks(32));
  assert.equal(await page.evaluate(() => rangeDebug.stats().ammo), 30);

  const swapStart = await page.evaluate(() => {
    const d = rangeDebug;
    d.reset('mission');
    d.switchWeapon('pistol');
    d.fire();
    d.stepTicks(7);
    return d.stats();
  });
  assert.equal(swapStart.weapon, 'carbine');
  assert.equal(swapStart.shots, 0);
  assert.equal(swapStart.switching, true);
  await screenshot(page, 'verified-weapon-stow');
  await page.evaluate(() => rangeDebug.stepTicks(4));
  const swapMid = await page.evaluate(() => rangeDebug.stats());
  assert.equal(swapMid.weapon, 'pistol');
  assert.equal(swapMid.weaponVisible, false);
  await page.evaluate(() => rangeDebug.stepTicks(15));
  const swapEnd = await page.evaluate(() => rangeDebug.stats());
  assert.equal(swapEnd.switching, false);
  assert.equal(swapEnd.weaponVisible, true);
  assert.equal(swapEnd.antialias, true);
  assert.ok(swapEnd.worstWristError <= .02, JSON.stringify(swapEnd));
  await screenshot(page, 'verified-weapon-raised');

  const destroyed = await page.evaluate(() => {
    const d = rangeDebug;
    d.spawn('scout', 0, 1.7, -.65);
    d.lookAt(...d.enemies()[0].weak);
    d.fire();
    d.stepTicks(6);
    return d.stats();
  });
  assert.equal(destroyed.mission.kills, 1);
  assert.equal(destroyed.explosions.length, 1);
  assert.match(await page.locator('#hit').getAttribute('data-result'), /kill$/);
  await screenshot(page, 'verified-drone-explosion');
  await page.evaluate(() => rangeDebug.stepTicks(110));
  assert.deepEqual(await page.evaluate(() => rangeDebug.stats().explosions), []);

  const infantry = await open(1440, 900, 'quality=high&light=day&mode=mission&difficulty=hard');
  const soldier = await infantry.evaluate(() => {
    const d = rangeDebug;
    d.reset('mission', 'hard');
    d.spawn('soldier', 1.7, 0, -2.7);
    d.lookAt(...d.enemies()[0].weak);
    d.stepTicks(45);
    return { start: d.enemies()[0], ...d.stats() };
  });
  assert.equal(soldier.start.id, 'soldier');
  assert.ok(soldier.hostileShots >= 1 && soldier.mission.armor < 50, JSON.stringify(soldier));
  await screenshot(infantry, 'verified-hostile-fire');
  const evasive = await infantry.evaluate(() => {
    const d = rangeDebug;
    const seen = new Set();
    const trace = [];
    for (let i = 0; i < 37; i++) {
      const location = d.enemies().find(item => item.id === 'soldier').weak;
      d.lookAt(...location);
      d.stepTicks(5);
      const unit = d.enemies().find(item => item.id === 'soldier');
      seen.add(unit.phase);
      trace.push(unit.position);
      if (unit.phase === 'cover') break;
    }
    return { seen: [...seen], trace };
  });
  assert.ok(evasive.seen.includes('dodge'), JSON.stringify(evasive));
  assert.ok(evasive.trace.some(pos => Math.hypot(pos[0] - soldier.start.position[0], pos[2] - soldier.start.position[2]) > 1));
  await screenshot(infantry, 'verified-hostile-cover');
  const blockedShots = await infantry.evaluate(() => {
    const d = rangeDebug;
    d.reset('mission', 'hard');
    d.place(-2.65, -4.7);
    d.move('KeyC', true);
    d.stepTicks(24);
    d.spawn('soldier', -2.65, 0, -8.1);
    d.stepTicks(80);
    const unit = d.enemies().find(item => item.id === 'soldier');
    return { visible: unit.sight, shots: unit.shots, position: unit.position, health: d.stats().mission.health };
  });
  assert.equal(blockedShots.visible, false);
  assert.equal(blockedShots.shots, 0);
  assert.equal(blockedShots.health, 100);
  assert.ok(blockedShots.position[0] > -1.5, JSON.stringify(blockedShots));
  const neutralized = await infantry.evaluate(() => {
    const d = rangeDebug;
    d.reset('mission', 'easy');
    d.spawn('soldier', 1, 0, -1.4);
    d.lookAt(...d.enemies()[0].weak);
    d.fire();
    d.stepTicks(7);
    const afterHit = d.enemies()[0];
    d.lookAt(...afterHit.weak);
    d.fire();
    d.stepTicks(6);
    return { afterHit, enemy: d.enemies()[0] ?? null, ...d.stats() };
  });
  assert.ok(neutralized.afterHit.hp > 0 && neutralized.afterHit.hp < 100);
  assert.equal(neutralized.enemy, null);
  assert.equal(neutralized.mission.kills, 1);
  assert.equal(neutralized.soldierBursts, 1);
  assert.match(await infantry.locator('#hit').getAttribute('data-result'), /kill$/);
  assert.equal(neutralized.hostileShots, 0);
  await screenshot(infantry, 'verified-hostile-down');
  await infantry.evaluate(() => rangeDebug.stepTicks(38));
  assert.equal(await infantry.evaluate(() => rangeDebug.stats().soldierBursts), 0);
  await infantry.close();

  const exploration = await page.evaluate(() => {
    const d = rangeDebug;
    d.reset('mission');
    d.move('KeyA', true);
    d.stepTicks(238);
    d.move('KeyA', false);
    const west = d.stats().position;
    d.move('KeyW', true);
    d.stepTicks(304);
    d.move('KeyW', false);
    d.move('KeyD', true);
    d.stepTicks(45);
    d.move('KeyD', false);
    d.move('KeyW', true);
    d.stepTicks(109);
    d.move('KeyW', false);
    const rear = d.stats().position;
    d.place(-24, 1.8);
    d.lookAt(-30, 1.4, 1.8);
    d.move('KeyW', true);
    d.stepTicks(120);
    d.move('KeyW', false);
    return { west, rear, edge: d.stats().position };
  });
  assert.ok(exploration.west[0] < -12, JSON.stringify(exploration));
  assert.ok(exploration.rear[2] < -22, JSON.stringify(exploration));
  assert.ok(exploration.edge[0] < -26 && exploration.edge[0] > -27, JSON.stringify(exploration));
  await screenshot(page, 'verified-quay-fence');
  const elevated = await page.evaluate(() => {
    const d = rangeDebug;
    d.reset('training');
    if (!d.place(24,0)) throw Error('East yard entrance is blocked');
    const walk = (x,z,ticks) => {
      d.lookAt(x,d.stats().position[1],z);
      d.move('KeyW',true);
      d.stepTicks(ticks);
      d.move('KeyW',false);
      return d.stats();
    };
    const yard = walk(31,0,84);
    const deck = walk(31,-12,150);
    d.lookAt(35,deck.position[1]-.6,-24);
    d.stepTicks(1);
    return {yard,deck};
  });
  assert.ok(elevated.yard.position[0] > 30);
  assert.ok(elevated.deck.grounded && Math.abs(elevated.deck.feet - 2.16) < .01, JSON.stringify(elevated.deck));
  await screenshot(page, 'verified-east-inspection-deck');
  const descent = await page.evaluate(() => {
    const d = rangeDebug;
    d.lookAt(31,d.stats().position[1],-24);
    d.move('KeyW',true);
    d.stepTicks(135);
    d.move('KeyW',false);
    return d.stats();
  });
  assert.ok(descent.grounded && descent.feet === 0 && descent.position[2] < -22, JSON.stringify(descent));

  function playMission(completeObjectives) {
    const d = rangeDebug;
    d.reset('mission', 'easy');
    const stations = [[-5.3, -3], [14, -16], [-13.2, -28.4]];
    const seen = new Set();
    const waves = new Set();
    const visited = [];
    let extractionArrivals = 0;
    let witness = null;
    let advanceAt = 0;
    d.switchWeapon('pistol');
    d.stepTicks(26);
    d.spawn('drone', 0, 1.7, .3);
    d.lookAt(0, 1.7, .3);
    d.fire();
    d.stepTicks();
    const pistol = d.stats();
    d.switchWeapon('carbine');
    d.stepTicks(26);
    // Fixed-step playthrough with scripted aim and station travel. Enemies, damage and progression use normal game rules.
    for (let tick = 0; tick < 4800; tick++) {
      const live = d.stats();
      const mission = live.mission;
      if (live.state !== 'playing') break;
      if (!completeObjectives && live.elapsed >= 480000 - 100) {
        while (d.stats().elapsed < 480000 - 1000 / 60 - .01) d.stepTicks();
        const beforeDeadline = d.stats();
        d.stepTicks();
        return { beforeDeadline, final: d.stats() };
      }
      waves.add(mission.wave);
      if (completeObjectives && mission.objective < 3 && mission.time >= 81 + 95 * mission.objective) {
        // Objectives are shuffled each deployment; travel to the live waypoint
        // instead of assuming the old terminal/alarm/battery order.
        const station = [mission.nextPoint.x, mission.nextPoint.z];
        if (!d.place(...station)) throw Error('Station is blocked: ' + station);
        if (d.stats().mission.hint !== '按 E ' + mission.task) throw Error('Missing interaction prompt');
        d.interact();
        d.stepTicks();
        const after = d.stats().mission;
        visited.push(after.objective);
        if (after.objective === 3) {
          extractionArrivals = after.reinforcements;
          if (!after.hint.includes('进入出发点的绿圈')) throw Error('Missing return guidance');
        }
        d.place(0, 3.3);
      }
      if (mission.health < 58 && mission.time > advanceAt) {
        d.place(-5.1, -8.8);
        d.interact();
        d.stepTicks();
        d.place(0, 3.3);
        advanceAt = mission.time + 35;
      }
      if (live.ammo <= 7 && !live.reloadProgress) d.reload();
      if (live.reserve < 125) {
        d.place(.25, .8);
        d.interact();
        d.stepTicks();
        d.place(0, 3.3);
      }
      const enemies = d.enemies();
      if (mission.extraction >= 31.6 && witness === null) {
        if (document.querySelector('#extract-meter').value < 30 || !mission.hint.includes('守住绿圈')) throw Error('Missing hold progress');
        witness = d.spawn('drone', 8, 2, -10);
      }
      for (const enemy of enemies) seen.add(enemy.id);
      if (enemies.length && witness === null) {
        enemies.sort((a, b) => Math.hypot(a.position[0], a.position[2] - 3.3) - Math.hypot(b.position[0], b.position[2] - 3.3));
        d.lookAt(...enemies[0].weak);
        d.fire();
      }
      d.ads(enemies.length > 0);
      d.stepTicks(6);
    }
    return { pistol, seen: [...seen], waves: [...waves], visited, extractionArrivals, witness,
      final: d.stats(), record: localStorage.getItem('range60.mission.v1') };
  }
  const victory = await page.evaluate(playMission, true);
  assert.equal(victory.pistol.weapon, 'pistol');
  assert.equal(victory.pistol.ammo, 11);
  assert.ok(victory.pistol.confirmedHits > 0);
  assert.deepEqual(victory.visited, [1, 2, 3]);
  assert.deepEqual(victory.waves, [1, 2, 3]);
  assert.deepEqual(victory.seen.sort(), ['armor', 'drone', 'scout', 'soldier']);
  assert.equal(victory.final.mission.status, 'won', JSON.stringify(victory.final));
  assert.ok(victory.final.mission.reinforcements > 9, JSON.stringify(victory.final.mission));
  assert.ok(victory.final.mission.reinforcements > victory.extractionArrivals);
  assert.ok(victory.witness !== null && victory.final.mission.remaining > 0);
  assert.ok(victory.final.mission.time >= 300 && victory.final.mission.time <= 480);
  assert.ok(JSON.parse(victory.record).easy.wins >= 1);
  assert.equal(await page.locator('#settlement-title').textContent(), '撤离成功');
  await screenshot(page, 'verified-mission-victory');
  const death = await page.evaluate(() => {
    const d = rangeDebug;
    d.reset('mission');
    const killer=d.spawn('soldier',1,0,-3);
    d.step(.4);
    d.damage(999,0,killer);
    d.stepTicks();
    return d.stats();
  });
  assert.ok(await page.evaluate(()=>rangeDebug.getReplayState().falling));
  await page.locator('.battle-viewer.killcam:visible').waitFor();
  const loadout = page.locator('.respawn-loadout');
  assert.ok(await loadout.isVisible());
  await page.keyboard.press('3');
  assert.equal(await loadout.locator('[aria-pressed=true]').getAttribute('value'), 'l96');
  assert.ok(await page.locator('.battle-viewer.killcam').isVisible());
  await screenshot(page,'verified-mission-killcam');
  await page.keyboard.press('f');
  await page.locator('#mission-replay').click();
  await page.keyboard.press('f');
  assert.equal(death.state, 'finished');
  assert.equal(death.mission.status, 'dead');
  assert.equal(await page.locator('#settlement-reason').isVisible(), false);
  await loadout.getByRole('button', {name:/M4A1/}).click();
  if (!process.env.RANGE_HEADLESS) {
    await enter(page, '#next-round');
    assert.equal(await page.evaluate(() => rangeDebug.stats().weapon), 'm4a1');
    assert.ok(await loadout.isHidden());
    await page.keyboard.press('2');
    await page.waitForFunction(() => rangeDebug.stats().weapon === 'pistol');
    await page.keyboard.press('1');
    await page.waitForFunction(() => rangeDebug.stats().weapon === 'm4a1');
    await page.evaluate(() => {
      const d = rangeDebug;
      d.reset('mission');
      d.switchWeapon('pistol');
      d.step(1.4);
      const attacker = d.spawn('soldier',1,0,-3);
      d.step(.4);
      d.damage(999,0,attacker);
      d.stepTicks();
    });
    await page.locator('.battle-viewer.killcam:visible').waitFor();
    await page.keyboard.press('f');
    await enter(page, '#next-round');
    assert.equal(await page.evaluate(() => rangeDebug.stats().weapon), 'pistol');
  }
  const timeout = await page.evaluate(playMission, false);
  assert.equal(timeout.beforeDeadline.state, 'playing');
  assert.ok(Math.abs(timeout.beforeDeadline.elapsed - (480000 - 1000 / 60)) < .01);
  assert.equal(timeout.final.mission.time, 480);
  assert.equal(timeout.final.mission.status, 'timeout');
  assert.equal(await page.locator('#settlement-title').textContent(), '任务失败 · 超时');
  assert.match(await page.locator('#settlement-reason').textContent(), /8 分钟.*未能撤离.*读取终端/);
  assert.equal(await page.locator('#next-round').textContent(), '重试任务');
  assert.equal(await page.locator('#return-menu').isVisible(), true);
  await screenshot(page, 'verified-mission-timeout');
  if (!process.env.RANGE_HEADLESS) {
    await enter(page, '#next-round');
    assert.equal(await page.evaluate(() => rangeDebug.stats().mission.health), 100);
  }
  if (!process.env.RANGE_HEADLESS) {
    await page.keyboard.press('Escape');
    await page.locator('#leave-mission:visible').waitFor();
    await page.locator('#leave-mission').click();
  } else {
    await page.locator('#return-menu').click();
  }
  await page.getByRole('button',{name:'单人游戏'}).waitFor();
  assert.equal(await page.locator('canvas').count(), 0);
  await page.close();

  for (const [width, height, quality] of [[1920, 1080, 'performance'], [1280, 720, 'high'], [1280, 720, 'medium'], [1280, 720, 'performance']]) {
    const view = await open(width, height, 'quality=' + quality);
    assert.equal(await view.evaluate(() => rangeDebug.stats().scale), {high:1,medium:.85,performance:.68}[quality]);
    await view.evaluate(() => { rangeDebug.reset('mission'); rangeDebug.spawn('armor', 0, 1.7, -3); rangeDebug.stepTicks(10); });
    if (quality === 'medium') await screenshot(view, 'verified-medium-mission');
    if (height === 720 && quality === 'performance') await screenshot(view, 'verified-performance-mission');
    await view.close();
  }
  const lighting = await open(1920, 1080, 'quality=high&lighting=0&bloom=0&ssao=0&reflection=0&volume=1&aa=0');
  assert.equal(await lighting.evaluate(() => rangeDebug.stats().reflection), 'off');
  assert.equal(await lighting.evaluate(() => rangeDebug.stats().antialias), false);
  await lighting.evaluate(() => { rangeDebug.reset(); rangeDebug.stepTicks(); });
  await screenshot(lighting, 'verified-lighting-off');
  await lighting.close();
  for (const aa of [0, 1]) {
    const view = await open(1280, 720, 'quality=high&aa=' + aa);
    await view.evaluate(() => {
      rangeDebug.reset('mission');
      rangeDebug.place(-24, 1.8);
      rangeDebug.lookAt(-30, 1.48, -1.5);
      rangeDebug.stepTicks(1);
      rangeDebug.pause();
    });
    assert.equal(await view.evaluate(() => rangeDebug.stats().antialias), Boolean(aa));
    await screenshot(view, 'verified-fence-aa-' + aa);
    await view.close();
  }
  function checkFinite(value) {
    if (typeof value === 'number') assert.ok(Number.isFinite(value));
    else if (value && typeof value === 'object') Object.values(value).forEach(checkFinite);
  }
  [training, controls, victory, death].forEach(checkFinite);
  assert.deepEqual(errors, []);
  console.timeEnd('browser-smoke');
  console.log(JSON.stringify({
    wristCm: Math.max(controls.run.worstWristError, victory.final.worstWristError) * 100,
    missionSeconds: +victory.final.mission.time.toFixed(1),
    missionEnemies: victory.final.mission.kills,
    reinforcements: victory.final.mission.reinforcements,
    extractionReinforcements: victory.final.mission.reinforcements - victory.extractionArrivals,
    weakHits: victory.final.mission.weakHits,
    errors, output,
  }, null, 2));
} finally {
  await browser.close();
}
