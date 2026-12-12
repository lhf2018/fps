import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// M134-CQ "Vulcan" 7.62 x 51 mm six-barrel rotary machine gun.
//
// Authored in real millimetres-as-metres at the trigger-hand contact point:
// +Y up, -Z muzzle, +X right. viewmodel.js cancels the housing's non-uniform
// scale through refit(), so every dimension stays life size in the hand.
//
// This is a deliberately compact, hand-carried M134: the classic external
// power motor and 200-round linked belt are retained, but the mount is replaced
// by a rear pistol grip, a fixed lower handguard under the non-rotating cage
// and a short 7.62 mm feed chute. The support hand therefore never reaches into
// the spinning barrel cluster, which is what makes the carry pose believable.

const DEFAULT_HOUSING = new THREE.Vector3(.51, .65, .90);
const TAU = Math.PI * 2;
const AXIS_Y = .086;
const BARREL_RADIUS = .040;
const BARREL_BACK = -.176;
const BARREL_MUZZLE = -.666;

// ---------------------------------------------------------------------------
// deterministic texture generation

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
function normalMap(size, height, strength, repeat = [1, 1]) {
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
  return texture(canvas, { repeat });
}

// A parkerized / black-oxide receiver: fine sandblast tooth, faint rolling
// marks, oil-film patches and polished wear along the handling edges.
function parkerizedSet() {
  const size = 512;
  const color = canvas2(size), rough = canvas2(size), metal = canvas2(size);
  const cctx = color.getContext('2d'), rctx = rough.getContext('2d'), mctx = metal.getContext('2d');
  const cimg = cctx.createImageData(size, size), rimg = rctx.createImageData(size, size), mimg = mctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x, o = i * 4;
      const tooth = fbm2(x / 2.3, y / 2.3, 2);
      const mottle = fbm2(x / 92, y / 92, 4);
      const draw = Math.sin(y * .62 + fbm2(x / 41, y / 19, 2) * 13) * .5 + .5;
      const oil = THREE.MathUtils.smoothstep(fbm2(x / 55 + 4.2, y / 48, 3) * .7 + mottle * .3, .46, .79);
      const v = 37 + tooth * 8 + mottle * 10 + draw * 2.4 - oil * 5;
      cimg.data[o] = Math.min(255, v * 1.06);
      cimg.data[o + 1] = Math.min(255, v * 1.02);
      cimg.data[o + 2] = Math.min(255, v * 1.10);
      cimg.data[o + 3] = 255;
      const r = 116 + tooth * 26 + mottle * 17 - oil * 30 + draw * 4;
      rimg.data[o] = rimg.data[o + 1] = rimg.data[o + 2] = Math.max(55, Math.min(216, r));
      rimg.data[o + 3] = 255;
      const m = 194 + tooth * 20 - oil * 38 + draw * 6;
      mimg.data[o] = mimg.data[o + 1] = mimg.data[o + 2] = Math.max(130, Math.min(255, m));
      mimg.data[o + 3] = 255;
      height[i] = tooth * .40 + mottle * .12 + draw * .08 - oil * .05;
    }
  }
  cctx.putImageData(cimg, 0, 0); rctx.putImageData(rimg, 0, 0); mctx.putImageData(mimg, 0, 0);
  const repeat = [4, 4];
  return {
    color: texture(color, { srgb: true, repeat }),
    roughness: texture(rough, { repeat }),
    metalness: texture(metal, { repeat }),
    normal: normalMap(size, height, 1.25, repeat),
  };
}

// Six barrels are lathed from one profile whose V coordinate runs breech to
// muzzle. That lets the color map carry a real heat-affected zone: straw, then
// blue-violet, then soot and bare steel at the crown.
function heatSteelSet() {
  const size = 512;
  const color = canvas2(size), rough = canvas2(size), metal = canvas2(size);
  const cctx = color.getContext('2d'), rctx = rough.getContext('2d'), mctx = metal.getContext('2d');
  const cimg = cctx.createImageData(size, size), rimg = rctx.createImageData(size, size), mimg = mctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / (size - 1);
    const heat = THREE.MathUtils.smoothstep(v, .48, .83) * (1 - THREE.MathUtils.smoothstep(v, .88, .985));
    const soot = THREE.MathUtils.smoothstep(v, .90, 1);
    for (let x = 0; x < size; x++) {
      const i = y * size + x, o = i * 4;
      const axial = Math.sin(x * 2.92 + fbm2(x / 31, y / 4.2, 2) * 9) * .5 + .5;
      const grain = fbm2(x / 3.7, y / 1.5, 2);
      const blot = fbm2(x / 46, y / 18, 3);
      let r = 48 + axial * 7 + grain * 5 + blot * 7;
      let g = 50 + axial * 7 + grain * 5 + blot * 7;
      let b = 56 + axial * 8 + grain * 5 + blot * 8;
      // Temper colors are strongest around the gas block and front clamp.
      const band = heat * (.45 + blot * .55);
      r += band * 48;
      g += band * 8 + band * Math.sin(v * 48) * 8;
      b += band * 58;
      // Soot is warm black, not neutral gray.
      const dark = soot * 36;
      r = Math.max(9, r - dark * .9);
      g = Math.max(8, g - dark);
      b = Math.max(8, b - dark * 1.1);
      cimg.data[o] = Math.min(255, Math.max(7, r));
      cimg.data[o + 1] = Math.min(255, Math.max(7, g));
      cimg.data[o + 2] = Math.min(255, Math.max(7, b));
      cimg.data[o + 3] = 255;
      const rr = 44 + axial * 12 + grain * 9 + heat * 12 + soot * 52;
      rimg.data[o] = rimg.data[o + 1] = rimg.data[o + 2] = Math.min(224, rr);
      rimg.data[o + 3] = 255;
      const m = 208 - heat * 12 - soot * 46 + axial * 12;
      mimg.data[o] = mimg.data[o + 1] = mimg.data[o + 2] = Math.max(130, Math.min(255, m));
      mimg.data[o + 3] = 255;
      height[i] = axial * .22 + grain * .10;
    }
  }
  cctx.putImageData(cimg, 0, 0); rctx.putImageData(rimg, 0, 0); mctx.putImageData(mimg, 0, 0);
  return {
    color: texture(color, { srgb: true, repeat: [3, 1] }),
    roughness: texture(rough, { repeat: [3, 1] }),
    metalness: texture(metal, { repeat: [3, 1] }),
    normal: normalMap(size, height, 1.7, [3, 1]),
  };
}

function anodizedSet(base = 38) {
  const size = 512;
  const color = canvas2(size), rough = canvas2(size), metal = canvas2(size);
  const cctx = color.getContext('2d'), rctx = rough.getContext('2d'), mctx = metal.getContext('2d');
  const cimg = cctx.createImageData(size, size), rimg = rctx.createImageData(size, size), mimg = mctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x, o = i * 4;
      const machine = Math.sin(x * .31 + fbm2(x / 70, y / 5, 2) * 8) * .5 + .5;
      const grain = fbm2(x / 2.9, y / 2.9, 2);
      const scuff = Math.max(0, Math.sin(x * .16 + fbm2(x / 9, y / 42, 2) * 15) - .93) * 8;
      const v = base + machine * 6 + grain * 8 - scuff * 6;
      cimg.data[o] = Math.min(255, v * 1.02);
      cimg.data[o + 1] = Math.min(255, v * 1.03);
      cimg.data[o + 2] = Math.min(255, v * 1.06);
      cimg.data[o + 3] = 255;
      const r = 112 + machine * 16 + grain * 14 + scuff * 18;
      rimg.data[o] = rimg.data[o + 1] = rimg.data[o + 2] = Math.min(226, r);
      rimg.data[o + 3] = 255;
      const m = 206 + machine * 12 + scuff * 22;
      mimg.data[o] = mimg.data[o + 1] = mimg.data[o + 2] = Math.min(255, m);
      mimg.data[o + 3] = 255;
      height[i] = machine * .18 + grain * .08 + scuff * .4;
    }
  }
  cctx.putImageData(cimg, 0, 0); rctx.putImageData(rimg, 0, 0); mctx.putImageData(mimg, 0, 0);
  const repeat = [5, 3];
  return {
    color: texture(color, { srgb: true, repeat }),
    roughness: texture(rough, { repeat }),
    metalness: texture(metal, { repeat }),
    normal: normalMap(size, height, 1.45, repeat),
  };
}

function polymerSet(tint = 27) {
  const size = 512;
  const color = canvas2(size), rough = canvas2(size);
  const cctx = color.getContext('2d'), rctx = rough.getContext('2d');
  const cimg = cctx.createImageData(size, size), rimg = rctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x, o = i * 4;
      const a = Math.sin(x * 1.51 + Math.sin(y * .81) * 2.2) * Math.sin(y * 1.43 + Math.cos(x * .72) * 2.0);
      const b = fbm2(x / 2.7, y / 2.7, 2);
      const grain = THREE.MathUtils.smoothstep(a * .38 + b * .62, .27, .86);
      const dust = fbm2(x / 74, y / 74, 3);
      const v = tint + grain * 12 + dust * 9;
      cimg.data[o] = v * 1.01; cimg.data[o + 1] = v; cimg.data[o + 2] = v * .99;
      cimg.data[o + 3] = 255;
      const r = 136 + grain * 42 + dust * 22;
      rimg.data[o] = rimg.data[o + 1] = rimg.data[o + 2] = Math.min(232, r);
      rimg.data[o + 3] = 255;
      height[i] = grain * .8 + b * .2;
    }
  }
  cctx.putImageData(cimg, 0, 0); rctx.putImageData(rimg, 0, 0);
  const repeat = [16, 16];
  return {
    color: texture(color, { srgb: true, repeat }),
    roughness: texture(rough, { repeat }),
    normal: normalMap(size, height, 1.3, repeat),
  };
}

function ammoBoxSet() {
  const size = 512;
  const color = canvas2(size), rough = canvas2(size), metal = canvas2(size);
  const cctx = color.getContext('2d'), rctx = rough.getContext('2d'), mctx = metal.getContext('2d');
  const cimg = cctx.createImageData(size, size), rimg = rctx.createImageData(size, size), mimg = mctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x, o = i * 4;
      const coat = fbm2(x / 31, y / 31, 4);
      const scratch = Math.max(0, Math.sin(x * .72 + fbm2(x / 5, y / 44, 2) * 18) - .91) * 9;
      const edge = THREE.MathUtils.smoothstep(fbm2(x / 60, y / 42, 3), .69, .89);
      const worn = Math.min(.9, edge * .55 + scratch * .75);
      const paint = 35 + coat * 15;
      const bare = 62 + coat * 25;
      const r = THREE.MathUtils.lerp(paint * .92, bare, worn);
      const g = THREE.MathUtils.lerp(paint * 1.00, bare, worn);
      const b = THREE.MathUtils.lerp(paint * .69, bare * .94, worn);
      cimg.data[o] = r; cimg.data[o + 1] = g; cimg.data[o + 2] = b; cimg.data[o + 3] = 255;
      const rr = THREE.MathUtils.lerp(176, 112, worn) + coat * 18;
      rimg.data[o] = rimg.data[o + 1] = rimg.data[o + 2] = Math.min(236, rr);
      rimg.data[o + 3] = 255;
      const m = THREE.MathUtils.lerp(74, 208, worn);
      mimg.data[o] = mimg.data[o + 1] = mimg.data[o + 2] = m;
      mimg.data[o + 3] = 255;
      height[i] = coat * .22 + scratch * .8;
    }
  }
  cctx.putImageData(cimg, 0, 0); rctx.putImageData(rimg, 0, 0); mctx.putImageData(mimg, 0, 0);
  const repeat = [2, 2];
  return {
    color: texture(color, { srgb: true, repeat }),
    roughness: texture(rough, { repeat }),
    metalness: texture(metal, { repeat }),
    normal: normalMap(size, height, 1.65, repeat),
  };
}

let cachedMaterials = null;
function materials() {
  if (cachedMaterials) return cachedMaterials;
  const park = parkerizedSet();
  const heat = heatSteelSet();
  const anodized = anodizedSet(58);
  const polymer = polymerSet(27);
  const box = ammoBoxSet();
  const env = { envMapIntensity: 1.40 };
  const receiver = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, map: park.color, roughnessMap: park.roughness,
    metalness: .64, metalnessMap: park.metalness,
    normalMap: park.normal, normalScale: new THREE.Vector2(.32, .32),
    roughness: .46, clearcoat: .30, clearcoatRoughness: .30, ...env,
  });
  const steel = new THREE.MeshPhysicalMaterial({
    color: 0xd7dcdf, map: heat.color, roughnessMap: heat.roughness,
    metalness: .76, metalnessMap: heat.metalness,
    normalMap: heat.normal, normalScale: new THREE.Vector2(.23, .23),
    roughness: .40, clearcoat: .30, clearcoatRoughness: .22, envMapIntensity: 1.22,
  });
  const matteSteel = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, map: park.color, roughnessMap: park.roughness,
    metalness: .68, metalnessMap: park.metalness,
    normalMap: park.normal, normalScale: new THREE.Vector2(.38, .38),
    roughness: .55, clearcoat: .12, clearcoatRoughness: .46, ...env,
  });
  const bright = new THREE.MeshPhysicalMaterial({
    color: 0xd7dade, metalness: .97, roughness: .19, clearcoat: .55,
    clearcoatRoughness: .14, envMapIntensity: 1.7,
  });
  const aluminum = new THREE.MeshPhysicalMaterial({
    color: 0xe8eef1, map: anodized.color, roughnessMap: anodized.roughness,
    metalness: .78, metalnessMap: anodized.metalness,
    normalMap: anodized.normal, normalScale: new THREE.Vector2(.34, .34),
    roughness: .54, clearcoat: .16, clearcoatRoughness: .44, envMapIntensity: 1.28,
  });
  const plastic = new THREE.MeshPhysicalMaterial({
    color: 0xc9cecf, map: polymer.color, roughnessMap: polymer.roughness,
    normalMap: polymer.normal, normalScale: new THREE.Vector2(.42, .42),
    roughness: .73, metalness: .04, clearcoat: .12, clearcoatRoughness: .64,
    sheen: .12, sheenRoughness: .85, sheenColor: new THREE.Color(0x4a5152),
    envMapIntensity: .92,
  });
  const gripPlastic = plastic.clone();
  gripPlastic.color.set(0xb4babb);
  gripPlastic.roughness = .78;
  gripPlastic.normalScale = new THREE.Vector2(.58, .58);
  const boxPaint = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, map: box.color, roughnessMap: box.roughness,
    metalness: .38, metalnessMap: box.metalness,
    normalMap: box.normal, normalScale: new THREE.Vector2(.34, .34),
    roughness: .68, clearcoat: .10, clearcoatRoughness: .58, envMapIntensity: 1.02,
  });
  const rubber = new THREE.MeshStandardMaterial({
    color: 0x121516, roughness: .94, metalness: .02,
    normalMap: polymer.normal, normalScale: new THREE.Vector2(1.1, 1.1),
  });
  const interior = new THREE.MeshStandardMaterial({
    color: 0x050708, roughness: .82, metalness: .36, side: THREE.DoubleSide,
  });
  const brass = new THREE.MeshPhysicalMaterial({
    color: 0xc8a45c, metalness: .95, roughness: .23, clearcoat: .42,
    clearcoatRoughness: .18, envMapIntensity: 1.4,
  });
  const copper = new THREE.MeshPhysicalMaterial({
    color: 0x9e5f3c, metalness: .92, roughness: .3, clearcoat: .18,
    clearcoatRoughness: .3, envMapIntensity: 1.2,
  });
  const lens = new THREE.MeshPhysicalMaterial({
    color: 0x3b6c74, metalness: 0, roughness: .02, clearcoat: .4,
    clearcoatRoughness: .03, transparent: true, opacity: .12,
    envMapIntensity: 1.1, side: THREE.DoubleSide, depthWrite: false,
  });
  const inkMaterial = new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, toneMapped: true,
    polygonOffset: true, polygonOffsetFactor: -3,
  });
  cachedMaterials = { receiver, steel, matteSteel, bright, aluminum, plastic,
    gripPlastic, boxPaint, rubber, interior, brass, copper, lens, inkMaterial };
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
  const geo = new THREE.LatheGeometry(points.map(([r, z]) => new THREE.Vector2(Math.max(r, 1e-5), z)), segments);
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
function tubeBetween(a, b, radius, radial = 12) {
  const direction = new THREE.Vector3().subVectors(b, a);
  const length = direction.length();
  const geo = new THREE.CylinderGeometry(radius, radius, length, radial, 1, false);
  geo.translate(0, length / 2, 0);
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  geo.applyQuaternion(quaternion);
  geo.translate(a.x, a.y, a.z);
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
    flush(group, mats, { shadow = true, name = 'm134' } = {}) {
      for (const [key, list] of buckets) {
        const geometry = list.length === 1 ? list[0] : mergeGeometries(list, false);
        if (!geometry) continue;
        const mesh = new THREE.Mesh(geometry, mats[key] ?? mats.steel);
        mesh.castShadow = shadow;
        mesh.receiveShadow = true;
        mesh.name = name + '-' + key;
        group.add(mesh);
        for (const item of list) if (item !== geometry) item.dispose();
      }
      buckets.clear();
    },
  };
}

export const GATLING_SCALE = DEFAULT_HOUSING.clone();
// The authored mechanism is a shade over one metre with the feed can fitted.
// A hand-carried M134 without its mount is about 0.8 m, so the whole metric
// assembly is normalised by this factor. Anchors are scaled with it.
const MODEL_SCALE = .82;

// ---------------------------------------------------------------------------
// dimensions and model

const D = {
  axisY: AXIS_Y,
  barrelRadius: BARREL_RADIUS,
  barrelBack: BARREL_BACK,
  muzzleZ: BARREL_MUZZLE,
  gripY: -.054,
  gripZ: .138,
  supportY: .010,
  supportZ: -.365,
  sightY: .286,
  sightZ: .040,
  magazineY: -.190,
  magazineZ: .020,
};

export function createGatlingModel(housingScale = DEFAULT_HOUSING) {
  const mats = materials();
  const root = new THREE.Group();
  root.name = 'gatling';
  const metric = new THREE.Group();
  metric.name = 'gatling-metric';
  root.add(metric);
  const body = new THREE.Group();
  body.name = 'gatling-body';
  metric.add(body);
  const b = batch();

  // ---- receiver / gearbox -------------------------------------------------
  b.add(loftZ([
    { z: .136, hw: .072, hh: .050, cy: .094, p: 3.2 },
    { z: .124, hw: .093, hh: .067, cy: .096, p: 3.45 },
    { z: .118, hw: .104, hh: .078, cy: .098, p: 3.6 },
    { z: .042, hw: .108, hh: .082, cy: .100, p: 3.7 },
    { z: -.036, hw: .106, hh: .080, cy: .100, p: 3.7 },
    { z: -.104, hw: .097, hh: .073, cy: .096, p: 3.5 },
    { z: -.154, hw: .082, hh: .060, cy: .091, p: 3.2 },
  ], 52), 'receiver');

  // Bolt-on side cheeks: the seam and the slightly different sheen sell two
  // separate machined plates rather than one moulded body.
  for (const side of [-1, 1]) {
    b.add(loftZ([
      { z: -.126, hw: .010, hh: .051, cy: .096, p: 3.0 },
      { z: -.106, hw: .014, hh: .062, cy: .096, p: 3.2 },
      { z: .074, hw: .014, hh: .066, cy: .100, p: 3.2 },
      { z: .112, hw: .010, hh: .052, cy: .098, p: 3.0 },
    ], 36).translate(side * .098, 0, 0), 'receiver');
    b.add(new RoundedBoxGeometry(.0016, .0034, .188, 1, .0006)
      .translate(side * .1115, .148, -.010), 'matteSteel');
    b.add(new RoundedBoxGeometry(.0014, .0026, .174, 1, .0005)
      .translate(side * .1110, .048, -.006), 'interior');
  }

  // Rear motor: finned can, end bell and mount strap. This is what turns the
  // cluster, so it deserves real volume instead of a decal.
  // The compact electric drive is mounted on the right cheek of the gearbox,
  // not on a long tail behind the sight. This is both mechanically honest for a
  // hand-carried M134 and essential for a clear first-person sight picture.
  // Flat electric drive pod with longitudinal cooling fins. A cylindrical can
  // mounted sideways puts a large dark disc right beside the camera; this
  // finned housing keeps the mechanical read without blocking the sight picture.
  b.add(new RoundedBoxGeometry(.048, .074, .112, 3, .009).translate(.126, .102, .096), 'matteSteel');
  b.add(new RoundedBoxGeometry(.012, .086, .122, 2, .006).translate(.112, .102, .096), 'receiver');
  for (let i = 0; i < 7; i++) {
    b.add(new RoundedBoxGeometry(.007, .078, .0085, 2, .0026)
      .translate(.153, .102, .052 + i * .0145), 'aluminum');
  }
  b.add(new RoundedBoxGeometry(.018, .060, .086, 3, .006).translate(.162, .100, .096), 'receiver');
  b.add(new RoundedBoxGeometry(.008, .044, .058, 2, .004).translate(.172, .100, .096), 'aluminum');
  for (const [y, z] of [[.070, .080], [-.022, .080], [.070, .114], [-.022, .114]]) {
    b.add(new THREE.CylinderGeometry(.0032, .0032, .004, 10).rotateZ(Math.PI / 2)
      .translate(.173, y, z), 'bright');
  }
  b.add(new RoundedBoxGeometry(.040, .018, .060, 2, .004).translate(.104, .142, .096), 'receiver');
  // Rear gearbox access plate: a chamfered aluminium panel with a dark centre
  // bearing boss, slotted vents and captive fasteners. Keeping it small and
  // detailed stops the rear of the receiver reading as a featureless black blob
  // in the first-person carry pose.
  b.add(new RoundedBoxGeometry(.118, .086, .012, 3, .007).translate(0, .096, .139), 'aluminum');
  b.add(new RoundedBoxGeometry(.086, .056, .005, 3, .005).translate(0, .096, .146), 'receiver');
  b.add(new THREE.CylinderGeometry(.017, .017, .006, 24).rotateX(Math.PI / 2)
    .translate(0, .096, .150), 'matteSteel');
  b.add(new THREE.TorusGeometry(.019, .0020, 6, 24)
    .translate(0, .096, .151), 'bright');
  for (let i = 0; i < 4; i++) {
    const a = i * TAU / 4 + Math.PI / 4;
    b.add(new THREE.CylinderGeometry(.0042, .0042, .005, 6).rotateX(Math.PI / 2)
      .translate(Math.cos(a) * .047, .096 + Math.sin(a) * .032, .148), 'bright');
  }
  for (let i = 0; i < 4; i++) {
    b.add(new RoundedBoxGeometry(.048, .0038, .0024, 1, .001)
      .translate(0, .074 + i * .010, .150), 'interior');
  }
  // Motor data plate and a braided power lead curving into the grip.
  b.add(new RoundedBoxGeometry(.030, .016, .0022, 2, .0018).rotateY(Math.PI / 2)
    .translate(.202, .126, .096), 'bright');
  const cableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(.166, .078, .060),
    new THREE.Vector3(.142, .056, .078),
    new THREE.Vector3(.112, .028, .090),
    new THREE.Vector3(.074, .006, .080),
    new THREE.Vector3(.040, -.006, .064),
  ]);
  b.add(new THREE.TubeGeometry(cableCurve, 26, .0058, 8, false), 'rubber');
  for (let i = 0; i < 6; i++) {
    const p = cableCurve.getPoint(i / 5);
    b.add(new THREE.TorusGeometry(.0072, .0010, 4, 16)
      .rotateX(Math.PI / 2).translate(p.x, p.y, p.z), 'rubber');
  }

  // Top rail and the open red-dot housing.
  b.add(new RoundedBoxGeometry(.048, .010, .256, 2, .003).translate(0, .184, -.006), 'matteSteel');
  for (let i = 0; i < 12; i++) {
    b.add(new RoundedBoxGeometry(.052, .0052, .010, 1, .0012).translate(0, .190, -.112 + i * .021), 'receiver');
    b.add(new RoundedBoxGeometry(.054, .0026, .0074, 1, .0008).translate(0, .194, -.112 + i * .021), 'matteSteel');
  }
  // The optic rides a tall, open riser. That keeps the sight axis clear of the
  // receiver and rear gearbox, so aiming does not bury the target behind the
  // gun's own machinery.
  b.add(new RoundedBoxGeometry(.034, .070, .040, 2, .004).translate(0, .224, .032), 'matteSteel');
  for (const side of [-1, 1]) {
    b.add(new RoundedBoxGeometry(.0060, .058, .024, 2, .0028).translate(side * .014, .224, .032), 'receiver');
    b.add(new THREE.CylinderGeometry(.0030, .0030, .0032, 12).rotateZ(Math.PI / 2)
      .translate(side * .0176, .198, .032), 'bright');
  }
  b.add(new RoundedBoxGeometry(.044, .014, .070, 2, .0032).translate(0, .262, .032), 'matteSteel');
  b.add(new RoundedBoxGeometry(.052, .010, .060, 2, .0032).translate(0, .271, .032), 'receiver');
  for (const side of [-1, 1]) {
    b.add(new RoundedBoxGeometry(.0060, .034, .058, 2, .0026).translate(side * .020, .295, .020), 'matteSteel');
    b.add(new RoundedBoxGeometry(.0040, .025, .0038, 1, .0012).translate(side * .0232, .296, .044), 'interior');
    b.add(new THREE.CylinderGeometry(.0022, .0022, .0028, 12).rotateZ(Math.PI / 2)
      .translate(side * .0232, .310, .018), 'bright');
  }
  b.add(new RoundedBoxGeometry(.048, .008, .058, 2, .0026).translate(0, .314, .020), 'matteSteel');
  b.add(new RoundedBoxGeometry(.042, .0032, .052, 2, .0012).translate(0, .318, .020), 'receiver');
  b.add(new RoundedBoxGeometry(.044, .010, .0060, 2, .0018).translate(0, .322, .044), 'matteSteel');
  b.add(new RoundedBoxGeometry(.040, .008, .0040, 2, .0014).translate(0, .321, -.002), 'matteSteel');
  b.add(new THREE.CylinderGeometry(.0055, .0055, .002, 18).rotateX(Math.PI / 2)
    .translate(0, .317, .048), 'bright');
  b.add(new THREE.TorusGeometry(.0068, .0013, 5, 18)
    .translate(0, .317, .049), 'matteSteel');

  // Ejection port with a live-looking link inside.
  const portOuter = roundedRect(new THREE.Shape(), -.020, .030, .062, .082, .007);
  portOuter.holes.push(roundedRect(new THREE.Path(), -.014, .037, .055, .075, .005));
  b.add(plateZ(portOuter, .0016, .0005).translate(.1112, 0, 0), 'receiver');
  b.add(plateZ(roundedRect(new THREE.Shape(), -.014, .037, .055, .075, .005), .0005, .0001)
    .translate(.108, 0, 0), 'interior');
  b.add(new RoundedBoxGeometry(.0090, .020, .026, 2, .0022).translate(.108, .055, .038), 'brass');
  b.add(new RoundedBoxGeometry(.012, .010, .020, 2, .0012).translate(.110, .039, .031), 'bright');

  // Receiver fasteners, drain slots and a handful of honest wear marks.
  for (let i = 0; i < 18; i++) {
    const side = i % 2 ? 1 : -1;
    const z = -.096 + ((i * .047) % .190);
    const y = .038 + ((i * .029) % .115);
    b.add(new THREE.CylinderGeometry(.0032, .0032, .0022, 10).rotateZ(Math.PI / 2)
      .translate(side * .1122, y, z), 'bright');
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      b.add(new RoundedBoxGeometry(.0012, .0042, .022, 1, .0010)
        .translate(side * .1118, .075, -.076 + i * .027), 'interior');
    }
  }
  for (let i = 0; i < 20; i++) {
    const side = i % 2 ? 1 : -1;
    const z = -.118 + ((i * .037) % .236);
    const y = .032 + ((i * .019) % .122);
    b.add(new RoundedBoxGeometry(.0006, .0008, .004 + (i % 4) * .0032, 1, .0002)
      .translate(side * .1124, y, z), 'bright');
  }

  // ---- pistol grip, guard and trigger ------------------------------------
  // The pistol grip sits at the extreme rear of the receiver, where a hand
  // actually belongs. Anything behind it would sit inside the shooter's eye in
  // first person and make the whole gun read as a black blob.
  const gripRings = [
    { y: -.118, hw: .0148, hd: .0182, cz: .147, p: 3.7 },
    { y: -.101, hw: .0182, hd: .0220, cz: .143, p: 3.5 },
    { y: -.070, hw: .0202, hd: .0244, cz: .136, p: 3.3 },
    { y: -.038, hw: .0208, hd: .0250, cz: .130, p: 3.2 },
    { y: -.008, hw: .0200, hd: .0238, cz: .124, p: 3.3 },
    { y: .008, hw: .0166, hd: .0208, cz: .120, p: 3.6 },
  ];
  b.add(loftY(gripRings, 42), 'gripPlastic');
  for (let i = 0; i < 5; i++) {
    const y = -.100 + i * .022;
    b.add(loftY([
      { y: y - .0035, hw: .0194, hd: .0242, cz: .136 + i * .0027, p: 3.2 },
      { y, hw: .0210, hd: .0262, cz: .136 + i * .0027, p: 3.2 },
      { y: y + .0035, hw: .0196, hd: .0244, cz: .136 + i * .0027, p: 3.2 },
    ], 36, { capStart: false, capEnd: false }), 'gripPlastic');
  }
  b.add(new RoundedBoxGeometry(.030, .006, .032, 2, .0024).translate(0, -.122, .149), 'matteSteel');
  b.add(new THREE.TorusGeometry(.0042, .0009, 5, 18).rotateX(Math.PI / 2).translate(0, -.125, .156), 'interior');
  // A thumb shelf and the ambidextrous safety.
  b.add(new RoundedBoxGeometry(.040, .007, .026, 2, .0022).translate(0, .002, .118), 'matteSteel');
  b.add(new RoundedBoxGeometry(.0044, .009, .018, 1, .0012).translate(-.023, .006, .112), 'bright');
  b.add(new RoundedBoxGeometry(.0044, .009, .018, 1, .0012).translate(.023, .006, .112), 'bright');
  // Trigger guard: a real open loop, not a solid block.
  const guard = roundedRect(new THREE.Shape(), .078, -.074, .152, -.018, .008);
  guard.holes.push(roundedRect(new THREE.Path(), .089, -.062, .139, -.026, .006));
  b.add(plateZ(guard, .026, .0018, 16).translate(.013, 0, 0), 'gripPlastic');
  b.add(new RoundedBoxGeometry(.032, .0034, .008, 2, .0012).translate(0, -.079, .082), 'matteSteel');

  // ---- fixed lower handguard ---------------------------------------------
  // Two steel struts drop from the gearbox to a round aluminium grip bar. The
  // support hand wraps this bar with the barrels spinning safely above it.
  for (const z of [-.286, -.438]) {
    b.add(tubeBetween(new THREE.Vector3(.056, .058, z + .006), new THREE.Vector3(.030, .012, z), .0085, 12), 'matteSteel');
    b.add(tubeBetween(new THREE.Vector3(-.056, .058, z + .006), new THREE.Vector3(-.030, .012, z), .0085, 12), 'matteSteel');
    b.add(new RoundedBoxGeometry(.072, .018, .014, 2, .004).translate(0, .055, z + .004), 'matteSteel');
  }
  // A fixed heat shield sits between the spinning barrels and the support
  // hand. The handguard remains a cylindrical bar below it, so the glove can
  // wrap the bar without ever entering the rotor's swept volume.
  b.add(new RoundedBoxGeometry(.096, .0045, .172, 3, .0035)
    .translate(0, .026, -.370), 'aluminum');
  for (let i = 0; i < 5; i++) {
    b.add(new RoundedBoxGeometry(.060, .0022, .008, 1, .0010)
      .translate(0, .0285, -.310 - i * .026), 'interior');
  }
  b.add(new THREE.CylinderGeometry(.019, .019, .158, 32).rotateX(Math.PI / 2)
    .translate(0, D.supportY, -.366), 'aluminum');
  for (let i = 0; i < 7; i++) {
    b.add(new THREE.TorusGeometry(.0205, .0018, 5, 26)
      .translate(0, D.supportY, -.308 - i * .020), 'rubber');
  }
  for (const side of [-1, 1]) {
    b.add(new THREE.CylinderGeometry(.0235, .0235, .012, 24).rotateX(Math.PI / 2)
      .translate(0, D.supportY, side > 0 ? -.286 : -.446), 'matteSteel');
  }
  b.add(new RoundedBoxGeometry(.050, .026, .040, 2, .006).translate(0, D.supportY - .024, -.370), 'gripPlastic');
  b.add(new THREE.CylinderGeometry(.0042, .0042, .020, 16).rotateZ(Math.PI / 2)
    .translate(0, D.supportY, -.370), 'bright');
  // A fixed front sling loop and a small barricade stop.
  b.add(new THREE.TorusGeometry(.014, .0020, 5, 22).rotateY(Math.PI / 2)
    .translate(.052, .020, -.462), 'matteSteel');
  b.add(new RoundedBoxGeometry(.060, .012, .020, 2, .003).translate(0, -.020, -.475), 'matteSteel');

  // ---- non-rotating barrel cage -----------------------------------------
  // Three rings and four rails surround the rotor, so the spinning mass is
  // visible between them while the handguard below stays rigid.
  for (const z of [-.226, -.372, -.520, -.604]) {
    b.add(new THREE.TorusGeometry(.0635, .0062, 7, 50)
      .translate(0, D.axisY, z), 'aluminum');
    for (let i = 0; i < 6; i++) {
      const a = i * TAU / 6;
      b.add(new THREE.CylinderGeometry(.0036, .0036, .0042, 10).rotateX(Math.PI / 2)
        .translate(Math.cos(a) * .0635, D.axisY + Math.sin(a) * .0635, z + .004), 'bright');
    }
  }
  for (const z of [-.300, -.446]) {
    b.add(new THREE.TorusGeometry(.0638, .0042, 6, 44)
      .translate(0, D.axisY, z), 'aluminum');
  }
  for (const angle of [Math.PI / 2, Math.PI * .18, Math.PI * .82, -Math.PI / 2]) {
    const x = Math.cos(angle) * .0625, y = D.axisY + Math.sin(angle) * .0625;
    if (angle === -Math.PI / 2) continue;
    b.add(new RoundedBoxGeometry(.011, .008, .390, 2, .0024)
      .translate(x, y, -.414), 'aluminum');
    for (let i = 0; i < 6; i++) {
      b.add(new RoundedBoxGeometry(.0042, .0032, .020, 1, .0008)
        .translate(x, y + .004, -.242 - i * .064), 'interior');
    }
  }
  // Top carry spine ties the rings together and gives the silhouette a crest.
  b.add(new RoundedBoxGeometry(.026, .009, .386, 2, .0028).translate(0, D.axisY + .064, -.414), 'matteSteel');
  for (let i = 0; i < 9; i++) {
    b.add(new RoundedBoxGeometry(.032, .0036, .018, 1, .0012)
      .translate(0, D.axisY + .070, -.245 - i * .041), 'aluminum');
  }
  // The rear trunnion is static; the rotor disappears behind it.
  b.add(latheZ([
    [.0001, 0], [.076, 0], [.083, .010], [.083, .034], [.070, .044], [.0001, .044],
  ], 48).translate(0, D.axisY, -.156), 'receiver');
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8 + .1;
    b.add(new THREE.CylinderGeometry(.0040, .0040, .006, 12).rotateX(Math.PI / 2)
      .translate(Math.cos(a) * .066, D.axisY + Math.sin(a) * .066, -.118), 'bright');
  }

  b.flush(body, mats);
  body.traverse(part => { if (part.isMesh) { part.castShadow = true; part.receiveShadow = true; } });

  // ---- rotating six-barrel cluster ---------------------------------------
  const rotor = new THREE.Group();
  rotor.name = 'gatling-rotor';
  body.add(rotor);
  const rb = batch();
  // One barrel profile, open at the muzzle, closed at the breech.
  // Profile length is BARREL_BACK - BARREL_MUZZLE = .490 m. The lathe's local
  // +Y becomes +Z after the rotateX, so the distances are negated to grow the
  // barrels forward (-Z) from the trunnion instead of backward through the stock.
  const barrelPoints = [
    [.0001, 0], [.0140, .0015], [.0146, .008], [.0138, .020], [.0122, .032],
    [.0117, .070], [.0112, .250], [.0113, .260], [.0117, .265], [.0117, .276],
    [.0110, .281], [.0107, .340], [.0110, .345], [.0105, .370], [.0105, .490],
  ];
  const barrelGeometry = latheZ(barrelPoints.map(([r, z]) => [r, -z]), 34);
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6;
    const x = Math.cos(a) * BARREL_RADIUS, y = Math.sin(a) * BARREL_RADIUS;
    const barrel = barrelGeometry.clone().translate(x, D.axisY + y, BARREL_BACK);
    rb.add(barrel, 'steel');
    // Muzzle crown, bore and a dark chamber interior.
    rb.add(new THREE.RingGeometry(.0038, .0106, 34).rotateY(Math.PI)
      .translate(x, D.axisY + y, BARREL_MUZZLE), 'bright');
    rb.add(new THREE.CylinderGeometry(.0038, .0038, .072, 18, 1, true).rotateX(Math.PI / 2)
      .translate(x, D.axisY + y, BARREL_MUZZLE - .036), 'interior');
    rb.add(new THREE.CircleGeometry(.0038, 20).rotateY(Math.PI)
      .translate(x, D.axisY + y, BARREL_MUZZLE - .073), 'interior');
    // Clamp collars at two stations.
    for (const z of [-.246, -.420]) {
      rb.add(new THREE.CylinderGeometry(.0145, .0145, .024, 24).rotateX(Math.PI / 2)
        .translate(x, D.axisY + y, z), 'matteSteel');
      rb.add(new THREE.TorusGeometry(.0145, .0013, 5, 22)
        .translate(x, D.axisY + y, z + .011), 'bright');
    }
  }
  // Front clamp: outer ring plus six radial blocks, all rotating together.
  for (const z of [-.604]) {
    rb.add(new THREE.TorusGeometry(.0632, .0074, 8, 56)
      .translate(0, D.axisY, z), 'matteSteel');
    for (let i = 0; i < 6; i++) {
      const a = i * TAU / 6 + .26;
      rb.add(new RoundedBoxGeometry(.030, .018, .016, 2, .004)
        .translate(Math.cos(a) * .041, D.axisY + Math.sin(a) * .041, z), 'aluminum');
    }
    for (let i = 0; i < 12; i++) {
      const a = i * TAU / 12;
      rb.add(new THREE.CylinderGeometry(.0032, .0032, .004, 10).rotateX(Math.PI / 2)
        .translate(Math.cos(a) * .066, D.axisY + Math.sin(a) * .066, z + .006), 'bright');
    }
  }
  // Central shaft and the rear rotor face visible through the trunnion.
  rb.add(new THREE.CylinderGeometry(.013, .013, .500, 24).rotateX(Math.PI / 2)
    .translate(0, D.axisY, -.416), 'bright');
  rb.add(latheZ([
    [.0001, 0], [.052, 0], [.058, .006], [.058, .032], [.050, .038], [.0001, .038],
  ], 42).rotateX(Math.PI / 2).translate(0, D.axisY, -.172), 'matteSteel');
  rb.flush(rotor, mats, { name: 'gatling-rotor' });
  rotor.traverse(part => { if (part.isMesh) { part.castShadow = true; part.receiveShadow = true; } });
  barrelGeometry.dispose();

  // Spin blur bands: restrained additive streaks, visible only while the
  // cluster is actually accelerating. They read as motion, not as fog.
  const blurCanvas = document.createElement('canvas');
  blurCanvas.width = 256; blurCanvas.height = 64;
  const bctx = blurCanvas.getContext('2d');
  bctx.clearRect(0, 0, 256, 64);
  for (let i = 0; i < 92; i++) {
    const y = Math.random() * 64;
    const alpha = .03 + Math.random() * .12;
    bctx.strokeStyle = 'rgba(198,216,226,' + alpha + ')';
    bctx.lineWidth = .5 + Math.random() * 1.4;
    bctx.beginPath();
    bctx.moveTo(Math.random() * 32, y);
    bctx.lineTo(160 + Math.random() * 96, y + (Math.random() - .5) * 1.1);
    bctx.stroke();
  }
  const blurTex = new THREE.CanvasTexture(blurCanvas);
  blurTex.wrapS = blurTex.wrapT = THREE.RepeatWrapping;
  blurTex.repeat.set(1, 1);
  const blurMat = new THREE.MeshBasicMaterial({
    map: blurTex, transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
  });
  const blurA = new THREE.Mesh(new THREE.CylinderGeometry(.056, .056, .140, 40, 1, true), blurMat);
  blurA.rotation.x = Math.PI / 2;
  blurA.position.set(0, D.axisY, -.534);
  const blurB = blurA.clone();
  blurB.position.z = -.324;
  blurB.scale.set(.92, .92, .72);
  body.add(blurA, blurB);

  // ---- feed system: ammo can, chute and linked rounds --------------------
  function buildAmmoBox(name) {
    const box = new THREE.Group();
    box.name = name;
    const ab = batch();
    ab.add(new RoundedBoxGeometry(.126, .152, .238, 4, .010).translate(0, 0, 0), 'boxPaint');
    ab.add(new RoundedBoxGeometry(.132, .020, .246, 3, .006).translate(0, .082, -.004), 'boxPaint');
    ab.add(new RoundedBoxGeometry(.118, .028, .232, 3, .006).translate(0, -.086, 0), 'matteSteel');
    // Lid hinge, latches and corner guards.
    ab.add(new THREE.CylinderGeometry(.006, .006, .122, 16).rotateZ(Math.PI / 2)
      .translate(0, .092, -.116), 'matteSteel');
    for (const side of [-1, 1]) {
      ab.add(new RoundedBoxGeometry(.020, .024, .012, 2, .003).translate(side * .046, .066, .119), 'bright');
      ab.add(new RoundedBoxGeometry(.008, .016, .020, 2, .002).translate(side * .064, -.012, .117), 'matteSteel');
      ab.add(new RoundedBoxGeometry(.006, .100, .020, 2, .003).translate(side * .064, -.002, -.112), 'bright');
    }
    for (const [x, y] of [[-.054, .064], [.054, .064], [-.054, -.070], [.054, -.070]]) {
      ab.add(new RoundedBoxGeometry(.018, .018, .018, 2, .004).translate(x, y, .112), 'matteSteel');
    }
    // Carry handle.
    ab.add(new RoundedBoxGeometry(.070, .020, .018, 2, .006).translate(0, .104, .038), 'rubber');
    for (const side of [-1, 1]) {
      ab.add(new RoundedBoxGeometry(.012, .032, .018, 2, .004).translate(side * .030, .088, .038), 'matteSteel');
    }
    // Feed throat at the top rear.
    ab.add(new RoundedBoxGeometry(.066, .024, .058, 3, .006).translate(0, .095, -.054), 'matteSteel');
    ab.add(new THREE.CylinderGeometry(.016, .016, .030, 18).rotateX(Math.PI / 2)
      .translate(0, .105, -.080), 'interior');
    // Visible belt links entering the can.
    for (let i = 0; i < 5; i++) {
      const z = -.026 - i * .018;
      ab.add(new THREE.CylinderGeometry(.0056, .0056, .030, 14).rotateZ(Math.PI / 2)
        .translate(0, .108, z), 'brass');
      ab.add(new RoundedBoxGeometry(.024, .011, .015, 2, .002).translate(0, .104, z), 'bright');
    }
    ab.flush(box, mats, { name: name });
    // Stencil: white block lettering, deliberately thin and partly worn.
    const stencil = document.createElement('canvas');
    stencil.width = 512; stencil.height = 384;
    const sctx = stencil.getContext('2d');
    sctx.clearRect(0, 0, 512, 384);
    sctx.fillStyle = 'rgba(214,216,198,.90)';
    sctx.font = '700 58px monospace';
    sctx.fillText('7.62 x 51', 34, 82);
    sctx.font = '700 44px monospace';
    sctx.fillText('200 RDS', 34, 144);
    sctx.fillRect(34, 172, 306, 5);
    sctx.font = '26px monospace';
    sctx.fillText('M134-CQ  /  LINKED', 34, 218);
    sctx.fillText('LOT 06-19  ·  RANGE 60', 34, 257);
    const smap = new THREE.CanvasTexture(stencil);
    smap.colorSpace = THREE.SRGBColorSpace;
    for (const side of [-1, 1]) {
      const ink = mats.inkMaterial.clone();
      ink.map = smap; ink.opacity = .55;
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(.104, .078), ink);
      decal.position.set(side * .0642, -.006, .018);
      decal.rotation.y = side * Math.PI / 2;
      box.add(decal);
    }
    box.position.set(-.270, D.magazineY, D.magazineZ);
    return box;
  }
  const ammoBox = buildAmmoBox('gatling-ammo-box');
  body.add(ammoBox);
  const spareAmmoBox = buildAmmoBox('gatling-spare-ammo-box');
  spareAmmoBox.visible = false;
  body.add(spareAmmoBox);

  // Flexible feed chute from the can to the left receiver port.
  const chuteCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-.250, -.099, .010),
    new THREE.Vector3(-.196, .014, .026),
    new THREE.Vector3(-.148, .086, .043),
    new THREE.Vector3(-.110, .124, .062),
  ]);
  b.add(new THREE.TubeGeometry(chuteCurve, 22, .019, 14, false), 'rubber');
  for (let i = 0; i < 12; i++) {
    const p = chuteCurve.getPoint(i / 11);
    b.add(new THREE.TorusGeometry(.0195, .0020, 5, 20)
      .rotateY(Math.PI / 2).translate(p.x, p.y, p.z), 'matteSteel');
  }
  // The rigid receiver-side feed block with its open top cover.
  b.add(new RoundedBoxGeometry(.042, .036, .066, 3, .006).translate(-.105, .118, .060), 'matteSteel');
  b.add(new RoundedBoxGeometry(.036, .008, .050, 2, .002).translate(-.105, .139, .060), 'interior');
  for (const [x, z] of [[-.123, .034], [-.123, .086], [-.087, .034], [-.087, .086]]) {
    b.add(new THREE.CylinderGeometry(.0034, .0034, .004, 10).rotateZ(Math.PI / 2)
      .translate(x, .139, z), 'bright');
  }
  // Exposed belt cartridges in the feed throat.
  for (let i = 0; i < 4; i++) {
    const z = .044 + i * .011;
    b.add(new THREE.CylinderGeometry(.0057, .0057, .032, 14).rotateZ(Math.PI / 2)
      .translate(-.105, .126, z), 'brass');
    b.add(new RoundedBoxGeometry(.024, .011, .015, 2, .002)
      .translate(-.105, .120, z), 'bright');
  }
  b.flush(body, mats);
  body.traverse(part => { if (part.isMesh) { part.castShadow = true; part.receiveShadow = true; } });

  const feedCover = new THREE.Group();
  feedCover.name = 'gatling-feed-cover';
  const fc = batch();
  fc.add(new RoundedBoxGeometry(.046, .008, .050, 2, .0024).translate(0, 0, 0), 'matteSteel');
  fc.add(new RoundedBoxGeometry(.010, .005, .030, 1, .0016).translate(.020, .005, 0), 'bright');
  fc.flush(feedCover, mats, { name: 'gatling-feed-cover' });
  feedCover.position.set(-.105, .148, .060);
  body.add(feedCover);

  // ---- markings ----------------------------------------------------------
  function markingTexture(width, height, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#c4c2b3';
    ctx.strokeStyle = '#c4c2b3';
    draw(ctx);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    return map;
  }
  const receiverMark = markingTexture(1024, 256, ctx => {
    ctx.font = '700 86px Georgia, serif';
    ctx.fillText('M134-CQ', 30, 100);
    ctx.font = '44px Georgia, serif';
    ctx.fillText('7.62 x 51 MM  ·  SIX BARREL', 34, 158);
    ctx.fillRect(34, 180, 560, 3);
    ctx.font = '27px monospace';
    ctx.fillText('SER. 060   RANGE 60   ELECTRIC DRIVE', 34, 218);
    ctx.beginPath(); ctx.arc(748, 92, 42, 0, Math.PI * 2); ctx.stroke();
    ctx.font = '24px monospace'; ctx.fillText('DANGER', 698, 168);
    ctx.fillText('ROTATING', 698, 198);
  });
  function addDecal(map, width, height, x, y, z, side = -1, opacity = .52) {
    const material = mats.inkMaterial.clone();
    material.map = map;
    material.opacity = opacity;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    plane.position.set(x, y, z);
    plane.rotation.y = side < 0 ? -Math.PI / 2 : Math.PI / 2;
    plane.name = 'gatling-marking';
    body.add(plane);
  }
  addDecal(receiverMark, .118, .0295, -.1117, .104, -.020, -1);
  addDecal(receiverMark, .102, .0255, .1117, .108, -.026, 1, .45);
  const feedMark = markingTexture(512, 256, ctx => {
    ctx.font = '700 46px monospace';
    ctx.fillText('FEED', 26, 62);
    ctx.fillText('7.62', 26, 116);
    ctx.font = '26px monospace';
    ctx.fillText('KEEP CLEAR', 26, 176);
    ctx.strokeRect(24, 196, 248, 36);
    ctx.font = '22px monospace'; ctx.fillText('LIVE CHAIN', 48, 221);
  });
  addDecal(feedMark, .052, .026, -.1117, .138, .058, -1, .50);
  const warning = markingTexture(512, 128, ctx => {
    ctx.fillStyle = '#d4b05d';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#151817';
    ctx.font = '700 44px monospace';
    ctx.fillText('CAUTION  ·  HOT', 24, 58);
    ctx.font = '28px monospace';
    ctx.fillText('BARRELS ROTATE WHEN MOTOR LIVE', 24, 98);
  });
  const warnPlane = new THREE.Mesh(new THREE.PlaneGeometry(.054, .0135),
    new THREE.MeshBasicMaterial({ map: warning, transparent: true, opacity: .82, toneMapped: true }));
  warnPlane.position.set(.1118, .067, -.070);
  warnPlane.rotation.y = Math.PI / 2;
  body.add(warnPlane);

  // Trigger and feed cover move independently.
  const trigger = new THREE.Group();
  trigger.name = 'gatling-trigger';
  trigger.position.set(0, -.034, .108);
  body.add(trigger);
  const tb = batch();
  const blade = new THREE.Shape();
  blade.moveTo(.0048, -.0030);
  blade.quadraticCurveTo(.0010, -.0100, .0022, -.0182);
  blade.quadraticCurveTo(.0034, -.0222, .0066, -.0192);
  blade.quadraticCurveTo(.0072, -.0110, .0048, -.0030);
  tb.add(plateZ(blade, .0028, .0005).translate(.0010, 0, 0), 'bright');
  tb.add(new RoundedBoxGeometry(.0012, .0090, .0022, 1, .0005).translate(0, -.0110, -.0010), 'steel');
  tb.flush(trigger, mats, { name: 'gatling-trigger' });

  // Chambered linked round peeking out of the feed port.
  const chamberRound = new THREE.Mesh(new THREE.CylinderGeometry(.0058, .0058, .036, 16).rotateZ(Math.PI / 2), mats.brass);
  chamberRound.position.set(-.086, .118, .073);
  chamberRound.name = 'gatling-chamber-round';
  body.add(chamberRound);

  // ---- anchors, scale and animation --------------------------------------
  const anchorMetres = {
    muzzle: new THREE.Vector3(0, D.axisY - BARREL_RADIUS, D.muzzleZ - .004),
    sight: new THREE.Vector3(0, D.sightY, D.sightZ),
    grip: new THREE.Vector3(0, D.gripY, D.gripZ),
    support: new THREE.Vector3(0, D.supportY, D.supportZ),
    magazine: new THREE.Vector3(-.270, D.magazineY - .045, D.magazineZ + .010),
    loadingPort: new THREE.Vector3(-.105, .125, .055),
    eject: new THREE.Vector3(.112, .058, .042),
    chargingHandle: new THREE.Vector3(-.105, .150, .060),
  };
  const anchorCache = {};
  let compensation = new THREE.Vector3(1, 1, 1);
  function refit(housing = DEFAULT_HOUSING) {
    compensation = new THREE.Vector3(1 / housing.x, 1 / housing.y, 1 / housing.z);
    metric.scale.copy(compensation).multiplyScalar(MODEL_SCALE);
    for (const [key, value] of Object.entries(anchorMetres)) {
      anchorCache[key] = (anchorCache[key] ?? new THREE.Vector3()).copy(value)
        .multiply(compensation).multiplyScalar(MODEL_SCALE);
    }
    return root;
  }

  const baseMag = ammoBox.position.clone();
  const supportMetres = anchorMetres.support.clone();
  const smooth = THREE.MathUtils.smoothstep;
  let angle = 0, lastTime = 0;
  function pose({ spin = 0, kick = 0, reload = 0, time = 0, aim = 0 } = {}) {
    const dt = THREE.MathUtils.clamp(time - lastTime, 0, .05);
    lastTime = time;
    const s = THREE.MathUtils.clamp(spin, 0, 1);
    // 1,100 rpm means the cluster turns at roughly 3 revolutions per second.
    angle = (angle + dt * s * TAU * 2.9) % TAU;
    rotor.rotation.z = angle;
    blurMat.opacity = s > .08 ? .16 * Math.pow(s, 1.35) : 0;
    blurA.visible = blurB.visible = blurMat.opacity > .002;
    // Motor and gearbox shake with the rotor; the barrel blur sells speed while
    // this tiny counter-rotation makes the receiver feel mechanically alive.
    rotor.position.x = Math.sin(angle * 2.0) * .0007 * s;
    rotor.position.y = Math.cos(angle * 2.0) * .0007 * s;
    trigger.rotation.x = -kick * .40 - (reload > .02 && reload < .2 ? .15 : 0);
    feedCover.rotation.x = smooth(reload, .08, .24) * 1.32 - smooth(reload, .78, .93) * 1.32;
    const u = THREE.MathUtils.clamp(reload, 0, 1);
    const remove = smooth(u, .08, .23);
    const stow = smooth(u, .22, .43);
    const oldShown = u < .46;
    ammoBox.visible = oldShown || u >= .84;
    ammoBox.position.set(baseMag.x, baseMag.y - remove * .070 - stow * .300,
      baseMag.z + stow * .040);
    ammoBox.rotation.set(-remove * .12 - stow * .44, stow * .12, stow * .18);
    // The fresh can is seated before the reload ends; snap the visual back to
    // its mounted transform for the last beat so the gun never appears
    // boxless when the animation hands back to the idle pose.
    if (u >= .84) {
      ammoBox.position.copy(baseMag);
      ammoBox.rotation.set(0, 0, 0);
    }
    spareAmmoBox.visible = u >= .50 && u < .84;
    if (spareAmmoBox.visible) {
      const seat = smooth(u, .52, .81);
      spareAmmoBox.position.set(baseMag.x + (1 - seat) * .082,
        baseMag.y - (1 - seat) * .280, baseMag.z + (1 - seat) * .055);
      spareAmmoBox.rotation.set(-(1 - seat) * .36, (1 - seat) * .10, -(1 - seat) * .14);
    } else {
      spareAmmoBox.position.copy(baseMag);
      spareAmmoBox.rotation.set(0, 0, 0);
    }
    const brace = smooth(aim, .18, .85);
    supportMetres.copy(anchorMetres.support).multiplyScalar(MODEL_SCALE);
    supportMetres.y += brace * .0045 * MODEL_SCALE;
    supportMetres.z += brace * .012 * MODEL_SCALE;
    return supportMetres;
  }
  function setAmmo() {}

  const dotPoint = new THREE.Object3D();
  dotPoint.position.copy(anchorMetres.sight);
  body.add(dotPoint);
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.copy(anchorMetres.muzzle);
  body.add(muzzlePoint);

  // Lens, dot and glass reflection are separate from the opaque batching so
  // they can stay transparent and additive under the sight line.
  const lensMesh = new THREE.Mesh(new THREE.PlaneGeometry(.0300, .0300), mats.lens);
  lensMesh.position.set(0, D.sightY, .0495);
  lensMesh.name = 'gatling-lens';
  body.add(lensMesh);
  const dotMesh = new THREE.Mesh(new THREE.CircleGeometry(.00058, 18),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2b16).multiplyScalar(5.0), toneMapped: false }));
  dotMesh.position.set(0, D.sightY, .0502);
  dotMesh.name = 'gatling-dot';
  body.add(dotMesh);
  const dotGlow = new THREE.Mesh(new THREE.CircleGeometry(.0014, 18),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3a1f), transparent: true, opacity: .34,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  dotGlow.position.set(0, D.sightY, .0503);
  body.add(dotGlow);
  const glassCanvas = document.createElement('canvas');
  glassCanvas.width = glassCanvas.height = 128;
  const gctx = glassCanvas.getContext('2d');
  gctx.clearRect(0, 0, 128, 128);
  const glassGrad = gctx.createLinearGradient(10, 116, 106, 14);
  glassGrad.addColorStop(0, 'rgba(126,190,215,0)');
  glassGrad.addColorStop(.37, 'rgba(146,214,235,.06)');
  glassGrad.addColorStop(.45, 'rgba(206,244,255,.34)');
  glassGrad.addColorStop(.50, 'rgba(255,255,255,.16)');
  glassGrad.addColorStop(.56, 'rgba(110,168,190,0)');
  glassGrad.addColorStop(1, 'rgba(80,120,140,0)');
  gctx.fillStyle = glassGrad;
  gctx.fillRect(0, 0, 128, 128);
  const glassTex = new THREE.CanvasTexture(glassCanvas);
  glassTex.colorSpace = THREE.SRGBColorSpace;
  const glassShine = new THREE.Mesh(new THREE.PlaneGeometry(.0300, .0300),
    new THREE.MeshBasicMaterial({ map: glassTex, transparent: true, opacity: .18,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  glassShine.position.set(0, D.sightY, .0497);
  body.add(glassShine);

  refit(housingScale);

  const magAnchor = new THREE.Vector3();
  function getMagAnchor() {
    const source = spareAmmoBox.visible ? spareAmmoBox : ammoBox;
    magAnchor.copy(source.position).add(new THREE.Vector3(0, -.040, .010)).multiplyScalar(MODEL_SCALE);
    return magAnchor;
  }

  root.userData.weapon = {
    id: 'gatling',
    gripR: anchorCache.grip.toArray(),
    gripL: anchorCache.support.toArray(),
    mag: anchorCache.magazine.toArray(),
    muzzle: anchorCache.muzzle.toArray(),
    sight: anchorCache.sight.toArray(),
    parts: [],
  };

  return {
    root, metric, body, rotor, blurA, blurB, trigger, ammoBox, spareAmmoBox,
    feedCover, chamberRound, muzzlePoint, dotPoint, anchors: anchorCache,
    refit, pose, setAmmo, supportMetres, get supportAnchor() { return supportMetres; },
    get magAnchor() { return getMagAnchor(); },
    materials: mats,
    dimensions: { ...D },
  };
}
