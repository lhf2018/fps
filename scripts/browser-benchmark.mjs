import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const output = process.env.RANGE_SCREENSHOTS || join(tmpdir(), 'range60-upgrade');
const url = new URL('./play.html', process.env.RANGE_URL || 'http://127.0.0.1:5173/');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: false,
  args: ['--disable-background-timer-throttling', '--enable-unsafe-swiftshader'],
});
try {
  for (const [width, height, quality] of [
    [1920, 1080, 'HIGH'], [1280, 720, 'PERFORMANCE'],
    [1280, 720, 'HIGH'], [1920, 1080, 'PERFORMANCE'],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    page.on('pageerror', error => console.error('PAGEERROR', error.message));
    page.on('response', response => {
      if (response.status() >= 400) console.error('HTTP', response.status(), response.url());
    });
    url.search = 'quality=' + quality + '&debug=1';
    await page.goto(url.href);
    await page.locator('#action:enabled').waitFor({ timeout: 90000 });
    const gpu = await page.evaluate(() => {
      const gl = document.querySelector('canvas').getContext('webgl2');
      const extension = gl.getExtension('WEBGL_debug_renderer_info');
      return gl.getParameter(extension ? extension.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    });
    const mainCase = width === 1920 && quality === 'HIGH';
    const phases = mainCase ? ['idle', 'hip', 'ads', 'fire', 'reload'] : ['idle', 'fire'];
    for (const phase of phases) {
      if (phase !== 'idle' && !(await page.evaluate(() => !!document.pointerLockElement))) {
        await page.locator('#action').click();
        await page.waitForFunction(() => !!document.pointerLockElement && rangeDebug.stats().state === 'playing');
      }
      if (phase === 'ads') await page.mouse.down({ button: 'right' });
      if (phase === 'fire') await page.mouse.down();
      if (phase === 'reload') await page.keyboard.press('KeyR');
      const metrics = await page.evaluate(duration => new Promise(resolve => {
        const frames = [];
        let start;
        let last;
        requestAnimationFrame(function sample(now) {
          start ??= now;
          if (last !== undefined) frames.push(now - last);
          last = now;
          if (now - start < duration) {
            requestAnimationFrame(sample);
            return;
          }
          frames.sort((a, b) => a - b);
          const { calls, triangles, shaders, scale, reflection } = rangeDebug.stats();
          resolve({
            p50: +frames[Math.floor((frames.length - 1) * .5)].toFixed(2),
            p95: +frames[Math.floor((frames.length - 1) * .95)].toFixed(2),
            n: frames.length, calls, triangles, shaders, scale, reflection,
          });
        });
      }), phase === 'reload' ? 600 : 1200);
      console.log(JSON.stringify({ width, height, quality, gpu, phase, ...metrics }));
      if (mainCase || (quality === 'PERFORMANCE' && width === 1280)) {
        await page.screenshot({ path: join(output, 'after-' + width + '-' + quality + '-' + phase + '.jpg'), type: 'jpeg' });
      }
      if (phase === 'ads') await page.mouse.up({ button: 'right' });
      if (phase === 'fire') await page.mouse.up();
    }
    await page.close();
  }
} finally {
  await browser.close();
}
