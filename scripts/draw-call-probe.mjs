// Groups the draw calls of one beauty frame by owner (nearest named ancestor chain), sampled
// at the busiest moment of a live 6v6 battle. Shows what pushes calls from ~460 to 1000+.
//   node scripts/draw-call-probe.mjs [seconds=35] [query]
import { chromium } from 'playwright-core';
const [seconds = '35', extra = 'quality=high'] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.RANGE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(`http://127.0.0.1:5173/play.html?debug=1&fullscreen=0&mode=battle&battleType=tdm&battleSize=6&difficulty=normal&${extra}`);
await page.waitForFunction(() => !!window.rangeDebug, null, { timeout: 300000 });
const r = await page.evaluate(async secs => {
  const { scene, renderer, THREE } = rangeDebug.debugViewmodel();
  rangeDebug.reset('battle', 'normal', 42);
  const owner = o => {
    const names = [];
    for (let n = o; n && n !== scene; n = n.parent) if (n.name) names.push(n.name.replace(/[-_]?\d+$/, '#'));
    return names.slice(-2).reverse().join(' > ') || `(unnamed ${o.type})`;
  };
  // renderer.info resets on every render() call (each composer pass), so count our own
  // intercepted draws per animation frame instead and keep the busiest frame.
  let best = null, tally = {}, n = 0, frames = 0, sec = -1; const timeline = [];
  const t0 = performance.now();
  const orig = renderer.renderBufferDirect.bind(renderer);
  renderer.renderBufferDirect = (cam, sc, geo, mat, obj, grp) => {
    n++; const k = `${owner(obj)} | ${obj.isInstancedMesh ? 'inst ' : obj.isSkinnedMesh ? 'skin ' : ''}${mat.type}${sc === scene ? '' : ' [other scene]'}`;
    tally[k] = (tally[k] || 0) + 1;
    return orig(cam, sc, geo, mat, obj, grp);
  };
  await new Promise(res => requestAnimationFrame(res)); tally = {}; n = 0;
  while (performance.now() - t0 < secs * 1000) {
    // Debug mode doesn't run the sim on its own (simulatedInput); drive it like stutter-probe does.
    rangeDebug.stepTicks(1);
    await new Promise(res => requestAnimationFrame(res));
    frames++;
    { const st = rangeDebug.stats(), t = Math.floor((performance.now() - t0) / 1000);
      if (t !== sec) { sec = t; timeline.push([t, n, st.calls, st.state, st.killcamRigs, st.reflection]); }
      else if (n > timeline.at(-1)[1] || st.calls > timeline.at(-1)[2]) { timeline.at(-1)[1] = Math.max(n, timeline.at(-1)[1]); timeline.at(-1)[2] = Math.max(st.calls, timeline.at(-1)[2]); } }
    if (!best || n > best.calls) best = { calls: n, at: Math.round(performance.now() - t0), tally, stats: rangeDebug.stats().calls };
    tally = {}; n = 0;
  }
  best.frames = frames; best.timeline = timeline;
  return best;
}, +seconds);
await browser.close();
console.log('timeline (s, max intercepted, max stats.calls, state, killcamRigs, reflection):');
for (const r2 of r.timeline) console.log(' ', r2.join('  '));
const rows = Object.entries(r.tally).sort((a, b) => b[1] - a[1]);
const total = rows.reduce((s, [, v]) => s + v, 0);
console.log(`peak draws ${r.calls} (stats.calls ${r.stats}) at +${r.at} ms over ${r.frames} frames; tallied ${total}`);
const groups = {};
for (const [k, v] of rows) { const g = k.split(' > ')[0].split(' | ')[0]; groups[g] = (groups[g] || 0) + v; }
console.log('\nby root:'); for (const [k, v] of Object.entries(groups).sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(String(v).padStart(5), k);
console.log('\ntop owners:'); for (const [k, v] of rows.slice(0, 30)) console.log(String(v).padStart(5), k);
