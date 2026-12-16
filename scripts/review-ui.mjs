import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const p = await b.newPage(),
    errors = [];
  p.on('pageerror', (e) => {
    console.log(e.message);
    errors.push(e.message);
  });
  p.setDefaultTimeout(15000);
  await p.goto((process.env.RANGE_URL || 'http://localhost:5186/') + '?quality=performance&fullscreen=0');
  for (const [width, height] of [
    [1280, 720],
    [1920, 1080],
    [2560, 1440],
    [1366, 768],
    [3440, 1440],
    [3840, 2160],
  ]) {
    await p.setViewportSize({ width, height });
    const shot = async (n) => {
      await p.waitForTimeout(320);
      await p.waitForFunction(()=>{
        const section=document.querySelector('.launcher-view:not([hidden])');
        return section&&Number(getComputedStyle(section).opacity)>.99;
      });
      await p.screenshot({ path: 'artifacts/review/' + width + '-' + n + '.jpg', animations:'disabled',quality: 88 });
    };
    await p.click('.tab[data-nav=home]');
    for (const id of [
      'livefire',
      'chapter',
      'survival',
      'control',
      'tdm',
      'extraction',
      'hardpoint',
      'demolition',
    ]) {
      await p.click('[data-mission=' + id + ']');
      assert.equal(await p.locator('[data-mission=' + id + ']').getAttribute('aria-pressed'), 'true');
    }
    assert.equal(
      await p.locator('#missionList img').evaluateAll((els) => els.every((img) => img.naturalWidth > 0)),
      true,
    );
    await shot('home');
    await p.click('[data-config]');
    await shot('config');
    await p.keyboard.press('Escape');
    for (const n of ['crew', 'records', 'contracts', 'graphics', 'loadout']) {
      await p.click('.tab[data-nav=' + n + ']');
      await shot(n);
    }
    const checkArt = async () => {
      await p.waitForFunction(() =>
        [...document.querySelectorAll('#locker .gear img')].every((i) => i.naturalWidth > 0),
      );
    };
    await checkArt();
    await p.click('[data-cat=melee]');
    await checkArt();
    await p.click('.gear[value=bowie]');
    await shot('melee');
    await p.click('[data-cat=primary]');
    await p.click('.gear[value=smg]');
    if (width === 1280) {
      await p.click('[data-star]');
      await p.click('[data-cat=favorites]');
      assert.ok(await p.locator('.gear[value=smg]').isVisible());
    }
    await p.click('[data-save="0"]');
    await p.click('[data-cat=pistol]');
    await p.click('.gear[value=tactical]');
    await checkArt();
    await shot('pistol');
    await p.click('[data-get="0"]');
    await p.click('#armoryDone');
    await p.reload();
    assert.equal(new URL(p.url()).searchParams.get('primary'), 'smg');
    assert.equal(new URL(p.url()).searchParams.get('melee'), 'bowie');
    await p.click('.tab[data-nav=graphics]');
    await p.selectOption('[data-opt=preset]', 'immersive');
    await p.click('.interface-tools summary');
    await p.uncheck('[data-layer=radar]');
    assert.ok((await p.locator('body').getAttribute('data-disabled')).includes('radar'));
    await p.selectOption('[data-opt=preset]', 'competitive');
    assert.equal(await p.locator('body').getAttribute('data-disabled'), '');
    if ((await p.locator('.interface-tools details').getAttribute('open')) !== null)
      await p.click('.interface-tools summary');
    console.log(width, 'OK');
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
