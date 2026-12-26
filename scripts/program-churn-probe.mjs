// Finds why three.js re-selects shader programs (setProgram -> getProgram) during play.
// After every renderer.render() call it snapshots the per-material render state three
// compares in setProgram, and counts which field changed since the previous call.
//   node scripts/program-churn-probe.mjs [seconds] [query]
import { chromium } from 'playwright-core';

const [seconds = '45', extra = 'quality=high'] = process.argv.slice(2);
const executablePath = process.env.RANGE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({
  executablePath, headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(`http://127.0.0.1:5173/play.html?debug=1&fullscreen=0&mode=battle&battleType=tdm&battleSize=6&difficulty=normal&${extra}`);
await page.waitForFunction(() => !!window.rangeDebug, null, { timeout: 300000 });
await page.evaluate(() => {
  const { renderer, scene } = rangeDebug.debugViewmodel();
  const fields = ['__version', 'lightsStateVersion', 'outputColorSpace', 'envMap', 'fog', 'toneMapping',
    'numClippingPlanes', 'vertexAlphas', 'vertexTangents', 'instancing', 'skinning', 'morphTargetsCount'];
  const last = new Map();               // material -> last snapshot
  window.__churn = { calls: 0, frames: 0, byField: {}, byMaterial: {}, timeline: [], lights: [] };
  const lightKey = () => {
    let p = 0, s = 0, d = 0, h = 0, sh = 0;
    scene.traverseVisible(o => { if (!o.isLight) return; if (o.isPointLight) p++; else if (o.isSpotLight) s++;
      else if (o.isDirectionalLight) d++; else if (o.isHemisphereLight) h++; if (o.castShadow) sh++; });
    return `p${p} s${s} d${d} h${h} sh${sh}`;
  };
  let frameChanges = 0, prevLights = '';
  const render = renderer.render.bind(renderer);
  renderer.render = (sc, cam) => {
    render(sc, cam);
    __churn.calls++;
    const seen = new Set();
    sc.traverse(o => {
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) {
        if (seen.has(m)) continue; seen.add(m);
        const pr = renderer.properties.get(m);
        if (!pr.currentProgram) continue;
        const snap = fields.map(f => pr[f]);
        snap.push(m.version);
        const prev = last.get(m);
        if (prev) for (let i = 0; i < snap.length; i++) if (prev[i] !== snap[i]) {
          const f = i < fields.length ? fields[i] : 'material.version';
          __churn.byField[f] = (__churn.byField[f] || 0) + 1;
          const k = `${f} ${m.type} ${m.name || ''} <${o.name || o.type}>`;
          __churn.byMaterial[k] = (__churn.byMaterial[k] || 0) + 1;
          frameChanges++;
        }
        last.set(m, snap);
      }
    });
  };
  const loop = now => {
    __churn.frames++;
    const lk = lightKey();
    if (lk !== prevLights) { __churn.lights.push([Math.round(now), lk]); prevLights = lk; }
    if (frameChanges) __churn.timeline.push([Math.round(now), frameChanges]);
    frameChanges = 0;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  rangeDebug.reset('battle', 'normal', 42);
  const tick = () => { rangeDebug.stepTicks(1); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
await page.waitForTimeout(+seconds * 1000);
const c = await page.evaluate(() => __churn);
await browser.close();
console.log(`render calls ${c.calls}  frames ${c.frames}  frames with churn ${c.timeline.length}`);
console.log('by field:', c.byField);
console.log('top materials:');
for (const [k, v] of Object.entries(c.byMaterial).sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(' ', v, k);
console.log('light set changes:', c.lights.length);
for (const r of c.lights.slice(0, 40)) console.log(' ', r.join('  '));
