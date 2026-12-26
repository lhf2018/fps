import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// A dropped weapon is a static prop: it only bobs and never animates its parts. The
// world-weapon clone keeps every viewmodel part as its own mesh (15-60 draws per gun), and
// with up to 40 pickups on the ground that was ~600 of the ~1200 draws in a late 6v6 fight.
// Baking merges the visible meshes per material into one mesh each, in the wrapper's space.
// Meshes that can't be merged safely (skinned, instanced, multi-material, mirrored) and
// non-mesh parts (sprites, lines) are kept as plain clones.
const KEEP = ['position', 'normal', 'uv', 'uv1', 'color', 'tangent'];

export function bakePickup(wrapper) {
  wrapper.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(wrapper.matrixWorld).invert();
  const local = new THREE.Matrix4();
  const groups = new Map(), loose = [];
  const shown = o => { for (let n = o; n && n !== wrapper; n = n.parent) if (!n.visible) return false; return true; };
  wrapper.traverse(o => {
    if (o === wrapper || !shown(o)) return;
    local.multiplyMatrices(inverse, o.matrixWorld);
    const mergeable = o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !Array.isArray(o.material)
      && !o.morphTargetInfluences && local.determinant() > 0;
    if (!mergeable) {
      if (o.isMesh || o.isSprite || o.isLine || o.isPoints) {
        const copy = o.clone(false); copy.matrixAutoUpdate = false;
        copy.matrix.copy(local); copy.matrix.decompose(copy.position, copy.quaternion, copy.scale);
        copy.matrixAutoUpdate = true; loose.push(copy);
      }
      return;
    }
    const names = KEEP.filter(n => o.geometry.attributes[n]);
    const key = `${o.material.uuid}|${names.join(',')}|${o.geometry.index ? 'i' : 'n'}`;
    let g = groups.get(key);
    if (!g) groups.set(key, g = { material: o.material, names, list: [], cast: false, receive: false, order: o.renderOrder });
    const geometry = new THREE.BufferGeometry();
    for (const n of names) geometry.setAttribute(n, o.geometry.attributes[n].clone());
    if (o.geometry.index) geometry.setIndex(o.geometry.index.clone());
    geometry.applyMatrix4(local);
    g.list.push(geometry); g.cast ||= o.castShadow; g.receive ||= o.receiveShadow;
  });
  const baked = new THREE.Group();
  baked.name = wrapper.name || 'pickup';
  baked.userData = { ...wrapper.userData, baked: true };
  const owned = [];
  for (const g of groups.values()) {
    const geometry = g.list.length === 1 ? g.list[0] : mergeGeometries(g.list, false);
    if (!geometry) { for (const part of g.list) baked.add(new THREE.Mesh(part, g.material)), owned.push(part); continue; }
    if (g.list.length > 1) for (const part of g.list) part.dispose();
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, g.material);
    mesh.castShadow = g.cast; mesh.receiveShadow = g.receive; mesh.renderOrder = g.order;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    baked.add(mesh); owned.push(geometry);
  }
  for (const part of loose) baked.add(part);
  baked.userData.ownedGeometries = owned;
  return baked;
}

// Cheap copy sharing the baked geometry and materials.
export function clonePickup(baked) {
  const copy = baked.clone(true);
  copy.userData = { ...baked.userData };
  return copy;
}
