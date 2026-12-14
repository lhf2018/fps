import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// RAVEN-12 pump shotgun, 12 gauge / 470 mm barrel / 0.97 m overall.
//
// Every number below is a real millimetre-scaled metre. viewmodel.js applies a
// non-uniform scale to the weapon housing, so refit() installs the reciprocal
// scale on the metric group and the rendered gun stays life size and round.

const DEFAULT_HOUSING = new THREE.Vector3(.51, .65, .90);
const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// deterministic noise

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
// Tangent-space normal map derived from a height field.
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
// materials, generated once and shared

function bluedSteel() {
  const size = 512;
  const color = canvas2(size), rough = canvas2(size);
  const cctx = color.getContext('2d'), rctx = rough.getContext('2d');
  const cimg = cctx.createImageData(size, size), rimg = rctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      // Slow bluing mottle over near-vertical draw marks left by the bluing tank.
      const mottle = fbm2(x / 96, y / 96, 4);
      const draw = Math.sin(x * 2.3 + fbm2(x / 40, y / 8, 2) * 9) * .5 + .5;
      const scratch = hash2(x >> 1, y * 7) > .9945 ? .55 : 0;
      const v = 58 + mottle * 26 + draw * 6 - scratch * 20;
      const o = i * 4;
      cimg.data[o] = v * .92; cimg.data[o + 1] = v * 1.02; cimg.data[o + 2] = v * 1.10;
      cimg.data[o + 3] = 255;
      const r = 116 + mottle * 64 + draw * 12 + scratch * 74;
      rimg.data[o] = rimg.data[o + 1] = rimg.data[o + 2] = Math.min(255, r);
      rimg.data[o + 3] = 255;
      height[i] = mottle * .35 + draw * .12 + scratch * .55;
    }
  }
  cctx.putImageData(cimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  const normalMapTex = normalMap(size, height, 2.2);
  normalMapTex.repeat.set(6, 26);
  return new THREE.MeshPhysicalMaterial({
    color: 0xb4bcc1, map: texture(color, { srgb: true, repeat: [6, 26] }),
    roughnessMap: texture(rough, { repeat: [6, 26] }),
    normalMap: normalMapTex, normalScale: new THREE.Vector2(.40, .40),
    metalness: .88, roughness: .38, clearcoat: .50, clearcoatRoughness: .24,
    envMapIntensity: 1.45,
  });
}

function walnut() {
  const size = 512;
  const color = canvas2(size), rough = canvas2(size);
  const cctx = color.getContext('2d'), rctx = rough.getContext('2d');
  const cimg = cctx.createImageData(size, size), rimg = rctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      // V runs down the stock, so the grain lines stay close to vertical in the
      // texture and wander slowly across the length.
      const wander = fbm2(x / 84, y / 380, 3);
      const line = x + wander * 58 + 5 * Math.sin(y / 210 + x / 46);
      const figure = Math.sin(line * .26 + fbm2(x / 46, y / 300, 2) * 2.2) * .5 + .5;
      const streak = fbm2(line / 3.4, y / 26, 3);
      const pore = THREE.MathUtils.smoothstep(streak, .58, .88);
      const shade = .90 + .20 * fbm2(x / 300, y / 300, 2);
      const r = (98 + figure * 15 - pore * 22) * shade;
      const g = (61 + figure * 9 - pore * 15) * shade;
      const b = (38 + figure * 5 - pore * 10) * shade;
      const o = i * 4;
      cimg.data[o] = Math.min(255, r); cimg.data[o + 1] = Math.min(255, g); cimg.data[o + 2] = Math.min(255, b);
      cimg.data[o + 3] = 255;
      // Oiled walnut: pores stay matte, the polished figure carries the gloss.
      const roughness = 108 + pore * 96 + fbm2(x / 26, y / 26, 2) * 26;
      rimg.data[o] = rimg.data[o + 1] = rimg.data[o + 2] = Math.min(255, roughness);
      rimg.data[o + 3] = 255;
      height[i] = -pore * .8 + streak * .2;
    }
  }
  cctx.putImageData(cimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  const normalMapTex = normalMap(size, height, 1.5);
  normalMapTex.repeat.set(2.4, 1.15);
  cachedWood = new THREE.MeshPhysicalMaterial({
    color: 0xcab39d, map: texture(color, { srgb: true, repeat: [2.4, 1.15] }),
    roughnessMap: texture(rough, { repeat: [2.4, 1.15] }),
    normalMap: normalMapTex, normalScale: new THREE.Vector2(.55, .55),
    roughness: 1, metalness: 0, clearcoat: .25, clearcoatRoughness: .36,
    sheen: .16, sheenRoughness: .72, sheenColor: new THREE.Color(0x6b4a2e),
    envMapIntensity: .9,
  });
  return cachedWood;
}
let cachedWood = null;

function stipplePolymer(tint = 0x2b2f30) {
  const size = 256;
  const color = canvas2(size);
  const ctx = color.getContext('2d');
  const image = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      // Two crossed lattices give the pebbled skin left by a moulding tool.
      const a = Math.sin(x * 1.31 + Math.sin(y * .74) * 2) * Math.sin(y * 1.24 + Math.cos(x * .63) * 2);
      const b = fbm2(x / 3.2, y / 3.2, 2);
      const v = THREE.MathUtils.smoothstep(a * .34 + b * .66, .28, .86);
      image.data[i * 4] = 26 + v * 22;
      image.data[i * 4 + 1] = 28 + v * 22;
      image.data[i * 4 + 2] = 28 + v * 21;
      image.data[i * 4 + 3] = 255;
      height[i] = v;
    }
  }
  ctx.putImageData(image, 0, 0);
  const normalMapTex = normalMap(size, height, 1.1);
  normalMapTex.repeat.set(14, 14);
  return new THREE.MeshPhysicalMaterial({
    color: tint, map: texture(color, { srgb: true, repeat: [14, 14] }),
    normalMap: normalMapTex, normalScale: new THREE.Vector2(.26, .26),
    roughness: .62, metalness: .10, clearcoat: .18, clearcoatRoughness: .52,
  });
}

function rubberPad() {
  const size = 256;
  const height = new Float32Array(size * size);
  const canvas = canvas2(size);
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      // Serrated recoil-pad face.
      const ridge = Math.sin(y * (TAU / size) * 18) * .5 + .5;
      const grain = fbm2(x / 6, y / 6, 2);
      height[i] = ridge * .72 + grain * .28;
      const v = 22 + ridge * 15 + grain * 18;
      image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = v;
      image.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const normalMapTex = normalMap(size, height, 3.4);
  normalMapTex.repeat.set(3, 3);
  return new THREE.MeshStandardMaterial({
    color: 0x191b1c, map: texture(canvas, { srgb: true, repeat: [3, 3] }),
    normalMap: normalMapTex, normalScale: new THREE.Vector2(.52, .52),
    roughness: .93, metalness: .02,
  });
}

// Pressed checkering: the same walnut finish, only with the diamond pattern
// cut into the normal map so the grain runs straight through the panel.
function checkerFrom(base) {
  const size = 256;
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const a = Math.abs(((x + y) % 26) - 13) / 13;
      const b = Math.abs(((x - y + size * 8) % 26) - 13) / 13;
      height[i] = Math.pow(Math.min(a, b), 1.15);
    }
  }
  const normal = normalMap(size, height, 1.7);
  normal.repeat.set(2.6, 2.1);
  const material = base.clone();
  material.normalMap = normal;
  material.normalScale = new THREE.Vector2(1.1, 1.1);
  material.color.set(0x90725a);
  material.roughness = .97;
  material.clearcoat = .30;
  return material;
}

let cachedMaterials = null;
function materials() {
  if (cachedMaterials) return cachedMaterials;
  const blued = bluedSteel();
  cachedMaterials = {
    blued,
    bright: new THREE.MeshPhysicalMaterial({
      color: 0x777f85, metalness: .96, roughness: .28, clearcoat: .3, clearcoatRoughness: .2,
      envMapIntensity: 1.2,
    }),
    matte: new THREE.MeshPhysicalMaterial({
      color: 0x33383b, metalness: .74, roughness: .64,
      normalMap: blued.normalMap, normalScale: new THREE.Vector2(.3, .3),
      roughnessMap: blued.roughnessMap, envMapIntensity: .85,
    }),
    bore: new THREE.MeshStandardMaterial({ color: 0x0a0b0c, metalness: .5, roughness: .8, side: THREE.BackSide }),
    wood: walnut(),
    checker: checkerFrom(cachedWood),
    polymer: stipplePolymer(),
    pad: rubberPad(),
    brass: new THREE.MeshPhysicalMaterial({
      color: 0xc09a4c, metalness: .92, roughness: .27, clearcoat: .55, clearcoatRoughness: .16, envMapIntensity: 1.25,
    }),
    hull: new THREE.MeshPhysicalMaterial({
      color: 0x8f1c13, metalness: .05, roughness: .5, clearcoat: .6, clearcoatRoughness: .3,
      sheen: .3, sheenColor: new THREE.Color(0x6a1510),
    }),
    interior: new THREE.MeshStandardMaterial({ color: 0x0e1011, metalness: .5, roughness: .84 }),
  };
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

// Rotates a lathe profile so its +Y axis points down the barrel toward +Z.
function latheZ(points, segments = 48) {
  const geo = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-5), y)), segments);
  geo.rotateX(Math.PI / 2);
  return geo;
}

// Superellipse loft along Z. Each ring is {z, hw, hh, cy, cx, p}.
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
      uvs.push(i / sides, rings[0].z === rings[n - 1].z ? 0 : (z - rings[0].z) / (rings[n - 1].z - rings[0].z));
    }
  }
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < sides; i++) {
      const a = r * (sides + 1) + i, b = a + sides + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const centre = (ring, flip) => {
    const base = positions.length / 3;
    positions.push(ring.cx || 0, ring.cy || 0, ring.z);
    uvs.push(.5, flip ? 0 : 1);
    for (let i = 0; i < sides; i++) {
      const a = ring.index + i, b = ring.index + i + 1;
      if (flip) indices.push(base, b, a); else indices.push(base, a, b);
    }
  };
  if (capStart) { rings[0].index = 0; centre(rings[0], true); }
  if (capEnd) { rings[n - 1].index = (n - 1) * (sides + 1); centre(rings[n - 1], false); }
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

// A flat plate lying in the ZY plane, extruded toward -X.
function plateZ(shape, thickness, bevel = .0014, curveSegments = 10) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: 2, curveSegments,
  });
  geo.rotateY(-Math.PI / 2);
  return geo;
}

function rx(geo, angle) { return geo.rotateX(angle); }

// ---------------------------------------------------------------------------

const D = {
  zRear: .058, zFront: -.142,
  halfWidth: .0228,
  top: .0402, bottom: -.0348,
  boreY: .0226, boreR: .0105,
  tubeY: -.0094, tubeR: .0126,
  muzzleZ: -.600,
  sightY: .0600,
  forendFront: -.338, forendRear: -.152,
  pumpTravel: .078,
};

const PORT = { z0: -.083, z1: -.008, y0: -.0072, y1: .0258, r: .0052 };
const LOAD_PORT = { z0: -.078, z1: -.004, half: .0145 };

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
        const mesh = new THREE.Mesh(geometry, mats[key] ?? mats.blued);
        mesh.castShadow = shadow;
        mesh.receiveShadow = true;
        mesh.name = 'shotgun-' + key;
        group.add(mesh);
        for (const item of list) if (item !== geometry) item.dispose();
      }
      buckets.clear();
    },
  };
}

export const SHOTGUN_SCALE = DEFAULT_HOUSING.clone();

// A single 12 gauge cartridge, head at z = 0 and crimp at z = +0.058.
export function createShotgunShell() {
  const group = new THREE.Group();
  const mats = materials();
  const s = batch();
  s.add(latheZ([[.01015, 0], [.01030, .0016], [.01030, .0236], [.01005, .0262]], 30), 'brass');
  s.add(latheZ([[.00995, .0262], [.01005, .0300], [.01000, .0540], [.00950, .0578]], 30), 'hull');
  s.add(new THREE.CylinderGeometry(.0090, .0094, .0042, 26).translate(0, .0572, 0).rotateX(Math.PI / 2), 'hull');
  s.add(new THREE.CylinderGeometry(.0090, .0090, .0009, 26).rotateX(Math.PI / 2).translate(0, .0108, 0), 'brass');
  s.flush(group, mats, { shadow: true });
  return group;
}

export function createShotgunModel(housingScale = DEFAULT_HOUSING) {
  const mats = materials();
  const root = new THREE.Group();
  root.name = 'shotgun';
  const metric = new THREE.Group();
  metric.name = 'shotgun-metric';
  root.add(metric);
  const anchors = {};

  // ---- receiver -----------------------------------------------------------
  const body = new THREE.Group();
  body.name = 'shotgun-body';
  metric.add(body);
  const b = batch();

  // Receiver silhouette seen from the side: a squared forging with a stepped
  // front face where the barrel enters.
  const shellShape = new THREE.Shape();
  const shellTop = .0340, shellBottom = -.0292;
  shellShape.moveTo(D.zFront + .004, shellBottom);
  shellShape.lineTo(D.zRear - .002, shellBottom);
  shellShape.lineTo(D.zRear, shellBottom);
  shellShape.lineTo(D.zRear, shellTop);
  shellShape.lineTo(D.zFront + .020, shellTop);
  shellShape.quadraticCurveTo(D.zFront + .009, shellTop, D.zFront + .005, shellTop - .006);
  shellShape.lineTo(D.zFront, .0225);
  shellShape.lineTo(D.zFront, shellBottom + .004);
  shellShape.quadraticCurveTo(D.zFront, shellBottom, D.zFront + .004, shellBottom);

  const rightShape = new THREE.Shape(shellShape.getPoints(28));
  rightShape.holes.push(roundedRect(new THREE.Path(), PORT.z0, PORT.y0, PORT.z1, PORT.y1, PORT.r));
  b.add(plateZ(rightShape, .0036).translate(D.halfWidth, 0, 0), 'blued');

  b.add(plateZ(new THREE.Shape(shellShape.getPoints(28)), .0036).translate(-D.halfWidth + .0036, 0, 0), 'blued');

  // Raised lip around the ejection port.
  const lipOuter = roundedRect(new THREE.Shape(), PORT.z0 - .0018, PORT.y0 - .0018, PORT.z1 + .0018, PORT.y1 + .0018, PORT.r + .0014);
  lipOuter.holes.push(roundedRect(new THREE.Path(), PORT.z0, PORT.y0, PORT.z1, PORT.y1, PORT.r));
  b.add(plateZ(lipOuter, .0011, .0004).translate(D.halfWidth + .0006, 0, 0), 'blued');

  // Rounded shoulders: a forged receiver is a cylinder on top and bottom with
  // flat side rails between, not a box.
  b.add(loftZ([
    { z: D.zFront + .004, hw: .0212, hh: .0062, cy: .0340, p: 2.0 },
    { z: D.zFront + .026, hw: .0228, hh: .0066, cy: .0336, p: 2.0 },
    { z: .020, hw: .0229, hh: .0066, cy: .0336, p: 2.0 },
    { z: D.zRear - .002, hw: .0228, hh: .0064, cy: .0338, p: 2.0 },
  ], 44), 'blued');
  b.add(loftZ([
    { z: D.zFront + .004, hw: .0212, hh: .0058, cy: -.0288, p: 2.0 },
    { z: D.zFront + .026, hw: .0228, hh: .0060, cy: -.0288, p: 2.0 },
    { z: .020, hw: .0229, hh: .0060, cy: -.0288, p: 2.0 },
    { z: D.zRear - .002, hw: .0228, hh: .0058, cy: -.0290, p: 2.0 },
  ], 44), 'blued');

  // Bottom rails either side of the loading port.
  b.add(new RoundedBoxGeometry(.0454, .009, .060, 2, .002).translate(0, D.bottom + .0045, D.zRear - .030), 'blued');
  b.add(new RoundedBoxGeometry(.0454, .009, .062, 2, .002).translate(0, D.bottom + .0045, D.zFront + .033), 'blued');

  // Dark liner on the far wall so the port reads as depth, plus the breech face.
  b.add(new THREE.PlaneGeometry(.186, .050).rotateY(Math.PI / 2).translate(-.0192, .006, -.044), 'interior');
  b.add(new THREE.PlaneGeometry(.046, .186).rotateX(-Math.PI / 2).translate(0, -.0232, -.044), 'interior');
  b.add(new THREE.CylinderGeometry(.0136, .0136, .020, 28).rotateX(Math.PI / 2).translate(0, D.boreY, -.132), 'blued');
  b.add(new THREE.CylinderGeometry(.0128, .0128, .004, 28).rotateX(Math.PI / 2).translate(0, D.boreY, -.120), 'interior');

  // Front and rear blocks close the shell so the port shows depth, not daylight.
  b.add(new RoundedBoxGeometry(.0452, .0620, .022, 2, .004).translate(0, -.0028, D.zFront + .011), 'blued');
  b.add(new RoundedBoxGeometry(.0452, .0620, .016, 2, .004).translate(0, -.0028, D.zRear - .008), 'blued');

  // Rolled shoulders that soften the receiver's top edges.
  for (const side of [-1, 1]) {
    b.add(new RoundedBoxGeometry(.0034, .0052, .188, 2, .0014)
      .translate(side * (D.halfWidth - .0016), D.top - .0072, -.042), 'blued');
  }

  // ---- barrel -------------------------------------------------------------
  const barrelProfile = [
    [.00925, 0], [.01035, 0], [.01042, .012], [.01045, .04], [.01040, .20],
    [.01055, .31], [.01110, .385], [.01235, .425], [.01240, .462],
  ];
  const barrel = latheZ(barrelProfile, 56).translate(0, D.boreY, D.muzzleZ);
  b.add(barrel, 'blued');

  // Muzzle face ring and a recessed bore that reads as a real hole.
  b.add(new THREE.RingGeometry(.00925, .01035, 56).translate(0, D.boreY, D.muzzleZ - .0004), 'blued');
  b.add(new THREE.CylinderGeometry(.00925, .00925, .105, 44, 1, true).rotateX(Math.PI / 2)
    .translate(0, D.boreY, D.muzzleZ + .0525), 'bore');
  b.add(new THREE.CircleGeometry(.00925, 40).rotateY(Math.PI).translate(0, D.boreY, D.muzzleZ + .104), 'bore');

  // Muzzle chamfer catches a highlight along the crown.
  b.add(new THREE.RingGeometry(.01035, .0104, 56).translate(0, D.boreY, D.muzzleZ - .0007), 'bright');

  // ---- ventilated rib -----------------------------------------------------
  const ribBase = .0331, ribTop = .0382;
  b.add(new THREE.ExtrudeGeometry(roundedRect(new THREE.Shape(), -.0053, ribTop - .0022, .0053, ribTop, .0009), {
    depth: .437, bevelEnabled: true, bevelThickness: .0006, bevelSize: .0006, bevelSegments: 1, curveSegments: 4,
  }).translate(0, 0, D.muzzleZ + .014), 'matte');
  const postCount = 15;
  for (let i = 0; i < postCount; i++) {
    const z = D.muzzleZ + .028 + i * .0295;
    b.add(new RoundedBoxGeometry(.0074, .0049, .0072, 1, .0012).translate(0, (ribBase + ribTop - .0022) / 2 + .0002, z), 'matte');
  }
  b.add(new RoundedBoxGeometry(.0100, .0040, .016, 2, .0014).translate(0, ribTop - .0012, D.muzzleZ + .013), 'matte');

  // Front sight: a protected post rising to the ghost-ring line.
  const frontZ = D.muzzleZ + .022;
  b.add(new RoundedBoxGeometry(.0170, .0050, .0220, 2, .0014).translate(0, ribTop + .0020, frontZ), 'matte');
  b.add(new RoundedBoxGeometry(.0034, .0240, .0042, 1, .0010).translate(0, (ribTop + D.sightY) / 2 + .001, frontZ), 'matte');
  b.add(new THREE.SphereGeometry(.0016, 14, 10).translate(0, D.sightY - .0032, frontZ - .0021), 'bright');
  for (const side of [-1, 1]) {
    b.add(new RoundedBoxGeometry(.0026, .0205, .0090, 1, .0009)
      .translate(side * .0078, (ribTop + D.sightY) / 2 - .0010, frontZ), 'matte');
  }
  b.add(new RoundedBoxGeometry(.0196, .0026, .0092, 1, .0009).translate(0, D.sightY + .0022, frontZ), 'matte');

  // ---- magazine tube ------------------------------------------------------
  b.add(latheZ([[.0126, 0], [.0126, .012], [.01255, .30], [.0127, .40], [.0127, .442]], 44)
    .translate(0, D.tubeY, -.578), 'blued');
  // Knurled front cap with its detent plunger.
  b.add(latheZ([[.0133, 0], [.0134, .002], [.0134, .014], [.0129, .017]], 44).translate(0, D.tubeY, -.592), 'blued');
  // Once-piece magazine cap: flat face, knurled skirt, seating ring.
  b.add(latheZ([
    [0, 0], [.0080, 0], [.0116, .0004], [.0129, .0012], [.0135, .0026],
    [.0137, .0052], [.0137, .0128], [.0134, .0146], [.0126, .0152],
  ], 44).translate(0, D.tubeY, -.5942), 'matte');
  for (let i = 0; i < 4; i++) {
    b.add(new THREE.TorusGeometry(.01362, .00030, 4, 40).translate(0, D.tubeY, -.5900 + i * .0018), 'blued');
  }
  // Barrel band tying the barrel and tube together at the front.
  b.add(new THREE.TorusGeometry(.0122, .0022, 8, 40).translate(0, D.boreY, -.552), 'blued');
  b.add(new THREE.TorusGeometry(.0131, .0022, 8, 40).translate(0, D.tubeY, -.552), 'blued');
  b.add(new RoundedBoxGeometry(.016, .032, .006, 2, .0016).translate(0, .0066, -.552), 'blued');

  // Under-barrel sling swivel.
  b.add(new RoundedBoxGeometry(.009, .007, .003, 2, .001).translate(0, D.tubeY - .0134, -.548), 'blued');
  b.add(new THREE.TorusGeometry(.0038, .0009, 6, 18).rotateY(Math.PI / 2).translate(0, D.tubeY - .0184, -.548), 'bright');

  // ---- trigger guard ------------------------------------------------------
  // A real guard is a bent bar, so sweep one around the opening and flatten it.
  const guardPath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, D.bottom - .001, .0165),
    new THREE.Vector3(0, -.0490, .0128),
    new THREE.Vector3(0, -.0560, .0020),
    new THREE.Vector3(0, -.0580, -.0120),
    new THREE.Vector3(0, -.0552, -.0262),
    new THREE.Vector3(0, -.0452, -.0316),
    new THREE.Vector3(0, D.bottom - .0068, -.0292),
  ], true, 'catmullrom', .35);
  const guardGeo = new THREE.TubeGeometry(guardPath, 96, .0031, 10, true);
  guardGeo.scale(2.45, 1, 1);
  b.add(guardGeo, 'polymer');

  // Machined trigger housing below the receiver.
  b.add(new RoundedBoxGeometry(.0300, .0120, .0560, 2, .0040).translate(0, D.bottom - .0034, .0004), 'polymer');

  // Ghost-ring rear sight on the receiver bridge.
  const ringZ = -.012;
  b.add(new RoundedBoxGeometry(.0250, .0056, .0300, 2, .0016).translate(0, D.top + .0016, ringZ), 'matte');
  b.add(new THREE.TorusGeometry(.0066, .0015, 8, 34).translate(0, D.sightY, ringZ), 'matte');
  for (const side of [-1, 1]) {
    b.add(new RoundedBoxGeometry(.0036, .0160, .0086, 1, .0011)
      .translate(side * .0080, (D.top + D.sightY) / 2 + .0010, ringZ), 'matte');
  }
  b.add(new RoundedBoxGeometry(.0190, .0034, .0100, 1, .0012).translate(0, D.sightY + .0046, ringZ), 'matte');

  // Cross-bolt safety button through the rear of the trigger housing.
  b.add(new THREE.CylinderGeometry(.0043, .0043, .050, 22).rotateZ(Math.PI / 2).translate(0, -.0185, .0125), 'blued');
  b.add(new THREE.CylinderGeometry(.0049, .0049, .0035, 22).rotateZ(Math.PI / 2).translate(-.0235, -.0185, .0125), 'bright');
  b.add(new THREE.TorusGeometry(.0034, .0007, 6, 16).rotateY(Math.PI / 2).translate(-.0252, -.0185, .0125), 'hull');

  // Shell-release latch on the left of the guard.
  b.add(new RoundedBoxGeometry(.0042, .0062, .0086, 2, .0012).translate(-.0196, -.0265, -.002), 'bright');

  // Trigger-group pin heads.
  for (const z of [.0165, -.0085]) {
    for (const side of [-1, 1]) {
      b.add(new THREE.CylinderGeometry(.0026, .0026, .0024, 14).rotateZ(Math.PI / 2)
        .translate(side * .0234, -.0245, z), 'bright');
    }
  }

  // Sling swivel at the toe of the stock.
  b.add(new THREE.TorusGeometry(.0044, .0012, 6, 18).rotateY(Math.PI / 2).translate(0, -.062, .300), 'bright');

  // ---- stock --------------------------------------------------------------
  // Section rings are authored as {top, bottom} so the comb and the belly can
  // be shaped independently; the superellipse keeps the sides flat with soft
  // shoulders, exactly like a walnut field stock.
  const stockSections = [
    [.058, .0300, -.0348, .0224, 3.4], [.074, .0262, -.0356, .0224, 3.2],
    [.090, .0224, -.0372, .0217, 3.0], [.108, .0176, -.0390, .0207, 2.8],
    [.126, .0130, -.0404, .0195, 2.6], [.146, .0098, -.0418, .0182, 2.5],
    [.170, .0075, -.0438, .0170, 2.4], [.194, .0080, -.0452, .0178, 2.4],
    [.218, .0088, -.0492, .0192, 2.5], [.242, .0094, -.0552, .0208, 2.6],
    [.266, .0099, -.0636, .0220, 2.8], [.292, .0102, -.0770, .0230, 3.0],
    [.316, .0104, -.0930, .0238, 3.2], [.334, .0105, -.1080, .0240, 3.4],
    [.344, .0105, -.1180, .0238, 3.6],
  ];
  const stockRings = stockSections.map(([z, top, bottom, hw, p]) => ({
    z, hw, hh: (top - bottom) / 2, cy: (top + bottom) / 2, p,
  }));
  b.add(loftZ(stockRings, 44), 'wood');
  const trim = stockRings.slice(0,2).map((r,i) => ({...r,z:.059+i*.009,hw:r.hw+.001,hh:r.hh+.0015}));
  b.add(loftZ(trim,44), 'matte');

  // Recoil pad, slightly proud of the wood with a rounded heel.
  const padRings = [
    { z: .344, hw: .0237, hh: .0641, cy: -.0538, p: 5.0 },
    { z: .358, hw: .0238, hh: .0644, cy: -.0538, p: 5.4 },
    { z: .368, hw: .0228, hh: .0618, cy: -.0532, p: 7.0 },
  ];
  b.add(loftZ(padRings, 44), 'pad');

  // Checkering panel on the wrist: a conforming loft floated 0.4 mm proud.
  const checkerRings = stockRings.filter(r => r.z >= .126 && r.z <= .218).map(r => ({
    z: r.z, hw: r.hw + .0004, hh: r.hh + .0004, cy: r.cy, p: r.p,
  }));
  b.add(loftZ(checkerRings, 44, { capStart: false, capEnd: false }), 'checker');

  // ---- forend -------------------------------------------------------------
  const forendRings = [
    { z: -.340, hw: .0152, hh: .0168, cy: -.0110, p: 3.0 },
    { z: -.332, hw: .0198, hh: .0220, cy: -.0122, p: 3.0 },
    { z: -.316, hw: .0214, hh: .0236, cy: -.0126, p: 2.9 },
    { z: -.286, hw: .0216, hh: .0238, cy: -.0126, p: 2.8 },
    { z: -.240, hw: .0216, hh: .0238, cy: -.0126, p: 2.8 },
    { z: -.196, hw: .0214, hh: .0236, cy: -.0126, p: 2.8 },
    { z: -.164, hw: .0204, hh: .0228, cy: -.0124, p: 2.9 },
    { z: -.154, hw: .0158, hh: .0174, cy: -.0112, p: 3.0 },
  ];

  // ---- moving assemblies --------------------------------------------------
  const forend = new THREE.Group();
  forend.name = 'shotgun-forend';
  body.add(forend);
  const fb = batch();
  fb.add(loftZ(forendRings, 40), 'polymer');
  // Circumferential grip ribs, each a slightly swollen copy of the section.
  for (let i = 0; i < 6; i++) {
    const z = -.196 - i * .0245;
    const ring = forendRings.reduce((best, r) => Math.abs(r.z - z) < Math.abs(best.z - z) ? r : best, forendRings[0]);
    fb.add(loftZ([
      { z: z - .0050, hw: ring.hw, hh: ring.hh, cy: ring.cy, p: ring.p },
      { z: z - .0032, hw: ring.hw + .0026, hh: ring.hh + .0026, cy: ring.cy, p: ring.p },
      { z: z + .0032, hw: ring.hw + .0026, hh: ring.hh + .0026, cy: ring.cy, p: ring.p },
      { z: z + .0050, hw: ring.hw, hh: ring.hh, cy: ring.cy, p: ring.p },
    ], 40), 'polymer');
  }
  // Steel action bars that drive the bolt.
  for (const side of [-1, 1]) {
    fb.add(new RoundedBoxGeometry(.0032, .0105, .150, 1, .0010)
      .translate(side * .0126, -.0202, -.086), 'bright');
  }
  fb.flush(forend, mats);

  const bolt = new THREE.Group();
  bolt.name = 'shotgun-bolt';
  body.add(bolt);
  const bb = batch();
  bb.add(new RoundedBoxGeometry(.0296, .0252, .086, 2, .0024).translate(0, .0120, -.080), 'blued');
  bb.add(new THREE.CylinderGeometry(.0114, .0114, .006, 32).rotateX(Math.PI / 2).translate(0, .0122, -.1215), 'bright');
  bb.add(new RoundedBoxGeometry(.0300, .0110, .044, 2, .002).translate(0, .0014, -.070), 'blued');
  bb.add(new RoundedBoxGeometry(.0030, .0050, .070, 1, .0010).translate(.0146, .0070, -.082), 'bright');
  bb.add(new RoundedBoxGeometry(.0054, .0030, .012, 1, .0008).translate(.0128, .0208, -.1180), 'bright');
  // Extractor claw riding the rim of the chambered shell.
  bb.add(new RoundedBoxGeometry(.0062, .0042, .012, 1, .001).translate(.0104, .0198, -.1185), 'bright');
  bb.flush(bolt, mats);

  const carrier = new THREE.Group();
  carrier.name = 'shotgun-carrier';
  carrier.position.set(0, -.0322, -.012);
  body.add(carrier);
  const cb = batch();
  cb.add(new RoundedBoxGeometry(.0288, .0032, .050, 1, .0012).translate(0, 0, -.024), 'bright');
  cb.add(new RoundedBoxGeometry(.0106, .0052, .008, 1, .0012).translate(0, .0024, -.048), 'blued');
  cb.flush(carrier, mats);

  // Trigger blade pivots on a pin.
  const trigger = new THREE.Group();
  trigger.name = 'shotgun-trigger';
  trigger.position.set(0, -.034, -.004);
  body.add(trigger);
  const tb = batch();
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(.0068, -.004);
  bladeShape.quadraticCurveTo(.0012, -.010, .0024, -.019);
  bladeShape.quadraticCurveTo(.0030, -.0235, .0072, -.0212);
  bladeShape.quadraticCurveTo(.0082, -.012, .0068, -.004);
  tb.add(plateZ(bladeShape, .0050, .0008).translate(.0025, 0, 0), 'bright');
  tb.flush(trigger, mats);

  // ---- shells -------------------------------------------------------------
  function shellInto(group, key, mats) {
    const s = batch();
    s.add(latheZ([[.01015, 0], [.01030, .0016], [.01030, .0236], [.01005, .0262]], 30)
      .translate(0, -.0056, 0), 'brass');
    s.add(latheZ([[.00995, .0262], [.01005, .0300], [.01000, .0540], [.00950, .0578]], 30)
      .translate(0, -.0056, 0), 'hull');
    s.add(new THREE.CircleGeometry(.0095, 26).rotateY(Math.PI).translate(0, -.0056, .0578), 'hull');
    s.add(new THREE.TorusGeometry(.0094, .0006, 5, 22).translate(0, -.0056, .0566), 'hull');
    s.flush(group, mats);
    return group;
  }

  const chamberRound = shellInto(new THREE.Group(), 'chamber-round', mats);
  chamberRound.name = 'shotgun-chamber-round';
  chamberRound.rotation.y = Math.PI;
  chamberRound.position.set(0, .0226, -.088);
  body.add(chamberRound);

  const spentHull = shellInto(new THREE.Group(), 'spent-hull', mats);
  spentHull.name = 'shotgun-spent-hull';
  spentHull.rotation.y = Math.PI;
  spentHull.position.set(.006, .0165, -.070);
  spentHull.visible = false;
  body.add(spentHull);

  const carrierRound = shellInto(new THREE.Group(), 'carrier-round', mats);
  carrierRound.name = 'shotgun-carrier-round';
  carrierRound.rotation.y = Math.PI;
  carrierRound.position.set(0, -.0306, -.036);
  carrierRound.visible = false;
  body.add(carrierRound);

  const feedRound = shellInto(new THREE.Group(), 'feed-round', mats);
  feedRound.name = 'shotgun-feed-round';
  feedRound.rotation.y = Math.PI;
  feedRound.position.set(0, -.044, -.058);
  feedRound.visible = false;
  body.add(feedRound);

  // Follower inside the magazine tube.
  const follower = new THREE.Mesh(new THREE.CylinderGeometry(.0121, .0121, .012, 26).rotateX(Math.PI / 2), mats.bright);
  follower.name = 'shotgun-follower';
  follower.position.set(0, D.tubeY, -.30);
  body.add(follower);

  // ---- receiver markings --------------------------------------------------
  const markCanvas = document.createElement('canvas');
  markCanvas.width = 1024; markCanvas.height = 256;
  const mctx = markCanvas.getContext('2d');
  mctx.clearRect(0, 0, 1024, 256);
  mctx.fillStyle = '#e9e4d8';
  mctx.font = '600 74px Georgia, serif';
  mctx.fillText('RAVEN-12', 40, 100);
  mctx.font = '46px Georgia, serif';
  mctx.fillText('12 GA.  FIELD  N ' + String(48).padStart(4, '0'), 42, 168);
  mctx.fillRect(42, 196, 520, 4);
  mctx.font = '38px Georgia, serif';
  mctx.fillText('MOD.  /  2 3/4 in', 42, 244);
  const markTexture = new THREE.CanvasTexture(markCanvas);
  markTexture.colorSpace = THREE.SRGBColorSpace;
  markTexture.anisotropy = 8;
  const markMaterial = new THREE.MeshBasicMaterial({
    map: markTexture, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -3, toneMapped: true,
  });
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(.072, .018), markMaterial);
  mark.position.set(-(D.halfWidth + .0018), -.0186, -.012);
  mark.rotation.y = -Math.PI / 2;
  body.add(mark);

  b.flush(body, mats);

  // ---- anchors and scale --------------------------------------------------
  // Authored in metres; refit() converts them to weapon-housing space.
  const anchorMetres = {
    muzzle: new THREE.Vector3(0, D.boreY, D.muzzleZ - .001),
    sight: new THREE.Vector3(0, D.sightY, -.020),
    grip: new THREE.Vector3(0, -.030, .002),
    support: new THREE.Vector3(-.0034, -.0126, -.238),
    loadingPort: new THREE.Vector3(0, -.048, -.041),
    magazine: new THREE.Vector3(0, D.tubeY, -.238),
    eject: new THREE.Vector3(.030, .014, -.058),
  };
  const supportMetres = anchorMetres.support.clone();
  const anchorCache = {};
  let compensation = new THREE.Vector3();

  function refit(housingScale = DEFAULT_HOUSING) {
    compensation = new THREE.Vector3(1 / housingScale.x, 1 / housingScale.y, 1 / housingScale.z);
    metric.scale.copy(compensation);
    for (const [key, value] of Object.entries(anchorMetres)) {
      anchorCache[key] = (anchorCache[key] ?? new THREE.Vector3()).copy(value).multiply(compensation);
    }
    return root;
  }

  // ---- mechanism animation ------------------------------------------------
  const ROUNDS = 6;
  let loadedRounds = ROUNDS;
  const smooth = THREE.MathUtils.smoothstep;
  function pose({ pump = 0, reload = 0, kick = 0, time = 0 } = {}) {
    const u = THREE.MathUtils.clamp(pump, 0, 1);
    // Bolt unlock, rearward stroke and lock-up again.
    const back = smooth(u, .14, .38) - smooth(u, .56, .84);
    const travel = back * D.pumpTravel;
    forend.position.z = travel;
    bolt.position.z = back * .074;
    supportMetres.copy(anchorMetres.support);
    supportMetres.z += travel + back * .004;

    // Carrier lifts a fresh round as the bolt clears the port, then drops away.
    const lift = smooth(u, .30, .46) - smooth(u, .62, .80);
    carrier.rotation.x = lift * .62;
    carrierRound.visible = u > .32 && u < .76;
    carrierRound.position.z = -.036 + travel * .8;
    carrierRound.position.y = -.0306 + lift * .012;

    // The fired hull is dragged out of the chamber and leaves the port.
    const hullOut = smooth(u, .04, .16) - smooth(u, .40, .48);
    spentHull.visible = hullOut > .02;
    spentHull.position.z = -.070 + back * .062;
    spentHull.position.x = .004 + hullOut * .012;
    spentHull.rotation.z = hullOut * 1.1;

    chamberRound.visible = u < .03 || u > .9;
    trigger.rotation.x = back > .04 ? -.26 : 0;

    // Shell-by-shell reload: rounds slide through the loading port into the tube.
    const phase = reload > 0 ? reload * ROUNDS : 0;
    const inserting = reload > 0 && reload < 1 ? phase - Math.floor(phase) : 0;
    feedRound.visible = reload > 0 && reload < 1 && inserting < .62;
    if (feedRound.visible) {
      const push = THREE.MathUtils.clamp(inserting / .62, 0, 1);
      feedRound.position.set(0, -.048 + push * .036, -.050 - push * .030);
      feedRound.rotation.z = (1 - push) * .22;
      feedRound.scale.setScalar(1 - push * .12);
    }
    const fill = reload > 0 ? Math.max(0, Math.min(1, reload)) : loadedRounds / ROUNDS;
    follower.position.z = -.468 + fill * .226;
    follower.visible = loadedRounds <= 0;
    return supportMetres;
  }

  // The magazine contents drive the follower and the last-round behaviour.
  function setAmmo(count) {
    loadedRounds = THREE.MathUtils.clamp(Math.round(count), 0, ROUNDS);
    follower.visible = loadedRounds <= 0;
    chamberRound.visible = loadedRounds > 0;
  }

  // Muzzle flash anchor used by the viewmodel's flare.
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, D.boreY, D.muzzleZ);
  body.add(muzzlePoint);

  refit(housingScale);

  const metricAnchors = Object.fromEntries(Object.entries(anchorCache).map(([k, v]) => [k, v.clone()]));
  root.userData.weapon = {
    id: 'shotgun',
    gripR: anchorCache.grip.toArray(),
    gripL: anchorCache.support.toArray(),
    mag: anchorCache.magazine.toArray(),
    muzzle: anchorCache.muzzle.toArray(),
    sight: anchorCache.sight.toArray(),
    parts: [],
  };

  return {
    root, metric, body, forend, bolt, carrier, trigger, follower,
    muzzlePoint, anchors: anchorCache, pose, refit, setAmmo,
    supportMetres,
    get supportAnchor() { return supportMetres; },
    materials: mats,
  };
}
