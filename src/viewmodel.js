import {buildAttachments} from './attachment-model.js';
import {createP9} from './riposte/p9.js';
import {gripShape,gripSdf} from './riposte/grip.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as THREE from 'three';
import { shadeModel } from './model-shading.js';
import { satinFinish } from './satin-finish.js';
import { createGlove, createSleeve, createMeleeHand, sleeveMaterial, surfaceGrain } from './hand-rig.js';
import { createMeleeWeapon, meleeWeapons } from './melee.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm } from './dock-materials.js';
import { createShotgunModel, createShotgunShell, SHOTGUN_SCALE } from './shotgun.js';
import { createSmgModel } from './smg.js';
import { createGatlingModel } from './gatling.js';
import { createDmrModel } from './dmr.js';
import { createDoubleBarrelModel } from './double-barrel.js';
import { createLmgModel } from './lmg.js';
import { createRpgModel } from './rpg.js';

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

// Static fittings are batched by finish in the source model's local frame.
function receiverDetails(body, long) {
  const steel=[], recess=[];
  function pin(x,y,z,r) {
    steel.push(new THREE.CylinderGeometry(r,r*.93,.0018,24).rotateZ(Math.PI/2).translate(x,y,z));
    recess.push(new THREE.CylinderGeometry(r*.55,r*.55,.00045,6).rotateZ(Math.PI/2).translate(x-.001,y,z));
  }
  if (long) {
    // Ocular ring, rubber focus grip and narrow witness lines.
    for(const z of [-.019,.010,.026,.031]) {
      steel.push(new THREE.TorusGeometry(.021,.00086,8,48).translate(0,.0946,z));
    }
    for(let j=0;j<44;j++) {
      const a=j*Math.PI/22;
      recess.push(new RoundedBoxGeometry(.0017,.0018,.014,1,.00062)
        .translate(0,.0214,.018).rotateZ(a).translate(0,.0946,0));
    }
    for(let j=0;j<12;j++) {
      steel.push(new THREE.BoxGeometry(.00065,.0006,j%3?.003:.006)
        .translate(0,.0212,.002).rotateZ(j*.17).translate(0,.0946,0));
    }
    for(const z of [.031,.126]) pin(-.0272,.013,z,.0041);
    for(const z of [-.136,-.061,-.014]) pin(-.0253,.016,z,.0033);
    // A shallow convex lens reflects the actual environment as the camera turns.
    const lens = new THREE.Mesh(new THREE.SphereGeometry(.0189,48,24),
      new THREE.MeshPhysicalMaterial({color:0x0c2330,metalness:.66,roughness:.105,
        clearcoat:1,clearcoatRoughness:.065,envMapIntensity:.58,iridescence:.65,iridescenceIOR:1.37}));
    lens.scale.z=.193;
    lens.position.set(0,.0946,.032);
    body.add(lens);
  } else {
    for(const z of [-.117,-.044,.021,.075]) pin(-.0162,.031,z,.00335);
    for(const z of [-.070,.005,.076]) pin(-.0153,.008,z,.003);
    steel.push(new RoundedBoxGeometry(.003,.016,.021,2,.002).translate(-.017,.043,-.046));
    for(let i=0;i<5;i++) recess.push(new THREE.BoxGeometry(.0008,.00093,.016)
      .translate(-.0186,.038+i*.0024,-.046));
    recess.push(new RoundedBoxGeometry(.001,.0014,.196,1,.00044).translate(-.016,.056,-.014));
    for(let i=0;i<6;i++) steel.push(new RoundedBoxGeometry(.0015,.009,.0016,1,.0005)
      .translate(-.016,.048,.049+i*.005));
    for(let i=0;i<4;i++) {
      steel.push(new THREE.TorusGeometry(.0166,.001,6,32).translate(0,.037,.096+i*.004));
    }
  }
  for(const parts of [steel,recess]) {
    const material = new THREE.MeshStandardMaterial(parts===steel
      ? {color:0x454a4d,metalness:.78,roughness:.44}
      : {color:0x0e1012,metalness:.08,roughness:.87});
    const triangles=parts.map(g=>g.index?g.toNonIndexed():g);
    body.add(new THREE.Mesh(mergeGeometries(triangles),material));
    for(const g of new Set([...parts,...triangles])) g.dispose();
  }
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
      material.bumpScale = coated ? .00009 : .00013;
      if (!coated && material.roughness < .9) material.color.set(id === 'l96' ? 0x343c32 : 0x252827);
      material.envMapIntensity = coated ? .88 : .58;
      if (!material.roughnessMap) material.roughnessMap = coated ? satinFinish() : material.bumpMap;
      if (!coated) material.roughness = Math.max(.80,material.roughness);
    }
  });
  // Raised rubber panels on the imported shells. Keep the source GLBs intact.
  const pads = [];
  const long = id === 'l96';
  const body=source.getObjectByName('body');
  // Replace the painted white reflection on the old eyepiece.
  if (long) for(const mesh of body.children) {
    if(mesh.material?.isMeshBasicMaterial && mesh.material.color.getHex()===0xffffff) mesh.visible=false;
  }
  receiverDetails(body,long);
  const height = long ? .035 : .059;
  const z = long ? .149 : .187;
  const width = long ? .042 : .034;
  pads.push(new RoundedBoxGeometry(width,.006,long ? .066 : .084,3,.0028).translate(0,height,z));
  for (let i=0;i<12;i++) {
    pads.push(new RoundedBoxGeometry(width-.007,.002,.0026,1,.00085)
      .translate(0,height+.003,z+(i-5.5)*(long ? .005 : .006)));
  }
  if (long) {
    for (const side of [-1,1]) {
      pads.push(new RoundedBoxGeometry(.004,.022,.124,2,.002).translate(side*.025,.013,.079));
    }
  }
  const trim = new THREE.MeshStandardMaterial({color:0x15191b, roughness:.89,
    bumpMap:surfaceGrain(), bumpScale:.00016});
  source.getObjectByName('body').add(new THREE.Mesh(mergeGeometries(pads),trim));
  for (const g of pads) g.dispose();
  shadeModel(source);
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

export async function createViewmodel(primary = 'carbine', allPrimaries = false,guns={}) {
  const imported = new Map();
  await Promise.all((allPrimaries ? ['m4a1', 'l96'] : [primary]).map(async id => {
    const source = await getPrimaryModel(id);
    if (source) imported.set(id, {source, parts: [], offset: new THREE.Vector3()});
  }));
  function finishedSidearm(tactical=false) {
    const source=createP9(tactical);
    const stamp=document.createElement('canvas');
    stamp.width=768;stamp.height=128;
    const pen=stamp.getContext('2d');
    pen.fillStyle='#d2cec0';
    pen.font='bold 80px monospace';
    pen.fillText('P9',12,88);
    pen.fillRect(129,18,5,84);
    pen.font='bold 38px monospace';
    pen.fillText('RANGE 60     9×19',164,52);
    pen.font='31px monospace';
    pen.fillText('SER. 060-1742',164,97);
    const map=new THREE.CanvasTexture(stamp);
    map.anisotropy=8;map.colorSpace=THREE.SRGBColorSpace;
    const stampMesh=new THREE.Mesh(new THREE.PlaneGeometry(.056,.0093),
      new THREE.MeshStandardMaterial({map,transparent:true,opacity:.73,depthWrite:false,roughness:.64}));
    stampMesh.rotation.y=-Math.PI/2;
    stampMesh.position.set(-.01562,.032,-.033);
    source.getObjectByName('slide').add(stampMesh);
    shadeModel(source);
    return source;
  }
  const sidearm = finishedSidearm();
  imported.set('pistol',{source:sidearm,parts:[],offset:new THREE.Vector3()});
  const left = createGlove('left');
  const right = createGlove('right');
  left.root.name = 'left';
  right.root.name = 'right';

  // Hand-local grip frames, measured from the digit rigs in hand-rig.js: the
  // right hand wraps a vertical bar (grip axis +Y, palm facing -Z), the left
  // hand wraps a horizontal bar (handguard axis +Z, palm facing +Y). Each
  // vector below points from the wrist to the centre of that wrapped bar, so a
  // weapon anchor can be solved as wrist = contact - R * offset.
  const HAND_GRIP = {
    right: new THREE.Vector3(-.028, .057, -.072),
    left: new THREE.Vector3(.028, .062, -.082),
  };
  const axis = (x, y, z) => new THREE.Vector3(x, y, z);

  // Right-handed basis with +Y along the grip and +Z out through the back of
  // the hand; the thumb ends up on -X, which is the left side of the weapon.
  function gripFrame(up, toward) {
    const y = up.clone().normalize();
    const z = toward.clone().addScaledVector(y, -toward.dot(y));
    if (z.lengthSq() < 1e-9) z.set(0, 0, 1);
    z.normalize();
    const x = new THREE.Vector3().crossVectors(y, z);
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  }

  // Contact point and orientation of each grip, in weapon-model space.
  const proceduralGrips = {
    carbine: {
      trigger: { point: axis(0, -.074, .001), up: axis(0, .947, -.321), back: axis(0, 0, 1) },
      support: { point: axis(0, -.012, -.318), palm: axis(0, 1, 0), along: axis(0, 0, 1) },
    },
    smg: {
      trigger: { point: axis(0, -.0585, -.038), up: axis(0, .969, -.244), back: axis(0, 0, 1) },
      support: { point: axis(0, -.013, -.281), palm: axis(0, 1, 0), along: axis(0, 0, 1) },
    },
    pistol: {
      trigger: { point: axis(0, -.055, -.005), up: axis(0, .94, -.34), back: axis(0, 0, 1) },
      // The support palm closes over the firing hand rather than a handguard.
      support: { point: axis(-.009, -.065, -.008), palm: axis(.4, 0, -.92), along: axis(0, -.94, .34) },
    },
    shotgun: {
      // Straight walnut wrist: the palm sits on the right flank, so the hand
      // rolls 90 degrees compared with a pistol grip.
      trigger: { point: axis(0, -.018, .105), up: axis(0, .394, -.919), back: axis(1, 0, 0) },
      support: { point: axis(0, -.0126, -.303), palm: axis(0, 1, 0), along: axis(0, 0, 1) },
    },
  };
  const importedGrips = {
    m4a1: { trigger: { up: axis(0, .93, -.37), back: axis(0, 0, 1) }, support: { palm: axis(0, 1, 0), along: axis(0, 0, 1) } },
    l96: { trigger: { up: axis(0, .94, -.34), back: axis(0, 0, 1) }, support: { palm: axis(0, 1, 0), along: axis(0, 0, 1) } },
  };
  const gripRotation = new THREE.Quaternion();
  const gripOffset = new THREE.Vector3();
  const gripDebug = { trigger: { point: new THREE.Vector3(), rotation: new THREE.Quaternion() },
    support: { point: new THREE.Vector3(), rotation: new THREE.Quaternion() } };
  // Wrist offset that puts the palm, not the wrist, on the weapon contact point.
  const supportWristOffset = new THREE.Vector3(0, .062, .082);
  const smgMagOffset = new THREE.Vector3(-.052, -.058, .026);
  function applyGrip(id) {
    const special = imported.get(id);
    let trigger, support;
    if (id === 'pistol') {
      // The P9 has its own two-handed pose. A long gun's support frame
      // leaves the support thumb pointing up alongside the trigger guard.
      ({trigger,support}=proceduralGrips.pistol);
    } else if (special) {
      const data = special.source.userData;
      const frame = importedGrips[id] ?? importedGrips.m4a1;
      trigger = { ...frame.trigger, point: new THREE.Vector3(...data.gripR).add(special.offset) };
      support = { ...frame.support, point: new THREE.Vector3(...data.gripL).add(special.offset) };
    } else if (id === 'smg') {
      // The metric SMG supplies its own contact points, lifted into weapon-model
      // space through the housing transform.
      trigger = {
        point: new THREE.Vector3(...smgRig.anchors.grip).multiply(housing.scale).add(housing.position),
        up: axis(0, .938, -.347), back: axis(0, 0, 1),
      };
      support = {
        point: new THREE.Vector3(...smgRig.anchors.support).multiply(housing.scale).add(housing.position),
        palm: axis(0, 1, 0), along: axis(0, 0, 1),
      };
    } else if (id === 'gatling') {
      // Right palm down on the transverse carry bar; left hand below receiver.
      trigger = {
        point: new THREE.Vector3(...gatlingRig.anchors.grip).multiply(housing.scale).add(housing.position),
        up: axis(-1, 0, 0), back: axis(0, 1, 0),
      };
      support = {
        point: new THREE.Vector3(...gatlingRig.anchors.support).multiply(housing.scale).add(housing.position),
        palm: axis(0, 1, 0), along: axis(0, 0, 1),
      };
    } else if (id === 'dmr') {
      const lift = point => point.clone().multiply(housing.scale).add(housing.position);
      trigger = { point: lift(dmrRig.anchors.grip), up: axis(0, .94, -.34), back: axis(0, 0, 1) };
      support = { point: lift(dmrRig.anchors.support), palm: axis(0, 1, 0), along: axis(0, 0, 1) };
    } else if (id === 'doublebarrel') {
      const lift = point => point.clone().multiply(housing.scale).add(housing.position);
      trigger = { point: lift(doubleBarrelRig.anchors.grip), up: axis(0, .394, -.919), back: axis(1, 0, 0) };
      support = { point: lift(doubleBarrelRig.anchors.support), palm: axis(0, 1, 0), along: axis(0, 0, 1) };
    } else if (id === 'lmg') {
      const lift = point => point.clone().multiply(housing.scale).add(housing.position);
      trigger = { point: lift(lmgRig.anchors.grip), up: axis(0, .95, -.31), back: axis(0, 0, 1) };
      support = { point: lift(lmgRig.anchors.support), palm: axis(0, 1, 0), along: axis(0, 0, 1) };
    } else if (id === 'rpg') {
      const lift = point => point.clone().multiply(housing.scale).add(housing.position);
      trigger = { point: lift(rpgRig.anchors.grip), up: axis(0, .97, -.24), back: axis(0, 0, 1) };
      support = { point: lift(rpgRig.anchors.support), palm: axis(0, 1, 0), along: axis(0, 0, 1) };
    } else if (proceduralGrips[id]) {
      ({ trigger, support } = proceduralGrips[id]);
    } else return;
    gripRotation.copy(gripFrame(trigger.up, trigger.back));
    right.root.quaternion.copy(gripRotation);
    right.root.position.copy(trigger.point)
      .sub(gripOffset.copy(HAND_GRIP.right).applyQuaternion(gripRotation));
    anchors.triggerGrip.copy(right.root.position);
    triggerRotation.copy(gripRotation);
    gripRotation.copy(gripFrame(support.palm, support.along));
    supportRotation.copy(gripRotation);
    supportWristOffset.copy(HAND_GRIP.left).applyQuaternion(gripRotation);
    anchors.supportGrip.copy(support.point).sub(supportWristOffset);
    gripDebug.trigger.point.copy(trigger.point);
    gripDebug.trigger.rotation.copy(triggerRotation);
    gripDebug.support.point.copy(support.point);
    gripDebug.support.rotation.copy(supportRotation);
  }
  // Spare 12 gauge cartridges ride in the support palm during a reload.
  const handShells = new THREE.Group();
  handShells.name = 'shotgun-hand-shells';
  handShells.visible = false;
  for (let i = 0; i < 3; i++) {
    const cartridge = createShotgunShell();
    cartridge.rotation.set(0, Math.PI / 2, .08);
    cartridge.position.set(-.026 - i * .021, .004 - i * .003, -.020 + i * .004);
    handShells.add(cartridge);
  }
  handShells.position.copy(left.palmPoint);
  left.root.add(handShells);
  const model = new THREE.Group();
  const mountAttachments=buildAttachments(model,guns);
  const parts = new Map();
  const coating = wornFinish(false);
  const wear = wornFinish(false, THREE.NoColorSpace);
  const normal = proceduralNormal();
  for (const texture of [coating, normal, wear]) texture.anisotropy = 4;
  // Blacked-out service finish. The receiver is a deep graphite with a soft
  // clearcoat, the polymer furniture is matte black, and only the working
  // steel (bolt, muzzle, pins) catches a cool highlight. Keeping metalness and
  // envMapIntensity moderate stops the daylight IBL from turning the gun into
  // the chrome silhouette it had before.
  const alloy = new THREE.MeshPhysicalMaterial({
    color: '#24292d', map: coating, roughnessMap: satinFinish(), roughness: .58, metalness: .70,
    normalMap: normal, normalScale: new THREE.Vector2(.17, .17), vertexColors: true,
    clearcoat: .12, clearcoatRoughness: .43, envMapIntensity: .42,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: '#16191b', map: coating, roughness: .76, roughnessMap: wear, metalness: .38,
    normalMap: normal, normalScale: new THREE.Vector2(.12, .12), vertexColors: true,
    envMapIntensity: .26,
  });
  const contact = new THREE.MeshStandardMaterial({
    color: '#3f4649', roughness: .38, metalness: .70, envMapIntensity: .32,
  });
  const polymer = new THREE.MeshStandardMaterial({
    color: '#131512', roughness: .90, roughnessMap: surfaceGrain(),
    bumpMap: surfaceGrain(), bumpScale: .00020, envMapIntensity: .14,
  });
  const rubber = new THREE.MeshStandardMaterial({ color: '#0b0d0d', roughness: .94,
    bumpMap: surfaceGrain(), bumpScale: .00028, envMapIntensity: .12 });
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
          const polish = bevel * 9 * patch;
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

  shell(dark, 0, -0.015, 0.012, 0.106, 0.091, 0.32, .005);
  shell(alloy, 0, 0.045, 0.004, 0.094, 0.065, 0.29, 0.014);
  shell(polymer, 0, -0.018, -0.281, 0.086, 0.076, 0.222, 0.011);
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
  const surround = aperture(new THREE.Shape(), .045,.040,.015);
  surround.holes.push(aperture(new THREE.Path(), .036,.032,.010));
  const opticDepth = .060;
  const windowFrame = new THREE.ExtrudeGeometry(surround, {
    depth: opticDepth, bevelSize:.0015, bevelThickness:.0015, bevelSegments:3, curveSegments:10,
  });
  const gasket = aperture(new THREE.Shape(), .043,.038,.013);
  gasket.holes.push(aperture(new THREE.Path(), .035,.031,.009));
  part(dark, new THREE.ExtrudeGeometry(gasket, {
    depth:.003, bevelSize:.0006, bevelThickness:.0006, bevelSegments:2,
  }), 0,sightCenter.y,sightCenter.z+opticDepth/2);
  part(alloy, windowFrame, 0,sightCenter.y,sightCenter.z-opticDepth/2);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(.071,.063),
    new THREE.MeshPhysicalMaterial({
      color: 0xa9c3bf, metalness: 0, roughness: 0.06, clearcoat: 0.25, clearcoatRoughness: 0.08,
      transparent: true, opacity: 0.055, depthWrite: false, envMapIntensity: 0.3,
    }));
  glass.position.copy(sightCenter);
  glass.position.z -= 0.012;
  model.add(glass);
  // A crisp emissive red dot. depthTest is off because the reticle is a HUD-like
  // overlay on the lens: the optic frame must never swallow it at certain eye
  // reliefs or camera angles.
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0024, 24),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xff2b1c), toneMapped: false,
      depthTest: false, depthWrite: false,
    }));
  dot.renderOrder = 20;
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
  const inset=new THREE.MeshStandardMaterial({color:0x090b0b,roughness:.62,metalness:.24});
  const edge=new THREE.MeshStandardMaterial({color:0x596266,roughness:.34,metalness:.88,envMapIntensity:.55});
  // The rear cover is the closest painted metal face in the hip view.
  // Layered seams and a chamfered transition on the near end of the cover.
  shell(inset,0,.018,.004,.098,.005,.292,.001);
  const cover = new THREE.Shape();
  cover.moveTo(-.044,.016);
  cover.lineTo(.044,.016);
  cover.lineTo(.044,.049);
  cover.quadraticCurveTo(.044,.074,.023,.074);
  cover.lineTo(-.023,.074);
  cover.quadraticCurveTo(-.044,.074,-.044,.049);
  cover.closePath();
  part(alloy,new THREE.ExtrudeGeometry(cover, {
    depth:.009, bevelSize:.002, bevelThickness:.002, bevelSegments:3,
  }),0,0,.144);
  shell(inset,0,.043,.156,.051,.023,.004,.002);
  shell(dark,0,.043,.158,.044,.017,.004,.002);
  for (const x of [-.032,.032]) {
    part(contact,new THREE.CylinderGeometry(.004,.004,.002,20),x,.043,.156).rotation.x=Math.PI/2;
    part(inset,new THREE.CylinderGeometry(.0024,.0024,.001,6),x,.043,.157).rotation.x=Math.PI/2;
  }
  for (const side of [-1,1]) {
    shell(dark,side*.044,.044,.005,.009,.026,.257,.003);
    shell(alloy,side*.048,.048,.005,.003,.009,.251,.001);
    for (let j=0;j<9;j++) {
      shell(inset,side*.049,.041,.117-j*.009,.002,.017,.004,.0008).rotation.x=-.34;
    }
  }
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
  shell(dark,0,.077,.021,.052,.007,.205,.0015);
  for (let i=0; i<12; i++) {
    shell(alloy, 0,.084,.115-i*.017,.058,.010,.009,.001);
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
  let carbineFinishes;
  function setVariant(variant) {
    const modern = variant === 'sand';
    classicStock.visible = !modern;
    sandStock.visible = modern;
    polymer.color.set(modern ? '#a5906d' : '#454a40');
    carbineFinishes?.get(polymer)?.color.copy(polymer.color);
    ctx.clearRect(0, 0, 500, 70);
    ctx.font = 'bold 49px monospace';
    ctx.fillText(modern ? 'AX / 02' : 'AX / 01', 24, 62);
    ink.needsUpdate = true;
  }
  setVariant('classic');

  const carbine = new THREE.Group();
  carbine.name = 'carbine';
  flushParts(carbine);
  // Pump-action shotgun: a fully modelled 12 gauge built in src/shotgun.js at
  // life size, with its own receiver, tube, forend and breech mechanism.
  const shotgunRig = createShotgunModel();
  const shotgun = shotgunRig.root;
  shotgun.visible = false;

  // VX-9C compact submachine gun, fully modelled in src/smg.js at life size.
  const smgRig = createSmgModel();
  const smg = smgRig.root;
  smg.visible = false;

  // M134-CQ six-barrel rotary machine gun, fully modelled in src/gatling.js.
  const gatlingRig = createGatlingModel();
  const gatling = gatlingRig.root;
  gatling.visible = false;

  // Mk14 EBR designated marksman rifle.
  const dmrRig = createDmrModel();
  const dmr = dmrRig.root;
  dmr.visible = false;

  // Side-by-side 12 gauge double barrel.
  const doubleBarrelRig = createDoubleBarrelModel();
  const doubleBarrel = doubleBarrelRig.root;
  doubleBarrel.visible = false;

  // M249 SAW belt-fed light machine gun.
  const lmgRig = createLmgModel();
  const lmg = lmgRig.root;
  lmg.visible = false;

  // RPG-7 rocket launcher.
  const rpgRig = createRpgModel();
  const rpg = rpgRig.root;
  rpg.visible = false;

  // Semi-automatic pistol with a selectable frame finish.
  const pistolFrame = new THREE.MeshStandardMaterial({
    color: '#2a2d2b', roughness: .9, roughnessMap: surfaceGrain(), bumpMap: surfaceGrain(), bumpScale: .00020,
  });
  const pistol = new THREE.Group();
  pistol.name = 'pistol';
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

  model.add(carbine, shotgun, smg, gatling, dmr, doubleBarrel, lmg, rpg, pistol, pistolDot);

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
  housing.name = 'housing';
  housing.add(...model.children.slice(), mag, spareMag, boltCarrier);
  housing.scale.copy(SHOTGUN_SCALE);
  housing.position.z = -.065;
  model.add(housing, left.root, right.root);
  // The shotgun is metric: cancel the housing's non-uniform scale so every
  // dimension of the life-size model survives the transform.
  shotgunRig.refit(housing.scale);
  shotgunRig.root.traverse(node => { node.castShadow = false; });
  dmrRig.refit(housing.scale);
  doubleBarrelRig.refit(housing.scale);
  lmgRig.refit(housing.scale);
  rpgRig.refit(housing.scale);

  // Melee blades live outside the firearm housing. Each one carries its own
  // fist, built around the same handle frame, so the grip never inherits a
  // rifle's trigger/support pose.
  const guard = createGlove('left', true);
  guard.root.visible = false;
  model.add(guard.root);
  const meleeRigs = new Map();
  const meleeBase = {
    knife: { position: new THREE.Vector3(.086, -.066, -.059), rotation: new THREE.Euler(.30, 1.08, -.26), scale: 1.12 },
    stiletto: { position: new THREE.Vector3(.083, -.065, -.064), rotation: new THREE.Euler(.30, 1.05, -.22), scale: 1.08 },
    bowie: { position: new THREE.Vector3(.095, -.069, -.078), rotation: new THREE.Euler(.32, 1.10, -.26), scale: 1.13 },
  };
  for (const id of meleeWeapons) {
    const weapon = createMeleeWeapon(id);
    weapon.rotation.z = id === 'knife' ? -.50 : -.32;
    const hand = createMeleeHand(2.52);
    const rigGroup = new THREE.Group();
    rigGroup.name = 'melee-rig-' + id;
    rigGroup.add(weapon, hand.root);
    const base = meleeBase[id] ?? meleeBase.knife;
    rigGroup.position.copy(base.position);
    rigGroup.quaternion.setFromEuler(base.rotation);
    rigGroup.scale.setScalar(base.scale);
    rigGroup.visible = false;
    model.add(rigGroup);
    meleeRigs.set(id, { rig: rigGroup, weapon, hand, base,
      style: weapon.userData.melee?.style ?? 'slash' });
  }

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
  const elbowBend = new THREE.Vector3(), rightBend = new THREE.Vector3();
  const armAxis = new THREE.Vector3(), palmAxis = new THREE.Vector3();
  const upper = .34, forearm = .285;
  // Keep both bones at a fixed length. The palm biases the elbow plane,
  // while the body-relative pole keeps each arm on its own side.
  function solveArm(origin, hand, joint, pole, side) {
    armAxis.subVectors(hand.root.position,origin);
    const reach=armAxis.length();
    if (reach < 1e-6) armAxis.set(0,0,-1);
    else armAxis.divideScalar(reach);
    const span=THREE.MathUtils.clamp(reach,.14,upper+forearm-.004);
    origin.addScaledVector(armAxis,reach-span);
    palmAxis.copy(hand.palmHeel).normalize().applyQuaternion(hand.root.quaternion);
    pole.set(side*.55,-.8,.27).transformDirection(bodyToModel).addScaledVector(palmAxis,-.65);
    pole.addScaledVector(armAxis,-pole.dot(armAxis));
    if (pole.lengthSq()<1e-5) {
      pole.set(side,0,0).transformDirection(bodyToModel);
      pole.addScaledVector(armAxis,-pole.dot(armAxis));
    }
    pole.normalize();
    const along=(upper*upper-forearm*forearm+span*span)/(2*span);
    joint.copy(origin).addScaledVector(armAxis,along)
      .addScaledVector(pole,Math.sqrt(Math.max(0,upper*upper-along*along)));
    return Math.max(0,reach-span);
  }
  const anchors = {
    triggerGrip: right.root.position.clone(),
    supportGrip: left.wrist.clone(),
    magazine: new THREE.Vector3(-.058, -.17, -.091).multiply(housing.scale).add(housing.position),
    optic: sightCenter,
    muzzle: new THREE.Vector3(0, .026, -.635).multiply(housing.scale).add(housing.position),
    shoulder: new THREE.Vector3(-.21, -.29, .06),
    chargingHandle: new THREE.Vector3(-.078, .099, -.162).multiply(housing.scale).add(housing.position),
  };
  // A grenade carried in the support hand. The three bodies share the throw animation;
  // only the active one is shown, and it disappears exactly when the projectile spawns.
  const throwMeshes = {};
  {
    const bodyMats = {
      frag: new THREE.MeshStandardMaterial({ color: 0x3d4a34, roughness: .62, metalness: .42 }),
      smoke: new THREE.MeshStandardMaterial({ color: 0x75827f, roughness: .72, metalness: .18 }),
      flash: new THREE.MeshStandardMaterial({ color: 0xb7b9b0, roughness: .55, metalness: .28 }),
    };
    const metal = new THREE.MeshStandardMaterial({ color: 0x8d918a, roughness: .38, metalness: .72 });
    const bodyGeometry = new THREE.SphereGeometry(.033, 14, 10);
    const neckGeometry = new THREE.CylinderGeometry(.011, .013, .028, 10);
    const leverGeometry = new THREE.BoxGeometry(.011, .006, .058);
    for (const [kind, material] of Object.entries(bodyMats)) {
      const group = new THREE.Group();
      const body = new THREE.Mesh(bodyGeometry, material);
      body.scale.set(1, 1.22, 1);
      const neck = new THREE.Mesh(neckGeometry, metal);
      neck.position.y = .042;
      const lever = new THREE.Mesh(leverGeometry, metal);
      lever.position.set(.012, .035, -.012);
      lever.rotation.x = .18;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.016, .0026, 5, 14), metal);
      ring.position.set(-.016, .036, .01);
      ring.rotation.y = Math.PI / 2;
      group.add(body, neck, lever, ring);
      group.position.set(.028, .062, -.082);
      group.rotation.set(.4, 0, .25);
      group.visible = false;
      left.root.add(group);
      throwMeshes[kind] = group;
    }
  }
  let throwKind = '';
  let throwStarted = -Infinity;
  const THROW_DURATION = .62;
  const THROW_RELEASE = .45;
  const throwWind = new THREE.Vector3(-.12, -.18, -.06);
  const throwRelease = new THREE.Vector3(-.04, -.34, -.68);
  const throwHandRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.05, .20, .30));
  function startThrow(kind, time) {
    throwKind = throwMeshes[kind] ? kind : '';
    throwStarted = time;
  }
  function cancelThrow() {
    throwStarted = -Infinity;
    throwKind = '';
    for (const mesh of Object.values(throwMeshes)) mesh.visible = false;
  }

  const desiredWrist = new THREE.Vector3();
  const magWrist = new THREE.Vector3();
  const boltWrist = new THREE.Vector3();
  const pouchWrist = new THREE.Vector3(), loadedWrist = new THREE.Vector3();
  const portWrist = new THREE.Vector3();
  const portRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.05, .10, .24));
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
  carbine.add(...housing.children.filter(child => ![mag,spareMag,carbine,shotgun,smg,gatling,pistol,pistolDot].includes(child)));
  carbineFinishes = shadeModel(carbine,housing.scale);
  for (const root of [shotgun,smg,gatling,dmr,doubleBarrel,lmg,rpg]) shadeModel(root,housing.scale);
  baseShell.add(carbine,shotgun,smg,gatling,dmr,doubleBarrel,lmg,rpg,pistol,pistolDot);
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

  const procedural = { carbine, shotgun, smg, gatling, dmr, doublebarrel: doubleBarrel, lmg, rpg, pistol };
  const setMagPart = (index, show) => {
    mag.children[index].visible = spareMag.children[index].visible = show;
  };
  let currentWeapon = '', contactShapes = [];
  let suppressSightDot = false;
  let attackStarted = -Infinity;
  function meleeStrike(time) {
    attackStarted = time;
  }
  const defaultTrigger=anchors.triggerGrip.clone(), defaultTriggerRotation=triggerRotation.clone();
  const previousWrist=new THREE.Quaternion(), previousRightWrist=new THREE.Quaternion(), palmProbe=new THREE.Vector3();
  function setWeapon(id) {
    cancelThrow();
    currentWeapon=id;rig.contactWeapon=null;
    anchors.triggerGrip.copy(defaultTrigger);
    triggerRotation.copy(defaultTriggerRotation);
    supportRotation.identity();
    const special = imported.get(id);
    const meleeRig = meleeRigs.get(id);
    for (const [key, data] of meleeRigs) data.rig.visible = key === id;
    boltAction = id === 'l96';
    if (sniperBolt) sniperBolt.visible = boltAction;
    anchors.chargingHandle.copy(originalHandle);
    baseShell.visible = !special && !meleeRig;
    for (const [key, group] of Object.entries(procedural)) group.visible = !special && !meleeRig && key === id;
    pistolDot.visible = !special && !meleeRig && id === 'pistol' && pistolTactical;
    for (const [key, group] of imported) {
      for (const part of group.parts) part.visible = key === id;
    }
    const rifleMagShown = !special && id === 'carbine';
    const shellMagShown = !special && id === 'shotgun';
    const smgMagShown = false;
    const pistolMagShown = !special && id === 'pistol';
    rifleMagParts.forEach((mesh, i) => {
      mesh.visible = spareMag.children[i].visible = rifleMagShown;
    });
    setMagPart(shellMagIndex, shellMagShown);
    setMagPart(smgMagIndex, smgMagShown);
    setMagPart(pistolMagIndex, pistolMagShown);
    spareTip.visible = rifleMagShown || shellMagShown;
    spareTip.position.z = id === 'shotgun' ? -.091 : id === 'smg' ? -.066 : id === 'gatling' ? -.070 : -.084;
    spareTip.position.y = id === 'shotgun' ? -.056 : id === 'smg' ? -.072 : id === 'gatling' ? -.060 : -.050;
    if (meleeRig) {
      sightCenter.set(0, .018, -.22);
      anchors.muzzle.set(0, 0, -.25);
      anchors.magazine.set(0, 0, 0);
      anchors.supportGrip.set(0, 0, .12);
    } else if (special) {
      const {source, offset} = special;
      const data = source.userData;
      sightCenter.fromArray(data.sight).add(offset);
      // pose() already places the rear sight .235 m in front of the camera.
      if (id !== 'pistol') sightCenter.z -= .235;
      anchors.muzzle.fromArray(data.muzzle).add(offset);
      anchors.supportGrip.fromArray(data.gripL).add(offset).add(new THREE.Vector3(-.019,-.035,.012));
      anchors.magazine.fromArray(data.mag).add(offset);
      anchors.magazine.x -= .03;
      if (boltAction) anchors.chargingHandle.copy(source.getObjectByName('moving-bolt').position).add(offset);
    } else {
      sightCenter.copy(originalSight);
      anchors.muzzle.copy(originalMuzzle);
      anchors.magazine.copy(originalMag);
      anchors.supportGrip.copy(left.wrist);
      if (id === 'shotgun') {
        // Anchors are authored in metres and lifted into weapon-model space.
        anchors.magazine.copy(shotgunRig.anchors.loadingPort).multiply(housing.scale).add(housing.position);
        anchors.supportGrip.copy(shotgunRig.anchors.support).multiply(housing.scale).add(housing.position);
        anchors.muzzle.copy(shotgunRig.anchors.muzzle).multiply(housing.scale).add(housing.position);
        sightCenter.copy(shotgunRig.anchors.sight).multiply(housing.scale).add(housing.position);
        // Put the palm, not the wrist, under the loading port.
        portWrist.copy(anchors.magazine).add(new THREE.Vector3(.024, -.032, .028))
          .sub(gripOffset.copy(HAND_GRIP.left).applyQuaternion(portRotation));
      } else if (id === 'smg') {
        anchors.magazine.copy(smgRig.anchors.magazine).multiply(housing.scale).add(housing.position);
        anchors.supportGrip.copy(smgRig.anchors.support).multiply(housing.scale).add(housing.position);
        anchors.muzzle.copy(smgRig.anchors.muzzle).multiply(housing.scale).add(housing.position);
        sightCenter.copy(smgRig.anchors.sight).multiply(housing.scale).add(housing.position);
      } else if (id === 'gatling') {
        const lift = point => point.clone().multiply(housing.scale).add(housing.position);
        anchors.magazine.copy(lift(gatlingRig.anchors.magazine));
        anchors.supportGrip.copy(lift(gatlingRig.anchors.support));
        anchors.muzzle.copy(lift(gatlingRig.anchors.muzzle));
        anchors.chargingHandle.copy(lift(gatlingRig.anchors.chargingHandle));
        sightCenter.copy(lift(gatlingRig.anchors.sight));
      } else if (id === 'dmr') {
        const lift = point => point.clone().multiply(housing.scale).add(housing.position);
        anchors.magazine.copy(lift(dmrRig.anchors.magazine));
        anchors.supportGrip.copy(lift(dmrRig.anchors.support));
        anchors.muzzle.copy(lift(dmrRig.anchors.muzzle));
        anchors.chargingHandle.copy(lift(dmrRig.anchors.chargingHandle));
        sightCenter.copy(lift(dmrRig.anchors.sight));
      } else if (id === 'doublebarrel') {
        const lift = point => point.clone().multiply(housing.scale).add(housing.position);
        anchors.magazine.copy(lift(doubleBarrelRig.anchors.magazine));
        anchors.supportGrip.copy(lift(doubleBarrelRig.anchors.support));
        anchors.muzzle.copy(lift(doubleBarrelRig.anchors.muzzle));
        sightCenter.copy(lift(doubleBarrelRig.anchors.sight));
      } else if (id === 'lmg') {
        const lift = point => point.clone().multiply(housing.scale).add(housing.position);
        anchors.magazine.copy(lift(lmgRig.anchors.magazine));
        anchors.supportGrip.copy(lift(lmgRig.anchors.support));
        anchors.muzzle.copy(lift(lmgRig.anchors.muzzle));
        anchors.chargingHandle.copy(lift(lmgRig.anchors.chargingHandle));
        sightCenter.copy(lift(lmgRig.anchors.sight));
      } else if (id === 'rpg') {
        const lift = point => point.clone().multiply(housing.scale).add(housing.position);
        anchors.magazine.copy(lift(rpgRig.anchors.magazine));
        anchors.supportGrip.copy(lift(rpgRig.anchors.support));
        anchors.muzzle.copy(lift(rpgRig.anchors.muzzle));
        anchors.chargingHandle.copy(lift(rpgRig.anchors.chargingHandle));
        sightCenter.copy(lift(rpgRig.anchors.sight));
      } else if (id === 'pistol') {
        anchors.magazine.set(0, -.09, .028).multiply(housing.scale).add(housing.position);
        anchors.muzzle.set(0, .052, -.13).multiply(housing.scale).add(housing.position);
        sightCenter.set(0, .068, -.02).multiply(housing.scale).add(housing.position);
      } else {
        anchors.magazine.y = -.17 * housing.scale.y;
      }
    }
    if (!meleeRig) applyGrip(id);
    // Keep the shared reticle on the actual sight of every weapon; the SMG has
    // its own emissive dot inside the lens.
    // The shared reticle lives inside the housing (and therefore inherits its
    // .51/.65/.90 scale), while sightCenter is expressed in weapon-model space.
    // Convert before assigning, otherwise the dot sits low and 5 cm forward of
    // the lens and is hidden by the optic shell.
    dot.position.copy(sightCenter).sub(housing.position).divide(housing.scale);
    dot.scale.setScalar(id === 'smg' ? .45 : id === 'gatling' ? .50 : id === 'dmr' ? .38 : 1);
    suppressSightDot = id === 'smg' || id === 'gatling' || id === 'doublebarrel' || id === 'lmg' || id === 'rpg';
    boltCarrier.visible = id === 'carbine';
    const data=special?.source.userData;
    contactShapes=meleeRig ? [] : (data?.gripDef?.R ?? [{c:[0,.015,-.30],h:[.035,.035,.13],r:.008}]).map(gripShape);
    rig.weapon=id;
    muzzle.position.copy(anchors.muzzle);
    muzzle.position.z-=guns[id]?.lengthAdded??0;
    mountAttachments(id,anchors,sightCenter);
  }
  const meleeEuler = new THREE.Euler();
  const meleeWrist = new THREE.Vector3(), meleeHeel = new THREE.Vector3(-.014,.012,0);
  const meleeShoulder = new THREE.Vector3(), meleeElbow = new THREE.Vector3();
  function poseMelee(time) {
    const data = meleeRigs.get(currentWeapon);
    if (!data) return;
    model.updateMatrix();
    bodyToModel.copy(model.matrix).invert();

    // Normalised strike time. The wind-up pulls the blade in, the hit drives it
    // across the screen, and the recovery settles back into the guard.
    const u = THREE.MathUtils.clamp((time - attackStarted) / .34, 0, 1);
    const wind = THREE.MathUtils.smoothstep(u, 0, .22) * (1 - THREE.MathUtils.smoothstep(u, .22, .40));
    const hit = THREE.MathUtils.smoothstep(u, .18, .38) * (1 - THREE.MathUtils.smoothstep(u, .52, .88));

    let x = Math.sin(time * 1.15) * .0015;
    let y = Math.cos(time * 1.7) * .0012;
    let z = 0;
    // Wrist motion lags the translation slightly during the return.
    const settle = THREE.MathUtils.smoothstep(u,.58,.84) * (1-THREE.MathUtils.smoothstep(u,.84,1));
    let rx = .012*Math.sin(time*1.7) - .055*settle;
    let ry = .014*Math.sin(time*1.15+.6);
    let rz = .018*Math.cos(time*1.15) + .075*settle;
    if (data.style === 'thrust') {
      z += wind * .070;
      y -= wind * .012;
      rx -= wind * .16;
      x -= hit * .020;
      z -= hit * .185;
      y += hit * .022;
      rx += hit * .20;
      ry -= hit * .10;
    } else if (data.style === 'cleave') {
      x += wind * .090;
      y += wind * .040;
      z += wind * .060;
      ry += wind * .55;
      rz += wind * .32;
      x -= hit * .095;
      y -= hit * .018;
      z -= hit * .045;
      ry -= hit * .45;
      rx += hit * .18;
      rz -= hit * .30;
    } else {
      x += wind * .055;
      y += wind * .045;
      z += wind * .030;
      ry += wind * .36;
      rz += wind * .30;
      x -= hit * .075;
      y += hit * .026;
      z -= hit * .025;
      ry -= hit * .30;
      rx += hit * .22;
      rz -= hit * .35;
    }

    data.rig.position.set(data.base.position.x + x, data.base.position.y + y, data.base.position.z + z);
    meleeEuler.set(data.base.rotation.x + rx, data.base.rotation.y + ry, data.base.rotation.z + rz);
    data.rig.quaternion.setFromEuler(meleeEuler);
    data.rig.scale.setScalar(data.base.scale);

    left.root.visible = false;
    right.root.visible = false;
    poseLeftSleeve.setVisible(true);
    guard.root.position.set(-.305 - .036*hit, -.071 - .05*hit + .003*Math.sin(time*1.7), -.009);
    guard.root.rotation.set(.16, -1.02, -.49);
    poseLeftSleeve(shoulder.set(-.28,-.34,-.12).applyMatrix4(bodyToModel),
      elbow.set(-.49,-.32,-.12).applyMatrix4(bodyToModel), guard.root.position, guard.root.quaternion,
      sleeveStart.set(-.56,-.42,.02).applyMatrix4(bodyToModel), time, guard.palmHeel);
    poseRightSleeve.setVisible(true);

    meleeWrist.copy(data.hand.wrist).multiplyScalar(data.base.scale)
      .applyQuaternion(data.rig.quaternion).add(data.rig.position);
    meleeShoulder.set(.27, -.38, -.18).applyMatrix4(bodyToModel);
    meleeElbow.set(.24, -.48, -.015).applyMatrix4(bodyToModel);
    poseRightSleeve(meleeShoulder, meleeElbow, meleeWrist, data.rig.quaternion,
      sleeveStart.set(.46, -.64, -.04).applyMatrix4(bodyToModel), time, meleeHeel);

    rig.phase = u > 0 && u < 1 ? 'melee-' + data.style : 'melee-guard';
    rig.wristError = 0;
    rig.elbowError = 0;
    rig.palmGap = 0;
    rig.penetration = 0;
    rig.wristAngleJump = 0;
    rig.shoulderCompensation = 0;
    rig.oldMagazine = false;
    rig.spareMagazine = false;
    rig.contactWeapon = null;
  }

  function poseReload(progress, aim = 0, kick = 0, time = 0, cycle = 0, release = 0, spin = 0, interaction = null) {
    const meleeData = meleeRigs.get(currentWeapon);
    guard.root.visible = !!meleeData;
    if (meleeData) { poseMelee(time); return; }
    const shotgunActive = currentWeapon === 'shotgun';
    const smgActive = currentWeapon === 'smg';
    const gatlingActive = currentWeapon === 'gatling';
    const dmrActive = currentWeapon === 'dmr';
    const doubleBarrelActive = currentWeapon === 'doublebarrel';
    const lmgActive = currentWeapon === 'lmg';
    const rpgActive = currentWeapon === 'rpg';
    const customMagActive = dmrActive || doubleBarrelActive || lmgActive || rpgActive;
    if (smgActive) {
      smgRig.pose({ kick, reload: progress, time, aim });
      anchors.supportGrip.copy(smgRig.supportAnchor).add(housing.position);
      anchors.magazine.copy(smgRig.magAnchor).add(housing.position);
      anchors.muzzle.copy(smgRig.anchors.muzzle).multiply(housing.scale).add(housing.position);
    }
    if (gatlingActive) {
      // The rotary gun has no magazine to strip: the support hand leaves the
      // carry handle, drops the empty can, swings a fresh one up and reconnects the
      // belt before settling back under the barrels.
      gatlingRig.pose({ spin, kick, reload: progress, time, aim });
      // supportAnchor is the palm contact on the carry handle. The wrist sits
      // behind it by the hand-local grip offset, exactly as applyGrip() solved
      // it when the weapon was equipped.
      anchors.supportGrip.copy(gatlingRig.supportAnchor).multiply(housing.scale).add(housing.position)
        .sub(supportWristOffset);
      anchors.magazine.copy(gatlingRig.magAnchor).multiply(housing.scale).add(housing.position);
      anchors.muzzle.copy(gatlingRig.anchors.muzzle).multiply(housing.scale).add(housing.position);
      anchors.chargingHandle.copy(gatlingRig.anchors.chargingHandle).multiply(housing.scale).add(housing.position);
    }
    if (dmrActive) dmrRig.pose({ reload: progress, kick, time, aim });
    if (doubleBarrelActive) doubleBarrelRig.pose({ reload: progress, kick, time, aim });
    if (lmgActive) lmgRig.pose({ reload: progress, kick, time, aim });
    if (rpgActive) rpgRig.pose({ reload: progress, kick, time, aim });
    if (shotgunActive) {
      // The pump rides the firing cycle, then runs again at the tail of a
      // shell-by-shell load, exactly like working the action for real.
      const cyclePump = cycle > 0 && cycle < 1 ? cycle : 0;
      const reloadPump = progress > .885 ? Math.min(1, (progress - .885) / .115) : 0;
      shotgunRig.pose({ pump: Math.max(cyclePump, reloadPump), reload: progress, kick, time });
      // supportAnchor is authored in metres, and the metric group cancels the
      // housing scale, so metres + housing offset is already model space.
      anchors.supportGrip.copy(shotgunRig.supportAnchor).add(housing.position).sub(supportWristOffset);
      anchors.muzzle.copy(shotgunRig.anchors.muzzle).multiply(housing.scale).add(housing.position);
      handShells.visible = progress > .02 && progress < .995;
    } else if (doubleBarrelActive) {
      handShells.visible = progress > .02 && progress < .995;
    } else handShells.visible = false;
    left.root.visible = true;
    right.root.visible = true;
    poseLeftSleeve.setVisible(true);
    poseRightSleeve.setVisible(true);
    const ramp = (start, end) => THREE.MathUtils.smoothstep(progress, start, end);
    let portBlend = 0;
    const reachMag = ramp(.035, .22);
    const extract = ramp(.22, .37);
    const clearOld = ramp(.37, .49);
    const seekPouch = ramp(.37, .51);
    const raiseSpare = ramp(.52, .69);
    const seat = ramp(.69, .77);
    const noRack = currentWeapon === 'doublebarrel' || currentWeapon === 'lmg' || currentWeapon === 'rpg';
    const reachBolt = boltAction || noRack ? 0 : ramp(.77, .86);
    const returnHand = boltAction || noRack ? ramp(.78,.96) : ramp(.91,1);
    const rack = ramp(.86, .895) - ramp(.895, .925);

    model.updateMatrix();
    bodyToModel.copy(model.matrix).invert();
    shoulder.copy(anchors.shoulder).applyMatrix4(bodyToModel);
    pouchWrist.set(-.35, -.72, -.52).applyMatrix4(bodyToModel);
    mag.position.set(-extract * .028 - clearOld * .08, -extract * .155 - clearOld * .55, -.031 * extract + clearOld * .16);
    mag.rotation.set(-.15 * extract - .38 * clearOld, .12 * clearOld, -.09 * clearOld);
    const oldMagazine = progress < .47;
    mag.visible = !shotgunActive && !smgActive && !gatlingActive && !customMagActive && (oldMagazine || progress >= .77);
    if (progress >= .77) {
      mag.position.set(0, 0, 0);
      mag.rotation.set(0, 0, 0);
    }
    spareMag.visible = !shotgunActive && !smgActive && !gatlingActive && !customMagActive && progress >= .515 && progress < .77;
    spareMatrix.set(-.35 * (1 - seat), .26 * (1 - raiseSpare), -.21 * (1 - raiseSpare));
    spareRotation.setFromEuler(spareMatrix);
    loadedWrist.copy(anchors.magazine).add(magWrist.set(-.055, -.146, .035).multiplyScalar(1 - seat));
    loadedWrist.lerpVectors(pouchWrist, loadedWrist, raiseSpare);
    const p9Slide=imported.get('pistol')?.parts[0]?.getObjectByName('slide');
    if(p9Slide)p9Slide.position.z=Math.min(.034,kick*.034);
    boltCarrier.position.z = .078 * rack + (progress === 0 ? Math.min(.067,kick*.055) : 0);
    boltWrist.copy(boltCarrier.position).multiply(housing.scale).add(anchors.chargingHandle);

    if (shotgunActive) {
      // The support hand leaves the forend, hovers under the loading port and
      // pushes one shell in per beat of the reload.
      const enter = ramp(.025, .15) * (1 - ramp(.885, .995));
      const phase = THREE.MathUtils.clamp((progress - .12) / .74, 0, 1) * 6;
      const frac = phase - Math.floor(phase);
      const dip = Math.sin(Math.PI * THREE.MathUtils.clamp((frac - .26) / .58, 0, 1));
      portBlend = enter * (.55 + .45 * dip);
      desiredWrist.copy(portWrist).lerp(anchors.supportGrip, 1 - enter);
      desiredWrist.y += enter * (1 - dip) * .042;
      desiredWrist.x += enter * (1 - dip) * .030;
      desiredWrist.z += enter * (1 - dip) * .026;
      desiredWrist.x -= .020 * 4 * enter * (1 - enter);
    } else if (gatlingActive) {
      // The support hand tracks the ammo can itself while it is being pulled
      // clear, then reaches down out of frame for the fresh can.
      const hold = ramp(.025, .170) * (1 - ramp(.710, .820));
      const fetch = ramp(.300, .500) * (1 - ramp(.690, .800));
      magWrist.copy(anchors.magazine).add(new THREE.Vector3(-.035, -.030, .018));
      desiredWrist.lerpVectors(anchors.supportGrip, magWrist, hold);
      desiredWrist.lerp(pouchWrist, fetch * .68);
      if (progress >= .800) desiredWrist.lerp(anchors.supportGrip, ramp(.800, .960));
      desiredWrist.x -= .030 * 4 * hold * (1 - hold);
    } else if (progress < .37) {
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
    if (smgActive) {
      // The magazine is a metre-space assembly inside its own group. Track its
      // real grip point instead of the generic carbine magazine transform, and
      // skip the carbine bolt-rack path (the SMG's charging handle is far forward).
      const hold = ramp(.025, .145) * (1 - ramp(.760, .930));
      magWrist.copy(anchors.magazine).add(smgMagOffset);
      desiredWrist.lerpVectors(anchors.supportGrip, magWrist, hold);
      if (progress > .430 && progress < .540) {
        const away = Math.sin(Math.PI * THREE.MathUtils.clamp((progress - .430) / .110, 0, 1));
        desiredWrist.lerp(pouchWrist, away * .75);
      }
      if (progress >= .780) desiredWrist.lerp(anchors.supportGrip, ramp(.800, .960));
    }
    // Throw override: the support hand leaves the weapon, cocks back beside the head
    // and drives forward. The projectile is spawned by the game at THROW_RELEASE, so
    // the grenade leaves the hand exactly when the arm is extended.
    const throwU = (time - throwStarted) / THROW_DURATION;
    const throwing = throwU >= 0 && throwU < 1;
    if (throwing) {
      const u = THREE.MathUtils.clamp(throwU, 0, 1);
      if (u < .30) desiredWrist.lerpVectors(anchors.supportGrip, throwWind, THREE.MathUtils.smoothstep(u, 0, .30));
      else if (u < .55) desiredWrist.lerpVectors(throwWind, throwRelease, THREE.MathUtils.smoothstep(u, .30, THROW_RELEASE));
      else desiredWrist.lerpVectors(throwRelease, anchors.supportGrip, THREE.MathUtils.smoothstep(u, .55, 1));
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
    rightArmStart.set(.21, -.27, .06).applyMatrix4(bodyToModel);
    sleeveStart.set(.21, -.24, .11).applyMatrix4(bodyToModel);
    if (gatlingActive) {
      // Carrying arm comes horizontally from the screen edge, not up from
      // the rifle shoulder/elbow pose. All points are local to this gun.
      rightArmStart.copy(right.root.position).add(new THREE.Vector3(.48, -.035, .16));
      rightElbow.copy(right.root.position).add(new THREE.Vector3(.28, -.015, .07));
      sleeveStart.copy(rightArmStart).add(new THREE.Vector3(.12, -.025, .04));
    }
    left.root.position.copy(desiredWrist);

    // The support palm and finger arc are modeled around the actual handguard.
    handRotation.copy(supportRotation).slerp(magazineRotation, Math.min(1, onMag));
    handRotation.slerp(handleRotation, onBolt);
    if (shotgunActive) handRotation.slerp(portRotation, portBlend);
    if (throwing) {
      handRotation.copy(supportRotation)
        .slerp(throwHandRotation, THREE.MathUtils.smoothstep(throwU, .02, .18));
    }
    if (interaction && !throwing && !progress) {
      const t=interaction.elapsed;
      const reach=THREE.MathUtils.smoothstep(Math.min(t,interaction.total-t),0,.27);
      const pulse=.5+.5*Math.sin(t*11);
      magWrist.set(-.085,-.19+.022*pulse,-.38-.035*pulse).applyMatrix4(bodyToModel);
      left.root.position.lerp(magWrist,reach);
      handRotation.slerp(throwHandRotation,reach*.8);
    }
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
    const throwCurl = throwing ? (throwU < THROW_RELEASE ? .58 : .16) : null;
    left.pose(throwCurl ?? Math.min(.88, moving * .72 + release*.75), 0,
      contactActive && !throwing ? contactFor(left) : null);
    right.pose(0, THREE.MathUtils.clamp(kick * 2.1, 0, 1),contactActive?contactFor(right):null);
    if (spareMag.visible) {
      spareMag.quaternion.copy(spareRotation);
      spareMag.position.copy(anchors.magazine).sub(housing.position).divide(housing.scale)
        .applyQuaternion(spareRotation).negate();
      spareMag.position.add(magWrist.copy(left.root.position).sub(housing.position).divide(housing.scale));
    }
    rig.oldMagazine = oldMagazine;
    rig.spareMagazine = spareMag.visible;
    if (!gatlingActive) solveArm(rightArmStart,right,rightElbow,rightBend,1);
    poseRightSleeve(rightArmStart,rightElbow,right.root.position,right.root.quaternion,sleeveStart,time,right.palmHeel);
    rig.shoulderCompensation=solveArm(shoulder,left,elbow,elbowBend,-1);
    poseLeftSleeve(shoulder, elbow, left.root.position, left.root.quaternion,
      sleeveStart.set(-.21, -.24, .11).applyMatrix4(bodyToModel), time, left.palmHeel);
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
    rig.phase = throwing ? (throwU < THROW_RELEASE ? 'throw-windup' : 'throw-release')
      : cycle > 0 ? 'bolt' : progress === 0 ? 'support' : progress < .11 ? 'release'
      : progress < .22 ? 'grab' : progress < .41 ? 'extract'
      : progress < .52 ? 'pouch' : progress < .69 ? 'fetch' : progress < .77 ? 'insert'
      : progress < .93 ? 'rack' : 'return';
    const showGrenade = throwing && throwU < THROW_RELEASE;
    for (const [kind, mesh] of Object.entries(throwMeshes)) mesh.visible = showGrenade && kind === throwKind;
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
    const heavy = currentWeapon === 'gatling' ? 1.45 : 1;
    const width = (0.85 + Math.random() * 0.3) * (1 - 0.4 * aim) * heavy;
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
    if (meleeWeapons.includes(id)) {
      const wrapper = new THREE.Group();
      const canonical = createMeleeWeapon(id);
      canonical.rotation.y = Math.PI;
      wrapper.add(canonical);
      wrapper.updateMatrixWorld(true);
      const transform = a => new THREE.Vector3(...a).applyMatrix4(canonical.matrixWorld).toArray();
      wrapper.userData.weapon = { id, grip: transform([0, 0, 0]), support: transform([0, 0, .11]),
        magazine: transform([0, 0, .08]), muzzle: transform([0, 0, -.25]), parts: [] };
      wrapper.traverse(part => part.layers.set(0));
      return wrapper;
    }
    const special=imported.get(id);
    const source=special?.source ?? {carbine,shotgun,smg,gatling,dmr,doublebarrel:doubleBarrel,lmg,rpg,pistol}[id];
    if(!source)return null;
    const canonical=new THREE.Group();canonical.name='weapon-'+id;
    if(special){canonical.add(source.getObjectByName('body').clone(),source.getObjectByName('magazine').clone());}
    else {
      const body=source.clone();body.visible=true;canonical.add(body);
      const magazine=new THREE.Group();
      const selected=id==='carbine'?rifleMagParts:id==='shotgun'?[shellMagazine]:[];
      for(const part of selected){const copy=part.clone();copy.visible=true;magazine.add(copy);}canonical.add(magazine);
      canonical.scale.copy(housing.scale);
    }
    if(id==='smg')canonical.traverse(o=>{
      if(o.name==='smg-stock'){o.scale.set(1,1,1);o.position.z=0;}
      if(o.name==='smg-magazine'){o.visible=true;o.position.set(0,-.002,-.060);o.rotation.set(0,0,0);}
      if(o.name==='smg-spare-magazine')o.visible=false;
    });
    if(id==='gatling')canonical.traverse(o=>{
      if(o.name==='gatling-rotor')o.rotation.z=0;
      if(o.name==='gatling-ammo-box'){o.visible=true;o.position.set(-.270,-.190,.020);o.rotation.set(0,0,0);}
      if(o.name==='gatling-spare-ammo-box')o.visible=false;
      if(o.name==='gatling-feed-cover')o.rotation.set(0,0,0);
    });
    const wrapper=new THREE.Group();wrapper.add(canonical);canonical.rotation.y=Math.PI;
    wrapper.updateMatrixWorld(true);
    const data=special?.source.userData?.weapon ?? source.userData?.weapon ?? source.userData;
    const transform=a=>new THREE.Vector3(...a).applyMatrix4(canonical.matrixWorld).toArray();
    const grip=data?.gripR ?? [0,-.09,.055], support=data?.gripL ?? [0,-.015,-.34];
    const muzzleAt=data?.muzzle ?? [0,.026,-.635];
    wrapper.userData.weapon={id,grip:transform(grip),support:transform(support),magazine:transform(data?.mag??[0,-.17,-.091]),muzzle:transform(muzzleAt),parts:data?.parts??['magazine']};
    wrapper.traverse(part=>part.layers.set(0));return wrapper;
  }
  let pistolTactical = false;
  function setPistolVariant(variant) {
    pistolTactical = variant === 'tactical';
    pistolFrame.color.set(pistolTactical ? '#8a7a58' : '#2a2d2b');
    const p9=imported.get('pistol');
    if (p9.source.getObjectByName('p9-tactical').visible !== pistolTactical) {
      p9.source=finishedSidearm(pistolTactical);
      // Keep the rig's attachment transforms while swapping the whole slide.
      // The iron sights and reflex sight have different geometry and eye lines.
      const body=p9.parts[0];
      body.clear();
      body.add(...p9.source.getObjectByName('body').clone().children);
      body.traverse(part=>{part.layers.mask=body.layers.mask;});
    }
    if(currentWeapon==='pistol')setWeapon('pistol');
  }
  setWeapon(primary);
  setPistolVariant('standard');
  function setAmmo(id, count) {
    if (id === 'doublebarrel') doubleBarrelRig.setAmmo(count);
    else if (id === 'rpg') rpgRig.setAmmo(count);
  }
  return { model, worldWeapon, weaponData, setVariant, setPistolVariant, setWeapon, setAmmo, poseReload, meleeStrike,
    startThrow, cancelThrow, throwReleaseTime: THROW_RELEASE * THROW_DURATION,
    throwOrigin: target => target.set(.028, .062, -.082).applyMatrix4(left.root.matrixWorld),
    setRigDebug, rig, sightCenter, dot,
    get suppressSightDot() { return suppressSightDot; },
    shotgun: shotgunRig, poseShotgun: state => shotgunRig.pose(state), gatling: gatlingRig, gripDebug: () => gripDebug,
    sleeves: { left: poseLeftSleeve, right: poseRightSleeve },
    flash: { muzzle, light, smoke: puffs.map(item => item.puff), ignite, setStrength, updateSmoke, clearSmoke } };
}
