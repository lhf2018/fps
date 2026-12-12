import {world} from './world-scale.js';
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { createDockMaterials } from './dock-materials.js';
import { letBrowserPaint } from './loading-frame.js';
import { createHarbor } from './dock-coast.js';
import { directViewLayer } from './dock-reflection.js';
import { dressDock } from './dock-dressing.js';

export const dockBounds = { left: -27, right: 42, back: -49, front: 13 };
const floorWidth = dockBounds.right - dockBounds.left + 10;
const floorDepth = dockBounds.front - dockBounds.back + 6;
const floorCenterX = (dockBounds.left + dockBounds.right) / 2;
const floorCenterZ = (dockBounds.front + dockBounds.back) / 2 - .5;

function corrugatedPanel(width, height) {
  const positions = [];
  const uv = [];
  const indices = [];
  // Rounded shoulders on each pressed rib catch a narrow highlight at grazing angles.
  const profile = [[0,0],[.12,0],[.15,.001],[.17,.006],[.26,.077],[.28,.083],
    [.31,.085],[.69,.085],[.72,.083],[.74,.077],[.83,.006],[.85,.001],[.88,0],[1,0]];
  const panels = Math.round(width * 3.2);
  for (let panel = 0; panel < panels; panel++) {
    for (let i = 0; i < profile.length - 1; i++) {
      const [left, leftDepth] = profile[i];
      const [right, rightDepth] = profile[i + 1];
      const u = (panel + left) / panels;
      const v = (panel + right) / panels;
      const ax = (u - 0.5) * width;
      const bx = (v - 0.5) * width;
      const first = positions.length / 3;
      positions.push(ax, 0, leftDepth, bx, 0, rightDepth, bx, height, rightDepth, ax, height, leftDepth);
      uv.push(u, 0, v, 0, v, 1, u, 1);
      indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function groundOcclusion(obstacles) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  for (const { min, max } of obstacles) {
    const x = width * (0.5 + (min.x - floorCenterX) / floorWidth);
    const y = height * (0.5 + (min.z - floorCenterZ) / floorDepth);
    const w = width * (max.x - min.x) / floorWidth;
    const h = height * (max.z - min.z) / floorDepth;
    ctx.shadowColor = '#000b';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#555';
    ctx.fillRect(x, y, w, h);
  }
  return new THREE.CanvasTexture(canvas);
}

export async function createDock(renderer, scene, quality, isDay, onMaterials) {
  const [materials, panorama] = await Promise.all([
    createDockMaterials(renderer),
    isDay ? new HDRLoader().loadAsync('/materials/dock-day.hdr')
      : new THREE.TextureLoader().loadAsync('/materials/dock-sky.jpg'),
  ]);
  if (isDay) panorama.mapping = THREE.EquirectangularReflectionMapping;
  else panorama.colorSpace = THREE.SRGBColorSpace;
  panorama.wrapS = THREE.RepeatWrapping;
  await onMaterials();
  const existingNodes = new Set();
  scene.traverse(node => existingNodes.add(node));
  const daylight = { value: Number(isDay) };
  // The vivid look pulls the sky out of the desaturating top of the tone curve: a touch
  // darker and biased blue, so ACES/Neutral still have chroma to work with up there.
  const vivid = quality.look === 'vivid' ? 1 : 0;
  const sky=new THREE.Mesh(new THREE.SphereGeometry(70,40,24), new THREE.ShaderMaterial({
    uniforms: { panorama: { value: panorama }, daylight, vivid: { value: vivid }, storm: { value: quality.storm ? 1 : 0 } },
    side:THREE.BackSide,
    depthWrite:false,
    vertexShader:`
      varying vec3 direction;
      void main(){
        direction=position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader:`
      varying vec3 direction;
      uniform sampler2D panorama;
      uniform float daylight;
      uniform float vivid;
      uniform float storm;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.0),f.x),f.y);
      }
      void main(){
        vec3 d=normalize(direction);
        float elevation=max(d.y,0.0);
        vec2 clouds=d.xz/(0.28+elevation)*2.9;
        float textureNoise=0.58*noise(clouds)+0.27*noise(clouds*2.2)+0.15*noise(clouds*5.4);
        float horizon=exp(-elevation*5.7);
        vec3 color=mix(vec3(0.011,0.023,0.047),vec3(0.020,0.035,0.056),horizon);
        float coldLight=pow(max(0.0,dot(d,normalize(vec3(0.48,0.58,-0.65)))),4.0);
        color+=vec3(0.046,0.078,0.119)*coldLight*smoothstep(0.26,0.77,textureNoise);
        color+=vec3(0.055,0.027,0.008)*pow(max(0.0,dot(d,vec3(-0.8,0.0,-0.6))),6.0)*horizon;
        vec2 skyUV=vec2(atan(d.z,d.x)*0.159155+.5,asin(d.y)*.31831+.5);
        color+=texture2D(panorama,skyUV).rgb*vec3(.14,.20,.28);
        vec3 day = texture2D(panorama, vec2(fract(skyUV.x + .11), .5 + max(0.0, asin(d.y)) * .31831)).rgb;
        day = mix(vec3(.49,.61,.73), day * .72, smoothstep(0.0,.14,d.y));
        // Pull some of the poster-blue out of the day sky so clouds and haze
        // read as overcast marine air rather than a saturated game backdrop.
        day = mix(vec3(dot(day, vec3(.299,.587,.114))), day, .84);
        vec3 lookTint=mix(vec3(1.0),vec3(0.88,0.96,1.14),vivid);
        float lookGain=mix(1.0,0.90,vivid);
        vec3 lit=mix(color, day, daylight)*lookTint*lookGain;
        float lum=dot(lit, vec3(.299,.587,.114));
        lit=mix(lit, vec3(lum*.58,lum*.66,lum*.76), storm*.72);
        lit*=mix(1.0,.58,storm);
        gl_FragColor=vec4(lit,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  sky.renderOrder=-10;
  scene.add(sky);
  scene.fog = new THREE.FogExp2('#263545', quality.atmosphere ? .012 : .0065);
  const fill = new THREE.HemisphereLight(0xb4d5ff, 0x615247, 0.76);
  scene.add(fill);
  const moonlight = new THREE.DirectionalLight(0xaecfff, 0.82);
  moonlight.position.set(-8, 11, -12);
  scene.add(moonlight);

  const updateHarbor = createHarbor(scene, daylight);
  moonlight.castShadow = true;
  moonlight.shadow.mapSize.setScalar(quality.shadow);
  Object.assign(moonlight.shadow.camera,{left:-42,right:42,top:44,bottom:-44,near:.1,far:100});
  moonlight.shadow.camera.updateProjectionMatrix();
  moonlight.shadow.radius = quality.name === 'PERFORMANCE' ? 1 : 1.75;
  moonlight.shadow.normalBias = .022;
  moonlight.shadow.bias = -.0002;
  const { floor, galvanized, rubber, wood, plaque, rustRed, paintedBlue } = materials;
  const solid = (color, roughness, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const steel = solid('#535a5b', 0.55, 0.54);
  const redFrame = solid('#452b24', 0.71, 0.29);
  const blueFrame = solid('#293b44', 0.69, 0.31);
  const hardware = solid('#828984', 0.49, 0.72);
  const lineMaterial = solid('#9e7841', 0.82);
  const seamMaterial = solid('#313637', 0.91);
  const obstacles = [];
  const surfaces = [];
  const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  const tubeGeometry = new THREE.CylinderGeometry(1, 1, 1, 14);

  function mesh(geometry, material, x, y, z, parent = scene) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    object.castShadow = object.receiveShadow = true;
    object.userData.surface = [floor, seamMaterial, lineMaterial].includes(material) ? 'ground'
      : material === wood || material === rubber ? 'soft' : 'metal';
    surfaces.push(object);
    parent.add(object);
    return object;
  }

  function box(parent, material, x, y, z, w, h, d) {
    const object = mesh(boxGeometry, material, x, y, z, parent);
    object.scale.set(w, h, d);
    return object;
  }

  function tube(parent, material, x, y, z, radius, length) {
    const object = mesh(tubeGeometry, material, x, y, z, parent);
    object.scale.set(radius, length, radius);
    return object;
  }

  function group(x, y, z, rotation = 0) {
    const object = new THREE.Group();
    object.position.set(x, y, z);
    object.rotation.y = rotation;
    scene.add(object);
    return object;
  }

  function block(object,surface='metal',options={}) {
    object.updateWorldMatrix(true, true);
    const bounds=new THREE.Box3().setFromObject(object);
    bounds.surface=surface;
    // Thin open fencing still stops a player but should not read as an
    // invisible concrete wall to bullets or thrown grenades.
    Object.assign(bounds, options);
    obstacles.push(bounds);
  }

  function container(x, y, z, rotation, length, cladding, frame) {
    const root = group(x, y, z, rotation);
    box(root, frame, 0, 1.32, -1.22, length, 2.63, 2.35);
    mesh(corrugatedPanel(length - 0.2, 2.47), cladding, 0, 0.095, 0, root);
    // The rear skin and closed end are visible from the quay's flanking lanes.
    const rear = mesh(corrugatedPanel(length - .2, 2.47), cladding, 0, .095, -2.42, root);
    rear.rotation.y = Math.PI;
    for (const h of [.09,2.60]) box(root,frame,0,h,-2.43,length+.12,.16,.18);
    for(const side of [-1,1]) box(root,frame,side*length/2,1.32,-2.43,.17,2.64,.18);
    const closedEnd=mesh(corrugatedPanel(2.29,2.47),cladding,-length/2-.02,.095,-1.17,root);
    closedEnd.rotation.y=-Math.PI/2;
    const end = mesh(corrugatedPanel(2.29, 2.47), frame, length / 2 + 0.02, 0.095, -1.17, root);
    end.rotation.y = Math.PI / 2;
    for (const height of [0.09, 2.60]) {
      box(root, frame, 0, height, 0.09, length + 0.12, 0.16, 0.24);
      box(root, frame, length / 2, height, -1.15, 0.20, 0.16, 2.45);
    }
    for (const side of [-1, 1]) {
      const edge = side * length / 2;
      box(root, frame, edge, 1.34, 0.065, 0.17, 2.65, 0.22);
      for (const height of [0.14, 2.53]) {
        box(root, steel, edge, height, 0.09, 0.25, 0.22, 0.26);
      }
    }
    for (const pin of [-0.30, -0.86, -1.45, -2.02]) {
      tube(root, steel, length / 2 + 0.13, 1.33, pin, 0.023, 2.30);
      for (const height of [0.34, 2.31]) {
        box(root, hardware, length / 2 + 0.123, height, pin, 0.063, 0.13, 0.083);
      }
    }
    box(root,hardware,length/2+.13,1.32,-1.17,.055,2.42,.027);
    for (const z of [-.08,-2.24]) for (const h of [.45,1.42,2.27]) {
      box(root,hardware,length/2+.15,h,z,.11,.09,.22);
    }
    for (const side of [-1,1]) for(const h of [.39,1.35,2.31]) {
      const rivet=tube(root,hardware,side*(length/2-.025),h,.196,.031,.021);
      rivet.rotation.x=Math.PI/2;
    }
    for(const z of [-.30,-1.45]){
      const lever=box(root,hardware,length/2+.17,.96,z-.14,.06,.048,.34);
      lever.rotation.x=.09;
    }
    block(root);
  }

  const ground = mesh(new THREE.PlaneGeometry(floorWidth, floorDepth), floor, floorCenterX, -0.012, floorCenterZ);
  ground.rotation.x = -Math.PI / 2;
  ground.castShadow = false;
  ground.geometry.setAttribute('uv2',ground.geometry.attributes.uv.clone());
  for (const x of [-9, -6, -3, 0, 3, 6, 9]) {
    box(scene, seamMaterial, x, -0.010, -7, 0.014, 0.002, 29).castShadow = false;
  }
  for (let z = -20; z <= 8; z += 3.5) {
    box(scene, seamMaterial, 0, -0.010, z, 28, 0.002, 0.017).castShadow = false;
    for (const x of [-5.5, 5.5]) {
      box(scene, lineMaterial, x, -0.007, z + 0.45, 0.085, 0.002, 0.95).castShadow = false;
    }
  }

  // A low-alpha detail sheet breaks up the tiled concrete: tyre marks, oil,
  // salt bloom and drain grates live where the player actually walks.
  {
    const detailCanvas = document.createElement('canvas');
    detailCanvas.width = detailCanvas.height = 1024;
    const ink = detailCanvas.getContext('2d');
    const px = x => (x - (floorCenterX - floorWidth / 2)) / floorWidth * 1024;
    const py = z => (z - (floorCenterZ - floorDepth / 2)) / floorDepth * 1024;
    ink.clearRect(0, 0, 1024, 1024);
    // Tyre tracks in the vehicle lanes.
    for (const lane of [-3.4, 6.2, -19.5, 24.5]) {
      for (const side of [-.42, .42]) {
        ink.strokeStyle = 'rgba(18,20,20,.26)';
        ink.lineWidth = 7;
        ink.beginPath();
        ink.moveTo(px(-29), py(lane + side));
        ink.bezierCurveTo(px(-8), py(lane + side + .4), px(10), py(lane + side - .5), px(43), py(lane + side));
        ink.stroke();
      }
    }
    // Oil and hydraulic leaks under maintenance props.
    for (const [x, z, r] of [[-4.2, -4.6, 1.1], [7.8, -9.2, 1.6], [-13.8, -18.4, .9], [31.5, -13.2, 1.3], [12.8, -32.4, .8]]) {
      const stain = ink.createRadialGradient(px(x), py(z), 1, px(x), py(z), r * 26);
      stain.addColorStop(0, 'rgba(12,12,10,.48)');
      stain.addColorStop(.45, 'rgba(22,20,16,.22)');
      stain.addColorStop(1, 'rgba(22,20,16,0)');
      ink.fillStyle = stain;
      ink.beginPath();
      ink.ellipse(px(x), py(z), r * 26, r * 18, .3, 0, Math.PI * 2);
      ink.fill();
    }
    // Salt bloom and wet edges near the quay fence.
    for (let i = 0; i < 70; i++) {
      const x = -27 + Math.random() * 69;
      const z = Math.random() < .5 ? -48 + Math.random() * 4 : 10 + Math.random() * 3;
      ink.fillStyle = 'rgba(208,214,204,' + (.03 + Math.random() * .05) + ')';
      ink.beginPath();
      ink.ellipse(px(x), py(z), 6 + Math.random() * 34, 2 + Math.random() * 8, Math.random(), 0, Math.PI * 2);
      ink.fill();
    }
    // Floor grates and drainage covers.
    for (const [x, z] of [[-10.5, -12], [10.5, -22], [30.2, -5], [-22.6, -30]]) {
      ink.fillStyle = 'rgba(28,32,31,.62)';
      ink.fillRect(px(x), py(z), 34, 17);
      ink.strokeStyle = 'rgba(150,160,155,.22)';
      ink.lineWidth = 1;
      for (let i = 1; i < 5; i++) {
        ink.beginPath();
        ink.moveTo(px(x) + i * 7, py(z));
        ink.lineTo(px(x) + i * 7, py(z) + 17);
        ink.stroke();
      }
    }
    const detailTexture = new THREE.CanvasTexture(detailCanvas);
    detailTexture.colorSpace = THREE.SRGBColorSpace;
    detailTexture.anisotropy = 8;
    const detail = new THREE.Mesh(
      new THREE.PlaneGeometry(floorWidth, floorDepth),
      new THREE.MeshStandardMaterial({
        map: detailTexture, transparent: true, roughness: .9, metalness: .04,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
      }),
    );
    detail.rotation.x = -Math.PI / 2;
    detail.position.set(floorCenterX, .002, floorCenterZ);
    detail.receiveShadow = true;
    detail.userData.surface = 'ground';
    scene.add(detail);
    surfaces.push(detail);
  }

  // Bollards, barrels and cable spools give the working quay a human scale.
  {
    const barrelMat = solid('#4c5b58', .62, .34);
    const rustBarrel = solid('#6e4632', .78, .18);
    const ropeMat = solid('#7a6b4d', .92);
    function barrel(x, z, rusty = false) {
      const root = group(x, 0, z, Math.random() * 3);
      const body = mesh(tubeGeometry, rusty ? rustBarrel : barrelMat, 0, .43, 0, root);
      body.scale.set(.29, .86, .29);
      for (const y of [.10, .43, .76]) {
        const ring = mesh(tubeGeometry, hardware, 0, y, 0, root);
        ring.scale.set(.305, .026, .305);
      }
      block(root, 'metal');
    }
    for (const [x, z, rusty] of [[-11.8, -2.2, 1], [-10.9, -2.5, 0], [9.6, -21.8, 1], [12.4, -31.6, 0], [23.2, -8.6, 1], [-18.8, -36.4, 0]]) barrel(x, z, rusty);
    for (let i = 0; i < 12; i++) {
      const side = i < 6 ? -1 : 1;
      const x = side * (26.4 + (i % 6) * 2.1);
      const bollard = mesh(tubeGeometry, steel, x, .28, 11.6, scene);
      bollard.scale.set(.11, .56, .11);
      const cap = mesh(tubeGeometry, hardware, x, .57, 11.6, scene);
      cap.scale.set(.145, .05, .145);
      block(bollard, 'metal');
    }
    // Coiled mooring line beside the quay edge.
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.42 - i * .07, .028, 6, 22), ropeMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(-24.2, .03 + i * .015, 10.2);
      ring.castShadow = ring.receiveShadow = true;
      scene.add(ring);
    }
  }

  container(-8.65, 0, -5.15, Math.PI / 2, 10.4, rustRed, redFrame);
  container(-8.65, world.containerHeight, -5.15, Math.PI / 2, 10.4, paintedBlue, blueFrame);
  container(8.9, 0, -9.5, -Math.PI / 2, 10.6, paintedBlue, blueFrame);
  container(8.9, world.containerHeight, -9.5, -Math.PI / 2, 10.6, rustRed, redFrame);
  container(-13.4, 0, -18.2, 0, 9.5, paintedBlue, blueFrame);
  container(13.4, 0, -18.2, 0, 9.3, rustRed, redFrame);
  container(13.4, world.containerHeight, -18.2, 0, 9.3, paintedBlue, blueFrame);
  container(1.7, 0, 8.2, Math.PI, 9.3, rustRed, redFrame);
  const buildings = [];
  for (let i = 0; i < 12; i++) {
    const height = 2.5 + (i * 13 % 7) * 0.58;
    const side = i < 6 ? -1 : 1;
    const x = side * (18 + (i % 6) * 5.2);
    const backdrop = x > 27;
    const building = box(scene, blueFrame, backdrop ? 28 + (i-8)*4.45 : x, height / 2,
      backdrop ? -51 : -27 - (i % 4) * 1.6, 3.9, height, 2.9);
    buildings.push({x:building.position.x,z:building.position.z,height});
    building.castShadow = false;
    if (Math.abs(x) < 28) block(building,'concrete');
  }

  // The quay ends at visible dock fencing. The same rails define collision and shot occlusion.
  const { left, right, back, front } = dockBounds;
  const fenceMetal = solid('#48595e', .7, .35);
  const warning = solid('#ac8042', .71, .09);
  function fence(x, z, length, angle) {
    const run = group(x, 0, z, angle);
    box(run, materials.castConcrete, 0, .18, 0, length, .36, .27);
    for (const y of [.55, 1.03, world.fenceRail]) box(run, fenceMetal, 0, y, 0, length, .072, .10);
    const sections = Math.ceil(length / 3.3);
    for (let i = 0; i <= sections; i++) {
      const position = (i / sections - .5) * length;
      box(run, fenceMetal, position, .89, 0, .115, 1.65, .14);
      box(run, warning, position, 1.50, .085, .14, .13, .034);
    }
    const wires = [];
    // Crossed fence wires leave the harbor visible while making the barrier readable.
    for (let x = -length * .5; x + .57 < length * .5; x += .31) {
      wires.push(x, .34, 0, x + .57, 1.56, 0, x + .57, .34, 0, x, 1.56, 0);
    }
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
    const chain = new THREE.LineSegments(mesh, new THREE.LineBasicMaterial({ color: '#506167' }));
    run.add(chain);
    block(run, 'metal', { shots: false, projectiles: false });
  }
  fence(floorCenterX, back, right - left, 0);
  fence(floorCenterX, front, right - left, Math.PI);
  fence(left, (front + back) / 2, front - back, Math.PI / 2);
  fence(right, (front + back) / 2, front - back, -Math.PI / 2);

  // Leave a drive lane on each side and an open crossing into the rear loading yard.
  for (const [x, z, angle, length, cladding, frame] of [
    [-22, -9, Math.PI / 2, 8.8, paintedBlue, blueFrame],
    [-21, -25, 0, 7.9, rustRed, redFrame],
    [22, -19, -Math.PI / 2, 10.4, paintedBlue, blueFrame],
    [21, -30, Math.PI, 7.4, rustRed, redFrame],
    [-4, -32, 0, 7.6, paintedBlue, blueFrame],
    [6, -33, Math.PI, 6.3, rustRed, redFrame],
  ]) container(x, 0, z, angle, length, cladding, frame);
  for (const x of [-18, -14, 13, 17]) {
    box(scene, seamMaterial, x, -.010, -13, .019, .002, 45).castShadow = false;
    for (let z = -34; z < 11; z += 4) {
      box(scene, lineMaterial, x, -.007, z, .105, .002, 1.45).castShadow = false;
    }
  }

  // East inspection yard. The stair treads participate in movement and shot collision.
  const deckX = 31, deckZ = -12, deckHeight = 2.16, deckDepth = 10, deckWidth = 6;
  const platform = box(scene, materials.castConcrete, deckX, deckHeight / 2, deckZ, deckWidth, deckHeight, deckDepth);
  block(platform, 'concrete');
  box(scene, warning, deckX, deckHeight - .13, deckZ, deckWidth + .04, .13, deckDepth + .04);
  const stairCount = 12, treadDepth = .36, stairWidth = 2.9;
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 512; signCanvas.height = 128;
  const signInk = signCanvas.getContext('2d');
  signInk.fillStyle = '#1c3036';
  signInk.fillRect(0,0,512,128);
  signInk.fillStyle = '#e7ba67';
  signInk.fillRect(12,12,8,104);
  signInk.font = 'bold 48px sans-serif';
  signInk.fillText('东场 · 货物检验',42,62);
  signInk.font = '24px monospace';
  signInk.fillText('EAST YARD / INSPECTION',43,102);
  const signTexture = new THREE.CanvasTexture(signCanvas);
  signTexture.colorSpace = THREE.SRGBColorSpace;
  for (const side of [-1,1]) {
    const board = mesh(new THREE.PlaneGeometry(1.9,.475),
      new THREE.MeshBasicMaterial({map:signTexture}),deckX+2.29,deckHeight+.75,deckZ+side*(deckDepth/2+.015));
    board.rotation.y = side === 1 ? 0 : Math.PI;
    for (const dx of [-.86,.86]) box(scene,steel,deckX+2.29+dx,deckHeight+.36,board.position.z,.06,.72,.06);
  }
  for (const side of [-1,1]) {
    const edge = deckZ + side * deckDepth / 2;
    for (let i = 0; i < stairCount; i++) {
      const height = deckHeight * (stairCount - i - 1) / stairCount;
      const z = edge + side * treadDepth * (i + .5);
      if (height > 0) block(box(scene, steel, deckX, height/2,z,stairWidth,height,treadDepth));
      box(scene, warning, deckX, height-.008, z + side*.14, stairWidth, .025, .05);
    }
    for (const dx of [-1,1]) {
      const x = deckX + dx * stairWidth / 2;
      const run = stairCount * treadDepth;
      const rail = box(scene, galvanized, x, deckHeight / 2 + 1, edge + side*run/2, .07, .075, Math.hypot(deckHeight,run));
      rail.rotation.x = side * Math.atan2(deckHeight,run);
      for (const f of [.08,.45,.87]) {
        const height = deckHeight * (1 - f);
        block(box(scene, fenceMetal, x, height + .47, edge + side * run * f, .10,.96,.10));
      }
    }
  }
  for (const dx of [-1,1]) {
    const x = deckX + dx * (deckWidth/2-.12);
    for (const z of [-16.8,-14.5,-12,-9.5,-7.2]) box(scene, fenceMetal, x, deckHeight+.49,z,.10,.98,.10);
    for (const y of [.48,1.00]) block(box(scene, galvanized, x, deckHeight+y,deckZ,.09,.09,deckDepth));
  }
  for (const [x,z,angle,length,cladding,frame] of [
    [37,-5,Math.PI/2,7.6,paintedBlue,blueFrame],
    [37,-26,Math.PI,7.2,rustRed,redFrame],
    [26,-39,0,8.2,paintedBlue,blueFrame],
    [7,-43,0,8.2,rustRed,redFrame],
    [-17,-43,Math.PI,7.8,paintedBlue,blueFrame],
  ]) container(x,0,z,angle,length,cladding,frame);
  for (const [x,z] of [[38,-16],[25,-24],[15,-37],[-12,-40],[35,-32]]) {
    for (const dx of [-.60,.60]) {
      const cargo = group(x+dx,0,z,.12*dx);
      box(cargo,wood,0,.49,0,1.10,.98,.97);
      for (const corner of [-.41,.41]) box(cargo,steel,corner,.49,0,.06,.99,1.0);
      block(cargo,'wood');
    }
  }
  for (const x of [26.4,35.4]) for (let z=-44; z<9; z+=3.2) {
    box(scene,lineMaterial,x,-.007,z,.12,.002,1.38).castShadow = false;
  }

  // One instanced mesh for the distant gantry, including the trolley and its cables.
  const craneParts = [];
  function beam(a, b, width, depth = width) {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
    const delta = to.clone().sub(from);
    const scale = new THREE.Vector3(width, delta.length(), depth);
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    craneParts.push(new THREE.Matrix4().compose(from.lerp(to, 0.5), rotation, scale));
  }
  for (const z of [-1, 1]) {
    for (const x of [-4, 4]) {
      beam([x * 1.3, 0, z * 2], [x, 12.3, z], 0.54);
    }
    beam([-8, 12.3, z], [13, 12.3, z], 0.35);
    beam([-8, 13.8, z], [13, 13.8, z], 0.22);
    for (let i = 0; i < 14; i++) {
      const x = -8 + i * 1.5;
      beam([x, i % 2 ? 13.8 : 12.3, z], [x + 1.5, i % 2 ? 12.3 : 13.8, z], 0.12);
    }
    beam([-4, 12.3, z], [-2, 18, z], 0.28);
    beam([-2, 18, z], [10.5, 13.8, z], 0.10);
    beam([-2, 18, z], [-7.5, 13.8, z], 0.10);
    beam([6, 11.9, z * 0.5], [6, 6.4, z * 0.5], 0.045);
  }
  beam([5.6, 12, 0], [6.5, 12, 0], 0.74, 2.4);
  beam([4.8, 6.4, 0], [7.2, 6.4, 0], 0.25, 1.6);
  const gantry = new THREE.InstancedMesh(boxGeometry, solid('#4b4742', 0.79, 0.26), craneParts.length);
  craneParts.forEach((matrix, index) => gantry.setMatrixAt(index, matrix));
  gantry.position.set(-9.5, 0, -32);
  gantry.rotation.y = -0.23;
  gantry.castShadow = quality.name !== 'PERFORMANCE';
  scene.add(gantry);
  surfaces.push(gantry);
  gantry.updateMatrixWorld(true);
  const beamMatrix = new THREE.Matrix4();
  for (let i = 0; i < craneParts.length; i++) {
    const a = new THREE.Vector3(0, -.5, 0);
    const b = new THREE.Vector3(0, .5, 0);
    beamMatrix.multiplyMatrices(gantry.matrixWorld, craneParts[i]);
    a.applyMatrix4(beamMatrix);
    b.applyMatrix4(beamMatrix);
    if (Math.min(a.y, b.y) > 3) continue;
    const foot = a.y < b.y ? a : b;
    const tip = a.y < b.y ? b : a;
    for (let y = 0; y < tip.y - foot.y; y += 1.1) {
      const start = foot.clone().lerp(tip, y / (tip.y - foot.y));
      const end = foot.clone().lerp(tip, Math.min(1, (y + 1.1) / (tip.y - foot.y)));
      obstacles.push(new THREE.Box3().setFromPoints([start, end]).expandByScalar(.27));
    }
  }

  const localLights = [];
  const lampPositions = [];
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = 64;
  const glowCtx = glowCanvas.getContext('2d');
  const glowPaint = glowCtx.createRadialGradient(32, 32, 1, 32, 32, 32);
  glowPaint.addColorStop(0, '#fff3d6');
  glowPaint.addColorStop(.22, '#ffc276cc');
  glowPaint.addColorStop(1, '#ff9a4500');
  glowCtx.fillStyle = glowPaint;
  glowCtx.fillRect(0, 0, 64, 64);
  const glowTexture = new THREE.CanvasTexture(glowCanvas);
  glowTexture.colorSpace = THREE.SRGBColorSpace;
  const coneGeometry = new THREE.CylinderGeometry(.055, 2.4, 1, 12, 1, true);
  function lamp(x, z, height, reachX, reachZ, power, castsShadow) {
    const pole = tube(scene, galvanized, x, height / 2, z, 0.086, height);
    block(pole);
    box(scene, galvanized, x, height - 0.1, z + 0.52, 0.12, 0.12, 1.24);
    box(scene, steel, x, height - 0.14, z + 1.14, 0.51, 0.19, 0.79);
    // Vivid pushes the practicals hotter and more orange: the warm/cool split against the
    // blue night is what reads as "modern warfare" rather than "grey dock".
    const emitter = new THREE.MeshStandardMaterial({
      color: vivid ? 0xffd7a3 : 0xffdb9b,
      emissive: vivid ? 0xff8f38 : 0xffa35c,
      emissiveIntensity: vivid ? 5.2 : 3.7,
    });
    emitter.userData.bloom = true;
    const lens = box(scene, emitter, x, height - 0.245, z + 1.14, 0.39, 0.022, 0.66);
    lens.castShadow = false;
    const light = new THREE.SpotLight(vivid ? 0xff9a45 : 0xffb45d, quality.lighting ? power : 0, 21, 0.83, 0.72);
    light.position.set(x, height - 0.30, z + 1.14);
    light.target.position.set(reachX, 0, reachZ);
    light.castShadow = quality.lighting && castsShadow && quality.name !== 'PERFORMANCE';
    if (light.castShadow) {
      light.shadow.autoUpdate = false;
      light.shadow.needsUpdate = true;
      light.shadow.mapSize.setScalar(quality.shadow);
      light.shadow.camera.near = 0.45;
      light.shadow.camera.far = 24;
      light.shadow.normalBias = 0.015;
      light.shadow.bias = -0.00016;
      light.shadow.radius = 2.3;
    }
    scene.add(light, light.target);
    lampPositions.push({ x, z, reachX, reachZ, power });
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture, color: vivid ? 0xff9a45 : 0xffb45d, transparent: true,
      opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    glow.position.set(x, height - .30, z + 1.14);
    glow.scale.set(2.5, 2.5, 1);
    scene.add(glow);
    const cone = new THREE.Mesh(coneGeometry, new THREE.MeshBasicMaterial({
      color: vivid ? 0xff8f38 : 0xffb45d, transparent: true, opacity: 0,
      depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    }));
    cone.position.set(x, height / 2, z + .55);
    cone.scale.y = height;
    cone.renderOrder = 2;
    scene.add(cone);
    localLights.push({ light, power, emitter, glow, cone });
  }

  lamp(-5.45, -5.6, 5.6, -1.7, -3.5, 125, true);
  lamp(5.95, -13.35, 6.4, 1.2, -9.9, 165, false);
  lamp(-7.9, -20, 6.5, -3, -14, 220, false);
  lamp(-19.3, -25.6, 5.9, -13.1, -28.4, 190, false);
  lamp(18.2, -20.2, 6.2, 13.2, -16.5, 200, false);
  lamp(34.8,-13,7.2,30,-11,180,false);
  lamp(27,-35,6.1,33,-39,155,false);
  // Fake the warm bounce under every practical with one instanced additive
  // decal. It adds no lights, shadows or per-frame work; it lifts the deck and
  // the silhouettes standing on it without changing the lighting topology.
  const poolGeometry = new THREE.PlaneGeometry(1, 1);
  const poolMaterial = new THREE.MeshBasicMaterial({
    map: glowTexture, color: vivid ? 0xff9a45 : 0xffb45d, transparent: true,
    opacity: quality.name === 'PERFORMANCE' ? .11 : .16,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: true, side: THREE.DoubleSide,
  });
  const lightPools = new THREE.InstancedMesh(poolGeometry, poolMaterial, lampPositions.length);
  const poolMatrix = new THREE.Matrix4(), poolScale = new THREE.Vector3();
  const poolPosition = new THREE.Vector3(), poolQuaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  lampPositions.forEach(({ reachX, reachZ, power }, index) => {
    const size = 7 + Math.min(4.2, power / 52);
    poolPosition.set(reachX, .014, reachZ);
    poolScale.set(size, size, 1);
    poolMatrix.compose(poolPosition, poolQuaternion, poolScale);
    lightPools.setMatrixAt(index, poolMatrix);
  });
  lightPools.instanceMatrix.needsUpdate = true;
  lightPools.computeBoundingSphere();
  lightPools.renderOrder = 1;
  // The player camera enables this layer; the puddle mirror does not, so the
  // decal is not repeated in the reflection pass.
  lightPools.layers.set(directViewLayer);
  scene.add(lightPools);
  const bouncedLight = new THREE.PointLight(0x8ab9f1, quality.lighting ? 9 : 0, 11);
  bouncedLight.position.set(2.2, 2.8, -1.6);
  scene.add(bouncedLight);

  function pallet(x, z, angle) {
    const root = group(x, 0, z, angle);
    for (const px of [-0.55, 0, 0.55]) {
      box(root, wood, px, 0.11, 0, 0.12, 0.12, 0.97);
      box(root, wood, px, 0.027, 0, 0.15, 0.039, 0.99);
    }
    for (let i = 0; i < 6; i++) {
      const pz = -0.43 + i * 0.172;
      box(root, wood, 0, 0.193, pz, 1.33, 0.052, 0.14);
      for (const px of [-0.55, 0, 0.55]) {
        tube(root, hardware, px, 0.222, pz, 0.009, 0.005);
      }
    }
    block(root,'wood');
  }
  pallet(-4.35, -4.25, -0.14);
  pallet(-6.7, -11.8, 0.10);

  const rail = group(4.85, 0, -4.5, -0.16);
  for (const x of [-1.09, 1.09]) {
    box(rail, galvanized, x, 0.027, 0, 0.22, 0.054, 0.28);
    box(rail, galvanized, x, 0.44, 0, 0.105, 0.83, 0.108);
    for (const z of [-0.093, 0.093]) tube(rail, hardware, x, 0.063, z, 0.023, 0.024);
  }
  for (const y of [0.44, 0.83]) box(rail, galvanized, 0, y, 0, 2.37, 0.10, 0.11);
  box(rail, rubber, 0, 0.48, 0.114, 0.88, 0.21, 0.17);
  for (let i = -3; i <= 3; i++) box(rail, rubber, i * 0.106, 0.49, 0.216, 0.054, 0.148, 0.041);
  block(rail);

  const tire = mesh(new THREE.TorusGeometry(0.36, 0.109, 14, 42), rubber, 6.35, 0.103, -3.9);
  tire.rotation.x = Math.PI / 2;
  block(tire,'soft');

  const sign = group(3.55, 0, -5.72, -0.08);
  box(sign, galvanized, 0, 0.61, -0.09, 0.115, 1.23, 0.13);
  box(sign, steel, 0, 0.037, -0.09, 0.58, 0.074, 0.44);
  box(sign, steel, 0, 1.18, 0, 0.90, 0.49, 0.048);
  box(sign, plaque, 0, 1.18, 0.032, 0.864, 0.454, 0.028);
  for (const x of [-0.396, 0.396]) {
    for (const y of [0.987, 1.373]) {
      const screw = tube(sign, hardware, x, y, 0.055, 0.016, 0.014);
      screw.rotation.x = Math.PI / 2;
    }
  }
  block(sign);
  const amber = solid('#ce632c', .65);
  const stripe = solid('#dad2ad', .56);
  for (const [x,z] of [[4,-4.8],[-4.8,-7.1],[6.2,-9.1]]) {
    const cone = group(x,0,z);
    box(cone,rubber,0,.03,0,.43,.06,.43);
    mesh(new THREE.ConeGeometry(.19,.65,20),amber,0,.36,0,cone);
    mesh(new THREE.CylinderGeometry(.072,.10,.09,20),stripe,0,.38,0,cone);
    block(cone);
  }
  for (const x of [-7.15,7.35]) {
    box(scene,rubber,x,-.005,-3.5,.24,.018,10.4);
    for (let i=0;i<72;i++) box(scene,galvanized,x,.008,1.6-i*.145,.23,.015,.053);
  }
  const cable = new THREE.CatmullRomCurve3([[-6,.04,1],[-6.7,.06,-1],[-6.2,.04,-3],[-5.8,.04,-4.7],[-5.45,.11,-5.6]].map(p=>new THREE.Vector3(...p)));
  mesh(new THREE.TubeGeometry(cable,48,.022,7,false),rubber,0,0,0);
  const cyan = new THREE.MeshStandardMaterial({color:0xbdeefa,emissive:0x58bcdb,emissiveIntensity:3.8});
  cyan.userData.bloom = true;
  for (let i=0;i<4;i++) {
    const bay=group(-14+i*4.3,0,-23.5);
    box(bay,materials.wall,0,1.38,0,4.25,2.76,.7);
    box(bay,blueFrame,0,2.82,0,4.3,.14,.94);
    box(bay,galvanized,0,1.45,.37,2.75,1.64,.10);
    // Shutter ribs are baked into the shared facade atlas.
    box(bay,cyan,0,2.47,.45,1.64,.046,.09);
    block(bay);
  }
  for(const [x,z] of [[-5.5,-8], [6.4,-14], [-17.1,-27.5], [19.1,-12.5], [10.2,-27.9]]) {
    const crate=group(x,0,z,.13*x);
    box(crate,wood,0,world.crateHeight/2,0,1.15,world.crateHeight,.86);
    for(const dx of [-.46,.46]) box(crate,galvanized,dx,.44,0,.045,.89,.88);
    block(crate,'wood');
  }
  const serviceLight = new THREE.PointLight(0x73cce5,quality.lighting ? 19 : 0,15);
  serviceLight.position.set(-4,2.6,-20.8);
  scene.add(serviceLight);
  for (const [x, z, width, depth] of [[-17.2, -13.8, 3.7, 4.7], [18.6, 4.0, 5.2, 3.7]]) {
    const hut = group(x, 0, z);
    box(hut, materials.wall, 0, 1.33, 0, width, 2.66, depth);
    box(hut, blueFrame, 0, 2.72, 0, width + .32, .17, depth + .34);
    box(hut, galvanized, -width * .24, world.doorHeight/2, depth / 2 + .027, .91, world.doorHeight, .075);
    box(hut, steel, width * .19, 1.64, depth / 2 + .057, width * .48, .78, .105);
    for (const offset of [-.45, -.15, .15, .45]) {
      box(hut, hardware, width * (.19 + offset * .48), 1.64, depth / 2 + .125, .026, .73, .03);
    }
    box(hut, cyan, -width * .24, 2.25, depth / 2 + .052, .51, .057, .072);
    block(hut,'concrete');
  }
  for (const [x, z, scale] of [[-14.5, -31.8, 1], [17.5, -8.2, .8], [8.3, -29.2, .95]]) {
    const freight = group(x, 0, z);
    const width = 1.25 * scale;
    box(freight, wood, 0, .15, 0, width + .12, .22, 1.30);
    box(freight, wood, 0, .86, 0, width, 1.32, 1.18);
    for (const y of [.43, 1.3]) box(freight, galvanized, 0, y, 0, width + .05, .075, 1.22);
    box(freight, plaque, 0, 1, .60, width * .61, .29, .025);
    block(freight,'wood');
  }
  for (const [x, z] of [[12.4, -14.2], [15.3, 6.5], [-21.4, -28.8]]) {
    for (const offset of [-.7, .7]) {
      const post = tube(scene, stripe, x + offset, .39, z, .085, .78);
      box(scene, amber, x + offset, .59, z, .18, .19, .18);
      block(post);
    }
  }

  const forklift = group(14.5, 0, 6.65, -.07);
  const safetyYellow = solid('#a47e31', .7, .22);
  const glass = solid('#495b5d', .2, .38);
  box(forklift, safetyYellow, 0, .63, -.28, 1.19, .55, 1.52);
  box(forklift, steel, 0, 1.01, -.40, .98, .11, .91);
  box(forklift, rubber, 0, 1.14, -.51, .43, .24, .47);
  box(forklift, glass, 0, 1.49, .19, .72, .64, .025);
  for (const sign of [-1, 1]) {
    for (const z of [-.91, .36]) {
      const wheel = tube(forklift, rubber, sign * .57, .34, z, z > 0 ? .36 : .30, .24);
      wheel.rotation.z = Math.PI / 2;
      const hub = tube(forklift, hardware, sign * .70, .34, z, .153, .043);
      hub.rotation.z = Math.PI / 2;
    }
    for (const z of [-.77, .20]) box(forklift, steel, sign * .49, 1.54, z, .069, 1.07, .071);
    box(forklift, galvanized, sign * .27, 1.13, .66, .093, 1.95, .123);
    box(forklift, steel, sign * .25, .13, 1.11, .107, .092, .97);
  }
  box(forklift, safetyYellow, 0, 2.04, -.30, 1.11, .075, 1.12);
  box(forklift, steel, 0, .39, .72, .71, .36, .14);
  block(forklift);

  dressDock({renderer, scene, box, tube, group, block, materials, steel, blueFrame, hardware, rubber, warning, buildings});

  // Collision bounds are captured before batching scene meshes.
  scene.updateMatrixWorld(true);
  const batches = new Map();
  for (const item of surfaces) {
    if (item.geometry !== boxGeometry && item.geometry !== tubeGeometry || item.isInstancedMesh) continue;
    const key = [item.geometry.id,item.material.id,item.castShadow,item.userData.surface].join('/');
    if (!batches.has(key)) batches.set(key,[]);
    batches.get(key).push(item);
  }
  for (const items of batches.values()) {
    if(items.length < 3) continue;
    const first = items[0], batch = new THREE.InstancedMesh(first.geometry,first.material,items.length);
    batch.castShadow = first.castShadow;
    batch.receiveShadow = true;
    batch.userData.surface = first.userData.surface;
    items.forEach((item,i) => {
      batch.setMatrixAt(i,item.matrixWorld);
      item.removeFromParent();
      surfaces.splice(surfaces.indexOf(item),1);
    });
    batch.computeBoundingSphere();
    scene.add(batch);
    surfaces.push(batch);
  }
  floor.aoMap = groundOcclusion(obstacles);
  floor.aoMap.channel = 2;

  // Only prepare the environment chosen in the launcher.
  // Night is intentionally blue, but the deck and the soldiers on it need to
  // stay readable. Raise the two existing fill sources and the baked
  // environment instead of adding real-time lights; the shader light count and
  // shadow topology stay unchanged.
  scene.environmentIntensity = isDay ? .67 : .80;
  scene.fog.color.set(isDay ? '#9aafbc' : '#2b3947');
  scene.fog.density = quality.storm ? (isDay ? .0095 : .0132)
    : isDay ? (quality.atmosphere ? .008 : .0031) : (quality.atmosphere ? .0092 : .0052);
  if (quality.storm) scene.fog.color.set(isDay ? '#6e7d84' : '#1e2a34');
  fill.color.set(isDay ? 0xc2e1ff : 0xb4d5ff);
  fill.groundColor.set(isDay ? 0xa89a83 : 0x6a5848);
  fill.intensity = isDay ? .85 : .68;
  moonlight.color.set(isDay ? 0xffedd3 : 0xaecfff);
  moonlight.intensity = isDay ? 2.78 : 1.06;
  moonlight.position.set(...(isDay ? [-32, 30, -18] : [-8, 11, -12]));
  for (const { light, power, emitter, glow, cone } of localLights) {
    light.intensity = quality.lighting ? power * (isDay ? .02 : 1.12) : 0;
    emitter.emissiveIntensity = isDay ? .12 : 3.7;
    glow.material.opacity = isDay || !quality.lighting ? 0 : .52;
    cone.visible = false;
    light.shadow.needsUpdate = true;
  }
  cyan.emissiveIntensity = isDay ? .44 : 3.8;
  serviceLight.intensity = quality.lighting && !isDay ? 23 : 0;
  lightPools.visible = !isDay && quality.lighting;
  renderer.shadowMap.needsUpdate = true;
  await letBrowserPaint();
  const pmrem = new THREE.PMREMGenerator(renderer);
  let environment;
  if (isDay) {
    environment = pmrem.fromEquirectangular(panorama);
  } else {
    const probeTarget = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
    const probe = new THREE.CubeCamera(0.1, 65, probeTarget);
    probe.position.set(0.8, 2.4, -6.5);
    probe.updateMatrixWorld(true);
    renderer.shadowMap.needsUpdate = true;
    probe.update(renderer, scene);
    environment = pmrem.fromCubemap(probeTarget.texture);
    probeTarget.dispose();
  }
  scene.environment = environment.texture;
  pmrem.dispose();

  const rainTime = { value: 0 };
  const rainGeometry=new THREE.BufferGeometry();
  const rainPositions=[];
  const rainEnds=[];
  for(let i=0;i<4600;i++){
    const x=(Math.random()-.5)*58,y=Math.random()*10,z=Math.random()*54-40;
    rainPositions.push(x,y,z,x,y,z);
    rainEnds.push(0,.12+Math.random()*.19);
  }
  rainGeometry.setAttribute('position',new THREE.Float32BufferAttribute(rainPositions,3));
  rainGeometry.setAttribute('dropEnd',new THREE.Float32BufferAttribute(rainEnds,1));
  const stormUniform={value:quality.storm?1:0};
  const rain=new THREE.LineSegments(rainGeometry,new THREE.ShaderMaterial({
    uniforms:{rainTime, daylight, storm:stormUniform},
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute float dropEnd;
      uniform float rainTime, daylight, storm;
      varying float opacity;
      void main(){
        float speed=9.5+fract(position.x*17.41)*4.5;
        vec3 p=position;
        p.y=mod(p.y-rainTime*speed,10.0);
        p.x+=p.y*0.14;
        p+=vec3(0.14,1.0,0.04)*dropEnd;
        vec4 eye=modelViewMatrix*vec4(p,1.0);
        float viewDistance=-eye.z;
        float lamp=exp(-length((p.xz-vec2(-5.45,-4.46))*0.34))
          +exp(-length((p.xz-vec2(5.95,-12.21))*0.32))
          +exp(-length((p.xz-vec2(-15.5,-27.0))*0.24))
          +exp(-length((p.xz-vec2(15.0,-18.0))*0.24));
        opacity=smoothstep(1.5,4.5,viewDistance)*(1.0-smoothstep(10.0,27.0,viewDistance));
        opacity*=smoothstep(0.0,0.6,p.y)*(1.0-smoothstep(7.0,10.0,p.y))*(0.035+0.19*lamp);
        opacity*= (dropEnd>0.0?0.11:1.0) * mix(1.0,.30,daylight) * mix(1.0,2.3,storm);
        gl_Position=projectionMatrix*eye;
      }
    `,
    fragmentShader:`
      varying float opacity;
      void main(){
        gl_FragColor=vec4(0.54,0.65,0.76,opacity);
        #include <colorspace_fragment>
      }
    `,
  }));
  rain.frustumCulled=false;
  rain.layers.set(1);scene.add(rain);
  // Dock transforms are immutable; waves/rain animate in shaders. Only freeze
  // nodes owned by this builder, never actors loaded concurrently into the scene.
  scene.updateMatrixWorld(true);
  scene.traverse(node => {
    if (existingNodes.has(node) || node === scene) return;
    node.updateMatrix();
    node.matrixAutoUpdate = false;
    node.matrixWorldAutoUpdate = false;
  });
  return { ground, obstacles, lamps: lampPositions, concrete: materials.castConcrete, targetMaterial: steel, rainTime, updateHarbor,
    disposeEnvironment() { environment.dispose(); } };
}
