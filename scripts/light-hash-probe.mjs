// Records, for every renderer.render() call, the light set three.js will see (visible +
// layer-tested against the camera). If consecutive calls on the same scene see different
// sets, WebGLLights bumps its state version and every lit material re-selects its program.
//   node scripts/light-hash-probe.mjs [seconds] [query]
import { chromium } from 'playwright-core';
const [seconds = '25', extra = 'quality=high'] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.RANGE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(`http://127.0.0.1:5173/play.html?debug=1&fullscreen=0&mode=battle&battleType=tdm&battleSize=6&difficulty=normal&${extra}`);
await page.waitForFunction(() => !!window.rangeDebug, null, { timeout: 300000 });
const r = await page.evaluate(async secs => {
  const { renderer } = rangeDebug.debugViewmodel();
  const out = { slots: {}, switches: 0, calls: 0, prev: new Map() };
  const key = (sc, cam) => {
    let p = 0, s = 0, d = 0, h = 0, ps = 0, ss = 0, ds = 0;
    const walk = o => {
      if (!o.visible) return;
      if (o.isLight && o.layers.test(cam.layers)) {
        if (o.isPointLight) { p++; if (o.castShadow) ps++; } else if (o.isSpotLight) { s++; if (o.castShadow) ss++; }
        else if (o.isDirectionalLight) { d++; if (o.castShadow) ds++; } else if (o.isHemisphereLight) h++;
      }
      for (const c of o.children) walk(c);
    };
    walk(sc);
    return `p${p}/${ps} s${s}/${ss} d${d}/${ds} h${h}`;
  };
  let slot = 0;
  const render = renderer.render.bind(renderer);
  renderer.render = (sc, cam) => {
    const k = key(sc, cam), id = sc.uuid.slice(0, 4) + ' ' + (cam.name || cam.type) + ' L' + cam.layers.mask;
    const tag = `#${slot++} ${id}`;
    (out.slots[tag] ??= {})[k] = (out.slots[tag][k] || 0) + 1;
    const prev = out.prev.get(sc.uuid);
    if (prev !== undefined && prev !== k) out.switches++;
    out.prev.set(sc.uuid, k); out.calls++;
    return render(sc, cam);
  };
  const loop = () => { slot = 0; rangeDebug.stepTicks(1); requestAnimationFrame(loop); };
  rangeDebug.reset('battle', 'normal', 42); requestAnimationFrame(loop);
  await new Promise(res => setTimeout(res, secs * 1000));
  delete out.prev; return out;
}, +seconds);
await browser.close();
console.log('calls', r.calls, 'same-scene light-set switches', r.switches);
for (const [tag, keys] of Object.entries(r.slots).sort((a, b) => +a[0].slice(1).split(' ')[0] - +b[0].slice(1).split(' ')[0]).slice(0, 30))
  console.log(tag.padEnd(34), JSON.stringify(keys));
