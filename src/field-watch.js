import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function dialMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const ctx = canvas.getContext('2d');
  ctx.translate(192, 192);
  ctx.fillStyle = '#202b2b';
  ctx.fillRect(-192, -192, 384, 384);
  for (let i = 0; i < 60; i++) {
    const hour = i % 5 === 0;
    ctx.fillStyle = hour ? '#d8dcc2' : '#80918b';
    ctx.fillRect(hour ? -4 : -1.5, -178, hour ? 8 : 3, hour ? 22 : 9);
    ctx.rotate(Math.PI / 30);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e1e5cf';
  ctx.font = 'bold 44px sans-serif';
  for (const [label, x, y] of [['12',0,-123], ['3',126,0], ['6',0,124], ['9',-126,0]]) ctx.fillText(label,x,y);
  ctx.font = 'bold 15px monospace';
  ctx.fillStyle = '#aebeb4';
  ctx.fillText('FIELD', 0, -67);
  ctx.fillText('QUARTZ', 0, 65);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

export function createFieldWatch() {
  // The origin sits on the strap. +Z is the dial normal, +Y points towards the hand.
  const root = new THREE.Group();
  const casework = new THREE.MeshStandardMaterial({color:0x414747, metalness:.61, roughness:.43});
  const bezel = new THREE.MeshStandardMaterial({color:0x242c2c, metalness:.32, roughness:.52});
  const finishes = new Map();
  function fit(geometry, mat, x, y, z, rotation = 0) {
    geometry.rotateZ(rotation);
    geometry.translate(x,y,z);
    const parts = finishes.get(mat) ?? [];
    parts.push(geometry.index ? geometry.toNonIndexed() : geometry);
    if (geometry.index) geometry.dispose();
    finishes.set(mat,parts);
  }
  function drum(radius, depth, mat, z) {
    const shell = new THREE.CylinderGeometry(radius,radius,depth,56);
    shell.rotateX(Math.PI/2);
    fit(shell,mat,0,0,z);
  }
  drum(.0255,.010,casework,.004);
  drum(.0247,.005,bezel,.010);
  for (const x of [-.016,.016]) for (const y of [-.020,.020]) {
    fit(new RoundedBoxGeometry(.006,.015,.009,2,.002),casework,x,y,.002);
  }
  for (let i=0;i<36;i++) {
    const a=i*Math.PI/18;
    fit(new THREE.BoxGeometry(.0015,.0026,.002),casework,-Math.sin(a)*.0233,Math.cos(a)*.0233,.0123,a);
  }
  const crown = new THREE.CylinderGeometry(.004,.004,.006,14);
  crown.rotateZ(Math.PI/2);
  fit(crown,casework,.026,0,.004);
  for (const [mat, parts] of finishes) {
    root.add(new THREE.Mesh(mergeGeometries(parts),mat));
    parts.forEach(part => part.dispose());
  }
  const face = new THREE.Mesh(new THREE.CircleGeometry(.0209,56),
    new THREE.MeshStandardMaterial({map:dialMap(), roughness:.38, metalness:.06}));
  face.position.z=.0127;
  root.add(face);
  const enamel = new THREE.MeshStandardMaterial({color:0xebeed5, roughness:.46, emissive:0x22291b});
  function hand(length,width,z,mat) {
    const shape = new THREE.Shape();
    shape.moveTo(-width*.5,-.002);
    shape.lineTo(width*.5,-.002);
    shape.lineTo(width*.36,length*.82);
    shape.lineTo(0,length);
    shape.lineTo(-width*.36,length*.82);
    shape.closePath();
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat);
    mesh.position.z=z;
    root.add(mesh);
    return mesh;
  }
  const hours=hand(.010,.0019,.0130,enamel), minutes=hand(.015,.0014,.0132,enamel);
  const seconds=hand(.017,.00065,.0134,new THREE.MeshBasicMaterial({color:0xe49551}));
  return {root, update(time) {
    const s = 10*3600 + 9*60 + time;
    hours.rotation.z = -s*Math.PI/21600;
    minutes.rotation.z = -s*Math.PI/1800;
    seconds.rotation.z = -Math.floor(s)*Math.PI/30;
  }};
}
