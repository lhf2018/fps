import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const base = process.env.RANGE_URL || 'http://127.0.0.1:5173/';
const output = process.env.RANGE_SCREENSHOTS || 'artifacts/audit';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, args: [...(process.platform==='win32'?['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']:[]),'--enable-unsafe-swiftshader'] });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(base + '?mode=battle&debug=1&quality=medium&light=day&fullscreen=0');
  await page.locator('[data-mission="tdm"]').click();
  await page.locator('#deploy').click();
  await page.locator('#action:enabled').waitFor({ timeout: 420000 });
  await page.waitForFunction(() => !!window.rangeDebug, undefined, { timeout: 420000 });
  await page.locator('#action').click();
  await page.waitForFunction(() => rangeDebug.stats().state === 'playing', undefined, { timeout: 60000 });

  // 1. Real MSAA, not just FXAA.
  const pipeline = await page.evaluate(() => {
    const s = rangeDebug.stats();
    return { msaa: s.msaa, antialias: s.antialias, rigs: s.killcamRigs };
  });
  assert.ok(pipeline.msaa >= 2, 'MSAA should be active on HIGH');
  assert.equal(pipeline.antialias, true);

  // 2. Footsteps follow the surface the player actually stands on.
  const surfaces = await page.evaluate(() => ({
    pallet: rangeDebug.surfaceAt(-4.35, -4.25, .222),
    deck: rangeDebug.surfaceAt(0, 0, 0),
    ground: rangeDebug.surfaceAt(-7, -8, 0),
  }));
  console.log('surfaces', surfaces);
  assert.equal(surfaces.pallet, 'wood');
  assert.ok(['concrete', 'concrete-wet', 'water', 'metal', 'wood'].includes(surfaces.deck));
  assert.ok(['concrete', 'concrete-wet', 'metal', 'wood', 'water'].includes(surfaces.ground));

  // 3. The occlusion filter really removes high-frequency energy when a wall is between.
  const spectral = await page.evaluate(async () => {
    const { RangeAudio } = await import('/src/synth-audio.js');
    async function render(spatial) {
      const context = new OfflineAudioContext(2, 24000, 48000);
      const sound = new RangeAudio(context);
      await sound.cacheEffects();
      sound.play('step-concrete', 1, 0, 1, false, 0, spatial);
      const buffer = await context.startRendering();
      const data = buffer.getChannelData(0);
      let high = 0, total = 0;
      for (let i = 1; i < data.length; i++) {
        const diff = data[i] - data[i - 1];
        high += diff * diff;
        total += data[i] * data[i];
      }
      return { high, total };
    }
    const dry = await render(null);
    const wall = await render({ cutoff: 700, gain: .5, send: .2 });
    return { dry, wall };
  });
  assert.ok(spectral.wall.high < spectral.dry.high * .72, 'occluded step keeps too much treble');
  assert.ok(Math.sqrt(spectral.wall.total) < Math.sqrt(spectral.dry.total), 'occluded step should be quieter');

  // 4. Replay rigs are prebuilt during the countdown, and repeated deaths do not add a
  //    fresh set of actors every time (the old warm-up rebuilt all of them per death).
  await page.waitForFunction(() => rangeDebug.stats().killcamRigs > 0, undefined, { timeout: 60000 });
  const rigsBefore = await page.evaluate(() => rangeDebug.stats().killcamRigs);
  assert.ok(rigsBefore > 0, 'countdown prewarm should have built replay rigs');
  for (let i = 1; i <= 2; i++) {
    await page.waitForFunction(() => rangeDebug.getMatchState()?.actors?.[0]?.alive, undefined, { timeout: 30000 });
    await page.evaluate(() => rangeDebug.forceKill(0));
    await page.waitForFunction(() => rangeDebug.getReplayState().playing, undefined, { timeout: 30000 });
    const state = await page.evaluate(() => ({ rigs: rangeDebug.stats().killcamRigs, playing: rangeDebug.getReplayState().playing }));
    assert.ok(state.playing, 'killcam should be playing after death ' + i);
    assert.ok(state.rigs <= rigsBefore + 12, 'replay rigs grew by a full roster on death ' + i);
    await page.screenshot({ path: join(output, 'killcam-' + i + '.jpg'), type: 'jpeg', quality: 84 });
    await page.keyboard.press('f');
    await page.waitForTimeout(1800);
  }
  assert.deepEqual(errors, [], 'browser errors: ' + errors.join(' | '));
  console.log(JSON.stringify({ pipeline, surfaces, spectral, rigsBefore }, null, 1));
} finally {
  await browser.close();
}