import * as THREE from 'three';
import { satinFinish } from './satin-finish.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// All melee models share one grip frame: the handle runs along local Z, centred
// on the origin, with the blade toward -Z. The dedicated dagger hand is built
// around the same frame, so every blade sits in the palm the same way.
export const meleeWeapons = ['knife', 'stiletto', 'bowie'];

const PROFILES = {
  // Dark satin finish with a clipped silhouette.
  knife: {
    blade: [[-.062,.019],[-.148,.019],[-.196,.015],[-.238,.004],[-.244,-.006],[-.218,-.017],[-.150,-.022],[-.092,-.021],[-.062,-.017]],
    thickness: .0064,
    bladeColor: 0x606b71,
    bladeRoughness: .27,
    edge: 0xb9c6c9,
    guard: 0x24292a,
    handle: 0x303936,
    accent: 0x9bb3ad,
    style: 'slash',
  },
  // Slim double-edged stiletto: narrow polished blade and a low-profile guard.
  stiletto: {
    blade: [[-.06,.016],[-.205,.014],[-.286,.0015],[-.236,-.014],[-.155,-.019],[-.088,-.018],[-.06,-.014]],
    thickness: .0058,
    bladeColor: 0xb6c0c2,
    bladeRoughness: .16,
    edge: 0xf0f5f3,
    guard: 0x6f6b5c,
    handle: 0x252a2b,
    accent: 0xc5ae79,
    style: 'thrust',
  },
  // Bowie-inspired camp knife: broad forged clip point and walnut handle.
  bowie: {
    blade: [[-.061,.024],[-.132,.027],[-.184,.023],[-.226,.014],[-.252,.001],[-.226,-.016],[-.176,-.028],[-.114,-.031],[-.064,-.027]],
    thickness: .0088,
    bladeColor: 0x778084,
    bladeRoughness: .34,
    edge: 0xd8dedb,
    guard: 0xa58a55,
    handle: 0x5c3f2a,
    accent: 0xc4a66c,
    style: 'cleave',
  },
};

const materialCache = new Map();
function mat(color, metalness, roughness, extra = {}) {
  const key = color + '|' + metalness + '|' + roughness + '|' + JSON.stringify(extra);
  let material = materialCache.get(key);
  if (!material) {
    material = new THREE.MeshPhysicalMaterial({ color, metalness, roughness, ...extra });
    materialCache.set(key, material);
  }
  return material;
}

function roundedBox(w, h, d, r = .004) {
  return new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w * .45, h * .45, d * .45));
}

// Build one closed surface. Adjacent bands share their boundary positions,
// with separate normals at the polished facets so grazing highlights travel.
function addBlade(group, spec, bladeMaterial, edgeMaterial) {
  const tip = Math.min(...spec.blade.map(([z]) => z));
  const index = spec.blade.findIndex(([z]) => z === tip);
  const top = spec.blade.slice(0, index + 1);
  const bottom = spec.blade.slice(index).reverse();
  function sample(path, z) {
    for (let i = 1; i < path.length; i++) {
      const [a, y] = path[i - 1], [b, end] = path[i];
      if (z >= b) return THREE.MathUtils.lerp(y, end, (z - a) / (b - a));
    }
    return path.at(-1)[1];
  }
  const slim = spec.style === 'thrust';
  const sections = [...new Set(spec.blade.map(([z]) => z))].sort((a,b) => b-a).map(z => {
    const high = sample(top,z), low = sample(bottom,z);
    const half = spec.thickness * .5 * Math.min(1, (z-tip) / .060);
    const point = (x,t) => [x*half, THREE.MathUtils.lerp(low,high,t), z];
    const side = slim
      ? [[.32,.055],[1,.50],[.32,.945]]
      : [[.34,.052],[1,.34],[1,.84],[.74,.97]];
    return [point(0,0), ...side.map(([x,t]) => point(x,t)), point(0,1),
      ...side.reverse().map(([x,t]) => point(-x,t))];
  });
  const bands = [[],[]];
  const count = sections[0].length;
  for (let i = 0; i < count; i++) {
    const next = (i+1)%count;
    const polished = !i || !next || (slim && (i === count/2 || next === count/2));
    const face = bands[Number(polished)];
    for (let j = 1; j < sections.length; j++) {
      const a = sections[j-1], b = sections[j];
      face.push(...a[i], ...b[i], ...a[next]);
      if (j < sections.length-1) face.push(...a[next], ...b[i], ...b[next]);
    }
    const base = sections[0];
    if (i && next) bands[0].push(...base[0], ...base[i], ...base[next]);
  }
  bands.forEach((positions, i) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
    geometry.computeVertexNormals();
    const uv = [];
    for (let k=0; k<positions.length; k+=3) {
      uv.push((-positions[k+2]-.06)/.23, .5+positions[k+1]*14);
    }
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
    group.add(new THREE.Mesh(geometry, i ? edgeMaterial : bladeMaterial));
  });
}

function addHandle(group, spec) {
  const wrap = mat(spec.handle, spec.handle === 0x5c3f2a ? .05 : .12, spec.handle === 0x5c3f2a ? .72 : .88);
  const metal = mat(spec.guard, .72, .31);
  const accent = mat(spec.accent, .68, .29);

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(.0155, .0185, .108, 18, 1), wrap);
  handle.rotation.x = Math.PI / 2;
  handle.position.z = -.002;
  group.add(handle);

  for (let i = 0; i < 7; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.0169 + i * .00018, .00145, 6, 18),
      mat(0x171c1c, .15, .78));
    ring.position.z = -.046 + i * .0153;
    group.add(ring);
  }

  const guard = new THREE.Mesh(roundedBox(.063, .034, .017, .004), metal);
  guard.position.set(0, .001, -.061);
  group.add(guard);
  for (const side of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.0075, .0075, .019, 12), metal);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(side * .029, .001, -.059);
    group.add(cap);
  }

  for (const z of [.051,.055,.064]) {
    const trim = new THREE.Mesh(new THREE.TorusGeometry(.018,.001,8,32), z === .055 ? accent : wrap);
    trim.position.z = z;
    group.add(trim);
  }
  const pommel = new THREE.Mesh(new THREE.CylinderGeometry(.019, .0165, .018, 18, 1), metal);
  pommel.rotation.x = Math.PI / 2;
  pommel.position.z = .058;
  group.add(pommel);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(.009, .009, .003, 18), accent);
  cap.rotation.x = Math.PI / 2;
  cap.position.z = .0685;
  group.add(cap);
  const lanyard = new THREE.Mesh(new THREE.TorusGeometry(.0057, .0015, 6, 12), metal);
  lanyard.position.set(0, -.007, .062);
  group.add(lanyard);

}

export function createMeleeWeapon(id = 'knife') {
  const spec = PROFILES[id] ?? PROFILES.knife;
  const group = new THREE.Group();
  group.name = 'melee-' + id;
  const bladeMaterial = mat(spec.bladeColor, .81, spec.bladeRoughness,
    { clearcoat: .35, clearcoatRoughness: .26 });
  bladeMaterial.roughnessMap = satinFinish();
  const edgeMaterial = mat(spec.edge, .92, .23);
  addBlade(group, spec, bladeMaterial, edgeMaterial);
  addHandle(group, spec);
  group.userData.melee = { id, style: spec.style, grip: new THREE.Vector3(0, 0, 0) };
  return group;
}
