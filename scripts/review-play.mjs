import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const base = process.env.RANGE_URL || 'http://localhost:5186/';
const browser = await chromium.launch({
  channel: 'chromium',
  args: [
    '--use-angle=' + (process.env.RANGE_ANGLE || 'd3d11'),
    '--enable-gpu',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ],
});
let failed = 0;
try {
  for (const mode of process.argv.slice(2)) {
    const errors = [];
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    p.on('pageerror', (e) => {
      if (!errors.length) console.log(e.stack);
      errors.push(e.message);
    });
    p.on('requestfailed', (r) => console.log(r.failure()?.errorText, r.url()));
    p.on('console', (m) => {
      if (m.text().includes('load')) console.log(m.text());
    });
    p.setDefaultTimeout(90000);
    const shot = async (name) => {
      await p.waitForTimeout(380);
      const multi =
        process.env.RANGE_MATRIX &&
        [
          'shop',
          'board',
          'pause',
          'summary',
          'spectator',
          'orders',
          'hud',
          'replay',
          'selection',
          'task',
          'exit',
          'complete',
        ].includes(name);
      for (const width of multi ? [1280, 1920, 2560] : [1280]) {
        if (width !== 1280) {
          await p.setViewportSize({ width, height: (width * 9) / 16 });
          await p.waitForTimeout(180);
        }
        assert.equal(
          await p.getByText('降低特效重试', { exact: true }).isVisible(),
          false,
          'WebGL recovery before ' + name,
        );
        await p.screenshot({
          path: 'artifacts/review/' + (width === 1280 ? '' : width + '-') + mode + '-' + name + '.jpg',
          quality: 90,
          timeout: 100000,
        });
      }
      if (multi) await p.setViewportSize({ width: 1280, height: 720 });
    };
    const locked = () => p.waitForFunction(() => !!document.pointerLockElement);
    const act = async (fn) => p.evaluate(fn);
    try {
      console.log(mode, 'start', new Date().toISOString());
      await p.goto(base + '?debug=1&quality=performance&fullscreen=0');
      await p.click('[data-mission=' + mode + ']');
      await p.click('#deploy');
      await p.waitForURL('**/play.html?**');
      await shot('loading');
      await p.evaluate(() =>
        new MutationObserver(() =>
          console.log('load', document.querySelector('#load-percent').innerText),
        ).observe(document.querySelector('#load-percent'), { childList: true }),
      );
      await p.waitForFunction(
        () =>
          (window.rangeDebug && !document.querySelector('#action').disabled) ||
          !document.querySelector('#load-error').hidden,
        null,
        { timeout: 540000 },
      );
      console.log(mode, 'ready', new Date().toISOString());
      await shot('ready');
      await p.click('#action');
      await locked();
      if (mode === 'demolition') {
        await p.waitForFunction(
          () => document.querySelector('#overlay').hidden && rangeDebug.getMatchState().countdown > 0,
        );
        await p.keyboard.press('b');
        await p.waitForSelector('.shop-shell', { timeout: 5000 });
        assert.equal(await act(() => !!document.pointerLockElement), false);
        await shot('shop');
        await p.click('.shop-shell .gear[value=smg]');
        await p.click('[data-buy]');
        await locked();
        assert.equal(await act(() => rangeDebug.getLoadout().weapon), 'smg');
        await p.keyboard.press('z');
        await shot('orders');
        await p.click('[data-order="1"]');
        await locked();
        await p.keyboard.down('Tab');
        await shot('board');
        await p.keyboard.up('Tab');
        await act(() => document.exitPointerLock());
        await p.waitForSelector('#overlay:not([hidden])');
        await shot('pause');
        await p.click('#action');
        await locked();
        await act(() => {
          rangeDebug.reset('battle', 'easy');
          rangeDebug.step(2);
          rangeDebug.forceKill(0);
          rangeDebug.step(0.25);
        });
        await p.waitForTimeout(1400);
        await shot('dead');
        await p.keyboard.press('f');
        await act(() => rangeDebug.step(0.2));
        await shot('spectator');
        const state = await act(() => [
          document.querySelector('.demolition-info').innerText,
          document.querySelector('.battle-health b').textContent,
        ]);
        console.log(state);
        assert.ok(state[0].includes('观战') && state[0].includes(state[1] + ' HP'));
        await act(() => {
          const d = rangeDebug;
          d.reset('battle', 'easy');
          for (let i = 0; i < 4; i++) {
            d.step(0.3);
            for (let j = 5; j < 10; j++) d.forceKill(j);
            d.step(5);
            if (i < 3) d.step(13);
          }
        });
        await p.keyboard.press('f');
        await p.waitForSelector('#settlement:not([hidden])');
        await shot('settle');
        const skip = p.locator('.settle-actions button').first();
        if (await skip.isVisible()) await skip.click();
        await p.waitForSelector('.settle-card[data-phase=summary]');
        await shot('summary');
        const b = await p.locator('#next-round').boundingBox();
        assert.ok(b.y >= 0 && b.y + b.height <= 720);
        await p.click('#next-round');
        await locked();
      } else if (mode === 'livefire') {
        await act(() => {
          rangeDebug.reset('training');
          rangeDebug.step(60.1);
        });
        await shot('settle');
        assert.equal(await act(() => rangeDebug.stats().state), 'finished');
      } else if (mode === 'extraction') {
        assert.equal(
          await act(() => {
            const d = rangeDebug;
            d.reset('mission', 'easy');
            d.place(-5.3, -3);
            d.interact();
            d.step(0.2);
            return d.stats().mission.objective;
          }),
          1,
        );
        await shot('task');
        const progress = await act(() => {
          const d = rangeDebug;
          const visit = (p) => {
            for (const [x, z] of [
              [0, 0],
              [1, 0],
              [0, -1],
              [-1, 0],
              [0, 1],
            ]) {
              if (d.place(p.x + x, p.z + z)) break;
            }
            d.interact();
            d.step(0.1);
          };
          visit(d.stats().mission.nextPoint);
          const choice = d.stats().mission;
          visit(choice.nextPoint);
          const done = d.stats().mission;
          return [choice.objective, done.objective, done.time, done.cooldown];
        });
        assert.deepEqual(progress.slice(0, 2), [2, 3]);
        assert.ok(progress[2] < 1 && progress[3] === 0);
        await shot('exit');
      } else {
        assert.equal(await act(() => rangeDebug.getMatchState().rule), mode);
        await act(() => {
          rangeDebug.reset('battle', 'easy');
          rangeDebug.step(2.2);
        });
        await shot('hud');
        if (mode === 'survival') {
          const result = await act(() => {
            const d = rangeDebug;
            for (let i = 0; i < 5; i++) {
              for (const a of d.getMatchState().actors) if (a.team === 'red' && a.alive) d.forceKill(a.id);
              d.step(5.2);
            }
            return d.getMatchState().result;
          });
          assert.equal(result, 'blue');
          await p.waitForSelector('.settle-card[data-phase=summary]');
          await shot('complete');
        }
        if (mode === 'hardpoint' || mode === 'control') {
          const zone = await act(() => {
            const d = rangeDebug;
            if (!d.place(0, -6)) d.place(1, -6);
            d.step(3.4);
            return d.getBattleStats();
          });
          assert.ok(zone.holdSeconds > 0 || zone.contested > 0);
        }
        if (mode === 'chapter') {
          const result = await act(() => {
            const d = rangeDebug;
            for (const [x, z, seconds] of [
              [-14, -12, 5.5],
              [13, -24, 3.5],
              [0, -6, 6.5],
            ]) {
              if (!d.place(x, z) && !d.place(x + 1, z)) throw Error('unreachable ' + x);
              d.move('KeyE', true);
              for (let t = 0; t < seconds; t += 0.5) {
                if (d.getMatchState().actors[1].alive) d.forceKill(1);
                d.step(0.5);
              }
            }
            return d.getMatchState();
          });
          assert.equal(result.result, 'blue', JSON.stringify(result.scores));
          await p.keyboard.press('f');
          await p.waitForSelector('.settle-card[data-phase=summary]');
          await shot('complete');
        }
        if (mode === 'tdm') {
          await act(() => {
            rangeDebug.forceKill(0);
            rangeDebug.step(0.25);
          });
          await p.waitForSelector('.killcam .respawn-loadout');
          await p.click('.killcam footer button:first-of-type');
          await p.click('.killcam footer button:nth-of-type(2)');
          await p.locator('.killcam footer input').press('ArrowLeft');
          await shot('replay');
          await p.click('.killcam .gear[value=lmg]');
          await shot('selection');
          await p.click('.killcam [data-equip]');
          await p.keyboard.press('f');
          await act(() => rangeDebug.step(1));
          assert.equal(await act(() => rangeDebug.getLoadout().weapon), 'lmg');
        }
      }
      assert.equal(
        await p.getByText('降低特效重试', { exact: true }).isVisible(),
        false,
        'WebGL recovery prompt',
      );
      assert.deepEqual(errors.slice(0, 3), []);
      console.log(mode, 'PASS');
    } catch (e) {
      failed++;
      console.log(mode, 'FAIL', e.message.slice(0, 700));
      await shot('error').catch(() => {});
    } finally {
      await p.close();
    }
  }
} finally {
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
