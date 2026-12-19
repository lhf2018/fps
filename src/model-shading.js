import * as THREE from 'three';
import {applyWeaponSurface} from './weapon-surface.js';

// Bake small-scale contact shading in the rest pose. Sample a sparse shell
// of surface vertices so cost scales with model detail, never frame count.
export function shadeModel(root, scale = new THREE.Vector3(1,1,1)) {
  root.updateWorldMatrix(true,true);
  const local = new THREE.Matrix4().makeScale(...scale.toArray())
    .multiply(root.matrixWorld.clone().invert());
  const surfaces = [], occupied = new Set(), materials = new Map();
  const key = (x,y,z) => Math.round(x) + Math.round(y)*1024 + Math.round(z)*1048576;
  const point = new THREE.Vector3(), normal = new THREE.Vector3();
  for (const child of root.children) child.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const m = mesh.material;
    if (!m.isMeshStandardMaterial || m.transparent || m.roughness < .12) return;
    const geometry = mesh.geometry;
    const {position, normal: normals} = geometry.attributes;
    if (!normals || geometry.attributes.color?.itemSize === 4) return;
    const transform = new THREE.Matrix4().multiplyMatrices(local,mesh.matrixWorld);
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(transform);
    const coords = new Float32Array(position.count*3);
    for (let i=0;i<position.count;i++) {
      point.fromBufferAttribute(position,i).applyMatrix4(transform).multiplyScalar(200);
      point.toArray(coords,3*i);
      occupied.add(key(point.x,point.y,point.z));
    }
    surfaces.push({mesh,coords,normals,normalMatrix});
  });
  for (const {mesh,coords,normals,normalMatrix} of surfaces) {
    const material = mesh.material;
    if (!materials.has(material)) {
      const shaded = material.clone();
      shaded.vertexColors = true;
      applyWeaponSurface(shaded);
      materials.set(material,shaded);
    }
    mesh.material = materials.get(material);
    const geometry = mesh.geometry, old = geometry.attributes.color;
    // Keep shared geometry (including reload copies) intact.
    const baked = new THREE.BufferGeometry();
    baked.setIndex(geometry.index);
    for (const [name,attribute] of Object.entries(geometry.attributes)) {
      baked.setAttribute(name,attribute);
    }
    for (const group of geometry.groups) baked.addGroup(group.start,group.count,group.materialIndex);
    baked.setDrawRange(geometry.drawRange.start,geometry.drawRange.count);
    const colors = new Float32Array(coords.length);
    const finishCoord = new Float32Array(normals.count*4);
    for (let i=0;i<normals.count;i++) {
      normal.fromBufferAttribute(normals,i).applyNormalMatrix(normalMatrix);
      point.fromArray(coords,i*3).addScaledVector(normal,1.85);
      const {x,y,z} = point;
      const hits = occupied.has(key(x,y,z))*2 +
        occupied.has(key(x+1,y,z))+occupied.has(key(x-1,y,z))+
        occupied.has(key(x,y+1,z))+occupied.has(key(x,y-1,z))+
        occupied.has(key(x,y,z+1))+occupied.has(key(x,y,z-1));
      const bevel = 1-Math.max(Math.abs(normal.x),Math.abs(normal.y),Math.abs(normal.z));
      const polish = bevel * material.metalness * (1.1+.65*Math.sin(x*1.7+y*2.3+z*.93));
      const shade = (1 - Math.min(.42,hits*.075))*(.96+.065*normal.y+polish);
      finishCoord[4*i]=coords[3*i]/200;
      finishCoord[4*i+1]=coords[3*i+1]/200;
      finishCoord[4*i+2]=coords[3*i+2]/200;
      finishCoord[4*i+3]=1-Math.min(.32,hits*.055);
      for (let c=0;c<3;c++) colors[i*3+c] = shade*(old ? old.array[i*3+c] : 1);
    }
    baked.setAttribute('color',new THREE.BufferAttribute(colors,3));
    baked.setAttribute('finishCoord',new THREE.BufferAttribute(finishCoord,4));
    mesh.geometry = baked;
  }
  return materials;
}
