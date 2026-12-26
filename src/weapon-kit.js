import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { satinFinish } from './satin-finish.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Shared builders for the four new service weapons. Every model is authored in
// metres with the trigger-hand contact at the origin (+Y up, -Z muzzle, +X
// right), then refit() cancels the viewmodel housing's non-uniform scale.

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}
function noiseTexture(size = 256) {
  const c = canvas(size), ctx = c.getContext('2d');
  const image = ctx.createImageData(size, size);
  let seed = 90210;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const grain = 188 + rnd() * 24 + 8 * Math.sin(x * .09 + y * .03);
      const scratch = rnd() > .995 ? 34 : 0;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = grain - scratch;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}
function woodTexture(size = 256) {
  const c = canvas(size), ctx = c.getContext('2d');
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const wander = 4*Math.sin(y*.012+x*.037)+1.6*Math.sin(x*.14+y*.022);
      const line = .5 + .24*Math.sin((x+wander)*.36) + .15*Math.sin((x+wander)*.93) + .11*Math.cos(x*.073+y*.016);
      const pore = Math.sin((x * 2.1 + y * .17) + Math.sin(y * .09) * 2) > .72 ? 1 : 0;
      image.data[i] = 74 + line * 38 - pore * 30;
      image.data[i + 1] = 43 + line * 22 - pore * 20;
      image.data[i + 2] = 25 + line * 12 - pore * 14;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export function createWeaponKit() {
  const grain = noiseTexture();
  const grain2 = grain.clone();
  grain2.needsUpdate = true;
  grain.repeat.set(5, 5);
  grain2.repeat.set(2, 12);
  const woodMap = woodTexture();
  const materials = {
    gunmetal: new THREE.MeshPhysicalMaterial({
      color: 0x242a2c, map: grain, roughness: .36, metalness: .82,
      clearcoat: .20, clearcoatRoughness: .35, envMapIntensity: .72,
    }),
    black: new THREE.MeshStandardMaterial({
      color: 0x101314, map: grain, roughness: .78, metalness: .22, envMapIntensity: .38,
    }),
    polymer: new THREE.MeshStandardMaterial({
      color: 0x232622, map: grain, roughness: .84, metalness: .08, envMapIntensity: .30,
    }),
    tan: new THREE.MeshStandardMaterial({
      color: 0x71634c, map: grain, roughness: .72, metalness: .16, envMapIntensity: .34,
    }),
    olive: new THREE.MeshStandardMaterial({
      color: 0x45503e, map: grain, roughness: .74, metalness: .20, envMapIntensity: .34,
    }),
    steel: new THREE.MeshPhysicalMaterial({
      color: 0x9aa2a1, map: grain2, roughness: .24, metalness: .94,
      clearcoat: .30, clearcoatRoughness: .20, envMapIntensity: 1.18,
    }),
    darksteel: new THREE.MeshStandardMaterial({
      color: 0x3a4142, map: grain2, roughness: .40, metalness: .88, envMapIntensity: .70,
    }),
    wood: new THREE.MeshPhysicalMaterial({
      color: 0xffffff, map: woodMap, roughness: .56, metalness: 0,
      clearcoat: .28, clearcoatRoughness: .42, envMapIntensity: .42,
    }),
    brass: new THREE.MeshStandardMaterial({
      color: 0xb28a4b, roughness: .28, metalness: .88, envMapIntensity: .82,
    }),
    rubber: new THREE.MeshStandardMaterial({
      color: 0x0b0d0d, roughness: .94, metalness: .04, envMapIntensity: .16,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0xcfe8e4, roughness: .03, metalness: 0, transparent: true,
      opacity: .08, clearcoat: .4, clearcoatRoughness: .05, envMapIntensity: .6,
      depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    }),
    red: new THREE.MeshBasicMaterial({ color: 0xff3b23, toneMapped: false }),
  };
  for (const metal of [materials.gunmetal, materials.steel, materials.darksteel, materials.brass]) {
    metal.roughnessMap = satinFinish();
    metal.roughness *= 1.15;
  }
  for (const molded of [materials.polymer, materials.tan, materials.olive, materials.rubber]) {
    molded.bumpMap = grain;
    molded.bumpScale = .00012;
  }
  const boxCache = new Map();
  function rounded(w, h, d, r) {
    const key = [w, h, d, r].map(v => v.toFixed(4)).join('|');
    let geometry = boxCache.get(key);
    if (!geometry) {
      geometry = new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) * .48));
      boxCache.set(key, geometry);
    }
    return geometry;
  }
  const root = new THREE.Group();
  const metric = new THREE.Group();
  root.add(metric);
  function add(geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    metric.add(mesh);
    return mesh;
  }
  function box(material, x, y, z, w, h, d, r = .004, rx = 0, ry = 0, rz = 0) {
    return add(rounded(w, h, d, r), material, x, y, z, rx, ry, rz);
  }
  function cylinder(material, x, y, z, radius, length, axis = 'z', segments = 20) {
    const geometry = new THREE.CylinderGeometry(radius, radius, length, segments, 1, false);
    if (axis === 'z') geometry.rotateX(Math.PI / 2);
    else if (axis === 'x') geometry.rotateZ(Math.PI / 2);
    return add(geometry, material, x, y, z);
  }
  function cone(material, x, y, z, radius, length, axis = 'z', segments = 20) {
    const geometry = new THREE.ConeGeometry(radius, length, segments, 1, false);
    if (axis === 'z') { geometry.rotateX(-Math.PI / 2); }
    else if (axis === 'x') geometry.rotateZ(-Math.PI / 2);
    return add(geometry, material, x, y, z);
  }
  function torus(material, x, y, z, radius, tube, axis = 'z') {
    const geometry = new THREE.TorusGeometry(radius, tube, 8, 24);
    if (axis === 'x') geometry.rotateY(Math.PI / 2);
    else if (axis === 'y') geometry.rotateX(Math.PI / 2);
    return add(geometry, material, x, y, z);
  }
  function group(name, x = 0, y = 0, z = 0) {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(x, y, z);
    metric.add(g);
    return g;
  }
  // Layered, chamfered rail and recessed fasteners. All pieces are static
  // and merge with the receiver batches in finish().
  function rail(y, z, length) {
    box(materials.black,0,y,z,.028,.005,length,.0014);
    const count = Math.floor(length/.012);
    for (let i=0;i<count;i++) {
      const at=z+.012*(i-(count-1)/2);
      box(materials.gunmetal,0,y+.004,at,.025,.0048,.007,.0011);
    }
    for(const side of [-1,1]) {
      for (const fraction of [-.43,0,.43]) {
        const x=side*.018, at=z+fraction*length;
        cylinder(materials.darksteel,x,y-.0015,at,.0036,.0018,'y',16);
        cylinder(materials.black,x,y-.00038,at,.00185,.00065,'y',6);
      }
    }
  }
  function refit(housingScale) {
    metric.scale.set(1 / housingScale.x, 1 / housingScale.y, 1 / housingScale.z);
  }
  function anchorsToModel(anchors, housingScale) {
    const out = {};
    for (const [key, value] of Object.entries(anchors)) {
      out[key] = new THREE.Vector3(value.x / housingScale.x, value.y / housingScale.y, value.z / housingScale.z);
    }
    return out;
  }
  function finish(rootGroup) {
    // Leave named meshes and animated groups independent.
    const batches = new Map();
    for (const mesh of metric.children) {
      if (!mesh.isMesh || mesh.name || mesh.material.transparent) continue;
      if (!batches.has(mesh.material)) batches.set(mesh.material,[]);
      batches.get(mesh.material).push(mesh);
    }
    for (const [material,meshes] of batches) {
      if (meshes.length < 2) continue;
      const pieces = meshes.map(mesh => {
        mesh.updateMatrix();
        const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        return g.applyMatrix4(mesh.matrix);
      });
      const combined = mergeGeometries(pieces);
      for (const g of pieces) g.dispose();
      metric.remove(...meshes);
      metric.add(new THREE.Mesh(combined,material));
    }
    rootGroup.traverse(node => {
      if (node.isMesh) {
        node.castShadow = false;
        node.receiveShadow = false;
      }
    });
    return rootGroup;
  }
  return { root, metric, materials, add, box, cylinder, cone, torus, rail, group, refit, anchorsToModel, finish, woodMap };
}
