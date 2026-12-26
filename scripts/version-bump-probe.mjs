// Who bumps material.version during play? Hooks Material.needsUpdate / alphaTest setters
// and records the first app-level stack frame for every bump.
//   node scripts/version-bump-probe.mjs [seconds] [query]
import { chromium } from 'playwright-core';
const [seconds = '25', extra = 'quality=high'] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.RANGE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(`http://127.0.0.1:5173/play.html?debug=1&fullscreen=0&mode=battle&battleType=tdm&battleSize=6&difficulty=normal&${extra}`);
await page.waitForFunction(() => !!window.rangeDebug, null, { timeout: 300000 });
const r = await page.evaluate(async secs => {
  const { THREE } = rangeDebug.debugViewmodel();
  const proto = THREE.Material.prototype, out = {};
  const where = () => {
    const lines = new Error().stack.split('\n').slice(3);
    const app = lines.filter(l => /\/src\//.test(l)).slice(0, 2).map(l => l.trim().replace(/^at /, '').replace(/\?v=\w+/, '').replace(/https?:\/\/[^/]+/, ''));
    return app.join(' <- ') || lines[0]?.trim();
  };
  let armed = false;
  const note = (m, why) => { if (!armed) return; const k = `${why} ${m.type} ${m.name || ''} @ ${where()}`; out[k] = (out[k] || 0) + 1; };
  const nu = Object.getOwnPropertyDescriptor(proto, 'needsUpdate');
  Object.defineProperty(proto, 'needsUpdate', { configurable: true, set(v) { if (v) note(this, 'needsUpdate'); nu.set.call(this, v); } });
  const at = Object.getOwnPropertyDescriptor(proto, 'alphaTest');
  Object.defineProperty(proto, 'alphaTest', { configurable: true, get() { return at.get.call(this); },
    set(v) { const o = at.get.call(this); if ((o > 0) !== (v > 0)) note(this, 'alphaTest'); at.set.call(this, v); } });
  rangeDebug.reset('battle', 'normal', 42);
  const loop = () => { rangeDebug.stepTicks(1); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  await new Promise(res => setTimeout(res, 3000)); armed = true;
  await new Promise(res => setTimeout(res, secs * 1000));
  return out;
}, +seconds);
await browser.close();
for (const [k, v] of Object.entries(r).sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(String(v).padStart(6), k);
