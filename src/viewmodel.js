import {createP9} from './riposte/p9.js';
import {gripShape,gripSdf} from './riposte/grip.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as THREE from 'three';
import { createGlove, createSleeve, sleeveMaterial, surfaceGrain } from './hand-rig.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm } from './dock-materials.js';

function wornFinish(cloth, colorSpace = THREE.SRGBColorSpace) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(256, 256);
  let seed = 1729;
  function noise() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const pattern = cloth ? ((x + (y >> 1)) % 4 === 0 ? 35 : 0) : 9 * Math.sin(y * 1.5);
      const v = 178 + pattern + noise() * 43 + 10 * Math.sin(x * 0.08 + Math.sin(y * 0.043));
      const i = (y * 256 + x) * 4;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = v;
      pixels.data[i + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  if (!cloth) {
    ctx.lineWidth = 0.55;
    for (let i = 0; i < 46; i++) {
      const x = noise() * 256, y = noise() * 256;
      ctx.strokeStyle = i % 3 ? '#fff3' : '#25262930';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 2 + noise() * 19, y + noise() * 4 - 2);
      ctx.stroke();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = colorSpace;
  map.anisotropy = 4;
  return map;
}

function proceduralNormal() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const offset = (y * 256 + x) * 4;
      pixels.data[offset] = 128 + 10 * Math.sin(y * 0.72 + Math.sin(x * 0.09));
      pixels.data[offset + 1] = 128 + 8 * Math.sin(x * 0.65 + y * 0.11);
      pixels.data[offset + 2] = 250;
      pixels.data[offset + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return new THREE.CanvasTexture(canvas);
}

function woodFinish() {
  const canvas = document.createElement('canvas');
  const size = 512;
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  const image = context.createImageData(size, size);
  const pores = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const wave = fbm(x / 210, y / 75);
      const line = y + wave*36 + 5*Math.sin(x/119 + y/83);
      const vessels = fbm(x/30, line*.86);
      const pore = THREE.MathUtils.smoothstep(vessels,.56,.78);
      const grain = 62*(fbm(x/180,line/8)-.5) - 19*pore
        + 11*Math.sin(line*.26) + 17*(wave-.5);
      const i = y*size+x;
      image.data.set([144+grain,87+grain*.78,50+grain*.56,255],i*4);
      pores[i] = 154 + 66*pore + 19*wave;
    }
  }
  context.putImageData(image, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = roughCanvas.height = size;
  for (let i=0; i<pores.length; i++) image.data.fill(pores[i], i*4, i*4+3);
  roughCanvas.getContext('2d').putImageData(image,0,0);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = 8;
  return new THREE.MeshPhysicalMaterial({map, color:0xb6a189, roughness:.87, roughnessMap,
    bumpMap:roughnessMap, bumpScale:-.00012, clearcoat:.19, clearcoatRoughness:.46});
}

// Cross sections along the length of the stock, from its narrow neck to the heel.
function stockGeometry() {
  const rings = [
    [0.14, -0.026, 0.037, 0.041], [0.175, -0.028, 0.039, 0.041],
    [0.218, -0.044, 0.033, 0.038], [0.28, -0.052, 0.038, 0.051],
    [0.415, -0.064, 0.044, 0.072], [0.426, -0.064, 0.043, 0.071],
  ];
  const vertices = [], uvs = [], indices = [];
  const sides = 40;
  for (const [z, y, w, h] of rings) {
    for (let i = 0; i <= sides; i++) {
      const angle = i * 2 * Math.PI / sides;
      const xRadius = Math.cos(angle), yRadius = Math.sin(angle);
      vertices.push(w * Math.sign(xRadius) * Math.sqrt(Math.abs(xRadius)),
        y + h * Math.sign(yRadius) * Math.sqrt(Math.abs(yRadius)), z);
      uvs.push((z - 0.14) * 3, i / sides);
    }
  }
  for (let ring = 0; ring < rings.length - 1; ring++) {
    for (let i = 0; i < sides; i++) {
      const a = ring * (sides + 1) + i, b = a + sides + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const primaryModels = new Map();
// The source batches the AWM bolt knob and linkage into two receiver materials.
function separateSniperBolt(source) {
  const bolt = new THREE.Group();
  bolt.name = 'moving-bolt';
  bolt.position.set(.022,.048,.070);
  for (const mesh of source.getObjectByName('body').children) {
    const {geometry} = mesh;
    const vertices = geometry.getAttribute('position'), index = geometry.index;
    const count = index?.count ?? vertices.count;
    const fixed = [], moving = [];
    for (let i=0; i<count; i+=3) {
      const triangle = index ? [index.getX(i),index.getX(i+1),index.getX(i+2)] : [i,i+1,i+2];
      const onBolt = triangle.every(v => vertices.getX(v) >= .02005 &&
        vertices.getY(v) >= .0209 && vertices.getY(v) <= .0622 &&
        vertices.getZ(v) >= .0579 && vertices.getZ(v) <= .0821);
      (onBolt ? moving : fixed).push(...triangle);
    }
    if (!moving.length) continue;
    const movingGeometry = new THREE.BufferGeometry();
    for (const [name,attribute] of Object.entries(geometry.attributes)) movingGeometry.setAttribute(name,attribute);
    movingGeometry.setIndex(moving);
    geometry.setIndex(fixed);
    const part = new THREE.Mesh(movingGeometry,mesh.material);
    part.position.copy(bolt.position).negate();
    bolt.add(part);
  }
  source.add(bolt);
}

function applyImportedFinishes(asset, id) {
  const source = asset.scene.getObjectByName('weapon');
  const finished = new Set();
  const metal = wornFinish(false, THREE.NoColorSpace);
  source.traverse(part => {
    if (!part.isMesh || !part.geometry.hasAttribute('uv')) return;
    for (const material of [part.material].flat()) {
      if (!material.isMeshStandardMaterial || material.transparent || material.roughness < .20 || finished.has(material)) continue;
      finished.add(material);
      const coated = material.metalness >= .3;
      material.bumpMap = coated ? metal : surfaceGrain();
      material.bumpScale = coated ? .00014 : .00026;
      material.roughnessMap = material.bumpMap;
      if (!coated) material.roughness = Math.max(.80,material.roughness);
    }
  });
  if (id === 'l96') separateSniperBolt(source);
  return source;
}
async function getPrimaryModel(id) {
  if (id !== 'm4a1' && id !== 'l96') return null;
  if (!primaryModels.has(id)) {
    primaryModels.set(id, new GLTFLoader().loadAsync('./weapons/' + id + '.glb')
      .then(asset => applyImportedFinishes(asset,id)));
  }
  return primaryModels.get(id);
}

export async function createViewmodel(primary = 'carbine', allPrimaries = false) {
  const imported = new Map();
  await Promise.all((allPrimaries ? ['m4a1', 'l96'] : [primary]).map(async id => {
    const source = await getPrimaryModel(id);
    if (source) imported.set(id, {source, parts: [], offset: new THREE.Vector3()});
  }));
  imported.set('pistol',{source:createP9(),parts:[],offset:new THREE.Vector3()});
  const left = createGlove('left');
  const right = createGlove('right');
  const model = new THREE.Group();
  const parts = new Map();
  const coating = wornFinish(false);
  const wear = wornFinish(false, THREE.NoColorSpace);
  const normal = proceduralNormal();
  for (const texture of [coating, normal, wear]) texture.anisotropy = 4;
  const alloy = new THREE.MeshPhysicalMaterial({
    color: '#545c62', map: coating, roughnessMap: wear, roughness: .73, metalness: .82,
    normalMap: normal, normalScale: new THREE.Vector2(.17, .17), vertexColors: true,
    clearcoat: .12, clearcoatRoughness: .46,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: '#444947', map: coating, roughness: .78, roughnessMap: wear, metalness: .48,
    normalMap: normal, normalScale: new THREE.Vector2(.12, .12), vertexColors: true,
  });
  const contact = new THREE.MeshStandardMaterial({ color: '#707981', roughness: 0.33, metalness: 0.76 });
  const polymer = new THREE.MeshStandardMaterial({
    color: '#444337', roughness: .89, roughnessMap: surfaceGrain(),
    bumpMap: surfaceGrain(), bumpScale: .00020,
  });
  const rubber = new THREE.MeshStandardMaterial({ color: '#232526', roughness: .92,
    bumpMap: surfaceGrain(), bumpScale: .00028 });
  const fabric = await sleeveMaterial();
  const wood = woodFinish();

  function part(surface, geometry, x, y, z) {
    if (surface.vertexColors) {
      const normals = geometry.attributes.normal;
      const positions = geometry.attributes.position;
      const colors = new Float32Array(normals.count * 3).fill(1);
      if (geometry instanceof RoundedBoxGeometry) {
        for (let i = 0; i < normals.count; i++) {
          const bevel = 1 - Math.max(Math.abs(normals.getX(i)), Math.abs(normals.getY(i)), Math.abs(normals.getZ(i)));
          const patch = fbm((positions.getZ(i) + z) * 64, (positions.getX(i) + x + positions.getY(i) + y) * 90);
          const polish = bevel * 6 * patch;
          colors.set([1 + polish, 1 + polish * .94, 1 + polish * .85], i * 3);
        }
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    const mesh = new THREE.Mesh(geometry, surface);
    mesh.position.set(x, y, z);
    if (!parts.has(surface)) parts.set(surface, []);
    parts.get(surface).push(mesh);
    return mesh;
  }

  function shell(surface, x, y, z, width, height, depth, radius = 0.012) {
    return part(surface, new RoundedBoxGeometry(width, height, depth, 2, radius), x, y, z);
  }

  const classicStock = new THREE.Mesh(stockGeometry(), wood);
  const sandStock = new THREE.Group();
  shell(alloy,0,-.005,.254,.051,.046,.195,.015);
  shell(polymer,0,-.018,.341,.079,.069,.16,.014);
  shell(polymer,0,-.073,.397,.083,.123,.052,.012);
  shell(polymer,0,-.079,.325,.056,.035,.166,.009).rotation.x=.28;
  flushParts(sandStock);
  model.add(classicStock, sandStock);

  shell(dark, 0, -0.015, 0.012, 0.106, 0.091, 0.32);
  shell(alloy, 0, 0.045, 0.004, 0.101, 0.065, 0.295, 0.028);
  shell(polymer, 0, -0.018, -0.281, 0.086, 0.076, 0.222, 0.024);
  shell(polymer, 0, 0.055, -0.292, 0.078, 0.045, 0.19, 0.019);
  shell(dark, 0, 0.007, -0.395, 0.085, 0.093, 0.027);

  shell(rubber, 0, -0.064, 0.346, 0.088, 0.144, 0.018, 0.013);
  shell(polymer, 0, -0.114, 0.073, 0.052, 0.126, 0.062, 0.018).rotation.x = -0.24;

  const frontTube = part(alloy, new THREE.CylinderGeometry(0.017, 0.017, 0.26, 16), 0, 0.026, -0.505);
  frontTube.rotation.x = Math.PI / 2;
  part(contact,new THREE.TorusGeometry(.0175,.003,8,24),0,.026,-.614);
  for(let i=0;i<6;i++) {
    const a=i*Math.PI/3;
    const lug=shell(dark,.016*Math.sin(a),.026+.016*Math.cos(a),-.623,.009,.009,.027,.002);
    lug.rotation.z=-a;
  }
  shell(dark, 0, 0.065, -0.556, 0.051, 0.087, 0.032);
  for (const side of [-1, 1]) {
    shell(alloy, side * 0.022, 0.111, -0.556, 0.012, 0.044, 0.031, 0.005);
  }
  shell(alloy, 0, 0.092, -0.115, 0.052, 0.023, 0.061, 0.008);
  for (const side of [-1, 1]) {
    shell(dark, side * 0.019, 0.107, -0.098, 0.013, 0.020, 0.018, 0.003);
    for (const z of [-0.112, -0.079, 0.103]) {
      const rivet = part(contact, new THREE.CylinderGeometry(0.006, 0.006, 0.006, 10),
        side * 0.053, -0.012, z);
      rivet.rotation.z = Math.PI / 2;
    }
    for (let i = 0; i < 3; i++) {
      shell(dark, side * 0.038, 0.012, -0.22 - i * 0.054, 0.008, 0.011, 0.032, 0.004);
    }
  }
  shell(alloy, 0, 0.079, 0.106, 0.041, 0.012, 0.056, 0.004);
  // Rolled shoulders and the folded lip give the receiver cover a layered silhouette.
  for (const side of [-1, 1]) {
    shell(alloy,side*.042,.062,.004,.006,.006,.246,.0027);
    shell(dark,side*.050,.026,.004,.004,.005,.256,.0018);
  }
  for (const z of [0.026, 0.050, 0.074]) {
    shell(alloy, 0, 0.051, z, 0.102, 0.058, 0.005, 0.002);
  }
  shell(alloy, -0.054, 0.002, -0.007, 0.006, 0.014, 0.072, 0.003);
  shell(dark, 0, -0.088, 0.002, 0.017, 0.012, 0.085, 0.005);
  shell(dark, 0, -0.069, -0.037, 0.017, 0.045, 0.012, 0.005);
  right.root.position.copy(right.wrist).applyAxisAngle(new THREE.Vector3(1, 0, 0), -.36)
    .add(new THREE.Vector3(0, -.034, .012));
  right.root.rotation.x = -.36;

  const sightCenter = new THREE.Vector3(0, 0.158, -0.012);
  shell(dark, 0, 0.099, -0.026, 0.073, 0.041, 0.095, 0.007);
  // Rounded rectangular sight with a continuous recessed opening.
  function aperture(path, w, h, r) {
    path.moveTo(-w+r,-h);
    path.lineTo(w-r,-h); path.quadraticCurveTo(w,-h,w,-h+r);
    path.lineTo(w,h-r); path.quadraticCurveTo(w,h,w-r,h);
    path.lineTo(-w+r,h); path.quadraticCurveTo(-w,h,-w,h-r);
    path.lineTo(-w,-h+r); path.quadraticCurveTo(-w,-h,-w+r,-h);
    return path;
  }
  const surround = aperture(new THREE.Shape(), .045,.040,.012);
  surround.holes.push(aperture(new THREE.Path(), .036,.032,.008));
  const opticDepth = .060;
  const windowFrame = new THREE.ExtrudeGeometry(surround, {
    depth: opticDepth, bevelSize:.0015, bevelThickness:.0015, bevelSegments:3, curveSegments:10,
  });
  part(alloy, windowFrame, 0,sightCenter.y,sightCenter.z-opticDepth/2);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(.071,.063),
    new THREE.MeshPhysicalMaterial({
      color: 0x649e9c, metalness: 0.24, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.12,
      transparent: true, opacity: 0.16, depthWrite: false,
    }));
  glass.position.copy(sightCenter);
  glass.position.z -= 0.012;
  model.add(glass);
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0017, 20),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff4932).multiplyScalar(3.2) }));
  dot.position.copy(sightCenter);
  model.add(dot);
  // Continuous outer casings support the raised surface detail.
  shell(dark,0,.023,-.27,.074,.048,.244,.012);
  shell(alloy,0,.016,-.164,.086,.066,.046,.01);
  shell(dark,0,.079,-.034,.064,.021,.101,.004);
  for(const side of [-1,1]){
    shell(dark,side*.029,.119,-.034,.017,.037,.065,.005);
    for(let i=0;i<6;i++){
      shell(alloy,side*.038,.025,-.196-i*.033,.008,.018,.013,.003).rotation.x=.23;
    }
  }
  // Cosmetic relief and surface markings, baked into material batches.
  const inset=new THREE.MeshStandardMaterial({color:0x161b1b,roughness:.67});
  const edge=new THREE.MeshStandardMaterial({color:0x717875,roughness:.51,metalness:.74});
  // The rear cover is the closest painted metal face in the hip view.
  shell(inset,0,-.015,.172,.098,.081,.005,.006);
  shell(alloy,0,-.015,.174,.092,.076,.004,.005);
  for (const side of [-1,1]) {
    for (const y of [-.038,.009]) {
      const x = side*.036;
      part(dark,new THREE.CylinderGeometry(.0055,.0055,.002,24),
        x,y,.177).rotation.x = Math.PI/2;
      part(inset,new THREE.CylinderGeometry(.0028,.0028,.001,6),
        x,y,.1784).rotation.x = Math.PI/2;
    }
    shell(dark,side*.048,.011,.119,.009,.013,.071,.003);
  }
  for(const side of [-1,1]){
    for(let i=0;i<8;i++){
      const z=-.199-i*.025;
      shell(inset,side*.043,-.004,z,.003,.016,.018,.002);
      shell(polymer,side*.043,-.027,z,.006,.023,.006,.002);
    }
    for(let i=0;i<11;i++){
      shell(rubber,side*.039,-.063+(i-5)*.01,.353,.011,.005,.008,.0015);
    }
    for(let i=0;i<6;i++){
      shell(rubber,side*.025,-.12+(i-2.5)*.012,.076-(i-2.5)*.003,.004,.003,.043,.001);
    }
    for(const [y,z] of [[.026,-.127],[.025,.122],[-.03,.125],[-.039,-.129],[.096,-.052]]){
      const x=side*(y>.09?.038:.053);
      const head=part(edge,new THREE.CylinderGeometry(.005,.005,.003,16),x,y,z);
      head.rotation.z=Math.PI/2;
      const socket=part(inset,new THREE.CylinderGeometry(.0025,.0025,.0033,6),x+side*.0005,y,z);
      socket.rotation.z=Math.PI/2;
    }
    for(let i=0;i<12;i++){
      const z=-.188-i*.018;
      shell(alloy,side*.018,.08,z,.029,.009,.01,.002);
    }

  }
  for (let i=0; i<12; i++) {
    shell(alloy, 0,.086,.115-i*.017,.058,.010,.009,.002);
  }
  for (const side of [-1,1]) {
    for (let j=0;j<2;j++) {
      const screw = part(edge,new THREE.CylinderGeometry(.004,.004,.003,16),
        side*.046,sightCenter.y-.023,sightCenter.z-.019+j*.038);
      screw.rotation.z = Math.PI/2;
    }
  }
  {
    const dial=part(dark,new THREE.CylinderGeometry(.015,.015,.015,40),.046,sightCenter.y,-.033);
    dial.rotation.z=Math.PI/2;
    for(let k=0;k<24;k++){
      const a=k*Math.PI/12;
      shell(alloy,.049,sightCenter.y+.015*Math.cos(a),-.033+.015*Math.sin(a),.01,.002,.002,.0005);
    }

  }
  const labelCanvas=document.createElement('canvas');
  labelCanvas.width=768;labelCanvas.height=160;
  const ctx=labelCanvas.getContext('2d');
  ctx.fillStyle='#bfc1b9';ctx.font='bold 49px monospace';
  ctx.font='24px monospace';ctx.fillText('FIELD SERIES   •   N° 0048',24,116);
  for(let k=0;k<40;k++)ctx.fillRect(550+k*4,26,1+(k*k%3),56);
  const ink=new THREE.CanvasTexture(labelCanvas);ink.colorSpace=THREE.SRGBColorSpace;
  for(const side of [-1,1]){
    const decal=new THREE.Mesh(new THREE.PlaneGeometry(.128,.026),
      new THREE.MeshBasicMaterial({map:ink,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
    decal.rotation.y=side*Math.PI/2;decal.position.set(side*.0533,-.019,.027);model.add(decal);
  }
  function setVariant(variant) {
    const modern = variant === 'sand';
    classicStock.visible = !modern;
    sandStock.visible = modern;
    polymer.color.set(modern ? '#a5906d' : '#454a40');
    ctx.clearRect(0, 0, 500, 70);
    ctx.font = 'bold 49px monospace';
    ctx.fillText(modern ? 'AX / 02' : 'AX / 01', 24, 62);
    ink.needsUpdate = true;
  }
  setVariant('classic');

  const carbine = new THREE.Group();
  flushParts(carbine);
  // Pump-action shotgun: wood stock, ventilated forend, twin tubes and a bead sight.
  const shotgun = new THREE.Group();
  shell(dark, 0, .03, -.06, .095, .12, .30);
  shell(alloy, 0, .088, -.03, .066, .04, .20);
  shell(wood, 0, -.006, .16, .056, .086, .30);
  shell(rubber, 0, -.006, .302, .060, .090, .024);
  shell(contact, 0, -.022, .06, .018, .032, .062);
  shell(polymer, 0, -.10, .078, .048, .088, .058).rotation.x = -.22;
  for (const [y, radius, length, z] of [[.052, .020, .48, -.40], [-.028, .016, .36, -.38]]) {
    part(alloy, new THREE.CylinderGeometry(radius, radius, length, 20), 0, y, z).rotation.x = Math.PI / 2;
  }
  shell(contact, 0, .052, -.638, .014, .010, .010);
  shell(polymer, 0, -.026, -.34, .076, .066, .18);
  for (let i = 0; i < 5; i++) shell(rubber, 0, -.038, -.42 + i * .022, .082, .062, .007);
  const shotgunBore = part(inset, new THREE.CircleGeometry(.019, 20), 0, .052, -.642);
  shotgunBore.rotation.y = Math.PI;
  flushParts(shotgun);
  shotgun.visible = false;

  // Compact submachine gun: short barrel, straight magazine and a retracted stock.
  const smg = new THREE.Group();
  shell(dark, 0, .03, -.12, .072, .10, .26);
  shell(alloy, 0, .09, -.10, .056, .03, .22);
  shell(polymer, 0, -.02, -.24, .06, .08, .16);
  shell(polymer, 0, .02, .14, .056, .07, .12);
  shell(rubber, 0, .02, .205, .060, .075, .018);
  shell(polymer, 0, -.09, .03, .042, .09, .05).rotation.x = -.18;
  part(alloy, new THREE.CylinderGeometry(.016, .016, .26, 16), 0, .045, -.33).rotation.x = Math.PI / 2;
  part(inset, new THREE.CircleGeometry(.015, 16), 0, .045, -.46).rotation.y = Math.PI;
  shell(contact, 0, .095, -.02, .03, .012, .03);
  flushParts(smg);
  smg.visible = false;

  // Semi-automatic pistol with a selectable frame finish.
  const pistolFrame = new THREE.MeshStandardMaterial({
    color: '#2a2d2b', roughness: .9, roughnessMap: surfaceGrain(), bumpMap: surfaceGrain(), bumpScale: .00020,
  });
  const pistol = new THREE.Group();
  shell(dark, 0, .052, -.03, .05, .05, .2);
  shell(alloy, 0, .072, -.06, .04, .012, .09);
  shell(pistolFrame, 0, .006, -.015, .046, .055, .15);
  shell(pistolFrame, 0, -.08, .028, .04, .10, .055).rotation.x = .2;
  shell(contact, 0, -.022, .045, .02, .024, .055);
  part(inset, new THREE.CircleGeometry(.011, 16), 0, .052, -.13).rotation.y = Math.PI;
  shell(contact, 0, .068, -.10, .008, .006, .006);
  flushParts(pistol);
  pistol.visible = false;

  // Reflex sight shown only on the tactical pistol frame.
  const pistolDot = new THREE.Group();
  shell(alloy, 0, .088, -.05, .032, .018, .028);
  const pistolDotGlass = new THREE.Mesh(new THREE.CircleGeometry(.004, 12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff4932).multiplyScalar(2.5) }));
  pistolDotGlass.position.set(0, .088, -.064);
  pistolDotGlass.rotation.y = Math.PI;
  pistolDot.add(pistolDotGlass);
  flushParts(pistolDot);
  pistolDot.visible = false;

  // Combat knife: forward blade, crossguard and a wrapped grip.
  const knife = new THREE.Group();
  shell(alloy, 0, .02, -.14, .032, .014, .30);
  shell(alloy, 0, .02, -.285, .010, .010, .03);
  shell(contact, 0, .0, .015, .07, .02, .016);
  shell(rubber, 0, .01, .10, .036, .03, .14);
  shell(contact, 0, .01, .175, .032, .026, .02);
  flushParts(knife);
  knife.visible = false;

  model.add(carbine, shotgun, smg, pistol, pistolDot, knife);

  // A bevel catches the room lights along the curved magazine silhouette.
  const profile = new THREE.Shape();
  profile.moveTo(0.026, -0.05);
  profile.lineTo(0.154, -0.05);
  profile.quadraticCurveTo(0.177, -0.192, 0.266, -0.275);
  profile.quadraticCurveTo(0.207, -0.306, 0.144, -0.307);
  profile.quadraticCurveTo(0.045, -0.226, 0.026, -0.05);
  const magazine = new THREE.ExtrudeGeometry(profile, {
    depth: 0.064, steps: 1, curveSegments: 10, bevelSize: 0.009, bevelThickness: 0.009, bevelSegments: 2,
  });
  magazine.translate(0, 0, -0.032);
  magazine.rotateY(Math.PI / 2);
  part(dark, magazine, 0, 0, 0);

  for (const side of [-1, 1]) {
    for(let i=0;i<4;i++){
      shell(dark,side*.041,-.17,-.085-i*.018,.005,.131,.006,.002).rotation.x=.36;
    }
    for (let i = 0; i < 5; i++) {
      shell(alloy, side * 0.038, -0.104 - i * 0.034, -0.105 - i * 0.014,
        0.008, 0.011, 0.085, 0.004).rotation.x = -i * 0.075;
    }
  }

  const mag = new THREE.Group();
  flushParts(mag);
  const rifleMagParts = mag.children.slice();

  const shellMagazine = new THREE.Group();
  shell(dark, 0, -.105, -.088, .078, .11, .115);
  shell(polymer, 0, -.171, -.083, .08, .031, .12);
  flushParts(shellMagazine);

  const smgMagazine = new THREE.Group();
  shell(dark, 0, -.15, -.06, .04, .17, .07);
  shell(polymer, 0, -.16, -.06, .032, .02, .06);
  flushParts(smgMagazine);

  const pistolMagazine = new THREE.Group();
  shell(dark, 0, -.09, .028, .03, .09, .04);
  shell(pistolFrame, 0, -.10, .028, .024, .014, .036);
  flushParts(pistolMagazine);

  mag.add(shellMagazine, smgMagazine, pistolMagazine);
  const spareMag = mag.clone();
  spareMag.visible = false;
  const spareTip = new THREE.Mesh(new THREE.BoxGeometry(.042, .021, .092), contact);
  spareTip.position.set(0, -.055, -.084);
  spareMag.add(spareTip);
  const shellMagIndex = rifleMagParts.length;
  const smgMagIndex = rifleMagParts.length + 1;
  const pistolMagIndex = rifleMagParts.length + 2;
  const boltCarrier = new THREE.Group();
  shell(dark, 0, 0.057, -0.145, 0.068, 0.038, 0.155, 0.006);
  shell(alloy, 0.047, 0.066, -0.145, 0.018, 0.022, 0.086, 0.004);
  shell(contact, -0.047, 0.066, -0.145, 0.018, 0.022, 0.086, 0.004);
  flushParts(boltCarrier);
  const housing = new THREE.Group();
  housing.add(...model.children.slice(), mag, spareMag, boltCarrier);
  housing.scale.set(.51, .65, .90);
  housing.position.z = -.065;
  model.add(housing, left.root, right.root);
  // Stock ends at the reference shoulder distance, including its rubber heel.
  classicStock.scale.z = sandStock.scale.z = .81;
  sightCenter.multiply(housing.scale).add(housing.position);
  const poseLeftSleeve = createSleeve(model, fabric, true);
  const poseRightSleeve = createSleeve(model, fabric);

  function flushParts(group) {
    const sourceGeometries = new Set();
    for (const [material, meshes] of parts) {
      const geometries = meshes.map(mesh => {
        const source = mesh.geometry;
        sourceGeometries.add(source);
        mesh.updateMatrix();
        const geometry = source.index ? source.toNonIndexed() : source.clone();
        return geometry.applyMatrix4(mesh.matrix);
      });
      group.add(new THREE.Mesh(mergeGeometries(geometries), material));
      for (const geometry of geometries) geometry.dispose();
    }
    for (const geometry of sourceGeometries) geometry.dispose();
    parts.clear();
  }

  const elbow = new THREE.Vector3();
  const shoulder = new THREE.Vector3();
  const rightArmStart = new THREE.Vector3();
  const bodyToModel = new THREE.Matrix4();
  const reachAxis = new THREE.Vector3();
  const elbowBend = new THREE.Vector3(), oldBend=new THREE.Vector3();
  const anchors = {
    triggerGrip: right.root.position.clone(),
    supportGrip: left.wrist.clone(),
    magazine: new THREE.Vector3(-.058, -.17, -.091).multiply(housing.scale).add(housing.position),
    optic: sightCenter,
    muzzle: new THREE.Vector3(0, .026, -.635).multiply(housing.scale).add(housing.position),
    shoulder: new THREE.Vector3(-.28, -.56, .16),
    chargingHandle: new THREE.Vector3(-.078, .099, -.162).multiply(housing.scale).add(housing.position),
  };
  const desiredWrist = new THREE.Vector3();
  const magWrist = new THREE.Vector3();
  const boltWrist = new THREE.Vector3();
  const pouchWrist = new THREE.Vector3(), loadedWrist = new THREE.Vector3();
  const spareRotation = new THREE.Quaternion();
  const spareMatrix = new THREE.Euler();
  const supportRotation = new THREE.Quaternion();
  const magazineRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.41, -.14, .36));
  const handleRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.53, -.25, -.12));
  const handRotation = new THREE.Quaternion();
  const rightElbow = new THREE.Vector3();
  const sleeveStart = new THREE.Vector3();
  const helperPositions = new Float32Array(18);
  const helperGeometry = new THREE.BufferGeometry();
  const helperAttribute = new THREE.BufferAttribute(helperPositions, 3);
  helperGeometry.setAttribute('position', helperAttribute);
  const armLines = new THREE.LineSegments(helperGeometry,
    new THREE.LineBasicMaterial({ color: 0x73ffd1, depthTest: false }));
  armLines.frustumCulled = false;
  armLines.visible = false;
  const markers = Object.values(anchors).map(anchor => {
    const marker = new THREE.Mesh(new THREE.SphereGeometry(.011, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffa54b, depthTest: false }));
    marker.visible = false;
    model.add(marker);
    return { marker, anchor };
  });
  model.add(armLines);
  const rig = { wristError: 0, elbowError: 0, phase: 'support', oldMagazine: true, spareMagazine: false };
  function setRigDebug(visible) {
    armLines.visible = visible;
    for (const { marker } of markers) marker.visible = visible;
  }
  const baseShell = new THREE.Group();
  // Every AX component belongs to AX, including stocks, optic and decorations.
  carbine.add(...housing.children.filter(child => ![mag,spareMag,carbine,shotgun,smg,pistol,pistolDot,knife].includes(child)));
  baseShell.add(carbine,shotgun,smg,pistol,pistolDot,knife);
  housing.add(baseShell);
  const originalSight = sightCenter.clone(), originalMuzzle = anchors.muzzle.clone();
  const originalMag = anchors.magazine.clone();
  const originalHandle = anchors.chargingHandle.clone();
  const sniperBolt = imported.get('l96')?.source.getObjectByName('moving-bolt').clone();
  if (sniperBolt) model.add(sniperBolt);
  const triggerRotation = right.root.quaternion.clone();
  const boltHandRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.88, .10, -.21));
  const boltGrip = new THREE.Vector3();
  let boltAction = false;
  for (const {source, parts, offset} of imported.values()) {
    offset.set(0,-.055,-.005).sub(new THREE.Vector3(...source.userData.gripR));
    for (const [parent, name] of [[housing,'body'],[mag,'magazine'],[spareMag,'magazine']]) {
      const part = source.getObjectByName(name).clone();
      part.scale.set(1,1,1).divide(housing.scale);
      part.position.copy(offset).sub(housing.position).divide(housing.scale);
      parts.push(part);
      parent.add(part);
    }
  }

  const procedural = { carbine, shotgun, smg, pistol, knife };
  const setMagPart = (index, show) => {
    mag.children[index].visible = spareMag.children[index].visible = show;
  };
  let currentWeapon = '', contactShapes = [];
  const defaultTrigger=anchors.triggerGrip.clone(), defaultTriggerRotation=triggerRotation.clone();
  const previousWrist=new THREE.Quaternion(), previousRightWrist=new THREE.Quaternion(), palmProbe=new THREE.Vector3();
  function setWeapon(id) {
    currentWeapon=id;rig.contactWeapon=null;
    anchors.triggerGrip.copy(defaultTrigger);
    triggerRotation.copy(defaultTriggerRotation);
    supportRotation.identity();
    const special = imported.get(id);
    boltAction = id === 'l96';
    if (sniperBolt) sniperBolt.visible = boltAction;
    anchors.chargingHandle.copy(originalHandle);
    baseShell.visible = !special;
    for (const [key, group] of Object.entries(procedural)) group.visible = !special && key === id;
    pistolDot.visible = !special && id === 'pistol' && pistolTactical;
    for (const [key, group] of imported) {
      for (const part of group.parts) part.visible = key === id;
    }
    const rifleMagShown = !special && id === 'carbine';
    const shellMagShown = !special && id === 'shotgun';
    const smgMagShown = !special && id === 'smg';
    const pistolMagShown = !special && id === 'pistol';
    rifleMagParts.forEach((mesh, i) => {
      mesh.visible = spareMag.children[i].visible = rifleMagShown;
    });
    setMagPart(shellMagIndex, shellMagShown);
    setMagPart(smgMagIndex, smgMagShown);
    setMagPart(pistolMagIndex, pistolMagShown);
    spareTip.visible = rifleMagShown || shellMagShown || smgMagShown;
    spareTip.position.z = id === 'shotgun' ? -.091 : id === 'smg' ? -.066 : -.084;
    spareTip.position.y = id === 'shotgun' ? -.056 : id === 'smg' ? -.072 : -.050;
    if (special) {
      const {source, offset} = special;
      const data = source.userData;
      sightCenter.fromArray(data.sight).add(offset);
      // pose() already places the rear sight .235 m in front of the camera.
      if (id !== 'pistol') sightCenter.z -= .235;
      anchors.muzzle.fromArray(data.muzzle).add(offset);
      anchors.supportGrip.fromArray(data.gripL).add(offset).add(new THREE.Vector3(-.019,-.035,.012));
      anchors.magazine.fromArray(data.mag).add(offset);
      anchors.magazine.x -= .03;
      if(id==='pistol'){
        anchors.triggerGrip.set(.047,-.103,.052).add(offset);
        triggerRotation.setFromEuler(new THREE.Euler(-.22,0,-.08));
        anchors.supportGrip.set(-.0418,-.147,-.014).add(offset);
        supportRotation.setFromEuler(new THREE.Euler(Math.PI/2,0,0));
      }
      if (boltAction) anchors.chargingHandle.copy(source.getObjectByName('moving-bolt').position).add(offset);
    } else {
      sightCenter.copy(originalSight);
      anchors.muzzle.copy(originalMuzzle);
      anchors.magazine.copy(originalMag);
      anchors.supportGrip.copy(left.wrist);
      if (id === 'shotgun') {
        anchors.magazine.y = -.128 * housing.scale.y;
        anchors.supportGrip.y -= .018;
        anchors.muzzle.set(0, .052, -.642).multiply(housing.scale).add(housing.position);
        sightCenter.set(0, .052, -.03).multiply(housing.scale).add(housing.position);
      } else if (id === 'smg') {
        anchors.magazine.set(0, -.15, -.06).multiply(housing.scale).add(housing.position);
        anchors.supportGrip.y -= .012;
        anchors.muzzle.set(0, .045, -.46).multiply(housing.scale).add(housing.position);
        sightCenter.set(0, .095, -.02).multiply(housing.scale).add(housing.position);
      } else if (id === 'pistol') {
        anchors.magazine.set(0, -.09, .028).multiply(housing.scale).add(housing.position);
        anchors.muzzle.set(0, .052, -.13).multiply(housing.scale).add(housing.position);
        sightCenter.set(0, .068, -.02).multiply(housing.scale).add(housing.position);
      } else if (id === 'knife') {
        anchors.muzzle.set(0, .02, -.29).multiply(housing.scale).add(housing.position);
        sightCenter.set(0, .02, -.12).multiply(housing.scale).add(housing.position);
      } else {
        anchors.magazine.y = -.17 * housing.scale.y;
      }
    }
    const data=special?.source.userData;
    contactShapes=(data?.gripDef?.R ?? [{c:[0,.015,-.30],h:[.035,.035,.13],r:.008}]).map(gripShape);
    rig.weapon=id;
    muzzle.position.copy(anchors.muzzle);
  }
  function poseReload(progress, aim = 0, kick = 0, time = 0, cycle = 0, release = 0) {
    const ramp = (start, end) => THREE.MathUtils.smoothstep(progress, start, end);
    const reachMag = ramp(.035, .22);
    const extract = ramp(.22, .37);
    const clearOld = ramp(.37, .49);
    const seekPouch = ramp(.37, .51);
    const raiseSpare = ramp(.52, .69);
    const seat = ramp(.69, .77);
    const reachBolt = boltAction ? 0 : ramp(.77, .86);
    const returnHand = boltAction ? ramp(.78,.96) : ramp(.91,1);
    const rack = ramp(.86, .895) - ramp(.895, .925);

    model.updateMatrix();
    bodyToModel.copy(model.matrix).invert();
    shoulder.copy(anchors.shoulder).applyMatrix4(bodyToModel);
    pouchWrist.set(-.35, -.72, -.52).applyMatrix4(bodyToModel);
    mag.position.set(-extract * .028 - clearOld * .08, -extract * .155 - clearOld * .55, -.031 * extract + clearOld * .16);
    mag.rotation.set(-.15 * extract - .38 * clearOld, .12 * clearOld, -.09 * clearOld);
    const oldMagazine = progress < .47;
    mag.visible = oldMagazine || progress >= .77;
    if (progress >= .77) {
      mag.position.set(0, 0, 0);
      mag.rotation.set(0, 0, 0);
    }
    spareMag.visible = progress >= .515 && progress < .77;
    spareMatrix.set(-.35 * (1 - seat), .26 * (1 - raiseSpare), -.21 * (1 - raiseSpare));
    spareRotation.setFromEuler(spareMatrix);
    loadedWrist.copy(anchors.magazine).add(magWrist.set(-.055, -.146, .035).multiplyScalar(1 - seat));
    loadedWrist.lerpVectors(pouchWrist, loadedWrist, raiseSpare);
    const p9Slide=imported.get('pistol')?.parts[0]?.getObjectByName('slide');
    if(p9Slide)p9Slide.position.z=Math.min(.034,kick*.034);
    boltCarrier.position.z = .078 * rack + (progress === 0 ? Math.min(.067,kick*.055) : 0);
    boltWrist.copy(boltCarrier.position).multiply(housing.scale).add(anchors.chargingHandle);

    if (progress < .37) {
      magWrist.copy(anchors.magazine).sub(housing.position).divide(housing.scale)
        .applyQuaternion(mag.quaternion).add(mag.position).multiply(housing.scale).add(housing.position);
      desiredWrist.lerpVectors(anchors.supportGrip, magWrist, reachMag);
      desiredWrist.x -= .055 * 4 * reachMag * (1 - reachMag);
    } else if (progress < .52) {
      magWrist.copy(anchors.magazine).sub(housing.position).divide(housing.scale)
        .applyQuaternion(mag.quaternion).add(mag.position).multiply(housing.scale).add(housing.position);
      desiredWrist.lerpVectors(magWrist, pouchWrist, seekPouch);
    } else if (progress < .77) {
      desiredWrist.copy(loadedWrist);
    } else {
      desiredWrist.lerpVectors(anchors.magazine, boltWrist, reachBolt).lerp(anchors.supportGrip, returnHand);
      desiredWrist.x -= .070 * (4 * reachBolt * (1 - reachBolt) + 4 * returnHand * (1 - returnHand));
    }
    const onMag = (reachMag * (1 - seekPouch) + ramp(.51, .54) * (1 - reachBolt)) * (1 - returnHand);
    const onBolt = reachBolt * (1 - returnHand);
    right.root.position.copy(anchors.triggerGrip);
    right.root.quaternion.copy(triggerRotation);
    if (boltAction && sniperBolt) {
      const phase = (a,b) => THREE.MathUtils.smoothstep(cycle,a,b);
      const grip = phase(.08,.26) * (1-phase(.79,.99));
      const unlocked = phase(.25,.38) - phase(.66,.80);
      const travel = phase(.35,.54) - phase(.56,.72);
      sniperBolt.position.copy(anchors.chargingHandle);
      sniperBolt.position.z += .092 * travel;
      sniperBolt.rotation.z = .70 * unlocked;
      boltGrip.set(.074,-.032,.047).applyQuaternion(sniperBolt.quaternion).add(sniperBolt.position);
      right.root.position.lerp(boltGrip,grip);
      right.root.quaternion.slerp(boltHandRotation,grip);
    }
    rightArmStart.set(.27, -.39, -.20).applyMatrix4(bodyToModel);
    rightElbow.set(.32, -.53, -.22).applyMatrix4(bodyToModel);
    poseRightSleeve(rightArmStart, rightElbow, right.root.position, right.root.quaternion,
      sleeveStart.set(.38, -.60, -.16).applyMatrix4(bodyToModel));
    reachAxis.subVectors(desiredWrist, shoulder);
    const length = reachAxis.length();
    reachAxis.multiplyScalar(1 / Math.max(.001, length));
    const upper = .48, forearm = .44;
    const distance = THREE.MathUtils.clamp(length, .05, upper + forearm - .002);
    // Let the shoulder follow the last few centimeters of a fully extended reach.
    shoulder.addScaledVector(reachAxis, length - distance);
    left.root.position.copy(shoulder).addScaledVector(reachAxis, distance);
    const along = (upper * upper - forearm * forearm + distance * distance) / (2 * distance);
    oldBend.copy(elbowBend);
    elbowBend.set(-.70, -.45, .15).transformDirection(bodyToModel);
    if(oldBend.lengthSq()>.5)elbowBend.lerp(oldBend,.75);
    elbowBend.addScaledVector(reachAxis, -elbowBend.dot(reachAxis)).normalize();
    elbow.copy(shoulder).addScaledVector(reachAxis, along)
      .addScaledVector(elbowBend, Math.sqrt(Math.max(0, upper * upper - along * along)));

    // The support palm and finger arc are modeled around the actual handguard.
    handRotation.copy(supportRotation).slerp(magazineRotation, Math.min(1, onMag));
    handRotation.slerp(handleRotation, onBolt);
    // During the hidden replacement window, turn into the new grip over several
    // simulation ticks. The new hand is settled before the weapon rises again.
    if(release>.001 && currentWeapon==='pistol'){
      const angle=previousWrist.angleTo(handRotation);
      left.root.quaternion.copy(previousWrist).slerp(handRotation,Math.min(1,.22/Math.max(.0001,angle)));
      const rightAngle=previousRightWrist.angleTo(right.root.quaternion);
      right.root.quaternion.copy(previousRightWrist).slerp(triggerRotation,Math.min(1,.22/Math.max(.0001,rightAngle)));
    }else left.root.quaternion.copy(handRotation);
    previousRightWrist.copy(right.root.quaternion);
    const moving = ramp(.025, .11) - ramp(.14, .23) + ramp(.35, .48) - ramp(.49, .56)
      + ramp(.75, .81) - ramp(.86, .9) + ramp(.91, .938) - ramp(.95, 1);
    const specialGrip=imported.get(currentWeapon);
    const queryPoint=new THREE.Vector3();
    const contactFor=hand=>p=>{
      queryPoint.copy(p).sub(hand.wrist).applyQuaternion(hand.root.quaternion).add(hand.root.position);
      if(specialGrip)queryPoint.sub(specialGrip.offset);
      else queryPoint.sub(housing.position).divide(housing.scale);
      return gripSdf(contactShapes,queryPoint);
    };
    const contactActive=release<.01 && progress===0 && currentWeapon==='pistol' && rig.contactWeapon!==currentWeapon;
    if(contactActive)rig.contactWeapon=currentWeapon;
    if(progress>0)rig.contactWeapon=null;
    left.pose(Math.min(.88, moving * .72 + release*.75),0,contactActive?contactFor(left):null);
    right.pose(0, THREE.MathUtils.clamp(kick * 2.1, 0, 1),contactActive?contactFor(right):null);
    if (spareMag.visible) {
      spareMag.quaternion.copy(spareRotation);
      spareMag.position.copy(anchors.magazine).sub(housing.position).divide(housing.scale)
        .applyQuaternion(spareRotation).negate();
      spareMag.position.add(magWrist.copy(left.root.position).sub(housing.position).divide(housing.scale));
    }
    rig.oldMagazine = oldMagazine;
    rig.spareMagazine = spareMag.visible;
    poseLeftSleeve(shoulder, elbow, left.root.position, left.root.quaternion,
      sleeveStart.set(-.36, -.60, -.16).applyMatrix4(bodyToModel), time);
    rig.shoulderCompensation=Math.max(0,length-distance);
    rig.wristAngleJump=previousWrist.angleTo(left.root.quaternion);
    previousWrist.copy(left.root.quaternion);
    palmProbe.copy(left.palmPoint).applyQuaternion(left.root.quaternion).add(left.root.position);
    const specialContact=imported.get(currentWeapon);
    if(specialContact)palmProbe.sub(specialContact.offset);
    else palmProbe.sub(housing.position).divide(housing.scale);
    const signedGap=gripSdf(contactShapes,palmProbe);
    rig.palmGap=Math.max(0,signedGap);rig.penetration=Math.max(0,-signedGap);
    rig.elbowDirection=elbowBend.toArray();
    rig.wristError = left.root.position.distanceTo(desiredWrist);
    rig.elbowError = Math.max(Math.abs(upper - elbow.distanceTo(shoulder)),
      Math.abs(forearm - elbow.distanceTo(left.root.position)));
    rig.phase = cycle > 0 ? 'bolt' : progress === 0 ? 'support' : progress < .11 ? 'release'
      : progress < .22 ? 'grab' : progress < .41 ? 'extract'
      : progress < .52 ? 'pouch' : progress < .69 ? 'fetch' : progress < .77 ? 'insert'
      : progress < .93 ? 'rack' : 'return';
    if (armLines.visible) {
      [shoulder, elbow, elbow, left.root.position, left.root.position, desiredWrist]
        .forEach((point, i) => point.toArray(helperPositions, i * 3));
      helperAttribute.needsUpdate = true;
      for (const { marker, anchor } of markers) marker.position.copy(anchor === anchors.shoulder ? shoulder : anchor);
    }
  }
  model.traverse(object => { if (object.isMesh) object.receiveShadow = true; });
  const muzzle = new THREE.Group();
  muzzle.position.copy(anchors.muzzle);
  muzzle.visible = false;
  model.add(muzzle);
  // Three crossed sheets share a hot spine and taper into irregular orange tips.
  const flareGeometry = new THREE.BufferGeometry();
  const tip = [0.008, 0, -0.214];
  flareGeometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0, 0.033, 0, -0.041, 0, 0, -0.069,
    0, 0, -0.069, 0.033, 0, -0.041, 0.022, 0, -0.092,
    0, 0, -0.069, 0.022, 0, -0.092, ...tip,
    0, 0, 0, 0, 0, -0.069, -0.029, 0, -0.054,
    0, 0, -0.069, -0.014, 0, -0.126, -0.029, 0, -0.054,
    0, 0, -0.069, ...tip, -0.014, 0, -0.126,
  ], 3));
  const white = new THREE.Color(0xffeed2).multiplyScalar(4.2);
  const orange = new THREE.Color(0xe34d09).multiplyScalar(0.48);
  const colors = [white, orange, white, white, orange, orange, white, orange, orange,
    white, white, orange, white, orange, orange, white, orange, orange];
  flareGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors.flatMap(color => color.toArray()), 3));
  const flareMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    transparent: true, depthWrite: false, toneMapped: false, forceSinglePass: true,
  });
  flareMaterial.userData.bloom = true;
  const sheets = Array.from({ length: 3 }, (_, i) => {
    const sheet = new THREE.Mesh(flareGeometry, flareMaterial);
    sheet.rotation.z = i * Math.PI / 3;
    muzzle.add(sheet);
    return sheet;
  });
  const light = new THREE.PointLight(0xffac64, 0, 1.75);
  function setStrength(strength) {
    muzzle.visible = strength > 0;
    flareMaterial.opacity = strength;
    light.intensity = .70 * strength * strength;
    if (muzzle.visible) muzzle.getWorldPosition(light.position);
  }
  function ignite(aim) {
    muzzle.rotation.z = Math.random() * Math.PI * 2;
    const width = (0.85 + Math.random() * 0.3) * (1 - 0.4 * aim);
    muzzle.scale.set(width, width, 0.82 + Math.random() * 0.35);
    for (const sheet of sheets) sheet.scale.x = 0.8 + Math.random() * 0.45;
    emitSmoke();
  }
  const mist = document.createElement('canvas');
  mist.width = mist.height = 64;
  const brush = mist.getContext('2d');
  for (let i = 0; i < 18; i++) {
    const x = 18 + Math.random() * 28, y = 18 + Math.random() * 28;
    const fog = brush.createRadialGradient(x, y, 0, x, y, 16);
    fog.addColorStop(0, '#c4c4ba60');
    fog.addColorStop(1, '#aaa89e00');
    brush.fillStyle = fog;
    brush.fillRect(x - 16, y - 16, 32, 32);
  }
  const mistMap = new THREE.CanvasTexture(mist);
  const puffs = Array.from({ length: 6 }, () => {
    const puff = new THREE.Sprite(new THREE.SpriteMaterial({ map: mistMap, depthWrite: false }));
    puff.visible = false;
    return { puff, age: 1, velocity: new THREE.Vector3() };
  });
  let puffIndex = 0;
  function emitSmoke() {
    const item = puffs[puffIndex];
    puffIndex = (puffIndex + 1) % puffs.length;
    muzzle.getWorldPosition(item.puff.position);
    model.getWorldDirection(item.velocity).multiplyScalar(-0.55);
    item.velocity.y += 0.32;
    item.velocity.x += 0.10 * Math.random();
    item.age = 0;
    item.puff.material.rotation = Math.random() * Math.PI;
    item.puff.scale.setScalar(0.055);
    item.puff.material.opacity = 0.28;
    item.puff.visible = true;
  }
  function updateSmoke(dt) {
    for (const item of puffs) {
      if (!item.puff.visible) continue;
      item.age += dt;
      item.puff.position.addScaledVector(item.velocity, dt);
      item.puff.scale.setScalar(0.055 + item.age * 0.45);
      item.puff.material.opacity = 0.28 * Math.max(0, 1 - item.age / 0.46);
      item.puff.visible = item.age < 0.46;
    }
  }
  function clearSmoke() {
    for (const { puff } of puffs) puff.visible = false;
  }
  function weaponData(id) {
    return worldWeapon(id)?.userData.weapon ?? null;
  }
  function worldWeapon(id) {
    const special=imported.get(id);
    const source=special?.source ?? {carbine,shotgun,smg,pistol,knife}[id];
    if(!source)return null;
    const canonical=new THREE.Group();canonical.name='weapon-'+id;
    if(special){canonical.add(source.getObjectByName('body').clone(),source.getObjectByName('magazine').clone());}
    else {
      const body=source.clone();body.visible=true;canonical.add(body);
      const magazine=new THREE.Group();
      const selected=id==='carbine'?rifleMagParts:id==='smg'?[smgMagazine]:id==='shotgun'?[shellMagazine]:[];
      for(const part of selected){const copy=part.clone();copy.visible=true;magazine.add(copy);}canonical.add(magazine);
      canonical.scale.copy(housing.scale);
    }
    const wrapper=new THREE.Group();wrapper.add(canonical);canonical.rotation.y=Math.PI;
    wrapper.updateMatrixWorld(true);
    const data=special?.source.userData;
    const transform=a=>new THREE.Vector3(...a).applyMatrix4(canonical.matrixWorld).toArray();
    const grip=data?.gripR ?? [0,-.09,.055], support=data?.gripL ?? [0,-.015,id==='smg'?-.25:-.34];
    const muzzleAt=data?.muzzle ?? [0,id==='shotgun'?.052:id==='smg'?.045:.026,id==='knife'?-.29:id==='shotgun'?-.642:id==='smg'?-.46:-.635];
    wrapper.userData.weapon={id,grip:transform(grip),support:transform(support),magazine:transform(data?.mag??[0,-.17,-.091]),muzzle:transform(muzzleAt),parts:data?.parts??['magazine']};
    wrapper.traverse(part=>part.layers.set(0));return wrapper;
  }
  let pistolTactical = false;
  function setPistolVariant(variant) {
    pistolTactical = variant === 'tactical';
    pistolFrame.color.set(pistolTactical ? '#8a7a58' : '#2a2d2b');
    const p9=imported.get('pistol');
    p9.source=createP9(pistolTactical);
    for(const part of p9.parts){part.traverse(mesh=>{if(mesh.name==='p9-tactical')mesh.visible=pistolTactical; if(mesh.isMesh && mesh.material.roughness===.8)mesh.material.color.set(pistolTactical?0x8a7a58:0x2a2d2b);});}
    if(currentWeapon==='pistol')setWeapon('pistol');
  }
  setWeapon(primary);
  setPistolVariant('standard');
  return { model, worldWeapon, weaponData, setVariant, setPistolVariant, setWeapon, poseReload, setRigDebug, rig, sightCenter, dot,
    flash: { muzzle, light, smoke: puffs.map(item => item.puff), ignite, setStrength, updateSmoke, clearSmoke } };
}
