import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// All melee models share one grip frame: the handle runs along local Z, centred
// on the origin, with the blade toward -Z. The dedicated dagger hand is built
// around the same frame, so every blade sits in the palm the same way.
export const meleeWeapons = ['knife', 'stiletto', 'bowie'];

const PROFILES = {
  // Tactical tanto: clipped spine, reinforced point and a short serrated ramp.
  knife: {
    blade: [[-.062,.019],[-.148,.019],[-.196,.015],[-.238,.004],[-.244,-.006],[-.218,-.017],[-.150,-.022],[-.092,-.021],[-.062,-.017]],
    thickness: .0064,
    bladeColor: 0x3b4448,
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

function bladeGeometry(profile, thickness) {
  const shape = new THREE.Shape();
  profile.forEach(([z, y], index) => {
    if (index) shape.lineTo(z, y);
    else shape.moveTo(z, y);
  });
  shape.closePath();
  const bevel = Math.min(.0011, thickness * .22);
  const depth = Math.max(.0008, thickness - bevel * 2);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 2,
    curveSegments: 6,
    steps: 1,
  });
  geometry.translate(0, 0, -depth / 2);
  // Profile X becomes world Z, extrusion becomes blade thickness on X.
  geometry.rotateY(-Math.PI / 2);
  geometry.computeVertexNormals();
  return geometry;
}

function addBlade(group, spec, bladeMaterial, edgeMaterial) {
  const blade = new THREE.Mesh(bladeGeometry(spec.blade, spec.thickness), bladeMaterial);
  group.add(blade);

  // A narrow polished bevel follows the cutting edge on both faces. It sits a
  // hair proud of the blade so the highlight reads at viewmodel distance.
  const edge = spec.blade.slice(0, Math.max(3, spec.blade.length - 3));
  const cutting = spec.blade.slice(-4);
  const edgeShape = new THREE.Shape();
  const edgePoints = [...cutting, ...edge.reverse()].map(([z, y]) => [z, y * .72 + .001]);
  edgePoints.forEach(([z, y], index) => index ? edgeShape.lineTo(z, y) : edgeShape.moveTo(z, y));
  edgeShape.closePath();
  const edgeGeometry = new THREE.ExtrudeGeometry(edgeShape, {
    depth: spec.thickness * 1.08, bevelEnabled: false, curveSegments: 4, steps: 1,
  });
  edgeGeometry.translate(0, 0, -spec.thickness * .54);
  edgeGeometry.rotateY(-Math.PI / 2);
  const bevel = new THREE.Mesh(edgeGeometry, edgeMaterial);
  bevel.scale.set(1, 1.012, 1);
  group.add(bevel);

  // Fuller / forged line down the middle of each face.
  const line = new THREE.Mesh(new THREE.BoxGeometry(spec.thickness * 1.06, .0032, .105),
    mat(0x1b2021, .35, .52));
  line.position.set(0, spec.blade[0][1] * .12, -.158);
  group.add(line);

  if (spec.style === 'slash') {
    for (let i = 0; i < 7; i++) {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(.0032, .0065, 4), edgeMaterial);
      tooth.position.set(0, .0195 - i * .0004, -.086 - i * .0105);
      tooth.rotation.z = Math.PI;
      tooth.rotation.x = .18;
      group.add(tooth);
    }
  }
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

  const guard = new THREE.Mesh(roundedBox(.076, .013, .017, .004), metal);
  guard.position.set(0, .001, -.061);
  group.add(guard);
  for (const side of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.0075, .0075, .019, 12), metal);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(side * .034, .001, -.059);
    group.add(cap);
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
  const bladeMaterial = mat(spec.bladeColor, .88, spec.bladeRoughness,
    { clearcoat: .35, clearcoatRoughness: .26 });
  const edgeMaterial = mat(spec.edge, .96, .18);
  addBlade(group, spec, bladeMaterial, edgeMaterial);
  addHandle(group, spec);
  group.userData.melee = { id, style: spec.style, grip: new THREE.Vector3(0, 0, 0) };
  return group;
}
