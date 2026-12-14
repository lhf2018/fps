import {chromium} from 'playwright-core';
import {writeFile, mkdir} from 'node:fs/promises';

const BASE = process.env.RANGE_URL || 'http://127.0.0.1:5173/';
const W = 840, H = 280;
const OUT = 'public/weapons';
await mkdir(OUT, {recursive: true});
await mkdir('artifacts/weapon-cards', {recursive: true});

const browser = await chromium.launch({headless: true, args: ['--enable-unsafe-swiftshader']});
const page = await browser.newPage({viewport: {width: W, height: H}, deviceScaleFactor: 1});
page.on('pageerror', error => console.log('PAGEERROR', error.message));
page.on('console', message => { if (message.type() === 'error') console.log('CONSOLE', message.text()); });
await page.route('**/preview.html', route => route.fulfill({
  contentType: 'text/html',
  body: '<html><body style="margin:0;background:transparent"></body></html>',
}));
await page.goto(BASE + 'preview.html');

// Shared clean studio: transparent, alpha canvas, room IBL and a soft three-point rig.
await page.evaluate(async ({W, H}) => {
  const T = await import('/node_modules/three/build/three.module.js');
  const {RoomEnvironment} = await import('/node_modules/three/examples/jsm/environments/RoomEnvironment.js');
  const renderer = new T.WebGLRenderer({antialias: true, alpha: true, preserveDrawingBuffer: true});
  renderer.setPixelRatio(2);
  renderer.setSize(W, H, false);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  document.body.replaceChildren(renderer.domElement);

  const scene = new T.Scene();
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = 1.15;
  scene.add(new T.HemisphereLight(0xd9e9ff, 0x3d3329, 2.2));
  const key = new T.DirectionalLight(0xffe8c6, 4.6);
  key.position.set(-1.1, 2.2, 1.5);
  scene.add(key);
  const fill = new T.DirectionalLight(0xbcd7e6, 2.2);
  fill.position.set(1.8, .9, -1.0);
  scene.add(fill);
  const rim = new T.DirectionalLight(0x93c4ff, 3.2);
  rim.position.set(-.9, 1.4, -2.2);
  scene.add(rim);

  const camera = new T.OrthographicCamera(-1, 1, 1, -1, .001, 20);
  function visibleWithin(object, node) {
    for (let current = node; current && current !== object; current = current.parent) {
      if (!current.visible) return false;
    }
    return true;
  }
  function measure(object) {
    object.updateWorldMatrix(true, true);
    const box = new T.Box3();
    const meshBox = new T.Box3();
    object.traverse(node => {
      if (!node.isMesh || !visibleWithin(object, node)) return;
      if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
      if (!node.geometry.boundingBox) return;
      meshBox.copy(node.geometry.boundingBox).applyMatrix4(node.matrixWorld);
      box.union(meshBox);
    });
    return box;
  }
  window.card = {
    T, renderer, scene, camera, pmrem, measure,
    snapshot(object, type = 'image/webp') {
      object.updateWorldMatrix(true, true);
      const box = measure(object);
      const size = box.getSize(new T.Vector3());
      const center = box.getCenter(new T.Vector3());
      const aspect = W / H;
      const halfHeight = Math.max(size.y / 2, size.z / (2 * aspect)) * 1.12;
      const halfWidth = halfHeight * aspect;
      camera.left = -halfWidth; camera.right = halfWidth;
      camera.top = halfHeight; camera.bottom = -halfHeight;
      camera.near = .001; camera.far = 20;
      camera.position.set(center.x + 3.2, center.y, center.z);
      camera.up.set(0, 1, 0);
      camera.lookAt(center);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL(type, .94);
    },
    detach(object) { scene.remove(object); },
  };
}, {W, H});

// Firearms use the real viewmodel, with both gloves and both sleeves switched off.
await page.evaluate(async () => {
  const {createViewmodel} = await import('/src/viewmodel.js');
  const vm = await createViewmodel('carbine', true);
  for (const name of ['left', 'right']) {
    const hand = vm.model.getObjectByName(name);
    if (hand) hand.visible = false;
  }
  vm.sleeves?.left.setVisible(false);
  vm.sleeves?.right.setVisible(false);
  vm.model.traverse(node => { if (node.name === 'melee-hand') node.visible = false; });
  window.card.vm = vm;
  window.card.scene.add(vm.model);
});

const firearms = [
  ['carbine', 'ax-classic', 'webp'],
  ['carbine', 'ax-sand', 'webp', 'sand'],
  ['m4a1', 'm4a1', 'webp'],
  ['l96', 'l96', 'webp'],
  ['shotgun', 'shotgun', 'webp'],
  ['smg', 'smg', 'webp'],
  ['gatling', 'gatling', 'webp'],
  ['dmr', 'dmr', 'webp'],
  ['doublebarrel', 'doublebarrel', 'webp'],
  ['lmg', 'lmg', 'webp'],
  ['rpg', 'rpg', 'webp'],
];
for (const [id, file, type, variant] of firearms) {
  const url = await page.evaluate(({id, type, variant}) => {
    const {card} = window;
    const vm = card.vm;
    if (variant) vm.setVariant(variant);
    else vm.setVariant('classic');
    vm.setWeapon(id);
    vm.poseReload(0,0,0,0);
    for (const name of ['left','right']) vm.model.getObjectByName(name).visible = false;
    vm.sleeves.left.setVisible(false);
    vm.sleeves.right.setVisible(false);
    vm.dot.visible = false;
    vm.model.updateMatrixWorld(true);
    return card.snapshot(vm.model, type === 'webp' ? 'image/webp' : 'image/png');
  }, {id, type, variant});
  await writeFile(OUT + '/' + file + '.' + type, Buffer.from(url.split(',')[1], 'base64'));
  await page.screenshot({path: 'artifacts/weapon-cards/' + file + '.png'});
  console.log('wrote', file + '.' + type);
}

// Detach the firearm rig before the pistol and melee passes so no stray
// weapon can share the frame.
await page.evaluate(() => { window.card.scene.remove(window.card.vm.model); });

// Pistols are rendered from the same P9 source that supplies the in-game model.
for (const variant of ['standard', 'tactical']) {
  const url = await page.evaluate(async (variant) => {
    const {createP9} = await import('/src/riposte/p9.js');
    const {shadeModel} = await import('/src/model-shading.js');
    const gun = createP9(variant === 'tactical');
    shadeModel(gun);
    window.card.scene.add(gun);
    const data = window.card.snapshot(gun, 'image/png');
    window.card.detach(gun);
    return data;
  }, variant);
  await writeFile(OUT + '/pistol-' + variant + '.png', Buffer.from(url.split(',')[1], 'base64'));
  await page.screenshot({path: 'artifacts/weapon-cards/pistol-' + variant + '.png'});
  console.log('wrote pistol-' + variant + '.png');
}

// Melee cards are the bare blades from the melee model, never the fist rig.
for (const id of ['knife', 'stiletto', 'bowie']) {
  const url = await page.evaluate(async (id) => {
    const {createMeleeWeapon} = await import('/src/melee.js');
    const weapon = createMeleeWeapon(id);
    window.card.scene.add(weapon);
    const data = window.card.snapshot(weapon, 'image/png');
    window.card.detach(weapon);
    return data;
  }, id);
  await writeFile(OUT + '/melee-' + id + '.png', Buffer.from(url.split(',')[1], 'base64'));
  await page.screenshot({path: 'artifacts/weapon-cards/melee-' + id + '.png'});
  console.log('wrote melee-' + id + '.png');
}

await browser.close();