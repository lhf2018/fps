// Renders one baked pickup of every weapon type in a row, for a visual check of the merge.
//   node scripts/pickup-bake-shots.mjs [out=artifacts/pickup-bake.png]
import { chromium } from 'playwright-core';
const [out = 'artifacts/pickup-bake.png'] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.RANGE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await page.goto('http://127.0.0.1:5173/play.html?debug=1&fullscreen=0&mode=battle&battleType=tdm&battleSize=6&difficulty=normal&quality=high');
await page.waitForFunction(() => !!window.rangeDebug, null, { timeout: 300000 });
const info = await page.evaluate(() => {
  const { scene, renderer, THREE } = rangeDebug.debugViewmodel();
  renderer.setAnimationLoop(null);
  const found = new Map();
  scene.traverse(o => { if (o.userData?.baked && !found.has(o.userData.weapon?.id)) found.set(o.userData.weapon?.id, o); });
  const stage = new THREE.Scene();
  stage.background = new THREE.Color(0x8a96a3);
  stage.environment = scene.environment;
  stage.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.5); sun.position.set(2, 4, 3); stage.add(sun);
  const rows = [];
  let i = 0; const cols = 4;
  for (const [id, src] of found) {
    const m = src.clone(true); m.visible = true; m.traverse(o => { o.visible = true; o.layers.enableAll(); });
    m.position.set((i % cols - (cols - 1) / 2) * 1.1, -Math.floor(i / cols) * .55, 0);
    m.rotation.set(0, Math.PI / 2, 0);
    stage.add(m);
    let meshes = 0; m.traverse(o => { if (o.isMesh) meshes++; });
    rows.push([id, meshes]); i++;
  }
  const cam = new THREE.PerspectiveCamera(30, renderer.domElement.width / renderer.domElement.height, .1, 50);
  const rowsN = Math.ceil(i / cols);
  cam.position.set(0, -(rowsN - 1) * .275 + .5, 4.2); cam.lookAt(0, -(rowsN - 1) * .275, 0);
  renderer.setRenderTarget(null);
  renderer.render(stage, cam);
  return { rows, png: renderer.domElement.toDataURL('image/png') };
});
(await import('node:fs')).writeFileSync(out, Buffer.from(info.png.split(',')[1], 'base64'));
console.log(info.rows.map(r => r.join(': ') + ' meshes').join('\n'));
await browser.close();
