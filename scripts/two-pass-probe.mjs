// Lists materials three.js renders in two passes (transparent + DoubleSide + !forceSinglePass,
// or transmissive + DoubleSide). Each pass sets material.needsUpdate, so every frame re-picks programs.
//   node scripts/two-pass-probe.mjs [query]
import { chromium } from 'playwright-core';
const [extra = 'quality=high'] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.RANGE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(`http://127.0.0.1:5173/play.html?debug=1&fullscreen=0&mode=battle&battleType=tdm&battleSize=6&difficulty=normal&${extra}`);
await page.waitForFunction(() => !!window.rangeDebug, null, { timeout: 300000 });
const r = await page.evaluate(async () => {
  const { scene, THREE } = rangeDebug.debugViewmodel();
  rangeDebug.reset('battle', 'normal', 42);
  for (let i = 0; i < 60; i++) { rangeDebug.stepTicks(1); await new Promise(r => requestAnimationFrame(r)); }
  const out = {};
  scene.traverse(o => {
    for (const m of [].concat(o.material || [])) {
      if (m.side !== THREE.DoubleSide) continue;
      const why = m.transparent && !m.forceSinglePass ? 'transparent' : (m.transmission > 0 ? 'transmission' : '');
      if (!why) continue;
      let path = [], n = o; while (n && path.length < 4) { path.push(n.name || n.type); n = n.parent; }
      const k = `${why} ${m.type} "${m.name}" <${path.join(' < ')}>`;
      out[k] = (out[k] || 0) + 1;
    }
  });
  return out;
});
await browser.close();
for (const [k, v] of Object.entries(r).sort((a, b) => b[1] - a[1]).slice(0, 40)) console.log(String(v).padStart(4), k);
