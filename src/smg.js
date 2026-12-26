import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// VX-9C compact submachine gun, 9 x 19 mm.
//
// Authored in real millimetres-as-metres like the RAVEN-12. viewmodel.js scales
// the "housing" group by DEFAULT_HOUSING, so refit() installs the reciprocal
// scale on the metric group and the render stays life size and round. Origin is
// the trigger-hand contact point: +Y up, -Z muzzle, +X right.

const DEFAULT_HOUSING = new THREE.Vector3(.51, .65, .90);
const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// deterministic noise and texture generation

function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function valueNoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm2(x, y, octaves = 4) {
  let sum = 0, amp = .5, freq = 1;
  for (let i = 0; i < octaves; i++) { sum += amp * valueNoise(x * freq, y * freq); amp *= .5; freq *= 2.07; }
  return sum;
}
function canvas2(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas;
}
function texture(canvas, { srgb = false, repeat = [1, 1] } = {}) {
  const map = new THREE.CanvasTexture(canvas);
  if (srgb) map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeat[0], repeat[1]);
  map.anisotropy = 8;
  return map;
}
function normalMap(size, height, strength) {
  const canvas = canvas2(size);
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      image.data[i] = 128 - (dx / len) * 127;
      image.data[i + 1] = 128 - (dy / len) * 127;
      image.data[i + 2] = 128 + (1 / len) * 127;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return texture(canvas);
}

// ---------------------------------------------------------------------------
// PBR texture sets. All maps are generated once and shared by the whole gun.

function steelSet({ base = 42, warm = 0, roughBase = 104, brushed = true } = {}) {
  const size = 512;
  const color = canvas2(size), rough = canvas2(size), metal = canvas2(size);
  const cctx = color.getContext('2d'), rctx = rough.getContext('2d'), mctx = metal.getContext('2d');
  const cimg = cctx.createImageData(size, size), rimg = rctx.createImageData(size, size), mimg = mctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x, o = i * 4;
      // Slow oxide mottle plus very fine draw marks from the rolling mill.
      const mottle = fbm2(x / 110, y / 110, 4);
      const draw = brushed ? Math.sin(x * 2.65 + fbm2(x / 34, y / 7, 2) * 11) * .5 + .5 : .5;
      const pits = fbm2(x / 5.1, y / 5.1, 2);
      const dust = fbm2(x / 38, y / 38, 2);
      const v = base + mottle * 11 + draw * 4 - pits * 5;
      cimg.data[o] = Math.min(255, v * (1.00 + warm * .10));
      cimg.data[o + 1] = Math.min(255, v * (1.02 + warm * .03));
      cimg.data[o + 2] = Math.min(255, v * (1.12 - warm * .03));
      cimg.data[o + 3] = 255;
      // Oil film pockets read as darker, glossier patches.
      const film = THREE.MathUtils.smoothstep(dust * .65 + mottle * .35, .43, .78);
      const r = roughBase + mottle * 22 + draw * 8 + pits * 16 - film * 18;
      rimg.data[o] = rimg.data[o + 1] = rimg.data[o + 2] = Math.max(48, Math.min(228, r));
      rimg.data[o + 3] = 255;
      // A real oxide layer is mostly dielectric; keep a small metal mask so
      // highlights do not look like chrome.
      const m = brushed ? 185 + draw * 28 - film * 22 : 205;
      mimg.data[o] = mimg.data[o + 1] = mimg.data[o + 2] = Math.max(150, Math.min(255, m));
      mimg.data[o + 3] = 255;
      height[i] = mottle * .18 + draw * .14 + pits * .09 - film * .06;
    }
  }
  cctx.putImageData(cimg, 0, 0); rctx.putImageData(rimg, 0, 0); mctx.putImageData(mimg, 0, 0);
  const nm = normalMap(size, height, 1.9);
  nm.repeat.set(4, 12);
  return {
    color: texture(color, { srgb: true, repeat: [4, 12] }),
    roughness: texture(rough, { repeat: [4, 12] }),
    metalness: texture(metal, { repeat: [4, 12] }),
    normal: nm,
  };
}

function polymerSet(tint = 30) {
  const size = 512;
  const color = canvas2(size), rough = canvas2(size);
  const cctx = color.getContext('2d'), rctx = rough.getContext('2d');
  const cimg = cctx.createImageData(size, size), rimg = rctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x, o = i * 4;
      // Two crossed lattices produce the pebble skin of a moulded nylon part.
      const a = Math.sin(x * 1.36 + Math.sin(y * .77) * 2.1) * Math.sin(y * 1.29 + Math.cos(x * .66) * 2.1);
      const b = fbm2(x / 3.1, y / 3.1, 2);
      const grain = THREE.MathUtils.smoothstep(a * .36 + b * .64, .30, .84);
      const soot = fbm2(x / 90, y / 90, 3);
      const v = tint + grain * 15 + soot * 10;
      cimg.data[o] = v * 1.02; cimg.data[o + 1] = v * 1.01; cimg.data[o + 2] = v;
      cimg.data[o + 3] = 255;
      const r = 132 + grain * 44 + soot * 20;
      rimg.data[o] = rimg.data[o + 1] = rimg.data[o + 2] = r;
      rimg.data[o + 3] = 255;
      height[i] = grain;
    }
  }
  cctx.putImageData(cimg, 0, 0); rctx.putImageData(rimg, 0, 0);
  const nm = normalMap(size, height, 1.05);
  nm.repeat.set(14, 14);
  return {
    color: texture(color, { srgb: true, repeat: [14, 14] }),
    roughness: texture(rough, { repeat: [14, 14] }),
    normal: nm,
  };
}

// Painted magazine: black paint scuffed off along the stamping edges and a
// brighter steel underneath is exactly what makes a used magazine believable.
function magazineSet() {
  const size = 512;
  const color = canvas2(size), rough = canvas2(size), metal = canvas2(size);
  const cctx = color.getContext('2d'), rctx = rough.getContext('2d'), mctx = metal.getContext('2d');
  const cimg = cctx.createImageData(size, size), rimg = rctx.createImageData(size, size), mimg = mctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x, o = i * 4;
      const n = fbm2(x / 42, y / 42, 4);
      const scratch = Math.max(0, Math.sin(x * .92 + fbm2(x / 4, y / 35, 2) * 14) - .905) * 8;
      const edge = THREE.MathUtils.smoothstep(n, .68, .88);
      const worn = Math.min(.8, edge * .52 + scratch * .6);
      const paint = 19 + n * 9;
      const steel = 56 + n * 26;
      const v = THREE.MathUtils.lerp(paint, steel, worn);
      cimg.data[o] = v * 1.02; cimg.data[o + 1] = v * 1.02; cimg.data[o + 2] = v * 1.06;
      cimg.data[o + 3] = 255;
      const r = THREE.MathUtils.lerp(160, 94, worn) + n * 16;
      rimg.data[o] = rimg.data[o + 1] = rimg.data[o + 2] = Math.min(240, r);
      rimg.data[o + 3] = 255;
      const m = THREE.MathUtils.lerp(92, 206, worn);
      mimg.data[o] = mimg.data[o + 1] = mimg.data[o + 2] = m;
      mimg.data[o + 3] = 255;
      height[i] = n * .3 + scratch * .7;
    }
  }
  cctx.putImageData(cimg, 0, 0); rctx.putImageData(rimg, 0, 0); mctx.putImageData(mimg, 0, 0);
  const nm = normalMap(size, height, 1.7);
  nm.repeat.set(3, 8);
  return {
    color: texture(color, { srgb: true, repeat: [3, 8] }),
    roughness: texture(rough, { repeat: [3, 8] }),
    metalness: texture(metal, { repeat: [3, 8] }),
    normal: nm,
  };
}

let cachedMaterials = null;
function materials() {
  if (cachedMaterials) return cachedMaterials;
  const bluedSteel = steelSet({ base: 38, roughBase: 104, brushed: true });
  const parkerized = steelSet({ base: 29, roughBase: 142, brushed: false });
  const bright = steelSet({ base: 92, roughBase: 62, brushed: true });
  const polymer = polymerSet(29);
  const magazine = magazineSet();
  const env = { envMapIntensity: .96 };
  const receiver = new THREE.MeshPhysicalMaterial({
    color: 0xc6cdd3, map: bluedSteel.color, roughnessMap: bluedSteel.roughness,
    metalness: .62, metalnessMap: bluedSteel.metalness,
    normalMap: bluedSteel.normal, normalScale: new THREE.Vector2(.22, .22),
    roughness: .40, clearcoat: .32, clearcoatRoughness: .28, envMapIntensity: 1.08,
  });
  const steel = new THREE.MeshPhysicalMaterial({
    color: 0xc4cbd1, map: bluedSteel.color, roughnessMap: bluedSteel.roughness,
    metalness: .78, metalnessMap: bluedSteel.metalness,
    normalMap: bluedSteel.normal, normalScale: new THREE.Vector2(.18, .18),
    roughness: .32, clearcoat: .38, clearcoatRoughness: .20, ...env,
  });
  const matte = new THREE.MeshPhysicalMaterial({
    color: 0x919a9f, map: parkerized.color, roughnessMap: parkerized.roughness,
    metalness: .58, metalnessMap: parkerized.metalness,
    normalMap: parkerized.normal, normalScale: new THREE.Vector2(.30, .30),
    roughness: .62, clearcoat: .10, clearcoatRoughness: .50, envMapIntensity: 1.0,
  });
  const wornEdge = new THREE.MeshPhysicalMaterial({
    color: 0xb2b7bb, map: bright.color, roughnessMap: bright.roughness,
    metalness: .90, normalMap: bright.normal, normalScale: new THREE.Vector2(.18, .18),
    roughness: .28, clearcoat: .30, clearcoatRoughness: .22, envMapIntensity: 1.40,
  });
  const plastic = new THREE.MeshPhysicalMaterial({
    color: 0x74797b, map: polymer.color, roughnessMap: polymer.roughness,
    normalMap: polymer.normal, normalScale: new THREE.Vector2(.24, .24),
    roughness: .64, metalness: .05, clearcoat: .12, clearcoatRoughness: .60,
    sheen: .16, sheenRoughness: .8, sheenColor: new THREE.Color(0x4e5558),
    envMapIntensity: .95,
  });
  const gripPlastic = plastic.clone();
  gripPlastic.color.set(0x686d6e);
  gripPlastic.roughness = .72;
  gripPlastic.normalScale = new THREE.Vector2(.36, .36);
  const magSteel = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, map: magazine.color, roughnessMap: magazine.roughness,
    metalness: .44, metalnessMap: magazine.metalness,
    normalMap: magazine.normal, normalScale: new THREE.Vector2(.30, .30),
    roughness: .58, clearcoat: .10, clearcoatRoughness: .5, envMapIntensity: 1.0,
  });
  const rubber = new THREE.MeshStandardMaterial({
    color: 0x191b1c, roughness: .92, metalness: .02,
    normalMap: polymer.normal, normalScale: new THREE.Vector2(.9, .9),
  });
  const interior = new THREE.MeshStandardMaterial({
    color: 0x07090a, roughness: .82, metalness: .35, side: THREE.DoubleSide,
  });
  const brass = new THREE.MeshPhysicalMaterial({
    color: 0xc6a05a, metalness: .94, roughness: .25, clearcoat: .4,
    clearcoatRoughness: .2, envMapIntensity: 1.3,
  });
  const lens = new THREE.MeshPhysicalMaterial({
    color: 0x3a6670, metalness: 0, roughness: .02, clearcoat: .38,
    clearcoatRoughness: .04, transparent: true, opacity: .10,
    envMapIntensity: 1.05, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true,
  });
  const inkMaterial = new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, toneMapped: true,
    polygonOffset: true, polygonOffsetFactor: -3,
  });
  cachedMaterials = { receiver, steel, matte, wornEdge, plastic, gripPlastic, magSteel,
    rubber, interior, brass, lens, inkMaterial };
  return cachedMaterials;
}

// ---------------------------------------------------------------------------
// geometry helpers

function prep(geometry) {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const key of Object.keys(geo.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') geo.deleteAttribute(key);
  }
  if (!geo.attributes.uv) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
  }
  geo.clearGroups();
  return geo;
}
function latheZ(points, segments = 48) {
  const geo = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-5), y)), segments);
  geo.rotateX(Math.PI / 2);
  return geo;
}
function loftZ(rings, sides = 40, { capStart = true, capEnd = true } = {}) {
  const positions = [], uvs = [], indices = [];
  const n = rings.length;
  for (let r = 0; r < n; r++) {
    const { z, hw, hh, cy = 0, cx = 0, p = 2 } = rings[r];
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * TAU;
      const c = Math.cos(a), s = Math.sin(a);
      const ex = Math.sign(c) * Math.pow(Math.abs(c), 2 / p);
      const ey = Math.sign(s) * Math.pow(Math.abs(s), 2 / p);
      positions.push(cx + hw * ex, cy + hh * ey, z);
      uvs.push(i / sides, (z - rings[0].z) / Math.max(1e-5, rings[n - 1].z - rings[0].z));
    }
  }
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < sides; i++) {
      const a = r * (sides + 1) + i, b = a + sides + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const cap = (ring, base, flip) => {
    const centre = positions.length / 3;
    positions.push(ring.cx || 0, ring.cy || 0, ring.z);
    uvs.push(.5, flip ? 0 : 1);
    for (let i = 0; i < sides; i++) {
      const a = base + i, b = base + i + 1;
      if (flip) indices.push(centre, b, a); else indices.push(centre, a, b);
    }
  };
  if (capStart) cap(rings[0], 0, true);
  if (capEnd) cap(rings[n - 1], (n - 1) * (sides + 1), false);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
// Superellipse loft up the grip axis; rings are {y, hw, hd, cx, cz, p}.
function loftY(rings, sides = 36, { capStart = true, capEnd = true } = {}) {
  const positions = [], uvs = [], indices = [];
  const n = rings.length;
  for (let r = 0; r < n; r++) {
    const { y, hw, hd, cx = 0, cz = 0, p = 2 } = rings[r];
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * TAU;
      const c = Math.cos(a), s = Math.sin(a);
      const ex = Math.sign(c) * Math.pow(Math.abs(c), 2 / p);
      const ez = Math.sign(s) * Math.pow(Math.abs(s), 2 / p);
      positions.push(cx + hw * ex, y, cz + hd * ez);
      uvs.push(i / sides, (y - rings[0].y) / Math.max(1e-5, rings[n - 1].y - rings[0].y));
    }
  }
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < sides; i++) {
      const a = r * (sides + 1) + i, b = a + sides + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const cap = (ring, base, flip) => {
    const centre = positions.length / 3;
    positions.push(ring.cx || 0, ring.y, ring.cz || 0);
    uvs.push(.5, flip ? 0 : 1);
    for (let i = 0; i < sides; i++) {
      const a = base + i, b = base + i + 1;
      if (flip) indices.push(centre, a, b); else indices.push(centre, b, a);
    }
  };
  if (capStart) cap(rings[0], 0, false);
  if (capEnd) cap(rings[n - 1], (n - 1) * (sides + 1), true);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
function roundedRect(shape, x0, y0, x1, y1, r) {
  const [ax, bx] = x0 < x1 ? [x0, x1] : [x1, x0];
  const [ay, by] = y0 < y1 ? [y0, y1] : [y1, y0];
  shape.moveTo(ax + r, ay);
  shape.lineTo(bx - r, ay);
  shape.quadraticCurveTo(bx, ay, bx, ay + r);
  shape.lineTo(bx, by - r);
  shape.quadraticCurveTo(bx, by, bx - r, by);
  shape.lineTo(ax + r, by);
  shape.quadraticCurveTo(ax, by, ax, by - r);
  shape.lineTo(ax, ay + r);
  shape.quadraticCurveTo(ax, ay, ax + r, ay);
  return shape;
}
function plateZ(shape, thickness, bevel = .0007, curveSegments = 12) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: 2, curveSegments,
  });
  geo.rotateY(-Math.PI / 2);
  return geo;
}
// A shape in XY extruded toward +Z. Used for the red-dot window rings, whose
// opening must be a real hole along the sight line.
function plateXY(shape, thickness, bevel = .0006, curveSegments = 12) {
  return new THREE.ExtrudeGeometry(shape, {
    depth: thickness, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: 2, curveSegments,
  });
}
// Curved magazine: rings follow a centreline in YZ with a forward sweep.
function sweepMagazine(rings, sides = 34) {
  const positions = [], uvs = [], indices = [];
  const n = rings.length;
  const xAxis = new THREE.Vector3(1, 0, 0);
  const depthAxis = new THREE.Vector3();
  for (let r = 0; r < n; r++) {
    const { y, z, hw, hd, ang, p = 3.2 } = rings[r];
    depthAxis.set(0, Math.sin(ang), -Math.cos(ang));
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * TAU;
      const c = Math.cos(a), s = Math.sin(a);
      const ex = Math.sign(c) * Math.pow(Math.abs(c), 2 / p);
      const ey = Math.sign(s) * Math.pow(Math.abs(s), 2 / p);
      positions.push(hw * ex, y + depthAxis.y * hd * ey, z + depthAxis.z * hd * ey);
      uvs.push(i / sides, r / (n - 1));
    }
  }
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < sides; i++) {
      const a = r * (sides + 1) + i, b = a + sides + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const cap = (ring, base, flip) => {
    const centre = positions.length / 3;
    positions.push(0, ring.y, ring.z);
    uvs.push(.5, flip ? 0 : 1);
    for (let i = 0; i < sides; i++) {
      const a = base + i, b = base + i + 1;
      if (flip) indices.push(centre, b, a); else indices.push(centre, a, b);
    }
  };
  cap(rings[0], 0, true);
  cap(rings[n - 1], (n - 1) * (sides + 1), false);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function batch() {
  const buckets = new Map();
  return {
    add(geometry, key) {
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(prep(geometry));
      return geometry;
    },
    flush(group, mats, { shadow = true } = {}) {
      for (const [key, list] of buckets) {
        const geometry = list.length === 1 ? list[0] : mergeGeometries(list, false);
        if (!geometry) continue;
        const mesh = new THREE.Mesh(geometry, mats[key] ?? mats.steel);
        mesh.castShadow = shadow;
        mesh.receiveShadow = true;
        mesh.name = 'smg-' + key;
        group.add(mesh);
        for (const item of list) if (item !== geometry) item.dispose();
      }
      buckets.clear();
    },
  };
}

export const SMG_SCALE = DEFAULT_HOUSING.clone();


// ---------------------------------------------------------------------------
// model

const D = {
  boreY: .055, muzzleZ: -.418,
  receiverFront: -.142, receiverRear: .100,
  sightY: .113, sightZ: .046,
  supportY: -.001, supportZ: -.208,
  gripY: -.075, gripZ: .046,
  magTopY: -.002, magTopZ: -.060,
  port: { z0: .013, z1: .078, y0: .030, y1: .070, r: .006 },
};

export function createSmgModel(housingScale = DEFAULT_HOUSING) {
  const mats = materials();
  const root = new THREE.Group();
  root.name = 'smg';
  const metric = new THREE.Group();
  metric.name = 'smg-metric';
  root.add(metric);

  const body = new THREE.Group();
  body.name = 'smg-body';
  metric.add(body);
  const b = batch();

  // ---- receiver -----------------------------------------------------------
  const receiverRings = [
    { z: D.receiverFront, hw: .0210, hh: .0300, cy: .0450, p: 2.5 },
    { z: D.receiverFront + .014, hw: .0272, hh: .0378, cy: .0442, p: 2.8 },
    { z: -.086, hw: .0286, hh: .0408, cy: .0440, p: 2.9 },
    { z: -.020, hw: .0288, hh: .0410, cy: .0440, p: 2.95 },
    { z: .054, hw: .0286, hh: .0408, cy: .0440, p: 2.95 },
    { z: .092, hw: .0276, hh: .0390, cy: .0440, p: 3.0 },
    { z: .102, hw: .0240, hh: .0340, cy: .0440, p: 3.2 },
  ];
  b.add(loftZ(receiverRings, 46), 'receiver');

  // Rolled top and bottom shoulders, each a slim raised bead.
  for (const [y, hh] of [[.0848, .0022], [.0040, .0020]]) {
    b.add(loftZ([
      { z: -.124, hw: .0222, hh, cy: y, p: 2.2 },
      { z: -.030, hw: .0290, hh, cy: y, p: 2.2 },
      { z: .086, hw: .0288, hh, cy: y, p: 2.2 },
    ], 40), 'receiver');
  }
  // Stamped stiffening ribs down each flank.
  for (const side of [-1, 1]) {
    for (const y of [.0205, .0665]) {
      b.add(new RoundedBoxGeometry(.0013, .0022, .176, 1, .0007)
        .translate(side * .0291, y, -.025), 'receiver');
    // Stampings are separate pressings: leave dark panel gaps at the seams.
    b.add(new RoundedBoxGeometry(.0010, .0022, .164, 1, .0003)
      .translate(side * .0293, .0060, -.0240), 'interior');
    b.add(new RoundedBoxGeometry(.0010, .0660, .0016, 1, .0003)
      .translate(side * .0292, .0440, .0960), 'interior');
    b.add(new RoundedBoxGeometry(.0010, .0570, .0014, 1, .0003)
      .translate(side * .0289, .0430, -.1280), 'interior');
    b.add(new RoundedBoxGeometry(.0010, .0020, .0570, 1, .0003)
      .translate(side * .0253, .0045, -.0610), 'interior');
    }
  }

  // Rear cap and welded trunnion.
  b.add(loftZ([
    { z: .100, hw: .0238, hh: .0335, cy: .044, p: 3.4 },
    { z: .112, hw: .0224, hh: .0318, cy: .044, p: 3.5 },
  ], 40), 'matte');
  b.add(new RoundedBoxGeometry(.0430, .0150, .0100, 2, .0025).translate(0, .044, .114), 'receiver');
  b.add(new RoundedBoxGeometry(.0500, .0160, .0220, 2, .0030).translate(0, .044, -.136), 'matte');
  b.add(new THREE.CylinderGeometry(.0146, .0146, .0180, 32).rotateX(Math.PI / 2).translate(0, D.boreY, -.142), 'steel');

  // Ejection port: dark cavity, a bright bolt face, and a rolled lip.
  const port = D.port;
  const cavity = roundedRect(new THREE.Shape(), port.z0, port.y0, port.z1, port.y1, port.r);
  b.add(plateZ(cavity, .0005, .0001).translate(.0286, 0, 0), 'interior');
  const portFrame = roundedRect(new THREE.Shape(), port.z0 - .0019, port.y0 - .0019,
    port.z1 + .0019, port.y1 + .0019, port.r + .0013);
  portFrame.holes.push(roundedRect(new THREE.Path(), port.z0, port.y0, port.z1, port.y1, port.r));
  b.add(plateZ(portFrame, .0012, .00035).translate(.0300, 0, 0), 'receiver');
  b.add(new RoundedBoxGeometry(.0030, .0040, .0300, 1, .0010)
    .translate(.0298, .0670, .0430).rotateZ(.10), 'steel');
  b.add(new RoundedBoxGeometry(.0024, .0020, .0180, 1, .0008)
    .translate(.0298, .0295, .0450), 'matte');
  // A few bare-metal marks where the receiver has seen use.
  for (let i = 0; i < 12; i++) {
    const side = i % 2 ? 1 : -1;
    const z = -.112 + ((i * .041) % .185);
    const y = .012 + ((i * .017) % .058);
    b.add(new RoundedBoxGeometry(.00045, .00055, .0050 + (i % 3) * .0035, 1, .00018)
      .translate(side * .02925, y, z), 'wornEdge');
  }

  // ---- top rail and optic -------------------------------------------------
  b.add(new RoundedBoxGeometry(.0210, .0050, .184, 2, .0015).translate(0, .0868, -.018), 'matte');
  for (let i = 0; i < 8; i++) {
    const z = -.086 + i * .022;
    b.add(new RoundedBoxGeometry(.0232, .0032, .0115, 1, .0010).translate(0, .0892, z), 'matte');
    b.add(new RoundedBoxGeometry(.0240, .0018, .0080, 1, .0006).translate(0, .0906, z), 'receiver');
  }
  for (const side of [-1, 1]) {
    b.add(new THREE.CylinderGeometry(.0038, .0038, .0042, 14).rotateZ(Math.PI / 2)
      .translate(side * .0110, .0894, -.071), 'wornEdge');
  }

  // Micro red-dot: low mount, open rectangular housing and a real rear aperture.
  b.add(new RoundedBoxGeometry(.0300, .0090, .0460, 2, .0022).translate(0, .0945, .022), 'matte');
  b.add(new RoundedBoxGeometry(.0260, .0042, .0500, 2, .0016).translate(0, .0998, .022), 'receiver');
  // The housing is a four-wall tube, not a solid block: the sight line stays open.
  for (const side of [-1, 1]) {
    b.add(new RoundedBoxGeometry(.0056, .0250, .0480, 2, .0020)
      .translate(side * .0156, .1130, .0180), 'matte');
  }
  b.add(new RoundedBoxGeometry(.0330, .0052, .0480, 2, .0018).translate(0, .1252, .0180), 'matte');
  b.add(new RoundedBoxGeometry(.0330, .0048, .0480, 2, .0018).translate(0, .1008, .0180), 'matte');
  // Rear window frame (true XY ring, hole along +Z).
  const rearFrame = roundedRect(new THREE.Shape(), -.0162, .1004, .0162, .1256, .0042);
  rearFrame.holes.push(roundedRect(new THREE.Path(), -.0135, .1028, .0135, .1232, .0032));
  b.add(plateXY(rearFrame, .0034, .0007).translate(0, 0, .0398), 'matte');
  // Front hood ring, slightly smaller, keeps the tube from looking like a box.
  const frontFrame = roundedRect(new THREE.Shape(), -.0158, .1010, .0158, .1250, .0040);
  frontFrame.holes.push(roundedRect(new THREE.Path(), -.0125, .1035, .0125, .1225, .0030));
  b.add(plateXY(frontFrame, .0026, .0005).translate(0, 0, -.0088), 'matte');
  // Elevation and windage turrets with knurled rims.
  b.add(new THREE.CylinderGeometry(.0068, .0068, .0062, 26).translate(0, .1310, .0170), 'matte');
  b.add(new THREE.TorusGeometry(.0064, .00075, 5, 24).rotateX(Math.PI / 2).translate(0, .1338, .0170), 'wornEdge');
  b.add(new THREE.CylinderGeometry(.0064, .0064, .0052, 26).rotateZ(Math.PI / 2)
    .translate(.0202, .1130, .0180), 'matte');
  b.add(new THREE.TorusGeometry(.0060, .00065, 5, 24).rotateY(Math.PI / 2).translate(.0224, .1130, .0180), 'wornEdge');
  b.add(new THREE.CylinderGeometry(.0052, .0052, .0044, 22).rotateZ(Math.PI / 2)
    .translate(-.0206, .1130, .0180), 'matte');
  for (const side of [-1, 1]) {
    b.add(new THREE.CylinderGeometry(.0018, .0018, .0020, 12).rotateZ(Math.PI / 2)
      .translate(side * .0178, .1045, .0360), 'wornEdge');
  }
  // Four recessed screws around the rear window.
  for (const x of [-.0130, .0130]) {
    for (const y of [.1035, .1225]) {
      b.add(new THREE.CylinderGeometry(.0017, .0017, .0016, 10).rotateX(Math.PI / 2)
        .translate(x, y, .0436), 'wornEdge');
    }
  }
  // A tiny visible emitter at the front of the tube, so the dot has a source.
  b.add(new THREE.CylinderGeometry(.0018, .0018, .0012, 12).rotateX(Math.PI / 2)
    .translate(0, .1040, -.0050), 'interior');
  const emitterDot = new THREE.Mesh(new THREE.CircleGeometry(.0012, 14),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3b1f).multiplyScalar(3.0), toneMapped: false }));
  emitterDot.position.set(0, .1040, -.0043);
  body.add(emitterDot);

  const lensMesh = new THREE.Mesh(new THREE.PlaneGeometry(.0266, .0198), mats.lens);
  lensMesh.position.set(0, D.sightY, .0438);
  lensMesh.name = 'smg-lens';
  body.add(lensMesh);
  const dotMesh = new THREE.Mesh(new THREE.CircleGeometry(.00055, 18),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2b18).multiplyScalar(5.0), toneMapped: false }));
  dotMesh.position.set(0, D.sightY, .0446);
  dotMesh.name = 'smg-dot';
  body.add(dotMesh);
  const dotGlow = new THREE.Mesh(new THREE.CircleGeometry(.00125, 18),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3a1f), transparent: true, opacity: .40,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  dotGlow.position.set(0, D.sightY, .0447);
  body.add(dotGlow);
  // A soft diagonal reflection sells the coated glass of the objective lens.
  const glassCanvas = document.createElement('canvas');
  glassCanvas.width = glassCanvas.height = 128;
  const gctx = glassCanvas.getContext('2d');
  gctx.clearRect(0, 0, 128, 128);
  const glassGrad = gctx.createLinearGradient(12, 112, 108, 18);
  glassGrad.addColorStop(0, 'rgba(126,190,215,0)');
  glassGrad.addColorStop(.38, 'rgba(146,214,235,.06)');
  glassGrad.addColorStop(.45, 'rgba(206,244,255,.38)');
  glassGrad.addColorStop(.49, 'rgba(255,255,255,.18)');
  glassGrad.addColorStop(.55, 'rgba(110,168,190,0)');
  glassGrad.addColorStop(1, 'rgba(80,120,140,0)');
  gctx.fillStyle = glassGrad;
  gctx.fillRect(0, 0, 128, 128);
  const glassTex = new THREE.CanvasTexture(glassCanvas);
  glassTex.colorSpace = THREE.SRGBColorSpace;
  const glassShine = new THREE.Mesh(new THREE.PlaneGeometry(.0266, .0198),
    new THREE.MeshBasicMaterial({ map: glassTex, transparent: true, opacity: .22,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  glassShine.position.set(0, D.sightY, .0440);
  body.add(glassShine);

  // ---- cocking tube -------------------------------------------------------
  const tubeLength = .404;
  b.add(latheZ([
    [.0001, 0], [.0116, .0010], [.0128, .0060], [.0127, .3300], [.0121, .3720],
    [.0110, .3920], [.0105, .4000], [.0105, tubeLength], [.0001, tubeLength],
  ], 40).translate(-.0225, .0810, -.300), 'receiver');
  b.add(new THREE.TorusGeometry(.0122, .0014, 7, 32).translate(-.0225, .0810, -.298), 'wornEdge');
  b.add(new THREE.TorusGeometry(.0116, .0011, 6, 32).translate(-.0225, .0810, .104), 'steel');
  // Recessed cap with a worn annular lip and a dark hexagonal centre.
  b.add(new THREE.CylinderGeometry(.0096,.0096,.0016,32).rotateX(Math.PI/2)
    .translate(-.0225,.081,.1045),'matte');
  b.add(new THREE.TorusGeometry(.0074,.00054,6,32).translate(-.0225,.081,.1053),'steel');
  b.add(new THREE.CylinderGeometry(.0044,.0044,.0007,6).rotateX(Math.PI/2)
    .translate(-.0225,.081,.1055),'interior');
  for (const z of [-.132,.063,.077,.093]) {
    b.add(new THREE.TorusGeometry(z>.08?.0106:.0122,.00086,7,36)
      .translate(-.0225,.081,z),'matte');
  }
  for (const z of [-.099,-.062,-.025,.012,.049,.084]) {
    b.add(new THREE.CylinderGeometry(.0036,.0039,.0018,16).rotateZ(Math.PI/2)
      .translate(-.029,.054,z),'steel');
    b.add(new THREE.CylinderGeometry(.00185,.00185,.0006,6).rotateZ(Math.PI/2)
      .translate(-.030,.054,z),'interior');
  }
  b.add(new RoundedBoxGeometry(.0032, .0018, .3660, 1, .0007)
    .translate(-.0225, .0928, -.097), 'interior');
  for (let i = 0; i < 7; i++) {
    b.add(new RoundedBoxGeometry(.0048, .0010, .0040, 1, .0004)
      .translate(-.0225, .0934, -.270 + i * .050), 'interior');
  }
  b.add(new RoundedBoxGeometry(.0100, .0140, .0300, 2, .0022).translate(-.0200, .0810, .086), 'matte');

  // ---- barrel -------------------------------------------------------------
  b.add(latheZ([
    [.0001, 0], [.0142, 0], [.0142, .0140], [.0128, .0170], [.0110, .0250],
    [.0102, .0700], [.0101, .2100], [.0108, .2380], [.0118, .2500],
    [.0118, .2620], [.0110, .2660], [.0100, .2700], [.0001, .2700],
  ], 48).translate(0, D.boreY, -.418), 'steel');
  b.add(latheZ([
    [.0001, 0], [.0118, 0], [.0120, .0020], [.0120, .0150], [.0114, .0180], [.0001, .0180],
  ], 36).translate(0, D.boreY, -.414), 'matte');
  for (let i = 0; i < 3; i++) {
    b.add(new THREE.TorusGeometry(.0120, .00055, 4, 34).translate(0, D.boreY, -.4090 - i * .0022), 'wornEdge');
  }
  b.add(new THREE.RingGeometry(.0054, .0100, 44).translate(0, D.boreY, -.4184), 'steel');
  b.add(new THREE.CylinderGeometry(.0054, .0054, .095, 36, 1, true).rotateX(Math.PI / 2)
    .translate(0, D.boreY, -.3210), 'interior');
  b.add(new THREE.CircleGeometry(.0054, 32).rotateY(Math.PI).translate(0, D.boreY, -.2735), 'interior');
  b.add(new THREE.CylinderGeometry(.0152, .0152, .0190, 32).rotateX(Math.PI / 2)
    .translate(0, D.boreY, -.151), 'matte');
  for (let i = 0; i < 10; i++) {
    const a = i * TAU / 10;
    b.add(new RoundedBoxGeometry(.0016, .0022, .0175, 1, .0005)
      .translate(Math.cos(a) * .0150, D.boreY + Math.sin(a) * .0150, -.151), 'wornEdge');
  }

  // ---- front sight --------------------------------------------------------
  b.add(new RoundedBoxGeometry(.0210, .0110, .0230, 2, .0022)
    .translate(0, .0730, -.352), 'matte');
  b.add(new RoundedBoxGeometry(.0150, .0160, .0130, 2, .0018)
    .translate(0, .0820, -.352), 'matte');
  b.add(new THREE.TorusGeometry(.0162, .0020, 8, 38).translate(0, .0950, -.352), 'matte');
  for (const side of [-1, 1]) {
    b.add(new RoundedBoxGeometry(.0030, .0210, .0060, 1, .0010)
      .translate(side * .0157, .0900, -.352), 'matte');
  }
  b.add(new RoundedBoxGeometry(.0026, .0230, .0026, 1, .0008)
    .translate(0, .0870, -.352), 'matte');
  b.add(new THREE.SphereGeometry(.00115, 10, 8).translate(0, .0950, -.3490), 'wornEdge');
  b.add(new RoundedBoxGeometry(.0080, .0040, .0090, 1, .0010).translate(0, .0600, -.338), 'matte');
  b.add(new THREE.TorusGeometry(.0052, .0011, 5, 18).rotateX(Math.PI / 2).translate(0, .0520, -.338), 'wornEdge');

  // ---- handguard ----------------------------------------------------------
  const handguardRings = [
    { z: -.338, hw: .0182, hh: .0180, cy: .0450, p: 2.8 },
    { z: -.328, hw: .0280, hh: .0260, cy: .0450, p: 2.8 },
    { z: -.306, hw: .0316, hh: .0314, cy: .0450, p: 2.9 },
    { z: -.250, hw: .0320, hh: .0322, cy: .0450, p: 2.9 },
    { z: -.190, hw: .0318, hh: .0320, cy: .0450, p: 2.9 },
    { z: -.164, hw: .0298, hh: .0290, cy: .0450, p: 2.8 },
    { z: -.148, hw: .0224, hh: .0210, cy: .0450, p: 3.0 },
  ];
  b.add(loftZ(handguardRings, 44), 'plastic');
  b.add(new THREE.TorusGeometry(.0270, .0016, 6, 38).rotateX(Math.PI / 2)
    .translate(0, .0450, -.337), 'matte');
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const z = -.278 + i * .035;
      b.add(new RoundedBoxGeometry(.0022, .0060, .0260, 2, .0018)
        .translate(side * .0310, .0450, z), 'plastic');
      b.add(new RoundedBoxGeometry(.0024, .0040, .0190, 2, .0015)
        .translate(side * .0317, .0450, z), 'interior');
    }
    b.add(new RoundedBoxGeometry(.0034, .0012, .1450, 1, .0005)
      .translate(side * .0140, .0758, -.240), 'interior');
  }
  for (let i = 0; i < 6; i++) {
    b.add(new RoundedBoxGeometry(.0450, .0022, .0040, 1, .0010)
      .translate(0, .0168, -.206 - i * .0215), 'plastic');
  }
  b.add(new THREE.CylinderGeometry(.0060, .0060, .0045, 18).rotateZ(Math.PI / 2)
    .translate(-.0318, .0450, -.306), 'wornEdge');
  b.add(new RoundedBoxGeometry(.0430, .0040, .0600, 2, .0016)
    .translate(0, .0150, -.238), 'gripPlastic');

  // ---- trigger housing, magazine well, pistol grip ------------------------
  b.add(loftZ([
    { z: -.094, hw: .0208, hh: .0160, cy: -.0060, p: 3.0 },
    { z: -.070, hw: .0256, hh: .0240, cy: -.0080, p: 3.0 },
    { z: -.020, hw: .0262, hh: .0260, cy: -.0080, p: 3.0 },
    { z: .030, hw: .0262, hh: .0250, cy: -.0080, p: 3.0 },
    { z: .062, hw: .0230, hh: .0200, cy: -.0060, p: 3.2 },
    { z: .074, hw: .0170, hh: .0140, cy: -.0040, p: 3.4 },
  ], 40), 'plastic');
  b.add(loftZ([
    { z: -.092, hw: .0208, hh: .0260, cy: -.0040, p: 3.1 },
    { z: -.076, hw: .0242, hh: .0320, cy: -.0040, p: 3.2 },
    { z: -.030, hw: .0248, hh: .0340, cy: -.0040, p: 3.2 },
    { z: -.018, hw: .0224, hh: .0300, cy: -.0040, p: 3.2 },
  ], 40), 'gripPlastic');
  // Polymer trigger guard: a solid moulded loop rather than a bent wire.
  const guardOuter = roundedRect(new THREE.Shape(), -.060, -.064, .018, -.020, .008);
  guardOuter.holes.push(roundedRect(new THREE.Path(), -.049, -.055, .006, -.026, .006));
  b.add(plateZ(guardOuter, .0310, .0018, 16).translate(.0155, 0, 0), 'gripPlastic');
  b.add(new RoundedBoxGeometry(.0340, .0040, .0090, 2, .0016)
    .translate(0, -.0660, -.0500), 'matte');
  for (const z of [-.045, .012]) {
    for (const side of [-1, 1]) {
      b.add(new THREE.CylinderGeometry(.0028, .0028, .0024, 14).rotateZ(Math.PI / 2)
        .translate(side * .0264, -.018, z), 'wornEdge');
    }
  }
  const gripRings = [
    { y: -.004, hw: .0182, hd: .0210, cz: .020, p: 3.5 },
    { y: -.022, hw: .0200, hd: .0240, cz: .029, p: 3.3 },
    { y: -.048, hw: .0210, hd: .0265, cz: .039, p: 3.2 },
    { y: -.072, hw: .0212, hd: .0270, cz: .048, p: 3.2 },
    { y: -.094, hw: .0206, hd: .0255, cz: .057, p: 3.3 },
    { y: -.110, hw: .0180, hd: .0220, cz: .064, p: 3.5 },
    { y: -.117, hw: .0134, hd: .0160, cz: .067, p: 3.8 },
  ];
  b.add(loftY(gripRings, 40), 'gripPlastic');
  for (let i = 0; i < 3; i++) {
    const y = -.030 - i * .024;
    const cz = .026 + i * .010;
    b.add(loftY([
      { y: y - .004, hw: .0196, hd: .0248, cz, p: 3.2 },
      { y: y, hw: .0210, hd: .0272, cz, p: 3.2 },
      { y: y + .004, hw: .0198, hd: .0250, cz, p: 3.2 },
    ], 36, { capStart: false, capEnd: false }), 'gripPlastic');
  }
  b.add(new RoundedBoxGeometry(.0300, .0050, .0360, 2, .0022).translate(0, -.1200, .0670), 'matte');
  b.add(new THREE.TorusGeometry(.0034, .0008, 5, 18).rotateX(Math.PI / 2).translate(0, -.1225, .0730), 'interior');
  b.add(new THREE.CylinderGeometry(.0072, .0072, .0020, 24).rotateZ(Math.PI / 2)
    .translate(-.0272, -.0020, .0460), 'receiver');
  const selector = new THREE.Group();
  selector.name = 'smg-selector';
  selector.position.set(-.0282, -.0020, .0460);
  const sb = batch();
  sb.add(new RoundedBoxGeometry(.0024, .0070, .0300, 1, .0012).translate(0, 0, -.0120), 'wornEdge');
  sb.add(new RoundedBoxGeometry(.0040, .0100, .0070, 2, .0016).translate(0, 0, -.0260), 'gripPlastic');
  sb.flush(selector, mats);
  body.add(selector);
  b.add(new RoundedBoxGeometry(.0044, .0180, .0120, 2, .0016)
    .translate(.0288, -.0120, -.0060).rotateX(-.18), 'wornEdge');
  b.add(new RoundedBoxGeometry(.0050, .0030, .0110, 1, .0012)
    .translate(-.0276, -.0120, -.0420), 'matte');

  // ---- retractable stock --------------------------------------------------
  const stock = new THREE.Group();
  stock.name = 'smg-stock';
  body.add(stock);
  const st = batch();
  // Slim twin-rail stock with a polymer cheek comb and a contoured buttpad.
  for (const side of [-1, 1]) {
    st.add(new THREE.CylinderGeometry(.0052, .0052, .0950, 16).rotateX(Math.PI / 2)
      .translate(side * .0155, .0330, .1475), 'steel');
    st.add(new THREE.CylinderGeometry(.0062, .0062, .0130, 16).rotateX(Math.PI / 2)
      .translate(side * .0155, .0330, .1040), 'matte');
  }
  st.add(new RoundedBoxGeometry(.0450, .0270, .0120, 2, .0030).translate(0, .0330, .1020), 'matte');
  st.add(new RoundedBoxGeometry(.0300, .0110, .0780, 3, .0036).translate(0, .0610, .1450), 'plastic');
  for (let i = 0; i < 3; i++) {
    st.add(new RoundedBoxGeometry(.0220, .0016, .0040, 1, .0006)
      .translate(0, .0668, .1260 + i * .0180), 'interior');
  }
  st.add(loftZ([
    { z: .1830, hw: .0120, hh: .0270, cy: .0350, p: 3.0 },
    { z: .1930, hw: .0172, hh: .0390, cy: .0330, p: 3.1 },
    { z: .2000, hw: .0176, hh: .0395, cy: .0326, p: 3.2 },
  ], 40), 'matte');
  st.add(loftZ([
    { z: .2000, hw: .0176, hh: .0395, cy: .0326, p: 3.3 },
    { z: .2060, hw: .0168, hh: .0378, cy: .0323, p: 3.5 },
    { z: .2100, hw: .0142, hh: .0340, cy: .0320, p: 4.0 },
  ], 40), 'rubber');
  for (let i = 0; i < 4; i++) {
    st.add(new RoundedBoxGeometry(.0300, .0013, .0014, 1, .0005)
      .translate(0, .0550 - i * .0140, .2106), 'rubber');
  }
  st.add(new RoundedBoxGeometry(.0130, .0110, .0200, 2, .0022).translate(0, .0040, .1960), 'plastic');
  st.add(new THREE.TorusGeometry(.0050, .0010, 5, 20).rotateY(Math.PI / 2)
    .translate(0, -.0100, .1980), 'wornEdge');
  // Recessed centre pad and a metal spine along the top edge.
  st.add(new RoundedBoxGeometry(.0220, .0360, .0016, 2, .0038).translate(0, .0330, .2108), 'interior');
  st.add(new RoundedBoxGeometry(.0230, .0030, .0020, 1, .0008).translate(0, .0530, .2108), 'matte');
  st.add(new RoundedBoxGeometry(.0170, .0060, .0020, 2, .0012).translate(0, .0330, .2110), 'wornEdge');
  st.add(new THREE.CylinderGeometry(.0052, .0052, .0040, 16).rotateZ(Math.PI / 2)
    .translate(.0180, .0330, .1400), 'wornEdge');
  st.add(new RoundedBoxGeometry(.0030, .0120, .0180, 2, .0012)
    .translate(-.0290, .0420, .0700), 'wornEdge');

  for (let i=0;i<9;i++) {
    st.add(new RoundedBoxGeometry(.019,.00125,.0014,1,.00045)
      .translate(0,.017+i*.0037,.212), 'rubber');
  }
  st.flush(stock, mats);

  // ---- markings -----------------------------------------------------------
  function markingTexture(width, height, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#b9b6a6';
    ctx.strokeStyle = '#b9b6a6';
    draw(ctx);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    return map;
  }
  const receiverMark = markingTexture(1024, 220, ctx => {
    ctx.font = '600 78px Georgia, serif';
    ctx.fillText('VX-9C', 28, 92);
    ctx.font = '42px Georgia, serif';
    ctx.fillText('9 x 19    RANGE 60', 32, 148);
    ctx.fillRect(32, 168, 520, 3);
    ctx.font = '30px Georgia, serif';
    ctx.fillText('SER. 0048    MADE IN THE FIELD', 32, 202);
    ctx.beginPath(); ctx.arc(620, 74, 34, 0, Math.PI * 2); ctx.stroke();
    ctx.font = '28px Georgia, serif'; ctx.fillText('9', 611, 84);
    ctx.font = '24px monospace';
    ctx.fillText('|||| ||| || | ||||', 650, 150);
  });
  function addDecal(map, width, height, x, y, z, side = -1) {
    const material = mats.inkMaterial.clone();
    material.map = map;
    material.opacity = .58;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    plane.position.set(x, y, z);
    plane.rotation.y = side < 0 ? -Math.PI / 2 : Math.PI / 2;
    plane.name = 'smg-marking';
    body.add(plane);
  }
  addDecal(receiverMark, .0900, .0193, -.02955, .0400, .0160, -1);
  addDecal(receiverMark, .0800, .0172, .02955, .0450, -.0900, 1);
  const selectorMark = markingTexture(320, 320, ctx => {
    ctx.font = '600 44px monospace';
    ctx.fillText('S', 24, 64); ctx.fillText('1', 120, 64); ctx.fillText('A', 214, 64);
    ctx.beginPath(); ctx.arc(42, 120, 6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(136, 120, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(78, 112, 22, 6);
    ctx.fillRect(172, 112, 22, 6);
    ctx.font = '26px monospace'; ctx.fillText('FIRE SELECT', 26, 212);
  });
  const portMark = markingTexture(512, 128, ctx => {
    ctx.font = '30px monospace';
    ctx.fillText('9x19    VX-9C    N 0048', 12, 74);
  });
  addDecal(portMark, .0600, .0150, .02955, .0340, .0920, 1);

  b.flush(body, mats);
  body.traverse(part => { if (part.isMesh) { part.castShadow = true; part.receiveShadow = true; } });

  // ---- moving groups ------------------------------------------------------
  const bolt = new THREE.Group();
  bolt.name = 'smg-bolt';
  body.add(bolt);
  const bb = batch();
  bb.add(new RoundedBoxGeometry(.0140, .0270, .0720, 2, .0020).translate(.0210, .0520, .0390), 'steel');
  bb.add(new RoundedBoxGeometry(.0100, .0090, .0220, 1, .0014).translate(.0238, .0625, .0570), 'wornEdge');
  bb.add(new RoundedBoxGeometry(.0040, .0080, .0200, 1, .0010).translate(.0250, .0420, .0560), 'matte');
  bb.add(new THREE.CylinderGeometry(.0070, .0070, .0250, 24).rotateZ(Math.PI / 2)
    .translate(.0200, .0520, .0080), 'matte');
  bb.add(new RoundedBoxGeometry(.0018, .0190, .0480, 2, .0014)
    .translate(.0289, .0505, .0490), 'wornEdge');
  bb.add(new RoundedBoxGeometry(.0012, .0060, .0130, 1, .0008)
    .translate(.0300, .0610, .0630), 'steel');
  bb.add(new THREE.CylinderGeometry(.0040, .0040, .0018, 18).rotateZ(Math.PI / 2)
    .translate(.0299, .0480, .0270), 'steel');
  bb.flush(bolt, mats);

  const charging = new THREE.Group();
  charging.name = 'smg-charging';
  body.add(charging);
  const cb = batch();
  cb.add(new RoundedBoxGeometry(.0100, .0050, .0300, 1, .0014).translate(-.0310, .0895, -.2550), 'matte');
  cb.add(new RoundedBoxGeometry(.0260, .0080, .0070, 2, .0014).translate(-.0440, .0840, -.2440).rotateZ(.28), 'steel');
  cb.add(new THREE.CylinderGeometry(.0058, .0058, .0360, 20).rotateZ(Math.PI / 2)
    .translate(-.0570, .0770, -.2390), 'steel');
  cb.add(new THREE.CylinderGeometry(.0094, .0094, .0180, 26).rotateZ(Math.PI / 2)
    .translate(-.0770, .0770, -.2390), 'matte');
  for (let i = 0; i < 5; i++) {
    cb.add(new THREE.TorusGeometry(.0092, .0008, 4, 22).rotateY(Math.PI / 2)
      .translate(-.0858 + i * .0044, .0770, -.2390), 'wornEdge');
  }
  cb.add(new THREE.SphereGeometry(.0060, 14, 10).translate(-.0872, .0770, -.2390), 'gripPlastic');
  cb.flush(charging, mats);

  const trigger = new THREE.Group();
  trigger.name = 'smg-trigger';
  trigger.position.set(0, -.0340, -.0140);
  body.add(trigger);
  const tb = batch();
  const blade = new THREE.Shape();
  blade.moveTo(.0060, -.0040);
  blade.quadraticCurveTo(.0018, -.0100, .0024, -.0180);
  blade.quadraticCurveTo(.0034, -.0225, .0070, -.0200);
  blade.quadraticCurveTo(.0078, -.0120, .0060, -.0040);
  tb.add(plateZ(blade, .0028, .0005).translate(.0014, 0, 0), 'wornEdge');
  tb.add(new RoundedBoxGeometry(.0012, .0100, .0022, 1, .0005).translate(0, -.0120, -.0010), 'steel');
  tb.flush(trigger, mats);

  // ---- magazine -----------------------------------------------------------
  const magSegments = 14;
  const magRings = Array.from({ length: magSegments + 1 }, (_, i) => {
    const t = i / magSegments;
    const y = -.003 - t * .201;
    const z = -.001 - .038 * t * t;
    const ang = Math.atan2(.076 * t, .201) * .92;
    return { y, z, hw: .0132 - t * .0005, hd: .0248 - t * .0012, ang: -ang, p: 3.4 };
  });
  function buildMagazine(name) {
    const mag = new THREE.Group();
    mag.name = name;
    const mb = batch();
    mb.add(sweepMagazine(magRings, 34), 'magSteel');
    // Longitudinal stiffening ribs near the front and rear edges of each face.
    for (const side of [-1, 1]) {
      for (const depth of [-.014, .014]) {
        const pts = magRings.map(r => new THREE.Vector3(
          side * (r.hw + .00025),
          r.y + Math.sin(r.ang) * depth,
          r.z - Math.cos(r.ang) * depth
        ));
        const curve = new THREE.CatmullRomCurve3(pts);
        mb.add(new THREE.TubeGeometry(curve, 28, .00125, 6, false), 'magSteel');
      }
      // Witness holes down both flanks, each with a rolled rim.
      for (let i = 2; i < 8; i++) {
        const r = magRings[Math.round(i / 10 * magSegments)];
        mb.add(new THREE.CylinderGeometry(.0018, .0018, .0008, 12).rotateZ(Math.PI / 2)
          .translate(side * (r.hw + .0001), r.y, r.z - .010), 'interior');
        mb.add(new THREE.TorusGeometry(.0022, .00035, 4, 12).rotateY(Math.PI / 2)
          .translate(side * (r.hw + .0002), r.y, r.z - .010), 'magSteel');
      }
    }
    const bottom = magRings[magRings.length - 1];
    const tilt = -bottom.ang;
    mb.add(new RoundedBoxGeometry(.0300, .0110, .0540, 2, .0022)
      .rotateX(tilt).translate(0, bottom.y - .0040, bottom.z - .0040), 'magSteel');
    mb.add(new RoundedBoxGeometry(.0250, .0050, .0450, 2, .0016)
      .rotateX(tilt).translate(0, bottom.y - .0100, bottom.z - .0060), 'matte');
    for (let i = 0; i < 4; i++) {
      mb.add(new RoundedBoxGeometry(.0270, .0014, .0040, 1, .0005)
        .rotateX(tilt).translate(0, bottom.y - .0140, bottom.z - .0250 + i * .0110), 'rubber');
    }
    mb.flush(mag, mats);
    const magMark = markingTexture(256, 128, ctx => {
      ctx.font = 'bold 54px monospace';
      ctx.fillText('30', 58, 72);
      ctx.font = '22px monospace';
      ctx.fillText('9 x 19', 52, 104);
    });
    for (const side of [-1, 1]) {
      const ink = mats.inkMaterial.clone();
      ink.map = magMark; ink.opacity = .48;
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(.0170, .0085), ink);
      decal.position.set(side * .0134, -.168, -.024);
      decal.rotation.y = side * Math.PI / 2;
      mag.add(decal);
    }
    mag.position.set(0, D.magTopY, D.magTopZ);
    return mag;
  }
  const magazine = buildMagazine('smg-magazine');
  body.add(magazine);
  const spareMagazine = buildMagazine('smg-spare-magazine');
  spareMagazine.visible = false;
  body.add(spareMagazine);

  // A chambered round peeking through the port before the bolt closes.
  const chamberRound = new THREE.Mesh(new THREE.CylinderGeometry(.0047, .0047, .0190, 20).rotateX(Math.PI / 2), mats.brass);
  chamberRound.position.set(.0180, .0540, .0120);
  chamberRound.name = 'smg-chamber-round';
  body.add(chamberRound);

  // ---- anchors and scale --------------------------------------------------
  const anchorMetres = {
    muzzle: new THREE.Vector3(0, D.boreY, D.muzzleZ - .001),
    sight: new THREE.Vector3(0, D.sightY, D.sightZ - .002),
    grip: new THREE.Vector3(0, D.gripY, D.gripZ),
    support: new THREE.Vector3(-.004, D.supportY, D.supportZ),
    magazine: new THREE.Vector3(0, D.magTopY - .055, D.magTopZ - .010),
    loadingPort: new THREE.Vector3(0, -.030, D.magTopZ),
    eject: new THREE.Vector3(.030, .050, .046),
  };
  const anchorCache = {};
  let compensation = new THREE.Vector3(1, 1, 1);
  function refit(housing = DEFAULT_HOUSING) {
    compensation = new THREE.Vector3(1 / housing.x, 1 / housing.y, 1 / housing.z);
    metric.scale.copy(compensation);
    for (const [key, value] of Object.entries(anchorMetres)) {
      anchorCache[key] = (anchorCache[key] ?? new THREE.Vector3()).copy(value).multiply(compensation);
    }
    return root;
  }

  // ---- animation ----------------------------------------------------------
  const baseMag = magazine.position.clone();
  const magGripLocal = new THREE.Vector3(0, -.060, -.008);
  const supportMetres = anchorMetres.support.clone();
  const smooth = THREE.MathUtils.smoothstep;
  function pose({ kick = 0, reload = 0, cycle = 0, time = 0, aim = 0 } = {}) {
    const u = THREE.MathUtils.clamp(reload, 0, 1);
    // 9 mm blowback: the bolt is only briefly at the rear. Time drives the
    // cycle while the trigger is live; kick gates it so the action stops.
    const live = smooth(kick, .045, .16);
    const phase = (time * 16.13) % 1;
    let travel = live * Math.sin(phase * Math.PI) * .0470;
    const rack = smooth(u, .790, .835) - smooth(u, .870, .925);
    const manual = THREE.MathUtils.clamp(cycle, 0, 1);
    travel = Math.max(travel, rack * .0470, Math.sin(manual * Math.PI) * .0470);
    bolt.position.z = travel;
    chamberRound.visible = travel < .006;
    chamberRound.position.z = .0120 + travel * .25;
    charging.position.z = travel;
    trigger.rotation.x = -kick * .38 - (rack > .02 ? .12 : 0);
    // Shouldering the weapon collapses the telescoping stock out of the sight
    // picture. This is also the correct silhouette: the butt is behind the eye.
    const shoulder = smooth(aim, .22, .72);
    stock.scale.set(1 - shoulder * .06, 1 - shoulder * .06, 1 - shoulder * .91);
    stock.position.z = shoulder * .082;
    // Old magazine falls clear; a fresh one is fetched and seated.
    const extract = smooth(u, .030, .150);
    const clear = smooth(u, .210, .430);
    const oldShown = u < .470;
    magazine.visible = oldShown;
    magazine.position.set(baseMag.x, baseMag.y - extract * .085 - clear * .300,
      baseMag.z + clear * .055);
    magazine.rotation.set(-extract * .10 - clear * .55, clear * .16, clear * .22);
    spareMagazine.visible = u >= .500 && u < .785;
    if (spareMagazine.visible) {
      const seat = smooth(u, .520, .760);
      spareMagazine.position.set(baseMag.x + (1 - seat) * .045,
        baseMag.y - (1 - seat) * .235, baseMag.z - (1 - seat) * .030);
      spareMagazine.rotation.set(-(1 - seat) * .38, (1 - seat) * .12, -(1 - seat) * .16);
    } else {
      spareMagazine.position.copy(baseMag);
      spareMagazine.rotation.set(0, 0, 0);
    }
    supportMetres.copy(anchorMetres.support);
    return supportMetres;
  }
  function setAmmo() {}

  const dotPoint = new THREE.Object3D();
  dotPoint.position.copy(anchorMetres.sight);
  body.add(dotPoint);
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.copy(anchorMetres.muzzle);
  body.add(muzzlePoint);

  refit(housingScale);

  const magAnchor = new THREE.Vector3();
  function getMagAnchor() {
    const source = spareMagazine.visible ? spareMagazine : magazine;
    magAnchor.copy(source.position).add(magGripLocal);
    return magAnchor;
  }

  root.userData.weapon = {
    id: 'smg',
    gripR: anchorCache.grip.toArray(),
    gripL: anchorCache.support.toArray(),
    mag: anchorCache.magazine.toArray(),
    muzzle: anchorCache.muzzle.toArray(),
    sight: anchorCache.sight.toArray(),
    parts: [],
  };

  return {
    root, metric, body, bolt, charging, trigger, magazine, spareMagazine, stock,
    chamberRound, muzzlePoint, dotPoint, anchors: anchorCache, refit, pose, setAmmo,
    supportMetres, get supportAnchor() { return supportMetres; },
    get magAnchor() { return getMagAnchor(); },
    materials: mats,
    dimensions: { ...D },
  };
}
