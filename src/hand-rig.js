import * as THREE from 'three';
import { updateSurfaceNormals } from './surface-normals.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createFieldWatch } from './field-watch.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm } from './dock-materials.js';

function texture(canvas, color = false) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  return map;
}

export async function sleeveMaterial() {
  const loader = new THREE.TextureLoader();
  const [map, normalMap] = await Promise.all([
    loader.loadAsync('/materials/field-ripstop.webp'),
    loader.loadAsync('/materials/field-ripstop-normal.webp'),
  ]);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = normalMap.anisotropy = 8;
  return new THREE.MeshStandardMaterial({color:0xc3bdac,map, normalMap, normalScale: new THREE.Vector2(.67,.67), roughness:.94});
}

// Rigid stitched panels all follow one transform. Batch each finish once.
function batchPanels(group) {
  const batches = new Map();
  for (const mesh of group.children.slice()) {
    mesh.updateMatrix();
    mesh.geometry.applyMatrix4(mesh.matrix);
    const batch = batches.get(mesh.material) ?? [];
    batch.push(mesh.geometry);
    batches.set(mesh.material, batch);
    group.remove(mesh);
  }
  for (const [finish, geometries] of batches) {
    group.add(new THREE.Mesh(mergeGeometries(geometries),finish));
    geometries.forEach(geometry => geometry.dispose());
  }
}

// A tileable cellular height field gives molded rubber and leather shallow, irregular pores.
let grainMap;
export function surfaceGrain() {
  if (grainMap) return grainMap;
  const size = 128, cells = 16;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(size, size);
  const centers = Array.from({length: cells * cells}, (_, i) => [
    .18 + .64 * fbm(i * 3.7, 11.3), .18 + .64 * fbm(5.7, i * 4.1)
  ]);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x * cells / size, v = y * cells / size;
    let nearest = Infinity, second = Infinity;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = Math.floor(u) + i, cy = Math.floor(v) + j;
      const center = centers[((cy + cells) % cells) * cells + (cx + cells) % cells];
      const d = (cx + center[0] - u) ** 2 + (cy + center[1] - v) ** 2;
      if (d < nearest) { second = nearest; nearest = d; }
      else if (d < second) second = d;
    }
    const h = 154 + 80 * THREE.MathUtils.smoothstep(second - nearest, 0, .60);
    pixels.data.set([h, h, h, 255], (y * size + x) * 4);
  }
  ctx.putImageData(pixels, 0, 0);
  grainMap = texture(canvas);
  grainMap.repeat.set(3, 3);
  return grainMap;
}

let finishes;
function gloveFinishes() {
  if (finishes) return finishes;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(128,128);
  for (let y=0; y<128; y++) for (let x=0; x<128; x++) {
    const i = (y*128+x)*4;
    const twill = Math.cos((x+y)*Math.PI/4) * Math.sin((x-y)*Math.PI/2);
    const v = 155 + 42*twill + 32*(fbm(x*.64,y*.64)-.5);
    pixels.data.set([v,v,v,255],i);
  }
  ctx.putImageData(pixels,0,0);
  const weave = texture(canvas);
  const dye = texture(canvas,true);
  dye.repeat.set(2,2);
  const grain = surfaceGrain();
  finishes = {
    textile: new THREE.MeshPhysicalMaterial({color:0x827b69, map:dye, bumpMap:weave, bumpScale:.00023,
      roughness:.92, sheen:.32, sheenColor:0xa69e87, sheenRoughness:.9}),
    leather: new THREE.MeshStandardMaterial({color:0x50473a, roughness:.76, roughnessMap:grain, bumpMap:grain, bumpScale:.00032}),
    armor: new THREE.MeshStandardMaterial({color:0x373831, roughness:.55, roughnessMap:grain, bumpMap:grain, bumpScale:.00011}),
    thread: new THREE.MeshStandardMaterial({color:0x93876c, roughness:.94}),
  };
  return finishes;
}

const leftWrist = [-.026,-.058,-.263];
const rightWrist = [.028,-.098,.072];
const rightDigits = [
  [[.025,-.014,.036],[.030,-.016,.010],[.030,-.019,-.014],[.020,-.020,-.032],[.003,-.016,-.034]],
  [[.025,-.032,.036],[.032,-.035,.010],[.033,-.038,-.016],[.024,-.040,-.036],[.002,-.042,-.041],[-.014,-.042,-.034]],
  [[.025,-.050,.035],[.032,-.053,.008],[.032,-.056,-.016],[.024,-.058,-.034],[.002,-.060,-.039],[-.012,-.060,-.032]],
  [[.023,-.068,.034],[.030,-.070,.008],[.030,-.072,-.014],[.022,-.074,-.030],[.002,-.074,-.034],[-.010,-.072,-.026]],
  [[-.020,-.022,.038],[-.030,-.026,.012],[-.034,-.033,-.008],[-.032,-.038,-.026],[-.024,-.038,-.036]],
];
const leftDigits = [-.369,-.353,-.337,-.321,-.361].map((z,i) => {
  const sign = i === 4 ? -1 : 1;
  const lift = [1,1.03,.98,.90,.95][i];
  return [[.022,-.021],[.032,-.005],[.034,.010],[.028,.025*lift],[.012,.033*lift]]
    .map(([x,y]) => [sign*x,y,z]);
});

export function createGlove(side) {
  const left = side === 'left';
  const root = new THREE.Group();
  const skin = new THREE.Group();
  const wrist = new THREE.Vector3(...(left ? leftWrist : rightWrist));
  skin.position.copy(wrist).negate();
  root.add(skin);
  const {textile,leather,armor,thread} = gloveFinishes();
  function add(geometry, material, x,y,z) {
    const mesh = new THREE.Mesh(geometry,material);
    mesh.position.set(x,y,z);
    skin.add(mesh);
    return mesh;
  }
  // Build the palm in its dorsal plane, including scalloped knuckle protection
  // and the sewn leather reinforcement beneath the molded shells.
  const palm = new THREE.Group();
  palm.position.set(left ? 0 : .002,left ? -.020 : -.048,left ? -.345 : .044);
  if (left) palm.rotation.x = Math.PI/2;
  skin.add(palm);
  function panel(w,h,d,r,mat,x,y,z) {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w,h,d,4,r),mat);
    mesh.position.set(x,y,z);
    palm.add(mesh);
    return mesh;
  }
  panel(.055,.078,.025,.011,textile,0,0,0);
  panel(.049,.054,.012,.006,leather,0,-.004,.009);
  for (let i=0;i<4;i++) {
    const x = (i-1.5)*.012;
    const pad = panel(.013,.022,.010,.005,armor,x,.018-.002*Math.abs(i-1.5),.013);
    pad.rotation.z = (i-1.5)*.07;
    panel(.007,.025,.005,.0024,leather,x,-.006,.015).rotation.z = (i-1.5)*.08;
  }
  for (let j=0;j<5;j++) panel(.003,.0008,.001,.0004,thread,(j-2)*.008,-.025,.015);
  // Follow the curved reinforcement edge with paired runs of inset saddle stitching.
  for (const side of [-1, 1]) {
    for (let j = 0; j < 8; j++) {
      const y = -.023 + j * .005;
      const x = side * (.0205 - .002 * Math.cos(j * Math.PI / 5));
      const stitch = new THREE.Mesh(new THREE.OctahedronGeometry(1), thread);
      stitch.scale.set(.00065,.0015,.00065);
      stitch.rotation.z = side * .13;
      stitch.position.set(x,y,.0151);
      palm.add(stitch);
    }
  }
  batchPanels(palm);
  const cuffStart = new THREE.Vector3(...(left ? [-.004,-.032,-.307] : [.010,-.080,.050]));
  const cuffAxis = wrist.clone().sub(cuffStart).normalize();
  const cuffRotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),cuffAxis);
  for (const [t,r,length,mat] of [[.5,.025,wrist.distanceTo(cuffStart)+.012,textile],[.64,.026,.017,leather],[.48,.026,.002,thread],[.83,.026,.002,armor]]) {
    const cuff = add(new THREE.CylinderGeometry(r,r*.94,length,40),mat,0,0,0);
    cuff.position.lerpVectors(cuffStart,wrist,t);
    cuff.quaternion.copy(cuffRotation);
  }
  const strap = add(new RoundedBoxGeometry(.026,.012,.008,3,.003),armor,0,0,0);
  strap.position.lerpVectors(cuffStart,wrist,.65);
  strap.position.z += .019;
  strap.quaternion.copy(cuffRotation);
  const curves = (left ? leftDigits : rightDigits).map((row,i) => {
    const rest = row.map(p => new THREE.Vector3(...p));
    const curve = new THREE.CatmullRomCurve3(rest.map(p=>p.clone()));
    const surface = createSurface(skin,43,20,()=>1,textile);
    const plate = add(new RoundedBoxGeometry(.012,.018,.006,4,.003),armor,0,0,0);
    // Gloved fingers are thicker than bare ones and the old taper pulled the tips into a
    // point, which is what read as "too thin" up close.
    return {rest,curve,surface,plate,radius:[.0098,.0103,.0095,.0084,.0112][i]};
  });
  let lastOpen = -1, lastTrigger = -1;
  const contactProbe=new THREE.Vector3(),contactGradient=new THREE.Vector3();
  const outward = new THREE.Vector3(), lateral = new THREE.Vector3(), basis = new THREE.Matrix4();
  function pose(open=0, trigger=0, contact=null) {
    if (Math.abs(open-lastOpen)<.004 && Math.abs(trigger-lastTrigger)<.004 && !contact) return;
    lastOpen=open; lastTrigger=trigger;
    // Each digit answers the grip release a little differently; the same fan on all four
    // fingers was the other half of why the hand read as a rigid clamp.
    curves.forEach(({rest,curve,surface,plate,radius}, digit) => {
      const spread = [1, 1.08, 1.02, .88, .86][digit];
      curve.points.forEach((p,i) => {
        const t = i/(rest.length-1);
        p.copy(rest[i]);
        if (left) { p.x += (digit===4?-1:1)*open*t*.030*spread; p.y -= open*t*.024*spread; }
        else if (digit===0) { p.y -= trigger*t*.008; p.z += trigger*t*.010; }
      });
      // Adapt the upstream contact-distance constraint to this glove's curve controls.
      // Preserve the local stitched glove rather than importing a second hand skeleton.
      if(contact)for(let k=1;k<curve.points.length;k++){
        const p=curve.points[k], d=contact(p)-radius;
        if(d<0 && d>-.025){
          const e=.0005;
          contactGradient.set(
            contact(contactProbe.copy(p).add(new THREE.Vector3(e,0,0)))-contact(contactProbe.copy(p).add(new THREE.Vector3(-e,0,0))),
            contact(contactProbe.copy(p).add(new THREE.Vector3(0,e,0)))-contact(contactProbe.copy(p).add(new THREE.Vector3(0,-e,0))),
            contact(contactProbe.copy(p).add(new THREE.Vector3(0,0,e)))-contact(contactProbe.copy(p).add(new THREE.Vector3(0,0,-e))));
          if(contactGradient.lengthSq()>1e-12)p.addScaledVector(contactGradient.normalize(),Math.min(.012,-d));
        }
      }
      for (let j=0;j<surface.rings;j++) {
        const t = Math.min(1,j/36);
        curve.getPoint(t,ringCenter);
        curve.getTangent(t,tangent);
        const cap = Math.max(0,(j-36)/6)*Math.PI/2;
        const fold = Math.cos(2*Math.PI*(t-.33)*17)*Math.exp(-Math.pow((t-.33)*12,2));
        // Two soft bulges put the proximal and distal knuckles back into the silhouette; a
        // constant taper is what made the fingers look like drinking straws.
        const knuckles = 1 + .06*Math.exp(-Math.pow((t-.30)*7.5,2)) + .045*Math.exp(-Math.pow((t-.62)*7.5,2));
        const r = radius*(1-.14*t+.06*fold)*knuckles*Math.max(.012,Math.cos(cap));
        ringCenter.addScaledVector(tangent,Math.sin(cap)*radius*.78);
        setRing(surface,j,ringCenter,tangent,r,r*.90,left ? fingerPlane : reference);
      }
      invalidate(surface);
      curve.getPoint(.42,plate.position);
      curve.getTangent(.42,tangent);
      outward.set(plate.position.x, left ? plate.position.y-.014 : 0, left ? 0 : plate.position.z);
      lateral.crossVectors(tangent,outward).normalize();
      outward.crossVectors(lateral,tangent).normalize();
      plate.position.addScaledVector(outward,radius*.82);
      plate.quaternion.setFromRotationMatrix(basis.makeBasis(lateral,tangent,outward));
    });
  }
  pose();
  return {root,wrist,pose,palmPoint:new THREE.Vector3(left?0:.002,left?-.020:-.048,left?-.345:.044).sub(wrist)};
}

const fingerPlane = new THREE.Vector3(0,0,1);

// Each piece is a continuous surface sampled around a curved centerline.
function createSurface(root, rings, sides, shade, finish) {
  const columns = sides + 1;
  const positions = new THREE.Float32BufferAttribute(rings * columns * 3, 3);
  const normals = new THREE.Float32BufferAttribute(rings * columns * 3, 3);
  const uv = new THREE.Float32BufferAttribute(rings * columns * 2, 2);
  const colors = new THREE.Float32BufferAttribute(rings * columns * 3, 3);
  positions.setUsage(THREE.DynamicDrawUsage);
  normals.setUsage(THREE.DynamicDrawUsage);
  const indices = [], color = new THREE.Color();
  for (let ring = 0; ring < rings; ring++) {
    for (let side = 0; side < columns; side++) {
      const vertex = ring * columns + side;
      const u = side / sides, t = ring / (rings - 1);
      uv.setXY(vertex, u, t);
      color.setScalar(shade(u, t));
      colors.setXYZ(vertex, color.r * .92, color.g, color.b * .95);
      if (ring === rings - 1 || side === sides) continue;
      indices.push(vertex, vertex + 1, vertex + columns, vertex + columns, vertex + 1, vertex + columns + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('normal', normals);
  geometry.setAttribute('uv', uv);
  geometry.setAttribute('color', colors);
  const mesh = new THREE.Mesh(geometry, finish);
  mesh.frustumCulled = false;
  root.add(mesh);
  return { rings, sides, columns, positions, normals, geometry, mesh };
}


const ringCenter = new THREE.Vector3(), tangent = new THREE.Vector3();
const axis = new THREE.Vector3(), second = new THREE.Vector3();
const normal = new THREE.Vector3(), vertex = new THREE.Vector3();
const reference = new THREE.Vector3(0, 1, 0);
const acrossPalm = new THREE.Vector3(1, 0, 0);

function setRing(surface, ring, center, direction, width, thick, referenceAxis) {
  axis.copy(referenceAxis).addScaledVector(direction, -referenceAxis.dot(direction)).normalize();
  second.crossVectors(direction, axis).normalize();
  for (let i = 0; i <= surface.sides; i++) {
    const angle = Math.PI * 2 * i / surface.sides;
    const x = Math.cos(angle), y = Math.sin(angle);
    vertex.copy(center).addScaledVector(axis, width * x).addScaledVector(second, thick * y);
    normal.copy(axis).multiplyScalar(x / width).addScaledVector(second, y / thick).normalize();
    const cell = ring * surface.columns + i;
    surface.positions.setXYZ(cell, vertex.x, vertex.y, vertex.z);
    surface.normals.setXYZ(cell, normal.x, normal.y, normal.z);
  }
}

function invalidate(surface) {
  surface.positions.needsUpdate = surface.normals.needsUpdate = true;
}

export function createSleeve(root, fabric, wearsWatch = false) {
  const finish = fabric.clone();
  finish.vertexColors = true;
  const { armor, leather } = gloveFinishes();
  const webbing = armor.clone();
  webbing.vertexColors = true;
  webbing.roughness = .91;
  const rings = 81, sides = 36;
  const surface = createSurface(root, rings, sides, (u, t) => {
    if (wearsWatch && t >= .787 && t <= .851) {
      const hem = t < .802 || t > .836;
      return hem ? .53 : .85 + .12*Math.cos(u*Math.PI*36);
    }
    return .91 + .04 * Math.cos(t * 19 + u * 8);
  }, [finish, webbing, leather]);
  const watch = wearsWatch ? createFieldWatch() : null;
  if (watch) root.add(watch.root);
  const watchAt = .8125;
  const offsets = new Float32Array(rings * (sides + 1) * 2);
  let first = 0, previousMaterial = 0;
  // Cut the strap and cuff into the same deforming surface as the cloth.
  // Circumference is largest over the proximal forearm and narrows at the wrist bones.
  for (let j = 0; j < rings; j++) {
    const t = j / (rings - 1);
    const band = watch && Math.abs(t - watchAt) <= .0251;
    const cuff = t >= .914;
    const material = band ? 1 : cuff ? 2 : 0;
    if (previousMaterial !== material || j === rings - 1) {
      surface.geometry.addGroup(first * sides * 6, (j - first) * sides * 6, previousMaterial);
      first = j;
      previousMaterial = material;
    }
    const taper = THREE.MathUtils.smoothstep(t, .49, .97);
    const belly = Math.exp(-((t-.57)**2)/.012);
    const fullness = 1 - THREE.MathUtils.smoothstep(t, .57, .785);
    const width = .075 - .047*taper + .006*belly + .009*fullness;
    const depth = .064 - .040*taper + .005*belly + .007*fullness;
    for (let i = 0; i <= sides; i++) {
      const a = i * 2*Math.PI / sides;
      const grain = t * 63 + 3.4*Math.sin(a + 4*t) + 1.5*Math.cos(2*a - 6*t);
      const folds = .0033*Math.sin(grain) - .0017*Math.cos(2*grain);
      const edge = band ? .0033 : cuff ? .0025 : folds;
      const index = 2*(j*(sides+1)+i);
      offsets[index] = Math.cos(a)*(width + edge);
      offsets[index+1] = Math.sin(a)*(depth + edge);
    }
  }
  const points = Array.from({ length: 5 }, () => new THREE.Vector3());
  const curve = new THREE.CatmullRomCurve3(points);
  const forearm = new THREE.Vector3();
  const outward = new THREE.Vector3(), across = new THREE.Vector3(), frame = new THREE.Matrix4();
  function pose(shoulder, elbow, wrist, wristRotation, offscreen, time = 0) {
    forearm.set(0, 0, 1).applyQuaternion(wristRotation);
    points[0].copy(offscreen);
    points[1].lerpVectors(shoulder, elbow, .54);
    points[2].copy(elbow);
    points[3].lerpVectors(elbow, wrist, .64);
    points[4].copy(wrist).addScaledVector(forearm, -.006);
    for (let j = 0; j < rings; j++) {
      const t = j / (rings - 1);
      curve.getPoint(t, ringCenter);
      curve.getTangent(t, tangent);
      axis.copy(acrossPalm).addScaledVector(tangent, -acrossPalm.dot(tangent)).normalize();
      second.crossVectors(tangent, axis).normalize();
      const base = j * surface.columns;
      for (let i = 0; i <= sides; i++) {
        const k = base + i;
        vertex.copy(ringCenter).addScaledVector(axis,offsets[k*2]).addScaledVector(second,offsets[k*2+1]);
        surface.positions.setXYZ(k,vertex.x,vertex.y,vertex.z);
      }
      if (watch && t === watchAt) {
        outward.set(-.20,1,.35).applyQuaternion(wristRotation);
        across.crossVectors(tangent,outward).normalize();
        outward.crossVectors(across,tangent).normalize();
        const rx = offsets[base*2], ry = offsets[(base+sides/4)*2+1];
        const radius = 1/Math.hypot(outward.dot(axis)/rx, outward.dot(second)/ry);
        watch.root.position.copy(ringCenter).addScaledVector(outward,radius-.001);
        watch.root.quaternion.setFromRotationMatrix(frame.makeBasis(across,tangent,outward));
        watch.update(time);
      }
    }
    invalidate(surface);
    updateSurfaceNormals(surface);
  }
  pose.setVisible = visible => {
    surface.mesh.visible = visible;
    if (watch) watch.root.visible = visible;
  };
  return pose;
}

// A dedicated fist for the melee blades. Unlike the firearm hands, whose fingers
// follow the front strap of a grip, this hand is modelled around the dagger's
// handle axis: four fingers wrap the handle in the XY plane and the thumb locks
// over the spine side. Keeping it a separate glove avoids compromising either
// pose and gives the melee weapon a deliberate, readable grip.
export function createMeleeHand(roll = 0) {
  const root = new THREE.Group();
  root.name = 'melee-hand';
  const skin = new THREE.Group();
  const wrist = new THREE.Vector3(.090, -.076, .035);
  root.add(skin);
  const {textile, leather, armor, thread} = gloveFinishes();

  function add(geometry, material, x, y, z) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    skin.add(mesh);
    return mesh;
  }

  // The back of the hand is a rounded, tapered glove surface rather than a
  // single box: this reads as a fist wrapped around the handle from the player
  // camera, with a slight crown over the knuckles.
  const palmCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(.031, -.003, .070),
    new THREE.Vector3(.034, -.004, .030),
    new THREE.Vector3(.034, -.003, -.010),
    new THREE.Vector3(.031, .000, -.050),
  ]);
  const palmSurface = createSurface(skin, 22, 24, () => 1, textile);
  for (let j = 0; j < palmSurface.rings; j++) {
    const t = j / (palmSurface.rings - 1);
    palmCurve.getPoint(t, ringCenter);
    palmCurve.getTangent(t, tangent);
    const crown = Math.sin(Math.PI * t);
    const width = .025 + .009 * crown - .003 * Math.max(0, t - .80) / .20;
    const depth = .0115 + .0025 * crown;
    setRing(palmSurface, j, ringCenter, tangent, width, depth, new THREE.Vector3(0, 1, 0));
  }
  invalidate(palmSurface);
  palmSurface.geometry.computeVertexNormals();

  // A smaller leather reinforcement and four separate knuckle shells follow
  // the glove's back instead of one flat slab.
  const palmLeather = new THREE.Mesh(new RoundedBoxGeometry(.005, .046, .052, 3, .0025), leather);
  palmLeather.position.set(.0456, -.001, .004);
  skin.add(palmLeather);
  for (let i = 0; i < 4; i++) {
    const guard = new THREE.Mesh(new RoundedBoxGeometry(.0085, .020, .015, 3, .0026), armor);
    guard.position.set(.0492, .001, .038 - i * .0215);
    guard.rotation.z = -.07;
    skin.add(guard);
  }
  for (let i = 0; i < 7; i++) {
    const stitch = new THREE.Mesh(new THREE.OctahedronGeometry(1), thread);
    stitch.scale.set(.0006, .0012, .0006);
    stitch.position.set(.0528, .024, .027 - i * .0085);
    skin.add(stitch);
  }

  // The wrist sits down and to the right of the handle, so the forearm enters
  // from the edge of frame instead of pointing a cuff cap at the camera.
  const bridgeStart = new THREE.Vector3(.047, -.021, .034);
  const bridgeAxis = wrist.clone().sub(bridgeStart);
  const bridgeRotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), bridgeAxis.clone().normalize());
  const bridge = add(new THREE.CylinderGeometry(.0215, .026, bridgeAxis.length() + .010, 24), textile, 0, 0, 0);
  bridge.position.lerpVectors(bridgeStart, wrist, .5);
  bridge.quaternion.copy(bridgeRotation);

  const cuffStart = new THREE.Vector3(.066, -.048, .026);
  const cuffAxis = wrist.clone().sub(cuffStart).normalize();
  const cuffRotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), cuffAxis);
  for (const [t, r, length, material] of [
    [.48, .0255, wrist.distanceTo(cuffStart) + .014, leather],
    [.62, .0265, .014, armor],
    [.54, .0265, .0022, thread],
    [.80, .0265, .0024, armor],
  ]) {
    const cuff = add(new THREE.CylinderGeometry(r, r * .95, length, 32), material, 0, 0, 0);
    cuff.position.lerpVectors(cuffStart, wrist, t);
    cuff.quaternion.copy(cuffRotation);
  }
  const strap = add(new RoundedBoxGeometry(.028, .013, .009, 3, .003), armor, 0, 0, 0);
  strap.position.lerpVectors(cuffStart, wrist, .66);
  strap.position.x += .014;
  strap.quaternion.copy(cuffRotation);

  const fingerPlane = new THREE.Vector3(0, 0, 1);
  // The handle runs along Z. Every finger now leaves the palm already near the
  // handle and wraps over the top, around the far side and back under toward
  // the palm. The old path bulged outward first and stopped on the far side,
  // which left an open C and visible daylight through the fist.
  const fingerRows = [
    {z: -.035, radius: .0102, wrap: .0277, start: .88, end: 5.30},
    {z: -.012, radius: .0106, wrap: .0273, start: .80, end: 5.24},
    {z: .011, radius: .0102, wrap: .0266, start: .74, end: 5.14},
    {z: .034, radius: .0093, wrap: .0256, start: .68, end: 5.04},
  ];
  const fingers = fingerRows.map(({z, radius, wrap, start, end}) => {
    const steps = [0, .16, .32, .50, .68, .85, 1];
    const points = steps.map(t => {
      const angle = start + (end - start) * t;
      const knuckle = 1 + .034 * Math.exp(-Math.pow((t - .30) * 8.5, 2))
        + .024 * Math.exp(-Math.pow((t - .64) * 8.5, 2));
      return new THREE.Vector3(Math.cos(angle) * wrap * knuckle, Math.sin(angle) * wrap * knuckle, z);
    });
    const curve = new THREE.CatmullRomCurve3(points);
    const surface = createSurface(skin, 29, 16, () => 1, textile);
    for (let j = 0; j < surface.rings; j++) {
      const t = j / (surface.rings - 1);
      curve.getPoint(t, ringCenter);
      curve.getTangent(t, tangent);
      // Same knuckle definition as the firearm glove, so both hands read as one pair.
      const knuckles = 1 + .05 * Math.exp(-Math.pow((t - .30) * 7.5, 2)) + .04 * Math.exp(-Math.pow((t - .64) * 7.5, 2));
      const tip = 1 - .30 * THREE.MathUtils.smoothstep(t, .86, 1);
      const width = radius * (1 - .07 * t) * knuckles * tip;
      setRing(surface, j, ringCenter, tangent, width, width * .90, fingerPlane);
    }
    invalidate(surface);
    surface.geometry.computeVertexNormals();
    // Cap the tip: an open tube reads as a black hole when the fist is backlit.
    curve.getPoint(1, ringCenter);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(radius * .70, 12, 9), textile);
    cap.position.copy(ringCenter);
    cap.scale.set(1, .92, 1.05);
    skin.add(cap);
    return {curve, radius};
  });

  // Glove creases at the proximal and distal joints; without them the curled
  // fingers merge into one smooth sausage at viewmodel distance.
  const creaseGeometries = [];
  const creaseAxis = new THREE.Vector3(0, 0, 1);
  for (const {curve, radius} of fingers) {
    for (const t of [.33, .66]) {
      curve.getPoint(t, ringCenter);
      curve.getTangent(t, tangent);
      const torus = new THREE.TorusGeometry(radius * .93, .00042, 4, 18);
      torus.applyMatrix4(new THREE.Matrix4().compose(
        ringCenter,
        new THREE.Quaternion().setFromUnitVectors(creaseAxis, tangent),
        new THREE.Vector3(1, 1, 1),
      ));
      creaseGeometries.push(torus);
    }
  }

  // The thumb leaves the thumb side of the palm, crosses over the top of the
  // handle and presses down just behind the guard, rather than lying parallel
  // to the handle as a fifth finger.
  const thumbPoints = [
    new THREE.Vector3(.027, .018, -.016),
    new THREE.Vector3(.031, .025, -.028),
    new THREE.Vector3(.027, .031, -.040),
    new THREE.Vector3(.017, .033, -.050),
    new THREE.Vector3(.005, .029, -.057),
    new THREE.Vector3(-.003, .021, -.053),
  ];
  const thumbCurve = new THREE.CatmullRomCurve3(thumbPoints);
  const thumb = createSurface(skin, 27, 16, () => 1, textile);
  for (let j = 0; j < thumb.rings; j++) {
    const t = j / (thumb.rings - 1);
    thumbCurve.getPoint(t, ringCenter);
    thumbCurve.getTangent(t, tangent);
    const tip = 1 - .24 * THREE.MathUtils.smoothstep(t, .88, 1);
    setRing(thumb, j, ringCenter, tangent, .0128 * (1 - .08 * t) * tip, .0112 * (1 - .08 * t) * tip, fingerPlane);
  }
  invalidate(thumb);
  thumb.geometry.computeVertexNormals();
  for (const t of [.36, .70]) {
    thumbCurve.getPoint(t, ringCenter);
    thumbCurve.getTangent(t, tangent);
    const torus = new THREE.TorusGeometry(.0106, .00042, 4, 18);
    torus.applyMatrix4(new THREE.Matrix4().compose(
      ringCenter,
      new THREE.Quaternion().setFromUnitVectors(creaseAxis, tangent),
      new THREE.Vector3(1, 1, 1),
    ));
    creaseGeometries.push(torus);
  }
  thumbCurve.getPoint(1, ringCenter);
  const thumbCap = new THREE.Mesh(new THREE.SphereGeometry(.0082, 12, 9), textile);
  thumbCap.position.copy(ringCenter);
  thumbCap.scale.set(1, .9, 1.04);
  skin.add(thumbCap);
  skin.add(new THREE.Mesh(mergeGeometries(creaseGeometries), textile));
  creaseGeometries.forEach(geometry => geometry.dispose());

  const outward = new THREE.Vector3(), lateral = new THREE.Vector3(), basis = new THREE.Matrix4();
  thumbCurve.getPoint(.22, ringCenter);
  thumbCurve.getTangent(.22, tangent);
  outward.set(ringCenter.x, ringCenter.y, 0).normalize();
  lateral.crossVectors(tangent, outward).normalize();
  outward.crossVectors(lateral, tangent).normalize();
  const thumbGuard = new THREE.Mesh(new RoundedBoxGeometry(.011, .017, .0055, 3, .0018), armor);
  thumbGuard.position.copy(ringCenter).addScaledVector(outward, .0092);
  thumbGuard.quaternion.setFromRotationMatrix(basis.makeBasis(lateral, tangent, outward));
  skin.add(thumbGuard);
  // A stitched thumb pad presses on the handle side of the thumb, just behind
  // the guard, so the grip reads as thumb-over-hand rather than a floating digit.
  thumbCurve.getPoint(.80, ringCenter);
  thumbCurve.getTangent(.80, tangent);
  outward.set(-ringCenter.x, -ringCenter.y, 0).normalize();
  lateral.crossVectors(tangent, outward).normalize();
  outward.crossVectors(lateral, tangent).normalize();
  const thumbPad = new THREE.Mesh(new RoundedBoxGeometry(.016, .024, .0055, 3, .0022), leather);
  thumbPad.position.copy(ringCenter).addScaledVector(outward, .0084);
  thumbPad.quaternion.setFromRotationMatrix(basis.makeBasis(lateral, tangent, outward));
  skin.add(thumbPad);

  // A stitched leather wedge closes the gap between the index finger and thumb.
  const web = new THREE.Mesh(new RoundedBoxGeometry(.014, .024, .020, 3, .0055), leather);
  web.position.set(.027, .018, -.020);
  web.rotation.z = -.24;
  skin.add(web);

  skin.rotation.z = roll;
  const wristOut = wrist.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), roll);
  return {root, wrist: wristOut, gripPoint: new THREE.Vector3(0, 0, 0)};
}
