// Night character lighting review: stages a red soldier at several distances and spots
// and saves screenshots, so soldier shading can be compared before/after a change.
//   node scripts/night-soldier-shots.mjs [tag] [query]
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const [tag = 'now', extra = 'quality=high'] = process.argv.slice(2);
const out = `artifacts/night-soldiers/${tag}`;
await mkdir(out, { recursive: true });
const executablePath = process.env.RANGE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({
  executablePath, headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.goto(`http://127.0.0.1:5173/play.html?debug=1&fullscreen=0&mode=battle&battleType=tdm&battleSize=6&difficulty=normal&light=night&${extra}`);
await page.waitForFunction(() => !!window.rangeDebug, null, { timeout: 300000 });
await page.addStyleTag({ content: '.hud,.battle-hud,#hud,.crosshair{opacity:0!important}' });
// Warm-up: the first reset still shows the deploy card.
await page.evaluate(() => { rangeDebug.reset('battle', 'normal', 42); rangeDebug.step(.1); });
await page.waitForTimeout(800);
const spots = [[0, 0], [-20, -36], [12, 18], [-14, 10], [20, -10]];
let shot = 0;
for (const [sx, sz] of spots) {
  for (const dist of [3, 9]) {
    const ok = await page.evaluate(([sx, sz, dist]) => {
      rangeDebug.reset('battle', 'normal', 42);
      if (!rangeDebug.place(sx, sz)) return false;
      rangeDebug.step(.05);
      try { rangeDebug.stageEncounter(dist); } catch { return false; }
      rangeDebug.step(.03);
      return true;
    }, [sx, sz, dist]);
    if (!ok) continue;
    await page.waitForTimeout(250);
    const name = `${out}/${String(shot++).padStart(2, '0')}-${sx}_${sz}-d${dist}`;
    await page.screenshot({ path: name + '.jpg', quality: 88 });
    await page.screenshot({ path: name + '-zoom.png', clip: { x: 440, y: 160, width: 400, height: 380 } });
  }
}
console.log('shots', shot, 'errors', errors.slice(0, 3));
await browser.close();
