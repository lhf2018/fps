// Frame-time probe for the three game modes. Run with the dev server up:
//   node scripts/perf-probe.mjs battle
//   node scripts/perf-probe.mjs mission
//   node scripts/perf-probe.mjs training
// Uses the real GPU (ANGLE/D3D11) in headless Chromium; no synthetic timing.
import { chromium } from 'playwright-core';

const mode = process.argv[2] || 'battle';
const url = 'http://127.0.0.1:5173/play.html?debug=1'
  + (mode === 'battle' ? '&mode=battle&battleType=tdm&battleSize=6&difficulty=normal'
    : mode === 'mission' ? '&mode=mission&difficulty=normal' : '&mode=training')
  + '&quality=high';

const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', error => errors.push(String(error).slice(0, 200)));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text().slice(0, 200)); });

const started = Date.now();
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.rangeDebug, null, { timeout: 300000 });
const loadMs = Date.now() - started;

await page.evaluate(() => {
  window.__frames = [];
  window.__long = [];
  new PerformanceObserver(list => {
    for (const entry of list.getEntries()) window.__long.push({ start: entry.startTime, dur: entry.duration });
  }).observe({ entryTypes: ['longtask'], buffered: true });
  const loop = time => { window.__frames.push(time); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
});

function stats(frames, since) {
  const deltas = [];
  for (let i = 1; i < frames.length; i++) {
    const time = frames[i] - since;
    if (time >= 0 && time < 3200) deltas.push(frames[i] - frames[i - 1]);
  }
  deltas.sort((a, b) => a - b);
  if (!deltas.length) return null;
  return {
    frames: deltas.length,
    p50: +deltas[Math.floor(deltas.length * .5)].toFixed(1),
    p95: +deltas[Math.floor(deltas.length * .95)].toFixed(1),
    max: +deltas.at(-1).toFixed(1),
    over100: deltas.filter(ms => ms > 100).length,
  };
}

const results = [];
if (mode === 'training') {
  await page.waitForTimeout(4000);
  const frames = await page.evaluate(() => window.__frames);
  results.push({ scenario: 'training play', ...stats(frames, frames[0] ?? 0) });
} else if (mode === 'battle') {
  await page.evaluate(() => { window.rangeDebug.reset('battle', 'normal', 42); window.rangeDebug.stepTicks(240); });
  for (let round = 1; round <= 3; round++) {
    await page.waitForTimeout(1200);
    await page.evaluate(() => { window.__frames.length = 0; window.__death = performance.now(); window.rangeDebug.kill(0); });
    await page.waitForTimeout(9000);
    const frames = await page.evaluate(() => window.__frames);
    const death = await page.evaluate(() => window.__death);
    results.push({ scenario: 'death ' + round, ...stats(frames, death) });
    await page.evaluate(() => window.rangeDebug.stepTicks(180));
  }
} else {
  await page.evaluate(() => {
    window.rangeDebug.reset('mission', 'normal', 42);
    const position = window.rangeDebug.stats().position;
    window.rangeDebug.spawn('soldier', position[0] + 1, 0, position[2] - 3);
    window.rangeDebug.stepTicks(240);
  });
  await page.waitForTimeout(1200);
  await page.evaluate(() => { window.__frames.length = 0; window.__death = performance.now(); window.rangeDebug.hurt(999); });
  await page.evaluate(() => window.rangeDebug.stepTicks(10));
  await page.waitForTimeout(8000);
  const frames = await page.evaluate(() => window.__frames);
  const death = await page.evaluate(() => window.__death);
  results.push({ scenario: 'mission death', ...stats(frames, death) });
}

const programs = await page.evaluate(() => window.rangeDebug.stats().shaders);
console.log(JSON.stringify({ mode, loadMs, programs, results, errors }, null, 1));
await browser.close();
