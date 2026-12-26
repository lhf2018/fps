// Free-running stutter probe: a live 6v6 battle for N seconds, logging every frame over
// 25 ms together with what changed around it (render scale, effect budget, shader count).
//   node scripts/stutter-probe.mjs [seconds] [width] [height] [query]
// RANGE_CHROME overrides the browser; defaults to the locally installed Chrome.
import { chromium } from 'playwright-core';

const [seconds = '40', width = '1920', height = '1080', extra = 'quality=high'] = process.argv.slice(2);
const executablePath = process.env.RANGE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({
  executablePath, headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const page = await browser.newPage({ viewport: { width: +width, height: +height } });
const events = [];
page.on('console', m => { const t = m.text(); if (/range60|Shader Error/.test(t)) events.push(t.slice(0, 160)); });
page.on('pageerror', e => events.push('pageerror ' + String(e).slice(0, 160)));
await page.goto(`http://127.0.0.1:5173/play.html?debug=1&fullscreen=0&mode=battle&battleType=tdm&battleSize=6&difficulty=normal&${extra}`);
await page.waitForFunction(() => !!window.rangeDebug, null, { timeout: 300000 });
const cdp = process.env.PROFILE ? await page.context().newCDPSession(page) : null;
if (cdp) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 500 }); await cdp.send("Profiler.start"); }
await page.evaluate(() => {
  window.__resetAt = Math.round(performance.now()); rangeDebug.reset('battle', 'normal', 42);
  window.__log = []; window.__long = []; window.__events = [];
  const info = console.info.bind(console);
  console.info = (...a) => { __events.push([Math.round(performance.now()), String(a[0]).slice(0, 120)]); info(...a); };
  new PerformanceObserver(l => { for (const e of l.getEntries()) __long.push([Math.round(e.startTime), Math.round(e.duration)]); })
    .observe({ entryTypes: ['longtask'] });
  let last = performance.now(), prev = rangeDebug.stats();
  const loop = now => {
    const t0 = performance.now();
    rangeDebug.stepTicks(1);
    const simMs = performance.now() - t0;
    const s = rangeDebug.stats();
    __log.push([Math.round(now), +(now - last).toFixed(1), +simMs.toFixed(1), +s.scale.toFixed(3), s.shaders, s.calls,
      s.scale !== prev.scale ? 'scale' : '', s.shaders !== prev.shaders ? 'shader' : '']);
    prev = s; last = now; requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
});
await page.waitForTimeout(+seconds * 1000);
const { log, long, timed, resetAt } = await page.evaluate(() => ({ log: __log, long: __long, timed: __events, resetAt: __resetAt }));
if (cdp) { const { profile } = await cdp.send("Profiler.stop"); (await import("node:fs")).writeFileSync(process.env.PROFILE, JSON.stringify(profile)); }
console.log("resetAt", resetAt);
await browser.close();

const d = log.slice(5).map(r => r[1]).sort((a, b) => a - b), q = p => d[Math.floor(d.length * p)];
console.log(`frames ${d.length}  p50 ${q(.5)}  p95 ${q(.95)}  p99 ${q(.99)}  max ${d.at(-1)}  >25ms ${d.filter(x => x > 25).length}  >50ms ${d.filter(x => x > 50).length}`);
console.log('scale first→last', log[0]?.[3], '→', log.at(-1)?.[3], ' shaders', log[0]?.[4], '→', log.at(-1)?.[4]);
console.log('sim ms p50/max', [...log].map(r => r[2]).sort((a, b) => a - b)[log.length >> 1], Math.max(...log.map(r => r[2])));
console.log('\nspikes (t, frame ms, sim ms, scale, shaders, calls, flags):');
for (const r of log.slice(5)) if (r[1] > 25 || r[6] || r[7]) console.log(' ', r.join('  '));
console.log('\nlong tasks:', JSON.stringify(long));
console.log('timed events:', JSON.stringify(timed));
console.log('events:\n ', events.join('\n  '));
