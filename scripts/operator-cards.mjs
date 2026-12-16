import { chromium } from 'playwright-core';
import { writeFile, mkdir } from 'node:fs/promises';

const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const p = await b.newPage({ viewport: { width: 800, height: 960 } });
  await p.route('**/soldier-viewer.html*', async (r) =>
    r.fulfill({
      contentType: r.request().url().includes('?') ? 'application/javascript' : 'text/html',
      body: (await (await r.fetch()).text())
        .replace('antialias:true', 'alpha:true, preserveDrawingBuffer:true, antialias:true')
        .replace(
          '{ teamModel, THREE, soldiers, scene }',
          '{renderer,camera,ground,ruler, teamModel, THREE, soldiers, scene }',
        ),
    }),
  );
  p.on('pageerror', console.log);
  await p.goto((process.env.RANGE_URL || 'http://localhost:5186/') + 'soldier-viewer.html');
  await p.waitForFunction(() => window.__soldierDebug);
  await mkdir('public/crew', { recursive: true });
  for (let i = 0; i < 13; i++) {
    const data = await p.evaluate((i) => {
      const { scene, renderer, camera, teamModel, ruler, ground } = window.__soldierDebug;
      scene.background = null;
      renderer.setClearColor(0, 0);
      ruler.visible = ground.visible = false;
      for (const [key, { root }] of Object.entries(teamModel)) {
        root.visible = key === (i > 6 ? 'red' : 'blue');
        root.position.x = 0;
        root.rotation.y = i ? (((i - 1) % 6) - 2.5) * 0.37 : -0.48;
      }
      renderer.setSize(i ? 240 : 800, i ? 288 : 960, false);
      camera.position.set(0, i ? 1.65 : 1.3, i ? 1.03 : 2.82);
      camera.lookAt(0, i ? 1.66 : 1.18, 0);
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/webp', 0.94);
    }, i);
    await writeFile('public/crew/' + i + '.webp', Buffer.from(data.split(',')[1], 'base64'));
  }
} finally {
  await b.close();
}
